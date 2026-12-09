import { http } from '@/shared/api/http';
import { throwOnError } from '@/shared/api/errors';
import type { GuildRosterMember } from '@/shared/api/guildsApi';
import type { ImportRow } from '@/shared/lib/readGuildRosterWorkbook';

interface Candidate {
  member_id: number;
  character_id: number;
  name: string;
  is_shadow: boolean;
}

export interface PreviewRow {
  line: number;
  status: 'new' | 'id' | 'match' | 'ambiguous' | 'duplicate' | 'error';
  error: string | null;
  has_id: boolean;
  values: { name: string };
  candidates: Candidate[];
}

export interface ImportPreview {
  operation_id: string;
  revision: string;
  rows: PreviewRow[];
  can_edit_owned_tags: boolean;
}

export interface ImportChoice {
  line: number;
  action: 'create' | 'update' | 'skip';
  character_id?: number;
}

export interface ImportResult {
  created: number;
  updated: number;
  skipped: number;
}

export interface MergeConflict {
  label: string;
  shadow: string;
  target: string;
}

interface LinkInfo {
  expires_at: string | null;
  requested_character_name: string | null;
  conflicts_version: string;
  conflicts: Record<string, MergeConflict>;
}

export interface ClaimTarget {
  id: number;
  name: string;
}

interface ShadowFields {
  name: string;
  game_class_ids?: number[];
  guild_tag_ids?: number[];
  allow_duplicate?: boolean;
}

function shadowPath(guild: number, character?: number) {
  const base = '/guilds/' + guild + '/shadow-members';
  return character ? base + '/' + character : base;
}

export const shadowRosterApi = {
  async save(guild: number, data: ShadowFields, character?: number) {
    const response = await http.fetchFull<{ data: GuildRosterMember }>({
      method: character ? 'PATCH' : 'POST',
      url: shadowPath(guild, character),
      data,
    });
    throwOnError(response, 'Не удалось сохранить участника.');
    return response.data.data;
  },

  async archive(guild: number, character: number) {
    const response = await http.fetchDelete(shadowPath(guild, character));
    throwOnError(response, 'Не удалось архивировать карточку.');
  },

  async claimTargets(guild: number, character: number, query: string) {
    const response = await http.fetchGet<{ data: ClaimTarget[] }>(
      shadowPath(guild, character) + '/claim-link/candidates?' + new URLSearchParams({ query }),
    );
    throwOnError(response, 'Не удалось найти персонажей.');
    return response.data.data;
  },

  async link(guild: number, character: number, targetId?: number) {
    const query = targetId ? '?target_character_id=' + targetId : '';
    const response = await http.fetchGet<LinkInfo>(shadowPath(guild, character) + '/claim-link' + query);
    throwOnError(response, 'Не удалось загрузить сведения о ссылке.');
    return response.data;
  },

  async issue(guild: number, character: number, revision: string, resolutions: Record<string, string>, targetId?: number) {
    const response = await http.fetchPost<{ path: string | null; expires_at: string }>(
      shadowPath(guild, character) + '/claim-link',
      { conflicts_version: revision, resolutions, target_character_id: targetId },
    );
    throwOnError(response, 'Не удалось получить ссылку.');
    return response.data;
  },

  async revoke(guild: number, character: number) {
    const response = await http.fetchDelete(shadowPath(guild, character) + '/claim-link');
    throwOnError(response, 'Не удалось отозвать ссылку.');
  },

  async preview(guild: number, rows: ImportRow[]) {
    const response = await http.fetchPost<ImportPreview>('/guilds/' + guild + '/roster-import/preview', { rows });
    throwOnError(response, 'Не удалось проверить состав.');
    return response.data;
  },

  async apply(guild: number, rows: ImportRow[], revision: string, operation: string, choices: ImportChoice[]) {
    const response = await http.fetchPost<ImportResult>('/guilds/' + guild + '/roster-import/apply', {
      rows,
      revision,
      operation_id: operation,
      choices,
    });
    throwOnError(response, 'Не удалось применить импорт.');
    return response.data;
  },
};
