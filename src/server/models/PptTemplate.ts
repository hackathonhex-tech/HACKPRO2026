import mongoose from 'mongoose';

const PptTemplateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'official_ppt_template' },
    filename: { type: String, required: true },
    mimeType: {
      type: String,
      required: true,
      default: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    },
    sizeBytes: { type: Number, required: true },
    data: { type: Buffer, required: true },
    uploadedBy: { type: String, default: 'admin' }
  },
  { timestamps: true }
);

export default mongoose.models.PptTemplate || mongoose.model('PptTemplate', PptTemplateSchema);
