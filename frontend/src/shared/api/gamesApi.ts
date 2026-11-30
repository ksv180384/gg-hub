/**
 * API игр и локализаций.
 */

import { throwOnError } from '@/shared/api/errors';
import { http } from '@/shared/api/http';

export interface Server {
  id: number;
  name: string;
  slug: string;
  is_active: boolean;
  is_merging: boolean;
}

export type ServerMergeStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface ServerDetails {
  name: string;
  slug: string;
}

export type ServerMergePayload = { source_server_ids: number[] } & (
  | { new_server: ServerDetails; target_server_id?: never }
  | { target_server_id: number; new_server?: never }
);

export interface ServerMergeStageProgress {
  total: number;
  processed: number;
}

export interface ServerMerge {
  id: number;
  game_id: number;
  localization_id: number;
  target_server_id: number;
  source_server_ids: number[];
  status: ServerMergeStatus;
  current_stage: string | null;
  total_records: number;
  processed_records: number;
  progress_percent: number;
  progress: Record<string, ServerMergeStageProgress>;
  error_message: string | null;
  can_resume: boolean;
  started_at: string | null;
  finished_at: string | null;
  failed_at: string | null;
  created_at: string | null;
}

export interface GameClass {
  id: number;
  game_id: number;
  name: string;
  name_ru: string | null;
  slug: string;
  image: string | null;
  image_preview?: string | null;
  image_thumb?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type CharacterGameClass = Pick<GameClass, 'id' | 'name' | 'slug'> &
  Partial<Pick<GameClass, 'name_ru' | 'image' | 'image_thumb'>>;

/** GET /games/:id/game-classes — укороченный каталог для фильтров и селектов. */
export interface GameClassCatalogItem {
  id: number;
  name: string;
  name_ru: string | null;
  image_thumb: string | null;
}

export interface Localization {
  id: number;
  code: string;
  name: string;
  is_active: boolean;
  servers?: Server[];
}

export interface Game {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  image: string | null;
  image_preview?: string | null;
  image_thumb?: string | null;
  is_active: boolean;
  max_classes_per_character?: number;
  party_size?: number;
  localizations?: Localization[];
  game_classes?: GameClass[];
  created_at?: string;
  updated_at?: string;
}

/** Облегчённый ответ для витрин (без description и связей). */
export interface GameCatalogItem {
  id: number;
  name: string;
  slug: string;
  image_preview: string | null;
  is_active: boolean;
}

export interface CreateGamePayload {
  name: string;
  slug: string;
  description?: string;
  image?: File | null;
  party_size?: number;
}

export interface UpdateGamePayload {
  name: string;
  slug: string;
  description?: string;
  image?: File | null;
  remove_image?: boolean;
  max_classes_per_character?: number;
  party_size?: number;
}

export interface CreateGameClassPayload {
  name: string;
  name_ru?: string | null;
  slug?: string;
  image?: File | null;
}

export interface UpdateGameClassPayload {
  name: string;
  name_ru?: string | null;
  slug?: string;
  image?: File | null;
  remove_image?: boolean;
}

export interface CreateLocalizationPayload {
  code: string;
  name: string;
}

/** Ответ сервера: список игр (GET /games). */
export interface GamesListResponse {
  data: Game[];
}

export interface GamesCatalogResponse {
  data: GameCatalogItem[];
}

/** Ответ сервера: одна игра (GET/POST/PUT /games, /games/:id). */
export interface GameResponse {
  data: Game;
}

/** Ответ сервера: локализация (POST /games/:id/localizations). */
export interface LocalizationResponse {
  data: Localization;
}

/** Извлекает data из обёртки { data } или возвращает сам ответ. */
function unwrapData<T>(res: { data: unknown }, fallback: T): T {
  const raw = res.data as { data?: T } | T | null;
  if (raw && typeof raw === 'object' && 'data' in raw) return (raw as { data: T }).data ?? fallback;
  return (raw as T) ?? fallback;
}

export const gamesApi = {
  async getGames(): Promise<Game[]> {
    const res = await http.fetchGet<GamesListResponse | Game[]>('/games');
    throwOnError(res, 'Ошибка загрузки игр');
    const data = res.data;
    return Array.isArray((data as GamesListResponse)?.data)
      ? (data as GamesListResponse).data
      : (Array.isArray(data) ? data : []);
  },

  async getGamesCatalog(): Promise<GameCatalogItem[]> {
    const res = await http.fetchGet<GamesCatalogResponse | GameCatalogItem[]>('/games/catalog');
    throwOnError(res, 'Ошибка загрузки игр');
    const data = res.data;
    return Array.isArray((data as GamesCatalogResponse)?.data)
      ? (data as GamesCatalogResponse).data
      : (Array.isArray(data) ? data : []);
  },

  async getGame(id: number): Promise<Game> {
    const res = await http.fetchGet<GameResponse | Game>(`/games/${id}`);
    throwOnError(res, 'Ошибка загрузки игры');
    return unwrapData(res, {} as Game) as Game;
  },

  async createGame(payload: CreateGamePayload): Promise<Game> {
    const form = new FormData();
    form.append('name', payload.name);
    form.append('slug', payload.slug);
    if (payload.description != null) form.append('description', payload.description);
    if (payload.image) form.append('image', payload.image);
    if (payload.party_size !== undefined) {
      form.append('party_size', String(payload.party_size));
    }
    const res = await http.fetchPost<GameResponse | Game>('/games', form);
    throwOnError(res, 'Ошибка создания игры');
    return unwrapData(res, {} as Game) as Game;
  },

  async updateGame(id: number, payload: UpdateGamePayload): Promise<Game> {
    const form = new FormData();
    form.append('name', payload.name);
    form.append('slug', payload.slug);
    if (payload.description != null) form.append('description', payload.description);
    if (payload.remove_image) form.append('remove_image', '1');
    if (payload.image) form.append('image', payload.image);
    if (payload.max_classes_per_character !== undefined) {
      form.append('max_classes_per_character', String(payload.max_classes_per_character));
    }
    if (payload.party_size !== undefined) {
      form.append('party_size', String(payload.party_size));
    }
    const res = await http.fetchPost<GameResponse | Game>(`/games/${id}`, form);
    throwOnError(res, 'Ошибка обновления игры');
    return unwrapData(res, {} as Game) as Game;
  },

  async getGameClasses(gameId: number): Promise<GameClassCatalogItem[]> {
    const res = await http.fetchGet<{ data: GameClassCatalogItem[] }>(`/games/${gameId}/game-classes`);
    throwOnError(res, 'Ошибка загрузки классов');
    const raw = res.data as { data?: GameClassCatalogItem[] } | null;
    return raw?.data ?? [];
  },

  async createGameClass(gameId: number, payload: CreateGameClassPayload): Promise<GameClass> {
    const form = new FormData();
    form.append('name', payload.name);
    if (payload.name_ru != null && payload.name_ru.trim() !== '') form.append('name_ru', payload.name_ru.trim());
    if (payload.slug != null && payload.slug !== '') form.append('slug', payload.slug);
    if (payload.image) form.append('image', payload.image);
    const res = await http.fetchPost<{ data: GameClass } | GameClass>(
      `/games/${gameId}/game-classes`,
      form
    );
    throwOnError(res, 'Ошибка создания класса');
    return unwrapData(res, {} as GameClass) as GameClass;
  },

  async updateGameClass(id: number, payload: UpdateGameClassPayload): Promise<GameClass> {
    const form = new FormData();
    form.append('_method', 'PUT');
    form.append('name', payload.name);
    if (payload.name_ru != null && payload.name_ru.trim() !== '') form.append('name_ru', payload.name_ru.trim());
    else form.append('name_ru', '');
    if (payload.slug != null && payload.slug !== '') form.append('slug', payload.slug);
    if (payload.remove_image) form.append('remove_image', '1');
    if (payload.image) form.append('image', payload.image);
    const res = await http.fetchPost<{ data: GameClass } | GameClass>(
      `/game-classes/${id}`,
      form
    );
    throwOnError(res, 'Ошибка обновления класса');
    return unwrapData(res, {} as GameClass) as GameClass;
  },

  async deleteGameClass(id: number): Promise<void> {
    const res = await http.fetchDelete<{ message?: string }>(`/game-classes/${id}`);
    throwOnError(res, 'Ошибка удаления класса');
  },

  async createLocalization(gameId: number, payload: CreateLocalizationPayload): Promise<Localization> {
    const res = await http.fetchPost<LocalizationResponse | Localization>(
      `/games/${gameId}/localizations`,
      payload as unknown as Record<string, unknown>
    );
    throwOnError(res, 'Ошибка создания локализации');
    return unwrapData(res, {} as Localization) as Localization;
  },

  async deleteGame(gameId: number): Promise<void> {
    const res = await http.fetchDelete<{ message?: string }>(`/games/${gameId}`);
    throwOnError(res, 'Ошибка удаления');
  },

  // Сервера локализации
  async getServers(gameId: number, localizationId: number): Promise<Server[]> {
    const res = await http.fetchGet<{ data: Server[] }>(
      `/games/${gameId}/localizations/${localizationId}/servers`
    );
    throwOnError(res, 'Ошибка загрузки серверов');
    const raw = res.data as { data?: Server[] } | null;
    return raw?.data ?? [];
  },

  async createServer(
    gameId: number,
    localizationId: number,
    payload: { name: string; slug: string; is_active?: boolean }
  ): Promise<Server> {
    const res = await http.fetchPost<{ data: Server } | Server>(
      `/games/${gameId}/localizations/${localizationId}/servers`,
      payload as unknown as Record<string, unknown>
    );
    throwOnError(res, 'Ошибка добавления сервера');
    return unwrapData(res, {} as Server) as Server;
  },

  async updateServer(
    serverId: number,
    payload: { name?: string; slug?: string; is_active?: boolean }
  ): Promise<Server> {
    const res = await http.fetchPut<{ data: Server } | Server>(`/servers/${serverId}`, payload);
    throwOnError(res, 'Ошибка обновления сервера');
    return unwrapData(res, {} as Server) as Server;
  },

  async deleteServer(serverId: number): Promise<void> {
    const res = await http.fetchDelete<{ message?: string }>(`/servers/${serverId}`);
    throwOnError(res, 'Ошибка удаления сервера');
  },

  /** Запустить фоновое порционное объединение серверов. */
  async mergeServers(
    gameId: number,
    localizationId: number,
    payload: ServerMergePayload
  ): Promise<ServerMerge> {
    const res = await http.fetchPost<{ data: ServerMerge } | ServerMerge>(
      `/games/${gameId}/localizations/${localizationId}/servers/merge`,
      payload as unknown as Record<string, unknown>
    );
    throwOnError(res, 'Ошибка объединения');
    return unwrapData(res, {} as ServerMerge) as ServerMerge;
  },

  async getCurrentServerMerge(
    gameId: number,
    localizationId: number
  ): Promise<ServerMerge | null> {
    const res = await http.fetchGet<{ data: ServerMerge | null }>(
      `/games/${gameId}/localizations/${localizationId}/server-merges/current`
    );
    throwOnError(res, 'Ошибка загрузки статуса объединения');
    const raw = res.data as { data?: ServerMerge | null } | null;
    return raw?.data ?? null;
  },

  async getServerMerge(serverMergeId: number): Promise<ServerMerge> {
    const res = await http.fetchGet<{ data: ServerMerge } | ServerMerge>(
      `/server-merges/${serverMergeId}`
    );
    throwOnError(res, 'Ошибка загрузки статуса объединения');
    return unwrapData(res, {} as ServerMerge) as ServerMerge;
  },

  async resumeServerMerge(serverMergeId: number): Promise<ServerMerge> {
    const res = await http.fetchPost<{ data: ServerMerge } | ServerMerge>(
      `/server-merges/${serverMergeId}/resume`,
      {}
    );
    throwOnError(res, 'Ошибка продолжения объединения');
    return unwrapData(res, {} as ServerMerge) as ServerMerge;
  },
};
