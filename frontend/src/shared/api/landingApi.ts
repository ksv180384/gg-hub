import { throwOnError } from '@/shared/api/errors';
import { apiBaseUrl, http } from '@/shared/api/http';
import type { CookieChoice } from '@/shared/lib/cookiePreferences';

export type LandingCtaButton = 'start_free' | 'create_account';

export interface LandingCtaClickStats {
  total: number;
  start_free: number;
  create_account: number;
  cookie_necessary_clicks: number;
  cookie_allow_all_clicks: number;
  last_click_at: string | null;
}

export async function recordLandingCtaClick(button: LandingCtaButton): Promise<boolean> {
  const { status } = await http.fetchPost<unknown>('/landing/cta-clicks', { button });
  return status === 201;
}

export async function recordCookieChoiceClick(choice: CookieChoice): Promise<void> {
  await fetch(`${apiBaseUrl}/landing/cookie-clicks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ choice }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
  });
}

/** GET /admin/landing-cta-clicks/stats (требуется админ-доступ). */
export async function getLandingCtaClickStats(): Promise<LandingCtaClickStats> {
  const res = await http.fetchGet<{ data: LandingCtaClickStats }>('/admin/landing-cta-clicks/stats');
  throwOnError(res, 'Не удалось загрузить статистику кликов');
  const payload = res.data?.data;
  if (payload == null) {
    throw new Error('Пустой ответ статистики');
  }
  return payload;
}
