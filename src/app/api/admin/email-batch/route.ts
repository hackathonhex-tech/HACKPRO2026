import { NextResponse } from 'next/server';
import connectToDatabase from '@/server/config/db';
import EmailBatchStudent from '@/server/models/EmailBatchStudent';
import { verifyApiAuth } from '@/server/middleware/apiAuth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function fetchBatchWithStats() {
  const students = await EmailBatchStudent.find({}).sort({ orderIndex: 1, _id: 1 }).lean();
  let pending = 0;
  let sent = 0;
  let failed = 0;

  for (const s of students) {
    if (s.status === 'sent') sent++;
    else if (s.status === 'failed') failed++;
    else pending++;
  }

  return {
    students: JSON.parse(JSON.stringify(students)),
    stats: {
      total: students.length,
      pending,
      sent,
      failed,
    },
  };
}

export async function GET() {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const data = await fetchBatchWithStats();
    return NextResponse.json({ success: true, ...data });
  } catch (err: any) {
    console.error('[GET /api/admin/email-batch Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Failed to load batch' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const incoming = Array.isArray(body.students) ? body.students : [];
    const mode = body.mode === 'append' ? 'append' : 'replace';

    if (incoming.length === 0) {
      return NextResponse.json({ success: false, message: 'No student rows provided.' }, { status: 400 });
    }

    await connectToDatabase();

    const seenEmails = new Set<string>();
    let baseOrder = 0;

    if (mode === 'append') {
      const existing = await EmailBatchStudent.find({}, { email: 1, orderIndex: 1 }).lean();
      for (const row of existing) {
        if (row.email) seenEmails.add(String(row.email).toLowerCase().trim());
        if (typeof row.orderIndex === 'number' && row.orderIndex >= baseOrder) {
          baseOrder = row.orderIndex + 1;
        }
      }
    }

    const validDocs: any[] = [];
    let invalidCount = 0;
    let duplicateCount = 0;

    for (const raw of incoming) {
      const email = String(raw.email || '').trim().toLowerCase();
      const name = String(raw.name || '').trim() || 'Participant';
      const studentId = String(raw.studentId || '').trim();

      if (!email || !EMAIL_REGEX.test(email)) {
        invalidCount++;
        continue;
      }

      if (seenEmails.has(email)) {
        duplicateCount++;
        continue;
      }

      seenEmails.add(email);
      validDocs.push({
        studentId,
        name,
        email,
        status: 'pending',
        error: '',
        orderIndex: baseOrder + validDocs.length,
      });
    }

    if (validDocs.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: `No new valid student emails found (invalid: ${invalidCount}, duplicates: ${duplicateCount}).`,
        },
        { status: 400 }
      );
    }

    if (mode === 'replace') {
      await EmailBatchStudent.deleteMany({});
    }

    await EmailBatchStudent.insertMany(validDocs, { ordered: false });
    const data = await fetchBatchWithStats();

    return NextResponse.json({
      success: true,
      insertedCount: validDocs.length,
      invalidCount,
      duplicateCount,
      ...data,
    });
  } catch (err: any) {
    console.error('[POST /api/admin/email-batch Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Failed to save student batch' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const scope = body.scope === 'failed' ? 'failed' : 'all';

    await connectToDatabase();
    const filter = scope === 'failed' ? { status: 'failed' } : {};
    await EmailBatchStudent.updateMany(filter, {
      $set: { status: 'pending', error: '' },
    });

    const data = await fetchBatchWithStats();
    return NextResponse.json({ success: true, ...data });
  } catch (err: any) {
    console.error('[PATCH /api/admin/email-batch Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Failed to reset delivery statuses' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id')?.trim();

    await connectToDatabase();

    if (id) {
      await EmailBatchStudent.findByIdAndDelete(id);
    } else {
      await EmailBatchStudent.deleteMany({});
    }

    const data = await fetchBatchWithStats();
    return NextResponse.json({ success: true, ...data });
  } catch (err: any) {
    console.error('[DELETE /api/admin/email-batch Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Failed to clear student batch' }, { status: 500 });
  }
}
