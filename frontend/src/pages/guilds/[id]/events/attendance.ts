import type { EventsFormParticipant } from './events-form-types';

export function rosterMembersNamed<T extends { name: string }>(roster: T[], nickname: string) {
  const key = nickname.trim().toLowerCase();
  return key ? roster.filter(member => member.name.trim().toLowerCase() === key) : [];
}

export function linkExternalAttendance(
  attendance: EventsFormParticipant[],
  external: EventsFormParticipant,
  member: { name: string; character_id: number; dkp_coefficient?: number | null },
) {
  if (
    external.character_id != null ||
    !attendance.includes(external) ||
    !rosterMembersNamed([member], external.external_name ?? '').length ||
    attendance.some(p => p.character_id === member.character_id)
  ) return attendance;
  return attendance.map(row => row === external ? {
    ...row,
    character_id: member.character_id,
    external_name: null,
    dkp_coefficient: member.dkp_coefficient ?? 1,
  } : row);
}

export function matchRosterNickname<T extends { name: string }>(roster: T[], nickname: string) {
  const matches = rosterMembersNamed(roster, nickname);
  return {
    member: matches.length === 1 ? matches[0] : undefined,
    ambiguous: matches.length > 1,
  };
}
