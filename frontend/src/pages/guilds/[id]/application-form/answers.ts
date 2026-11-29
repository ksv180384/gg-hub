import type { GuildApplicationFormFieldDto } from '@/shared/api/guildsApi';

export function selectedAnswers(value: string): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function validScreenshot(value: string): boolean {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && /\.(jpe?g|png|gif|webp|bmp)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function validAnswer(field: GuildApplicationFormFieldDto, value = ''): boolean {
  const answer = value.trim();
  if (!answer) return !field.required;
  if (field.type === 'screenshot') return validScreenshot(answer);
  if (field.type === 'multiselect' && field.required) return selectedAnswers(answer).length > 0;
  return true;
}
