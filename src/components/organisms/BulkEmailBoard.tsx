"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Mail,
  UploadCloud,
  FileSpreadsheet,
  Download,
  Plus,
  Trash2,
  Edit3,
  Send,
  Pause,
  RotateCcw,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Search,
  Users,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { parseSpreadsheetBuffer } from '@/server/utils/csv';

interface EmailTemplateItem {
  _id: string;
  title: string;
  subject: string;
  content: string;
  attachment?: {
    filename: string;
    mimeType?: string;
    sizeBytes: number;
  };
  createdBy?: string;
  updatedAt?: string;
}

const MAX_PDF_SIZE_BYTES = 4 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface BatchStudentItem {
  _id: string;
  studentId: string;
  name: string;
  email: string;
  status: 'pending' | 'sent' | 'failed';
  error?: string;
  lastTemplateSubject?: string;
  sentAt?: string | null;
  orderIndex?: number;
}

interface BatchStats {
  total: number;
  pending: number;
  sent: number;
  failed: number;
}

const PHASE_SIZE = 50;
const TABLE_PAGE_SIZE = 50;

function detectColumnKey(headers: string[], candidates: string[]): string {
  const lowerHeaders = headers.map((h) => ({ raw: h, norm: h.toLowerCase().replace(/[^a-z0-9]/g, '') }));
  for (const cand of candidates) {
    const exact = lowerHeaders.find((h) => h.norm === cand);
    if (exact) return exact.raw;
  }
  for (const cand of candidates) {
    const partial = lowerHeaders.find((h) => h.norm.includes(cand));
    if (partial) return partial.raw;
  }
  return '';
}

function substitutePreviewText(
  text: string,
  sample: { name?: string; studentId?: string; email?: string }
): string {
  return text
    .replace(/\{\{\s*name\s*\}\}/gi, sample.name || 'Aditi Sharma')
    .replace(/\{\{\s*(?:id|studentid|student_id)\s*\}\}/gi, sample.studentId || 'STU-1001')
    .replace(/\{\{\s*email\s*\}\}/gi, sample.email || 'aditi.sharma@example.com');
}

export function BulkEmailBoard() {
  // Batch students & stats
  const [students, setStudents] = useState<BatchStudentItem[]>([]);
  const [stats, setStats] = useState<BatchStats>({ total: 0, pending: 0, sent: 0, failed: 0 });
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);

  // Upload & mapping state
  const [uploadMode, setUploadMode] = useState<'replace' | 'append'>('replace');
  const [isUploadingSheet, setIsUploadingSheet] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingRawRows, setPendingRawRows] = useState<Record<string, string>[] | null>(null);
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [colMap, setColMap] = useState<{ idCol: string; nameCol: string; emailCol: string }>({
    idCol: '',
    nameCol: '',
    emailCol: '',
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Student table filters & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'sent' | 'failed'>('all');
  const [currentPage, setCurrentPage] = useState(1);

  // Templates state
  const [templates, setTemplates] = useState<EmailTemplateItem[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [senderEmail, setSenderEmail] = useState<string>('');
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftPdfFile, setDraftPdfFile] = useState<File | null>(null);
  const [existingAttachment, setExistingAttachment] = useState<{ filename: string; sizeBytes: number } | null>(null);
  const [removeExistingAttachment, setRemoveExistingAttachment] = useState(false);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Phase-wise bulk send state
  const [isSending, setIsSending] = useState(false);
  const pauseRequestedRef = useRef(false);
  const [isPausePending, setIsPausePending] = useState(false);
  const [sendProgress, setSendProgress] = useState<{
    currentPhase: number;
    totalPhases: number;
    processed: number;
    totalToSend: number;
    sentInRun: number;
    failedInRun: number;
    lastNote: string;
  } | null>(null);

  // Test email state
  const [testEmailAddress, setTestEmailAddress] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);

  const loadAll = async () => {
    setIsLoadingInitial(true);
    try {
      const [batchRes, tplRes] = await Promise.all([
        fetch('/api/admin/email-batch'),
        fetch('/api/admin/email-templates'),
      ]);
      const batchData = await batchRes.json();
      const tplData = await tplRes.json();

      if (batchData.success) {
        setStudents(batchData.students || []);
        setStats(batchData.stats || { total: 0, pending: 0, sent: 0, failed: 0 });
      }
      if (tplData.success) {
        const loadedTemplates: EmailTemplateItem[] = tplData.templates || [];
        setTemplates(loadedTemplates);
        setSenderEmail(tplData.senderEmail || '');
        if (loadedTemplates.length > 0 && !selectedTemplateId) {
          setSelectedTemplateId(loadedTemplates[0]._id);
        }
      }
    } catch (err) {
      console.error('Failed to load bulk email workspace:', err);
    } finally {
      setIsLoadingInitial(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t._id === selectedTemplateId) || null,
    [templates, selectedTemplateId]
  );

  // Filtered students for table
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.studentId || '').toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, statusFilter]);

  const totalTablePages = Math.max(1, Math.ceil(filteredStudents.length / TABLE_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalTablePages);
  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * TABLE_PAGE_SIZE;
    return filteredStudents.slice(start, start + TABLE_PAGE_SIZE);
  }, [filteredStudents, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  // Sample file downloads
  const handleDownloadSampleCSV = () => {
    const csv = [
      'Student ID,Name,Email',
      'STU1001,Aditi Sharma,aditi.sharma@example.com',
      'STU1002,Rohan Verma,rohan.verma@example.com',
      'STU1003,Sneha Patel,sneha.patel@example.com',
    ].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'student_email_batch_sample.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadSampleExcel = () => {
    const sampleRows = [
      { 'Student ID': 'STU1001', Name: 'Aditi Sharma', Email: 'aditi.sharma@example.com' },
      { 'Student ID': 'STU1002', Name: 'Rohan Verma', Email: 'rohan.verma@example.com' },
      { 'Student ID': 'STU1003', Name: 'Sneha Patel', Email: 'sneha.patel@example.com' },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows, { header: ['Student ID', 'Name', 'Email'] });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'student_email_batch_sample.xlsx');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Upload parsed rows to backend
  const submitMappedRows = async (
    rows: Record<string, string>[],
    mapping: { idCol: string; nameCol: string; emailCol: string },
    mode: 'replace' | 'append'
  ) => {
    if (!mapping.emailCol) {
      setUploadFeedback({ type: 'error', text: 'Please select which column contains the student Email.' });
      return;
    }

    setIsUploadingSheet(true);
    setUploadFeedback(null);
    try {
      const mappedStudents = rows.map((row) => ({
        studentId: mapping.idCol ? row[mapping.idCol] || '' : '',
        name: mapping.nameCol ? row[mapping.nameCol] || 'Participant' : 'Participant',
        email: row[mapping.emailCol] || '',
      }));

      const res = await fetch('/api/admin/email-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ students: mappedStudents, mode }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setUploadFeedback({ type: 'error', text: data.message || 'Failed to upload student list.' });
        return;
      }

      setStudents(data.students || []);
      setStats(data.stats || { total: 0, pending: 0, sent: 0, failed: 0 });
      setPendingRawRows(null);
      setCurrentPage(1);

      const skippedNotes: string[] = [];
      if (data.invalidCount > 0) skippedNotes.push(`${data.invalidCount} invalid email(s)`);
      if (data.duplicateCount > 0) skippedNotes.push(`${data.duplicateCount} duplicate(s)`);
      const skippedText = skippedNotes.length > 0 ? ` (skipped ${skippedNotes.join(', ')})` : '';
      const totalPhases = Math.ceil((data.stats?.total || 0) / PHASE_SIZE);

      setUploadFeedback({
        type: 'success',
        text: `Loaded ${data.insertedCount} student(s) successfully${skippedText}. Ready in ${totalPhases} phase(s) of ${PHASE_SIZE}.`,
      });
    } catch (err: any) {
      setUploadFeedback({ type: 'error', text: err?.message || 'Error uploading student batch.' });
    } finally {
      setIsUploadingSheet(false);
    }
  };

  const handleFileSelected = async (file: File) => {
    setUploadFeedback(null);
    setPendingRawRows(null);
    try {
      const buffer = await file.arrayBuffer();
      const rows = parseSpreadsheetBuffer(buffer, file.name);
      if (rows.length === 0) {
        setUploadFeedback({ type: 'error', text: 'The uploaded file is empty or missing column headers.' });
        return;
      }

      const headers = Object.keys(rows[0] || {});
      const idCol = detectColumnKey(headers, ['studentid', 'supersetid', 'empid', 'rollno', 'rollnumber', 'id', 'regno']);
      const nameCol = detectColumnKey(headers, ['studentname', 'fullname', 'empname', 'participantname', 'name']);
      const emailCol = detectColumnKey(headers, ['emailid', 'emailaddress', 'studentemail', 'email', 'mail']);

      const detected = { idCol, nameCol, emailCol };
      setRawHeaders(headers);
      setColMap(detected);

      // If both Email and Name columns are cleanly detected, load immediately!
      if (emailCol && nameCol) {
        await submitMappedRows(rows, detected, uploadMode);
      } else {
        setPendingRawRows(rows);
        setUploadFeedback({
          type: 'error',
          text: 'Could not auto-detect all columns. Please map Name, Email, and ID below and click Load Students.',
        });
      }
    } catch (err: any) {
      setUploadFeedback({ type: 'error', text: err?.message || 'Failed to read Excel/CSV file.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetBatch = async () => {
    if (isSending) return;
    if (!confirm('Clear all uploaded students from the current batch so you can start a fresh batch?')) return;

    try {
      const res = await fetch('/api/admin/email-batch', { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setStudents([]);
        setStats({ total: 0, pending: 0, sent: 0, failed: 0 });
        setSendProgress(null);
        setPendingRawRows(null);
        setUploadFeedback({ type: 'success', text: 'Batch cleared. You can now upload a new student list.' });
      } else {
        alert(data.message || 'Failed to reset batch.');
      }
    } catch {
      alert('Failed to reset batch.');
    }
  };

  const handleResetStatusesToPending = async (scope: 'all' | 'failed') => {
    if (isSending) return;
    const msg =
      scope === 'all'
        ? 'Mark all uploaded students back to Pending so you can send a new email template to the same batch?'
        : 'Re-queue all Failed students back to Pending?';
    if (!confirm(msg)) return;

    try {
      const res = await fetch('/api/admin/email-batch', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      const data = await res.json();
      if (data.success) {
        setStudents(data.students || []);
        setStats(data.stats || { total: 0, pending: 0, sent: 0, failed: 0 });
        setSendProgress(null);
      } else {
        alert(data.message || 'Failed to reset statuses.');
      }
    } catch {
      alert('Failed to reset statuses.');
    }
  };

  const handleDeleteSingleStudent = async (id: string) => {
    if (isSending) return;
    try {
      const res = await fetch(`/api/admin/email-batch?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setStudents(data.students || []);
        setStats(data.stats || { total: 0, pending: 0, sent: 0, failed: 0 });
      }
    } catch {
      alert('Failed to remove student.');
    }
  };

  // Template composer handlers
  const openNewTemplateComposer = () => {
    setEditingTemplateId(null);
    setDraftTitle('');
    setDraftSubject('');
    setDraftContent('');
    setDraftPdfFile(null);
    setExistingAttachment(null);
    setRemoveExistingAttachment(false);
    setIsComposerOpen(true);
  };

  const openEditTemplateComposer = (tpl: EmailTemplateItem) => {
    setEditingTemplateId(tpl._id);
    setDraftTitle(tpl.title || '');
    setDraftSubject(tpl.subject || '');
    setDraftContent(tpl.content || '');
    setDraftPdfFile(null);
    setExistingAttachment(
      tpl.attachment?.filename
        ? { filename: tpl.attachment.filename, sizeBytes: tpl.attachment.sizeBytes || 0 }
        : null
    );
    setRemoveExistingAttachment(false);
    setIsComposerOpen(true);
  };

  const handlePdfInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
    if (!isPdf) {
      alert('Please select a valid .pdf file.');
      e.target.value = '';
      return;
    }
    if (file.size >= MAX_PDF_SIZE_BYTES) {
      alert('PDF poster must be smaller than 4 MB.');
      e.target.value = '';
      return;
    }
    setDraftPdfFile(file);
    setRemoveExistingAttachment(false);
    e.target.value = '';
  };

  const insertToken = (token: string) => {
    const el = contentTextareaRef.current;
    if (!el) {
      setDraftContent((prev) => prev + token);
      return;
    }
    const start = el.selectionStart ?? draftContent.length;
    const end = el.selectionEnd ?? draftContent.length;
    const next = draftContent.slice(0, start) + token + draftContent.slice(end);
    setDraftContent(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftSubject.trim() || !draftContent.trim()) {
      alert('Please enter both Email Subject and Email Content.');
      return;
    }

    setIsSavingTemplate(true);
    try {
      const isEdit = Boolean(editingTemplateId);
      const formData = new FormData();
      if (isEdit && editingTemplateId) formData.append('id', editingTemplateId);
      formData.append('title', draftTitle.trim() || draftSubject.trim());
      formData.append('subject', draftSubject.trim());
      formData.append('content', draftContent.trim());
      formData.append('removeAttachment', String(removeExistingAttachment));
      if (draftPdfFile) {
        formData.append('pdf', draftPdfFile);
      }

      const res = await fetch('/api/admin/email-templates', {
        method: isEdit ? 'PUT' : 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Failed to save template.');
        return;
      }

      const saved: EmailTemplateItem = data.template;
      if (isEdit) {
        setTemplates((prev) => prev.map((t) => (t._id === saved._id ? saved : t)));
      } else {
        setTemplates((prev) => [saved, ...prev]);
      }
      setSelectedTemplateId(saved._id);
      setIsComposerOpen(false);
    } catch {
      alert('Error saving template.');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (!confirm('Delete this saved email template?')) return;
    try {
      const res = await fetch(`/api/admin/email-templates?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        const remaining = templates.filter((t) => t._id !== id);
        setTemplates(remaining);
        if (selectedTemplateId === id) {
          setSelectedTemplateId(remaining[0]?._id || '');
        }
      } else {
        alert(data.message || 'Failed to delete template.');
      }
    } catch {
      alert('Failed to delete template.');
    }
  };

  // Refresh latest batch from DB after phase sending
  const refreshBatch = async () => {
    const res = await fetch('/api/admin/email-batch');
    const data = await res.json();
    if (data.success) {
      setStudents(data.students || []);
      setStats(data.stats || { total: 0, pending: 0, sent: 0, failed: 0 });
    }
  };

  // Phase-wise sending (strictly 50 students per phase)
  const runPhaseWiseSend = async (targetType: 'all_pending' | 'next_50' | 'retry_failed') => {
    if (!selectedTemplate) {
      alert('Please select or create an email template first.');
      return;
    }

    const queue =
      targetType === 'retry_failed'
        ? students.filter((s) => s.status === 'failed')
        : students.filter((s) => s.status === 'pending');

    if (queue.length === 0) {
      alert(
        targetType === 'retry_failed'
          ? 'No failed emails to retry.'
          : 'No pending students left to email. Use "Reset Statuses to Pending" or upload a new batch.'
      );
      return;
    }

    const targetQueue = targetType === 'next_50' ? queue.slice(0, PHASE_SIZE) : queue;
    const phases: BatchStudentItem[][] = [];
    for (let i = 0; i < targetQueue.length; i += PHASE_SIZE) {
      phases.push(targetQueue.slice(i, i + PHASE_SIZE));
    }

    const confirmMsg =
      targetType === 'next_50'
        ? `Send "${selectedTemplate.subject}" to the next ${targetQueue.length} pending student(s) (1 Phase)?`
        : `Send "${selectedTemplate.subject}" to ${targetQueue.length} student(s) across ${phases.length} phase(s) of ${PHASE_SIZE}?`;

    if (!confirm(confirmMsg)) return;

    setIsSending(true);
    pauseRequestedRef.current = false;
    setIsPausePending(false);

    let processed = 0;
    let sentInRun = 0;
    let failedInRun = 0;

    setSendProgress({
      currentPhase: 1,
      totalPhases: phases.length,
      processed: 0,
      totalToSend: targetQueue.length,
      sentInRun: 0,
      failedInRun: 0,
      lastNote: `Starting Phase 1 of ${phases.length}...`,
    });

    try {
      for (let pIdx = 0; pIdx < phases.length; pIdx++) {
        if (pauseRequestedRef.current) {
          setSendProgress((prev) =>
            prev
              ? {
                  ...prev,
                  lastNote: `Paused after Phase ${pIdx} of ${phases.length}. Remaining students stay Pending.`,
                }
              : null
          );
          break;
        }

        const phaseBatch = phases[pIdx];
        setSendProgress({
          currentPhase: pIdx + 1,
          totalPhases: phases.length,
          processed,
          totalToSend: targetQueue.length,
          sentInRun,
          failedInRun,
          lastNote: `Sending Phase ${pIdx + 1} of ${phases.length} (${phaseBatch.length} students)...`,
        });

        const res = await fetch('/api/admin/bulk-email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            templateId: selectedTemplate._id,
            studentIds: phaseBatch.map((s) => s._id),
          }),
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          failedInRun += phaseBatch.length;
          processed += phaseBatch.length;
          setSendProgress({
            currentPhase: pIdx + 1,
            totalPhases: phases.length,
            processed,
            totalToSend: targetQueue.length,
            sentInRun,
            failedInRun,
            lastNote: `Phase ${pIdx + 1} error: ${data.message || 'Unknown error'}`,
          });
        } else {
          sentInRun += data.sentCount || 0;
          failedInRun += data.failedCount || 0;
          processed += phaseBatch.length;

          // Update local student state immediately for instant visual feedback
          const resultMap = new Map<string, { success: boolean; error?: string }>();
          for (const r of data.results || []) {
            resultMap.set(r.id, r);
          }

          setStudents((prev) =>
            prev.map((st) => {
              const r = resultMap.get(st._id);
              if (!r) return st;
              return {
                ...st,
                status: r.success ? 'sent' : 'failed',
                error: r.error || '',
                lastTemplateSubject: selectedTemplate.subject,
                sentAt: r.success ? new Date().toISOString() : st.sentAt,
              };
            })
          );

          setSendProgress({
            currentPhase: pIdx + 1,
            totalPhases: phases.length,
            processed,
            totalToSend: targetQueue.length,
            sentInRun,
            failedInRun,
            lastNote: `Completed Phase ${pIdx + 1}/${phases.length}: ${data.sentCount} sent, ${data.failedCount} failed.`,
          });
        }

        // Brief cooldown between 50-student phases to keep Brevo delivery smooth
        if (pIdx < phases.length - 1 && !pauseRequestedRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }

      await refreshBatch();
    } catch (err: any) {
      alert(err?.message || 'Unexpected error during bulk send.');
      await refreshBatch();
    } finally {
      setIsSending(false);
      setIsPausePending(false);
      pauseRequestedRef.current = false;
    }
  };

  const handlePauseSend = () => {
    pauseRequestedRef.current = true;
    setIsPausePending(true);
  };

  const handleSendTestEmail = async () => {
    if (!selectedTemplate) {
      alert('Please select an email template first.');
      return;
    }
    if (!testEmailAddress.trim()) {
      alert('Please enter an email address to receive the test email.');
      return;
    }
    setIsSendingTest(true);
    try {
      const sample = students[0];
      const res = await fetch('/api/admin/bulk-email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId: selectedTemplate._id,
          testEmail: testEmailAddress.trim(),
          sampleStudent: sample
            ? { name: sample.name, studentId: sample.studentId }
            : undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert(data.message || 'Test email sent!');
      } else {
        alert(data.message || 'Failed to send test email.');
      }
    } catch {
      alert('Error sending test email.');
    } finally {
      setIsSendingTest(false);
    }
  };

  const pendingPhases = Math.ceil(stats.pending / PHASE_SIZE);
  const sampleStudent = students[0] || {
    name: 'Aditi Sharma',
    studentId: 'STU1001',
    email: 'aditi.sharma@example.com',
  };

  if (isLoadingInitial) {
    return (
      <div className="space-y-6 animate-pulse pb-12">
        <div className="h-24 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700" />
        <div className="h-64 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700" />
        <div className="h-64 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700" />
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-600 flex items-center justify-center">
              <Mail className="w-6 h-6" />
            </span>
            Automated Bulk Student Emails
          </h2>
          <p className="text-slate-500 mt-1 text-sm">
            Upload student Excel/CSV batches, create reusable mail templates, and send phase-wise ({PHASE_SIZE} students per phase).
            {senderEmail && (
              <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                Sender: {senderEmail}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {stats.total > 0 && (stats.sent > 0 || stats.failed > 0) && (
            <Button
              variant="outline"
              size="sm"
              disabled={isSending}
              onClick={() => handleResetStatusesToPending('all')}
              leftIcon={<RefreshCw className="w-4 h-4" />}
            >
              Re-queue All as Pending
            </Button>
          )}
          {stats.total > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={isSending}
              onClick={handleResetBatch}
              className="border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-800/50 dark:text-rose-400 dark:hover:bg-rose-900/20"
              leftIcon={<RotateCcw className="w-4 h-4" />}
            >
              Reset / Clear Batch
            </Button>
          )}
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/60 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Uploaded</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.total}</div>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/60 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-500">Pending</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{stats.pending}</div>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/60 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-500">Sent</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{stats.sent}</div>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/60 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-rose-500">Failed</div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">{stats.failed}</div>
        </div>
        <div className="col-span-2 md:col-span-1 bg-white dark:bg-slate-800 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/60 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-500">Pending Phases</div>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {pendingPhases} <span className="text-xs font-semibold text-slate-400">({PHASE_SIZE}/phase)</span>
          </div>
        </div>
      </div>

      {/* SECTION 1: UPLOAD & MANAGE STUDENT BATCH */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 shadow-xs p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 text-xs font-black flex items-center justify-center">
                1
              </span>
              Upload Student Details (Excel / CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Upload a sheet with Student ID, Name, and Email. Supports 1,000+ rows in `.xlsx`, `.xls`, or `.csv`.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleDownloadSampleExcel} leftIcon={<Download className="w-4 h-4" />}>
              Sample Excel (.xlsx)
            </Button>
            <Button variant="outline" size="sm" onClick={handleDownloadSampleCSV} leftIcon={<FileSpreadsheet className="w-4 h-4" />}>
              Sample CSV
            </Button>
          </div>
        </div>

        {/* Upload mode + Dropzone */}
        <div className="space-y-3">
          {stats.total > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-slate-600 dark:text-slate-300">When uploading a new file:</span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="uploadMode"
                  checked={uploadMode === 'replace'}
                  onChange={() => setUploadMode('replace')}
                />
                <span className="font-medium text-slate-700 dark:text-slate-300">Replace current batch</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="uploadMode"
                  checked={uploadMode === 'append'}
                  onChange={() => setUploadMode('append')}
                />
                <span className="font-medium text-slate-700 dark:text-slate-300">Append to existing batch</span>
              </label>
            </div>
          )}

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!isSending && e.dataTransfer.files?.[0]) {
                handleFileSelected(e.dataTransfer.files[0]);
              }
            }}
            onClick={() => !isSending && fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-blue-500 dark:hover:border-blue-400 rounded-xl p-6 text-center cursor-pointer bg-slate-50/70 dark:bg-slate-900/40 transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              disabled={isSending || isUploadingSheet}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelected(file);
              }}
            />
            <UploadCloud className="w-8 h-8 mx-auto text-blue-600 mb-2" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {isUploadingSheet ? 'Uploading & validating student list...' : 'Click to browse or drag & drop your Excel / CSV file'}
            </p>
            <p className="text-xs text-slate-400 mt-1">Columns needed: Name, Email, and ID (auto-detected)</p>
          </div>
        </div>

        {/* Manual Column Mapping Fallback */}
        {pendingRawRows && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 space-y-4">
            <div className="text-sm font-bold text-amber-800 dark:text-amber-300">
              Map Columns ({pendingRawRows.length} rows detected)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Student ID Column (Optional)</label>
                <select
                  value={colMap.idCol}
                  onChange={(e) => setColMap((prev) => ({ ...prev, idCol: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
                >
                  <option value="">-- None --</option>
                  {rawHeaders.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Student Name Column</label>
                <select
                  value={colMap.nameCol}
                  onChange={(e) => setColMap((prev) => ({ ...prev, nameCol: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
                >
                  <option value="">-- Default ("Participant") --</option>
                  {rawHeaders.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Email Column *</label>
                <select
                  value={colMap.emailCol}
                  onChange={(e) => setColMap((prev) => ({ ...prev, emailCol: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
                >
                  <option value="">-- Select Email Column --</option>
                  {rawHeaders.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                disabled={isUploadingSheet || !colMap.emailCol}
                onClick={() => submitMappedRows(pendingRawRows, colMap, uploadMode)}
              >
                Load {pendingRawRows.length} Students
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPendingRawRows(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {uploadFeedback && (
          <div
            className={`p-3.5 rounded-xl text-sm font-semibold flex items-center gap-2 ${
              uploadFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800/50'
                : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-900/20 dark:text-rose-300 dark:border-rose-800/50'
            }`}
          >
            {uploadFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{uploadFeedback.text}</span>
          </div>
        )}

        {/* Uploaded Student Table */}
        {students.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-700/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by ID, name, or email..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'pending', 'sent', 'failed'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                      statusFilter === status
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/70 text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Phase</th>
                    <th className="py-3 px-4">Student ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {paginatedStudents.map((student, idx) => {
                    const globalIdx = (safePage - 1) * TABLE_PAGE_SIZE + idx;
                    const phaseNum = Math.floor(globalIdx / PHASE_SIZE) + 1;
                    return (
                      <tr key={student._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/30">
                        <td className="py-2.5 px-4 text-slate-400 font-mono text-xs">{globalIdx + 1}</td>
                        <td className="py-2.5 px-4">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            Phase {phaseNum}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {student.studentId || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{student.name}</td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{student.email}</td>
                        <td className="py-2.5 px-4">
                          {student.status === 'sent' && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Sent
                            </span>
                          )}
                          {student.status === 'pending' && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                              <Clock className="w-3.5 h-3.5" /> Pending
                            </span>
                          )}
                          {student.status === 'failed' && (
                            <span
                              title={student.error || 'Send failed'}
                              className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" /> Failed
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            disabled={isSending}
                            onClick={() => handleDeleteSingleStudent(student._id)}
                            className="text-slate-400 hover:text-rose-500 p-1 disabled:opacity-40"
                            title="Remove student"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalTablePages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>
                  Showing {(safePage - 1) * TABLE_PAGE_SIZE + 1}–{Math.min(safePage * TABLE_PAGE_SIZE, filteredStudents.length)} of {filteredStudents.length} students
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    leftIcon={<ChevronLeft className="w-4 h-4" />}
                  >
                    Prev
                  </Button>
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    Page {safePage} / {totalTablePages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage >= totalTablePages}
                    onClick={() => setCurrentPage((p) => Math.min(totalTablePages, p + 1))}
                    rightIcon={<ChevronRight className="w-4 h-4" />}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 2: DRAFT & SELECT EMAIL TEMPLATES */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 shadow-xs p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 text-xs font-black flex items-center justify-center">
                2
              </span>
              Draft &amp; Select Email Template
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Create multiple reusable templates with Subject &amp; Content, then click a template card to select it for sending.
            </p>
          </div>

          <Button
            onClick={openNewTemplateComposer}
            disabled={isSending}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Draft New Mail
          </Button>
        </div>

        {/* Saved Templates Grid */}
        {templates.length === 0 ? (
          <div className="text-center py-8 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/60 dark:bg-slate-900/30">
            <Mail className="w-8 h-8 mx-auto text-slate-400 mb-2" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No email templates saved yet</p>
            <p className="text-xs text-slate-400 mt-1">Click &ldquo;Draft New Mail&rdquo; to create your first subject and email body.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {templates.map((tpl) => {
              const isSelected = tpl._id === selectedTemplateId;
              return (
                <div
                  key={tpl._id}
                  onClick={() => !isSending && setSelectedTemplateId(tpl._id)}
                  className={`rounded-xl p-4 border-2 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/20 shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900/40'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400 line-clamp-1">
                        {tpl.title || tpl.subject}
                      </span>
                      {isSelected && (
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-600 text-white shrink-0">
                          Selected
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1 mb-1">
                      Subject: {tpl.subject}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-3 whitespace-pre-line">
                      {tpl.content}
                    </p>
                    {tpl.attachment?.filename && (
                      <a
                        href={`/api/admin/email-templates?downloadId=${encodeURIComponent(tpl._id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/50 text-[11px] font-bold hover:bg-indigo-100 max-w-full"
                        title="Open attached PDF poster"
                      >
                        <Paperclip className="w-3 h-3 shrink-0" />
                        <span className="truncate">{tpl.attachment.filename}</span>
                        {tpl.attachment.sizeBytes > 0 && (
                          <span className="text-indigo-500 shrink-0">({formatFileSize(tpl.attachment.sizeBytes)})</span>
                        )}
                      </a>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-700/60">
                    <span className="text-[11px] text-slate-400">
                      {tpl.updatedAt ? new Date(tpl.updatedAt).toLocaleDateString() : 'Saved'}
                    </span>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => openEditTemplateComposer(tpl)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                        title="Edit template"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => handleDeleteTemplate(tpl._id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                        title="Delete template"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Selected Template Live Preview */}
        {selectedTemplate && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Eye className="w-4 h-4 text-blue-600" />
              Live Preview (using {sampleStudent.name} &lt;{sampleStudent.email}&gt;)
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              Subject: {substitutePreviewText(selectedTemplate.subject, sampleStudent)}
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-white dark:bg-slate-800 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
              {substitutePreviewText(selectedTemplate.content, sampleStudent)}
            </div>
            {selectedTemplate.attachment?.filename && (
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 pt-1">
                <Paperclip className="w-3.5 h-3.5" />
                <span>
                  PDF Poster Attached: <strong>{selectedTemplate.attachment.filename}</strong>{' '}
                  {selectedTemplate.attachment.sizeBytes > 0 && `(${formatFileSize(selectedTemplate.attachment.sizeBytes)})`}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 3: PHASE-WISE BULK SEND (50 STUDENTS / PHASE) */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 shadow-xs p-6 space-y-6">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 text-xs font-black flex items-center justify-center">
              3
            </span>
            Send Phase-Wise ({PHASE_SIZE} Students per Phase)
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Each click automatically dispatches in safe {PHASE_SIZE}-student phases and updates status in real time so nobody gets duplicate emails.
          </p>
        </div>

        {/* Send Test Email Strip */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700">
          <input
            type="email"
            value={testEmailAddress}
            onChange={(e) => setTestEmailAddress(e.target.value)}
            placeholder="Enter your email to test template first..."
            className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedTemplate || isSendingTest || isSending}
            isLoading={isSendingTest}
            onClick={handleSendTestEmail}
            leftIcon={<Send className="w-4 h-4" />}
          >
            Send Test Email
          </Button>
        </div>

        {/* Progress Bar during / after run */}
        {sendProgress && (
          <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-blue-900 dark:text-blue-200">
              <span>
                Phase {sendProgress.currentPhase} / {sendProgress.totalPhases} ({PHASE_SIZE} per phase)
              </span>
              <span>
                {sendProgress.processed} / {sendProgress.totalToSend} processed · {sendProgress.sentInRun} sent · {sendProgress.failedInRun} failed
              </span>
            </div>
            <div className="w-full h-3 bg-blue-100 dark:bg-slate-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((sendProgress.processed / Math.max(1, sendProgress.totalToSend)) * 100)
                  )}%`,
                }}
              />
            </div>
            <p className="text-xs font-medium text-blue-700 dark:text-blue-300">{sendProgress.lastNote}</p>
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-700/60">
          <div className="text-sm text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            {selectedTemplate ? (
              <span>
                Template: <strong className="text-slate-900 dark:text-white">{selectedTemplate.subject}</strong> ·{' '}
                <strong>{stats.pending}</strong> pending ({pendingPhases} phase{pendingPhases === 1 ? '' : 's'} of {PHASE_SIZE})
              </span>
            ) : (
              <span className="text-amber-600 font-semibold">Select or draft a template in Step 2 to enable sending.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isSending ? (
              <Button
                variant="danger"
                onClick={handlePauseSend}
                disabled={isPausePending}
                leftIcon={<Pause className="w-4 h-4" />}
              >
                {isPausePending ? 'Pausing after current phase...' : 'Pause After Current Phase'}
              </Button>
            ) : (
              <>
                {stats.failed > 0 && (
                  <Button
                    variant="outline"
                    disabled={!selectedTemplate}
                    onClick={() => runPhaseWiseSend('retry_failed')}
                    className="border-rose-300 text-rose-600 hover:bg-rose-50"
                    leftIcon={<RefreshCw className="w-4 h-4" />}
                  >
                    Retry Failed ({stats.failed})
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={!selectedTemplate || stats.pending === 0}
                  onClick={() => runPhaseWiseSend('next_50')}
                  leftIcon={<Send className="w-4 h-4" />}
                >
                  Send Next {Math.min(PHASE_SIZE, stats.pending)} Only
                </Button>
                <Button
                  disabled={!selectedTemplate || stats.pending === 0}
                  onClick={() => runPhaseWiseSend('all_pending')}
                  leftIcon={<Send className="w-4 h-4" />}
                >
                  Bulk Send All ({stats.pending} in {PHASE_SIZE}s)
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* DRAFT / EDIT TEMPLATE MODAL */}
      {isComposerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700 shrink-0">
              <h4 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {editingTemplateId ? 'Edit Email Template' : 'Draft New Email Template'}
              </h4>
              <button
                type="button"
                onClick={() => setIsComposerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTemplate} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Template Label (Optional)
                </label>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="e.g. Round 1 Shortlist Announcement"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Email Subject *
                </label>
                <input
                  type="text"
                  required
                  value={draftSubject}
                  onChange={(e) => setDraftSubject(e.target.value)}
                  placeholder="e.g. Innovation Pitch 2.0 - Important Update for {{name}}"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Email Content *
                  </label>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-slate-400">Insert variable:</span>
                    {['{{name}}', '{{id}}', '{{email}}'].map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => insertToken(token)}
                        className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 font-mono font-bold hover:bg-blue-100"
                      >
                        {token}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  ref={contentTextareaRef}
                  required
                  rows={7}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  placeholder={`Dear {{name}},\n\nYour participant ID is {{id}}.\n\nWrite your message here...`}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Optional Poster PDF Attachment */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Attach Poster PDF (Optional, &lt; 4 MB)
                </label>
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={handlePdfInputChange}
                />

                {draftPdfFile ? (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-700/50 bg-indigo-50/70 dark:bg-indigo-900/20">
                    <div className="flex items-center gap-2 min-w-0 text-sm font-semibold text-indigo-800 dark:text-indigo-200">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span className="truncate">{draftPdfFile.name}</span>
                      <span className="text-xs text-indigo-500 shrink-0">({formatFileSize(draftPdfFile.size)})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDraftPdfFile(null)}
                      className="text-xs font-bold text-rose-600 hover:text-rose-700 shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ) : existingAttachment && !removeExistingAttachment ? (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-700/50 bg-indigo-50/70 dark:bg-indigo-900/20">
                    <div className="flex items-center gap-2 min-w-0 text-sm font-semibold text-indigo-800 dark:text-indigo-200">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span className="truncate">{existingAttachment.filename}</span>
                      {existingAttachment.sizeBytes > 0 && (
                        <span className="text-xs text-indigo-500 shrink-0">
                          ({formatFileSize(existingAttachment.sizeBytes)})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => pdfInputRef.current?.click()}
                        className="text-xs font-bold text-blue-600 hover:text-blue-700"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => setRemoveExistingAttachment(true)}
                        className="text-xs font-bold text-rose-600 hover:text-rose-700"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-blue-500 text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-50/60 dark:bg-slate-900/40 transition-colors"
                  >
                    <Paperclip className="w-4 h-4 text-blue-600" />
                    <span>Upload Poster PDF (.pdf under 4 MB)</span>
                  </button>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-700">
                <Button type="button" variant="outline" onClick={() => setIsComposerOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isSavingTemplate}>
                  Save Template
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
