import { Mail, Send, Shield } from '@lucide/vue';
import type { GuildApplicationItem } from '@/shared/api/guildsApi';

const kinds = {
  invitation: { icon: Mail, label: 'Приглашение', approved: 'Принято', rejected: 'Отклонено' },
  application: { icon: Send, label: 'Заявка', approved: 'Принята', rejected: 'Отклонена' },
  decision: { icon: Shield, label: 'Вступление в гильдию', approved: 'Одобрено', rejected: 'Отклонено' },
};

export function applicationKind(entry: GuildApplicationItem) {
  return kinds[entry.kind ?? 'decision'];
}
