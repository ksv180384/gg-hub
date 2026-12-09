import { http } from '@/shared/api/http';
import { throwOnError } from '@/shared/api/errors';

export interface ShadowClaimFields {
  name: string;
  game_class_ids: number[];
  use_profile_avatar: boolean;
}

interface ShadowClaimSummary {
  party?: { id: number; name: string } | null;
  parties?: { id: number; name: string }[];
  joined_at: string | null;
  visits: number;
  grants: number;
  raids: number;
  dkp: number | null;
}

export interface ShadowClaimPreview {
  name: string;
  guild: string;
  game: string;
  server: string;
  localization: string;
  personal: boolean;
  expires_at: string;
  version?: string;
  blocked?: string | null;
  existing_character?: { id: number; name: string; classes: string[]; dkp: number | null } | null;
  profile?: ShadowClaimFields;
  classes?: { id: number; name: string; name_ru: string | null }[];
  max_classes?: number;
  summary?: ShadowClaimSummary;
}

export const shadowClaimsApi = {
  async preview(id: number, token: string): Promise<ShadowClaimPreview> {
    const response = await http.fetchPost<ShadowClaimPreview>(`/shadow-claims/${id}/preview`, { token });
    throwOnError(response, 'Не удалось открыть ссылку');
    return response.data;
  },

  async save(id: number, token: string, version: string, fields: ShadowClaimFields): Promise<void> {
    const response = await http.fetchPut(`/shadow-claims/${id}/draft`, { ...fields, token, version });
    throwOnError(response, 'Не удалось сохранить черновик');
  },

  async confirm(id: number, token: string, version: string, fields: ShadowClaimFields, operationId: string) {
    const response = await http.fetchPost<{ guild_id: number; character_id: number }>(
      `/shadow-claims/${id}/confirm`,
      { ...fields, token, version, confirmed: true, operation_id: operationId },
    );
    throwOnError(response, 'Не удалось подтвердить персонажа');
    return response.data;
  },
};
