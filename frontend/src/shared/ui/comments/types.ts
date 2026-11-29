import type { PostComment } from '@/shared/api/commentsApi';

export interface CommentCharacter {
  id: number;
  name: string;
  avatar_url?: string | null;
}

export interface DiscussionData {
  comments: PostComment[];
  myCharacters: CommentCharacter[];
  defaultCharacterId?: number | null;
  authorError?: string;
}
