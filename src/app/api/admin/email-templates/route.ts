import { NextResponse } from 'next/server';
import connectToDatabase from '@/server/config/db';
import EmailTemplate from '@/server/models/EmailTemplate';
import { verifyApiAuth } from '@/server/middleware/apiAuth';

export async function GET() {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const templates = await EmailTemplate.find({}).sort({ updatedAt: -1 }).lean();

    return NextResponse.json({
      success: true,
      templates: JSON.parse(JSON.stringify(templates)),
      senderEmail: process.env.BREVO_SENDER_EMAIL || 'hackathonhex@gmail.com',
      senderName: process.env.BREVO_SENDER_NAME || 'HACKPRO',
    });
  } catch (err: any) {
    console.error('[GET /api/admin/email-templates Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Failed to fetch templates' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
    const title = rawTitle || subject;

    if (!subject || !content) {
      return NextResponse.json(
        { success: false, message: 'Email subject and content are required.' },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const template = await EmailTemplate.create({
      title,
      subject,
      content,
      createdBy: (auth.user.uniqueId as string) || (auth.user.name as string) || 'admin',
    });

    return NextResponse.json({
      success: true,
      template: JSON.parse(JSON.stringify(template)),
    });
  } catch (err: any) {
    console.error('[POST /api/admin/email-templates Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Failed to save template' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
    const title = rawTitle || subject;

    if (!id || !subject || !content) {
      return NextResponse.json(
        { success: false, message: 'Template ID, subject, and content are required.' },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const updated = await EmailTemplate.findByIdAndUpdate(
      id,
      { title, subject, content },
      { new: true }
    ).lean();

    if (!updated) {
      return NextResponse.json({ success: false, message: 'Template not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      template: JSON.parse(JSON.stringify(updated)),
    });
  } catch (err: any) {
    console.error('[PUT /api/admin/email-templates Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Failed to update template' }, { status: 500 });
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

    if (!id) {
      return NextResponse.json({ success: false, message: 'Template ID is required.' }, { status: 400 });
    }

    await connectToDatabase();
    const deleted = await EmailTemplate.findByIdAndDelete(id).lean();
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Template not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[DELETE /api/admin/email-templates Error]:', err);
    return NextResponse.json({ success: false, message: err?.message || 'Failed to delete template' }, { status: 500 });
  }
}
