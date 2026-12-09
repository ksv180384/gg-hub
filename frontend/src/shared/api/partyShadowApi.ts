import type { Character } from '@/shared/api/charactersApi';
import type { ConstantPartyMember } from '@/shared/api/constantPartiesApi';
import { throwOnError } from '@/shared/api/errors';
import { http } from '@/shared/api/http';

type ClaimPreview = {
  party_id: number;
  party: string;
  name: string;
  server: string;
  expires_at: string;
  target_name?: string | null;
  in_party?: boolean;
  parties?: { id: number; name: string }[];
  version?: string;
  completed?: false;
};

type CompletedClaim = { party_id: number; completed: true };
export type PartyClaim = ClaimPreview | CompletedClaim;
export const partyShadowApi = {
  async create(party: number, name: string, classes: number[]) {
    const res = await http.fetchPost<{ data: ConstantPartyMember }>(
      `/constant-parties/${party}/shadow-members`,
      { name, game_class_ids: classes },
    );
    throwOnError(res, 'Не удалось добавить участника.');
    return res.data.data;
  },

  async search(party: number, query: string) {
    const res = await http.fetchGet<{ data: Character[] }>(
      `/constant-parties/${party}/shadow-members/candidates?${new URLSearchParams({ query })}`,
    );
    throwOnError(res, 'Не удалось найти персонажей.');
    return res.data.data;
  },

  async issue(party: number, shadow: number, characterId?: number, mergeMemberId?: number) {
    const res = await http.fetchPost<{ path: string | null; expires_at: string }>(
      `/constant-parties/${party}/shadow-members/${shadow}/link`,
      { character_id: characterId, merge_member_id: mergeMemberId },
    );
    throwOnError(res, 'Не удалось выдать ссылку.');
    return res.data;
  },

  async revoke(party: number, shadow: number) {
    const res = await http.fetchDelete(`/constant-parties/${party}/shadow-members/${shadow}/link`);
    throwOnError(res, 'Не удалось отозвать привязку.');
  },

  async preview(shadow: number, token: string) {
    const res = await http.fetchPost<PartyClaim>(`/party-claims/${shadow}/preview`, { token });
    throwOnError(res, 'Не удалось открыть карточку.');
    return res.data;
  },

  async confirm(shadow: number, token: string, version: string) {
    const res = await http.fetchPost<CompletedClaim>(`/party-claims/${shadow}/confirm`, { token, version });
    throwOnError(res, 'Не удалось подтвердить привязку.');
    return res.data;
  },
};
