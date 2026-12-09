export type RosterCharacter = {
  key: string;
  characterId: number;
  name: string;
  avatarUrl: string | null;
  isActive: boolean;
  isShadow: boolean;
  shadowGuildId: number | null;
  shadowPartyId: number | null;
  joinedAt: string | null;
  role: 'leader' | 'member';
  canManageStorage: boolean;
  memberId: number | null;
  leftAt: string | null;
};
