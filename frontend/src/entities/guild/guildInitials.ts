export function guildInitials(name: string): string {
  return name.trim().split(/\s+/)
    .slice(0, 2)
    .map(word => Array.from(word)[0]?.toUpperCase())
    .join('') || 'G';
}
