export type RosterCharacter = {
  key: string;
  characterId: number;
  name: string;
  avatarUrl: string | null;
  isActive: boolean;
  role: 'leader' | 'member';
  canManageStorage: boolean;
  memberId: number | null;
  leftAt: string | null;
};
