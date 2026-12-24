import { NextResponse } from 'next/server';
import connectToDatabase from '@/server/config/db';
import EmailTemplate from '@/server/models/EmailTemplate';
import { verifyApiAuth } from '@/server/middleware/apiAuth';

const MAX_PDF_SIZE_BYTES = 4 * 1024 * 1024; // Strictly < 4 MB (fits safely under Vercel 4.5 MB request limit)

function sanitizeTemplateForClient(doc: any) {
  const plain = JSON.parse(JSON.stringify(doc));
  if (plain.attachment) {
    plain.attachment = {
      filename: plain.attachment.filename || '',
      mimeType: plain.attachment.mimeType || '',
      sizeBytes: plain.attachment.sizeBytes || 0,
    };
  }
  return plain;
}

async function parsePdfFile(file: File | null): Promise<
  | { ok: true; attachment?: { filename: string; mimeType: string; sizeBytes: number; base64: string } }
  | { ok: false; message: string }
> {
  if (!file || file.size === 0) {
    return { ok: true };
  }

  const name = (file.name || 'poster.pdf').trim();
  const isPdf = name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
  if (!isPdf) {
    return { ok: false, message: 'Invalid attachment format. Please upload a .pdf file.' };
  }

  if (file.size >= MAX_PDF_SIZE_BYTES) {
    return { ok: false, message: 'PDF attachment must be smaller than 4 MB.' };
  }

  const safeFilename = name.replace(/[^\w.\-() ]+/g, '_');
  const buffer = Buffer.from(await file.arrayBuffer());

  return {
    ok: true,
    attachment: {
      filename: safeFilename,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      base64: buffer.toString('base64'),
    },
  };
}

async function extractTemplateInput(request: Request) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const id = String(formData.get('id') || '').trim();
    const title = String(formData.get('title') || '').trim();
    const subject = String(formData.get('subject') || '').trim();
    const content = String(formData.get('content') || '').trim();
    const removeAttachment = String(formData.get('removeAttachment') || '') === 'true';
    const rawPdf = formData.get('pdf');
    const pdfFile = rawPdf instanceof File && rawPdf.size > 0 ? rawPdf : null;

    return { id, title, subject, content, removeAttachment, pdfFile };
  }

  const body = await request.json();
  return {
    id: typeof body.id === 'string' ? body.id.trim() : '',
    title: typeof body.title === 'string' ? body.title.trim() : '',
    subject: typeof body.subject === 'string' ? body.subject.trim() : '',
    content: typeof body.content === 'string' ? body.content.trim() : '',
    removeAttachment: Boolean(body.removeAttachment),
    pdfFile: null as File | null,
  };
}

export async function GET(request: Request) {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'bulk_email');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const downloadId = searchParams.get('downloadId')?.trim();

    await connectToDatabase();

    // Serve attached PDF poster when downloadId is requested
    if (downloadId) {
      const tpl = await EmailTemplate.findById(downloadId).lean();
      if (!tpl || !tpl.attachment?.base64) {
        return NextResponse.json({ success: false, message: 'PDF attachment not found.' }, { status: 404 });
      }
      const buffer = Buffer.from(tpl.attachment.base64, 'base64');
      const filename = tpl.attachment.filename || 'poster.pdf';
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${filename}"`,
          'Content-Length': String(buffer.length),
        },
      });
    }

    const templates = await EmailTemplate.find({}, { 'attachment.base64': 0 })
      .sort({ updatedAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      templates: templates.map(sanitizeTemplateForClient),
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

    const input = await extractTemplateInput(request);
    const title = input.title || input.subject;

    if (!input.subject || !input.content) {
      return NextResponse.json(
        { success: false, message: 'Email subject and content are required.' },
        { status: 400 }
      );
    }

    const parsedPdf = await parsePdfFile(input.pdfFile);
    if (!parsedPdf.ok) {
      return NextResponse.json({ success: false, message: parsedPdf.message }, { status: 400 });
    }

    await connectToDatabase();
    const template = await EmailTemplate.create({
      title,
      subject: input.subject,
      content: input.content,
      attachment: parsedPdf.attachment || { filename: '', mimeType: '', sizeBytes: 0, base64: '' },
      createdBy: (auth.user.uniqueId as string) || (auth.user.name as string) || 'admin',
    });

    return NextResponse.json({
      success: true,
      template: sanitizeTemplateForClient(template),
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

    const input = await extractTemplateInput(request);
    const title = input.title || input.subject;

    if (!input.id || !input.subject || !input.content) {
      return NextResponse.json(
        { success: false, message: 'Template ID, subject, and content are required.' },
        { status: 400 }
      );
    }

    const parsedPdf = await parsePdfFile(input.pdfFile);
    if (!parsedPdf.ok) {
      return NextResponse.json({ success: false, message: parsedPdf.message }, { status: 400 });
    }

    await connectToDatabase();
    const updateDoc: any = {
      title,
      subject: input.subject,
      content: input.content,
    };

    if (parsedPdf.attachment) {
      updateDoc.attachment = parsedPdf.attachment;
    } else if (input.removeAttachment) {
      updateDoc.attachment = { filename: '', mimeType: '', sizeBytes: 0, base64: '' };
    }

    const updated = await EmailTemplate.findByIdAndUpdate(
      input.id,
      updateDoc,
      { new: true, projection: { 'attachment.base64': 0 } }
    ).lean();

    if (!updated) {
      return NextResponse.json({ success: false, message: 'Template not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      template: sanitizeTemplateForClient(updated),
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
