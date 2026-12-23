import { NextResponse } from 'next/server';
import connectToDatabase from '@/server/config/db';
import PptTemplate from '@/server/models/PptTemplate';
import { updateSettings } from '@/server/repositories/settings.repository';
import { verifyApiAuth } from '@/server/middleware/apiAuth';

const MAX_PPT_SIZE_BYTES = 4 * 1024 * 1024; // Strictly < 4 MB (also fits safely under Vercel's 4.5 MB request limit)
const DEFAULT_TEMPLATE_FILENAME = 'Hexaware_Mavericks_Hackathon_Template.pptx';

export async function POST(request: Request) {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'manage_settings');
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ success: false, message: 'No PPT file provided.' }, { status: 400 });
    }

    const originalName = (file.name || 'presentation_template.pptx').trim();
    const lowerName = originalName.toLowerCase();
    if (!lowerName.endsWith('.pptx') && !lowerName.endsWith('.ppt')) {
      return NextResponse.json(
        { success: false, message: 'Invalid file format. Please upload a .ppt or .pptx file.' },
        { status: 400 }
      );
    }

    if (file.size <= 0) {
      return NextResponse.json({ success: false, message: 'Uploaded file is empty.' }, { status: 400 });
    }

    if (file.size >= MAX_PPT_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, message: 'File size must be less than 4 MB.' },
        { status: 400 }
      );
    }

    const safeFilename = originalName.replace(/[^\w.\-() ]+/g, '_');
    const mimeType =
      file.type ||
      (lowerName.endsWith('.ppt')
        ? 'application/vnd.ms-powerpoint'
        : 'application/vnd.openxmlformats-officedocument.presentationml.presentation');

    const buffer = Buffer.from(await file.arrayBuffer());
    const now = new Date();
    const uploader = (auth.user.uniqueId as string) || (auth.user.name as string) || 'admin';

    await connectToDatabase();

    await PptTemplate.findOneAndUpdate(
      { key: 'official_ppt_template' },
      {
        key: 'official_ppt_template',
        filename: safeFilename,
        mimeType,
        sizeBytes: file.size,
        data: buffer,
        uploadedBy: uploader
      },
      { upsert: true, new: true }
    );

    const pptTemplateMeta = {
      filename: safeFilename,
      sizeBytes: file.size,
      isCustom: true,
      updatedAt: now
    };

    await updateSettings({ pptTemplateMeta });

    return NextResponse.json({
      success: true,
      message: 'PPT template uploaded successfully.',
      pptTemplateMeta
    });
  } catch (error: any) {
    console.error('Error uploading PPT template:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to upload PPT template.' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const auth = await verifyApiAuth(['admin', 'sub-admin'], 'manage_settings');
    if (!auth.authenticated) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    await PptTemplate.deleteOne({ key: 'official_ppt_template' });

    const pptTemplateMeta = {
      filename: DEFAULT_TEMPLATE_FILENAME,
      sizeBytes: 0,
      isCustom: false,
      updatedAt: null
    };

    await updateSettings({ pptTemplateMeta });

    return NextResponse.json({
      success: true,
      message: 'Reverted to default bundled PPT template.',
      pptTemplateMeta
    });
  } catch (error: any) {
    console.error('Error resetting PPT template:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to reset PPT template.' },
      { status: 500 }
    );
  }
}
