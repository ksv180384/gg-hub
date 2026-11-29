export function auctionSecondsLeft(endsAt: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 1000));
}

export function formatAuctionCountdown(seconds: number): string {
  if (!seconds) return 'Время истекло';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  if (days) return `${days} д ${hours % 24} ч`;
  if (hours) return `${hours} ч ${minutes} мин`;
  return `${minutes} мин ${String(seconds % 60).padStart(2, '0')} сек`;
}
