import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import connectToDatabase from '@/server/config/db';
import PptTemplate from '@/server/models/PptTemplate';
import { getSettings } from '@/server/repositories/settings.repository';
import { verifyApiAuth } from '@/server/middleware/apiAuth';

const DEFAULT_TEMPLATE_FILENAME = 'Hexaware_Mavericks_Hackathon_Template.pptx';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export async function GET() {
  try {
    await connectToDatabase();
    const settings = await getSettings();
    const isVisible = settings?.isPptTemplateVisible ?? true;

    if (!isVisible) {
      const auth = await verifyApiAuth(['admin', 'sub-admin']);
      if (!auth.authenticated) {
        return NextResponse.json(
          { success: false, message: 'Presentation template is currently unavailable.' },
          { status: 403 }
        );
      }
    }

    const customTemplate = await PptTemplate.findOne({ key: 'official_ppt_template' }).lean();
    if (customTemplate && (customTemplate as any).data) {
      const doc = customTemplate as any;
      const fileBuffer = Buffer.isBuffer(doc.data)
        ? doc.data
        : Buffer.from(doc.data.buffer || doc.data);
      const filename = doc.filename || DEFAULT_TEMPLATE_FILENAME;

      return new NextResponse(new Uint8Array(fileBuffer), {
        status: 200,
        headers: {
          'Content-Type': doc.mimeType || PPTX_MIME,
          'Content-Disposition': `attachment; filename="${filename.replace(/"/g, '')}"`,
          'Content-Length': String(fileBuffer.length),
          'Cache-Control': 'no-store'
        }
      });
    }

    const defaultPath = path.join(process.cwd(), 'public', 'templates', DEFAULT_TEMPLATE_FILENAME);
    if (!fs.existsSync(defaultPath)) {
      return NextResponse.json({ success: false, message: 'Default PPT template not found.' }, { status: 404 });
    }

    const fileBuffer = fs.readFileSync(defaultPath);
    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        'Content-Type': PPTX_MIME,
        'Content-Disposition': `attachment; filename="${DEFAULT_TEMPLATE_FILENAME}"`,
        'Content-Length': String(fileBuffer.length),
        'Cache-Control': 'no-store'
      }
    });
  } catch (error: any) {
    console.error('Error serving PPT template:', error);
    return NextResponse.json({ success: false, message: 'Failed to download PPT template.' }, { status: 500 });
  }
}
