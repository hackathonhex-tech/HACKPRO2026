import { BulkEmailBoard } from '@/components/organisms/BulkEmailBoard';

export const metadata = {
  title: 'Bulk Student Emails | HACKPRO Admin',
  description: 'Upload student spreadsheets, draft reusable email templates, and send phase-wise bulk emails.',
};

export default function BulkEmailPage() {
  return <BulkEmailBoard />;
}
