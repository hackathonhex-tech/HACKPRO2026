import mongoose from 'mongoose';

const EmailBatchStudentSchema = new mongoose.Schema(
  {
    studentId: { type: String, default: '', trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    status: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending',
      index: true,
    },
    error: { type: String, default: '' },
    lastTemplateId: { type: String, default: '' },
    lastTemplateSubject: { type: String, default: '' },
    sentAt: { type: Date, default: null },
    orderIndex: { type: Number, default: 0, index: true },
  },
  { timestamps: true }
);

export default mongoose.models.EmailBatchStudent ||
  mongoose.model('EmailBatchStudent', EmailBatchStudentSchema);
