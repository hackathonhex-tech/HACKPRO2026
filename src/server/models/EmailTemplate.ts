import mongoose from 'mongoose';

const EmailTemplateSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    content: { type: String, required: true },
    createdBy: { type: String, default: 'admin' },
  },
  { timestamps: true }
);

export default mongoose.models.EmailTemplate ||
  mongoose.model('EmailTemplate', EmailTemplateSchema);
