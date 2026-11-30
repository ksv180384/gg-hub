import { throwOnError } from '@/shared/api/errors';
import { http } from '@/shared/api/http';

interface FeedbackMessage {
  id: number;
  message: string;
  created_at: string;
  user: { id: number; name: string; email: string } | null;
}

export interface FeedbackPage {
  data: FeedbackMessage[];
  meta: { next_cursor: string | null };
}

export async function sendFeedback(message: string): Promise<number> {
  const result = await http.fetchPost<{ data: { id: number } }>('/feedback', { message });
  if (result.status === 429) {
    throw new Error('Слишком много обращений. Попробуйте через минуту.');
  }
  throwOnError(result, 'Не удалось отправить обращение.');
  return result.data.data.id;
}

export async function getAdminFeedback(cursor: string | null): Promise<FeedbackPage> {
  const result = await http.fetchGet<FeedbackPage>('/admin/feedback', {
    params: { cursor },
  });
  throwOnError(result, 'Не удалось загрузить обращения.');
  return result.data;
}
