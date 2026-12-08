/**
 * API комментариев к постам гильдии.
 */

import { throwOnError } from '@/shared/api/errors';
import { http } from '@/shared/api/http';

export interface PostComment {
  id: number;
  post_id: number;
  user_id?: number;
  parent_id: number | null;
  replied_to_comment_id?: number | null;
  /** Текст комментария; null если комментарий скрыт модерацией */
  body: string | null;
  /** Комментарий скрыт модерацией — на фронте показывать «скрыто» */
  is_hidden?: boolean;
  /** Удалён, но сохранён в дереве из‑за ответов (комментарии к заявке в гильдию). */
  is_deleted?: boolean;
  author_name: string;
  author_avatar_url: string | null;
  replied_to_author_name: string | null;
  created_at: string;
  depth: number;
  children: PostComment[];
}

export type AdminCommentStatus = 'visible' | 'hidden' | 'deleted';

export interface AdminCommentFilters {
  page?: number;
  per_page?: number;
  status?: AdminCommentStatus;
  search?: string;
}

export interface AdminCommentPage<T extends ModeratedComment> {
  data: T[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
  };
}

async function loadAdminComments<T extends ModeratedComment>(
  path: string,
  params: AdminCommentFilters & { post_id?: number; application_id?: number } = {},
): Promise<AdminCommentPage<T>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== '') query.set(key, String(value));
  }
  const url = query.size ? `${path}?${query}` : path;
  const res = await http.fetchGet<AdminCommentPage<T>>(url);
  throwOnError(res, 'Ошибка загрузки комментариев');
  return {
    data: Array.isArray(res.data?.data) ? res.data.data : [],
    meta: res.data?.meta ?? { current_page: 1, last_page: 1, per_page: 20, total: 0 },
  };
}

export const commentsApi = {
  /**
   * Список комментариев к посту гильдии.
   */
  async getGuildPostComments(guildId: number, postId: number): Promise<PostComment[]> {
    const res = await http.fetchGet<{ data: PostComment[] } | PostComment[]>(
      `/guilds/${guildId}/posts/${postId}/comments`
    );
    throwOnError(res, 'Ошибка загрузки комментариев');
    const data = res.data;
    if (data && typeof data === 'object' && 'data' in data && Array.isArray((data as { data: PostComment[] }).data)) {
      return (data as { data: PostComment[] }).data;
    }
    return Array.isArray(data) ? data : [];
  },

  /**
   * Создание комментария к посту гильдии.
   */
  async createGuildPostComment(
    guildId: number,
    postId: number,
    payload: { body: string; character_id: number; parent_id?: number | null }
  ): Promise<PostComment> {
    const res = await http.fetchPost<{ data: PostComment } | PostComment>(
      `/guilds/${guildId}/posts/${postId}/comments`,
      payload as Record<string, unknown>
    );
    throwOnError(res, 'Ошибка отправки комментария');
    const data = res.data;
    if (data && typeof data === 'object' && 'data' in data) {
      return (data as { data: PostComment }).data;
    }
    return data as PostComment;
  },

  /**
   * Редактирование своего комментария.
   */
  async updateGuildPostComment(
    guildId: number,
    postId: number,
    commentId: number,
    payload: { body: string }
  ): Promise<PostComment> {
    const res = await http.fetchPut<{ data: PostComment } | PostComment>(
      `/guilds/${guildId}/posts/${postId}/comments/${commentId}`,
      payload as Record<string, unknown>
    );
    throwOnError(res, 'Ошибка сохранения комментария');
    const data = res.data;
    if (data && typeof data === 'object' && 'data' in data) {
      return (data as { data: PostComment }).data;
    }
    return data as PostComment;
  },

  /**
   * Удаление своего комментария.
   */
  async deleteGuildPostComment(guildId: number, postId: number, commentId: number): Promise<void> {
    const res = await http.fetchDelete<{ message?: string }>(
      `/guilds/${guildId}/posts/${postId}/comments/${commentId}`
    );
    throwOnError(res, 'Ошибка удаления комментария');
  },

  // --- Комментарии к общим постам ---

  async getGlobalPostComments(postId: number): Promise<PostComment[]> {
    const res = await http.fetchGet<{ data: PostComment[] } | PostComment[]>(
      `/posts/${postId}/comments`
    );
    throwOnError(res, 'Ошибка загрузки комментариев');
    const data = res.data;
    if (data && typeof data === 'object' && 'data' in data && Array.isArray((data as { data: PostComment[] }).data)) {
      return (data as { data: PostComment[] }).data;
    }
    return Array.isArray(data) ? data : [];
  },

  async createGlobalPostComment(
    postId: number,
    payload: { body: string; character_id: number; parent_id?: number | null }
  ): Promise<PostComment> {
    const res = await http.fetchPost<{ data: PostComment } | PostComment>(
      `/posts/${postId}/comments`,
      payload as Record<string, unknown>
    );
    throwOnError(res, 'Ошибка отправки комментария');
    const data = res.data;
    if (data && typeof data === 'object' && 'data' in data) {
      return (data as { data: PostComment }).data;
    }
    return data as PostComment;
  },

  async updateGlobalPostComment(
    postId: number,
    commentId: number,
    payload: { body: string }
  ): Promise<PostComment> {
    const res = await http.fetchPut<{ data: PostComment } | PostComment>(
      `/posts/${postId}/comments/${commentId}`,
      payload as Record<string, unknown>
    );
    throwOnError(res, 'Ошибка сохранения комментария');
    const data = res.data;
    if (data && typeof data === 'object' && 'data' in data) {
      return (data as { data: PostComment }).data;
    }
    return data as PostComment;
  },

  async deleteGlobalPostComment(postId: number, commentId: number): Promise<void> {
    const res = await http.fetchDelete<{ message?: string }>(
      `/posts/${postId}/comments/${commentId}`
    );
    throwOnError(res, 'Ошибка удаления комментария');
  },

  // --- Модерация в админке ---

  /**
   * Список комментариев для модерации (админка).
   * Бэкенд возвращает { data: [...], meta: {...} } — разбираем из res.data.
   * @param params.post_id — фильтр: только комментарии выбранного поста.
   */
  getAdminComments(params?: AdminCommentFilters & { post_id?: number }) {
    return loadAdminComments<AdminPostCommentItem>('/admin/comments', params);
  },

  async hideAdminComment(commentId: number, reason: string): Promise<AdminPostCommentItem> {
    const res = await http.fetchPost<{ data: AdminPostCommentItem } | AdminPostCommentItem>(
      `/admin/comments/${commentId}/hide`,
      { reason }
    );
    throwOnError(res, 'Ошибка скрытия комментария');
    const body = res.data;
    if (body && typeof body === 'object' && 'data' in body) return (body as { data: AdminPostCommentItem }).data;
    return body as AdminPostCommentItem;
  },

  async unhideAdminComment(commentId: number): Promise<AdminPostCommentItem> {
    const res = await http.fetchPost<{ data: AdminPostCommentItem } | AdminPostCommentItem>(
      `/admin/comments/${commentId}/unhide`,
      {}
    );
    throwOnError(res, 'Ошибка отображения комментария');
    const body = res.data;
    if (body && typeof body === 'object' && 'data' in body) return (body as { data: AdminPostCommentItem }).data;
    return body as AdminPostCommentItem;
  },

  async deleteAdminComment(commentId: number, reason: string): Promise<void> {
    const res = await http.fetchDeleteWithBody<{ message?: string }>(`/admin/comments/${commentId}`, { reason });
    throwOnError(res, 'Ошибка удаления комментария');
  },
};

/** Элемент списка комментариев в админке (модерация). */
export interface ModeratedComment {
  id: number;
  user_id: number | null;
  body: string | null;
  is_hidden: boolean;
  hidden_reason?: string | null;
  delete_reason?: string | null;
  is_deleted?: boolean;
  deleted_at?: string | null;
  author_name: string;
  author_avatar_url: string | null;
  created_at: string;
  guild_id: number | null;
  guild_name: string | null;
}

export interface AdminPostCommentItem extends ModeratedComment {
  post_id: number;
  post_title: string | null;
}

export interface AdminApplicationCommentItem extends ModeratedComment {
  application_id: number;
  application_status: string | null;
}

export const applicationCommentsAdminApi = {
  getAdminApplicationComments(params?: AdminCommentFilters & { application_id?: number }) {
    return loadAdminComments<AdminApplicationCommentItem>('/admin/application-comments', params);
  },

  async hideAdminApplicationComment(commentId: number, reason: string): Promise<AdminApplicationCommentItem> {
    const res = await http.fetchPost<{ data: AdminApplicationCommentItem } | AdminApplicationCommentItem>(
      `/admin/application-comments/${commentId}/hide`,
      { reason }
    );
    throwOnError(res, 'Ошибка скрытия комментария');
    const body = res.data;
    if (body && typeof body === 'object' && 'data' in body) return (body as { data: AdminApplicationCommentItem }).data;
    return body as AdminApplicationCommentItem;
  },

  async unhideAdminApplicationComment(commentId: number): Promise<AdminApplicationCommentItem> {
    const res = await http.fetchPost<{ data: AdminApplicationCommentItem } | AdminApplicationCommentItem>(
      `/admin/application-comments/${commentId}/unhide`,
      {}
    );
    throwOnError(res, 'Ошибка отображения комментария');
    const body = res.data;
    if (body && typeof body === 'object' && 'data' in body) return (body as { data: AdminApplicationCommentItem }).data;
    return body as AdminApplicationCommentItem;
  },

  async deleteAdminApplicationComment(commentId: number, reason: string): Promise<void> {
    const res = await http.fetchDeleteWithBody<{ message?: string }>(`/admin/application-comments/${commentId}`, { reason });
    throwOnError(res, 'Ошибка удаления комментария');
  },
};
