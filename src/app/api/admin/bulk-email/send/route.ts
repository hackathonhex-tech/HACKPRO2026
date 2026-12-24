import { NextResponse } from 'next/server';
import connectToDatabase from '@/server/config/db';
import EmailTemplate from '@/server/models/EmailTemplate';
import EmailBatchStudent from '@/server/models/EmailBatchStudent';
import { verifyApiAuth } from '@/server/middleware/apiAuth';
import { getHackproLogoBase64, sendCustomBulkEmail } from '@/server/services/email.service';

const MAX_PHASE_SIZE = 50;
const PARALLEL_WAVE_SIZE = 10;

export async function POST(request: Request) {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const templateId = typeof body.templateId === 'string' ? body.templateId.trim() : '';

    if (!templateId) {
      return NextResponse.json({ success: false, message: 'Template ID is required.' }, { status: 400 });
    }

    await connectToDatabase();
    const template = await EmailTemplate.findById(templateId).lean();
    if (!template) {
      return NextResponse.json({ success: false, message: 'Selected email template was not found.' }, { status: 404 });
    }

    const logoBase64 = getHackproLogoBase64();
    const pdfAttachment =
      template.attachment && template.attachment.base64
        ? {
            filename: template.attachment.filename || 'poster.pdf',
            base64: template.attachment.base64 as string,
          }
        : null;

    // Optional single test email mode
    if (typeof body.testEmail === 'string' && body.testEmail.trim()) {
      const testEmail = body.testEmail.trim();
      const sampleName = body.sampleStudent?.name || 'Test Participant';
      const sampleId = body.sampleStudent?.studentId || 'STU-001';

      const res = await sendCustomBulkEmail({
        toEmail: testEmail,
        toName: sampleName,
        studentId: sampleId,
        subject: template.subject,
        content: template.content,
        logoBase64,
        attachment: pdfAttachment,
      });

      if (!res.success) {
        return NextResponse.json({ success: false, message: res.message || 'Failed to send test email.' }, { status: 400 });
      }
      return NextResponse.json({ success: true, message: `Test email sent to ${testEmail}` });
    }

    // Phase-wise batch send mode (strictly up to 50 students per phase)
    const studentIds: string[] = Array.isArray(body.studentIds) ? body.studentIds : [];
    if (studentIds.length === 0) {
      return NextResponse.json({ success: false, message: 'No student IDs provided for this phase.' }, { status: 400 });
    }
    if (studentIds.length > MAX_PHASE_SIZE) {
      return NextResponse.json(
        { success: false, message: `A single phase can send at most ${MAX_PHASE_SIZE} students.` },
        { status: 400 }
      );
    }

    const students = await EmailBatchStudent.find({ _id: { $in: studentIds } }).lean();
    if (students.length === 0) {
      return NextResponse.json({ success: false, message: 'No matching students found in the batch.' }, { status: 404 });
    }

    const results: Array<{ id: string; email: string; success: boolean; error?: string }> = [];
    const bulkOps: any[] = [];
    let sentCount = 0;
    let failedCount = 0;
    const now = new Date();

    // Process 50 students in parallel waves (smaller wave when attaching PDFs to keep payload/memory smooth)
    const waveSize = pdfAttachment ? 5 : PARALLEL_WAVE_SIZE;
    for (let i = 0; i < students.length; i += waveSize) {
      const wave = students.slice(i, i + waveSize);
      const waveResults = await Promise.all(
        wave.map(async (student: any) => {
          const res = await sendCustomBulkEmail({
            toEmail: student.email,
            toName: student.name,
            studentId: student.studentId || '',
            subject: template.subject,
            content: template.content,
            logoBase64,
            attachment: pdfAttachment,
          });

          if (res.success) {
            sentCount++;
            bulkOps.push({
              updateOne: {
                filter: { _id: student._id },
                update: {
                  $set: {
                    status: 'sent',
                    error: '',
                    lastTemplateId: String(template._id),
                    lastTemplateSubject: template.subject,
                    sentAt: now,
                  },
                },
              },
            });
            return { id: String(student._id), email: student.email, success: true };
          } else {
            failedCount++;
            const errMsg = res.message || 'Unknown send error';
            bulkOps.push({
              updateOne: {
                filter: { _id: student._id },
                update: {
                  $set: {
                    status: 'failed',
                    error: errMsg,
                    lastTemplateId: String(template._id),
                    lastTemplateSubject: template.subject,
                  },
                },
              },
            });
            return { id: String(student._id), email: student.email, success: false, error: errMsg };
          }
        })
      );
      results.push(...waveResults);
    }

    if (bulkOps.length > 0) {
      await EmailBatchStudent.bulkWrite(bulkOps);
    }

    return NextResponse.json({
      success: true,
      processedCount: students.length,
      sentCount,
      failedCount,
      results,
    });
  } catch (err: any) {
    console.error('[POST /api/admin/bulk-email/send Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Bulk send failed' }, { status: 500 });
  }
}
