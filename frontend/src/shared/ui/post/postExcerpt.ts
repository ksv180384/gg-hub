import type { Post } from '@/shared/api/postsApi';

export function postExcerpt(post: Pick<Post, 'preview' | 'body'>) {
  const preview = post.preview?.trim();
  if (preview) {
    return { content: preview, isHtml: preview.startsWith('<') };
  }

  const text = (post.body ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return {
    content: text.length > 240 ? text.slice(0, 240) + '…' : text,
    isHtml: false,
  };
}
