import { Node, mergeAttributes } from '@tiptap/core';

export type VideoAlignment = 'left' | 'center' | 'right';

export type VideoProvider = 'youtube' | 'vk';

export interface VideoEmbedOptions {
  width: number;
  height: number;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    videoEmbed: {
      setVideoEmbed: (options: { src: string; align?: VideoAlignment; width?: number; height?: number }) => ReturnType;
    };
  }
}

const YOUTUBE_EMBED_BASE = 'https://www.youtube.com/embed/';

/**
 * Добавляет enablejsapi=1 к YouTube embed URL для работы YouTube iframe API.
 */
function ensureYouTubeApiParams(src: string): string {
  if (!src.includes('youtube.com/embed/') && !src.includes('youtube-nocookie.com/embed/')) return src;
  try {
    const u = new URL(src);
    if (!u.searchParams.has('enablejsapi')) u.searchParams.set('enablejsapi', '1');
    return u.toString();
  } catch {
    return src;
  }
}

/**
 * Добавляет js_api=1 к VK embed URL для работы VK videoplayer.js.
 */
function ensureVkApiParams(src: string): string {
  if (!src.includes('vk.com/video_ext')) return src;
  try {
    const u = new URL(src);
    if (!u.searchParams.has('js_api')) u.searchParams.set('js_api', '1');
    return u.toString();
  } catch {
    return src;
  }
}

/**
 * Добавляет параметры API к URL видео (YouTube: enablejsapi=1, VK: js_api=1).
 */
export function ensureVideoApiParams(src: string): string {
  return ensureVkApiParams(ensureYouTubeApiParams(src));
}

/**
 * Парсит URL YouTube и возвращает embed URL с enablejsapi=1 или null.
 */
export function parseYouTubeUrl(url: string): string | null {
  const trimmed = url.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m) return ensureYouTubeApiParams(`${YOUTUBE_EMBED_BASE}${m[1]}`);
  }
  return null;
}

/**
 * Парсит URL VK и возвращает embed URL с js_api=1 или null.
 * Поддерживает: vk.com/video123_456, vk.com/clip123_456, vk.com/video?z=video123_456,
 * vk.com/video_ext.php?oid=...&id=...
 */
export function parseVkUrl(url: string): string | null {
  const trimmed = url.trim();
  // Прямая ссылка на embed (video_ext.php)
  if (trimmed.includes('vk.com/video_ext.php')) {
    try {
      const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      const oid = u.searchParams.get('oid');
      const id = u.searchParams.get('id');
      if (oid && id) return ensureVkApiParams(`${u.origin}${u.pathname}?${u.searchParams.toString()}`);
    } catch {
      return null;
    }
  }
  const m = trimmed.match(/vk\.com\/(?:video|clip)(-?\d+)_(\d+)/) ?? trimmed.match(/video\?z=video(-?\d+)_(\d+)/);
  if (m) {
    const oid = m[1];
    const id = m[2];
    if (oid && id) return ensureVkApiParams(`https://vk.com/video_ext.php?oid=${oid}&id=${id}`);
  }
  return null;
}

export function parseVideoUrl(url: string): { src: string; provider: VideoProvider } | null {
  const yt = parseYouTubeUrl(url);
  if (yt) return { src: yt, provider: 'youtube' };
  const vk = parseVkUrl(url);
  if (vk) return { src: vk, provider: 'vk' };
  return null;
}

function embedSource(el: HTMLElement): string | null {
  const src = el.getAttribute('data-src') ?? el.getAttribute('src') ?? el.querySelector('iframe')?.getAttribute('src');
  return src ? ensureVideoApiParams(src) : null;
}

function embedDimension(el: HTMLElement, attribute: 'width' | 'height', fallback: number): number {
  const raw = el.getAttribute('data-' + attribute) ?? el.getAttribute(attribute);
  return raw && /^\d+$/.test(raw) && Number(raw) > 0 ? Number(raw) : fallback;
}

export const VideoEmbed = Node.create<VideoEmbedOptions>({
  name: 'videoEmbed',

  group: 'block',

  atom: true,

  addOptions() {
    return {
      width: 640,
      height: 360,
    };
  },

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: embedSource,
        renderHTML: (attrs) => (attrs.src ? { 'data-src': attrs.src } : {}),
      },
      align: {
        default: 'left',
        parseHTML: (el) => {
          const align = el.getAttribute('data-align');
          return align === 'right' || align === 'center' ? align : 'left';
        },
        renderHTML: (attrs) => ({ 'data-align': attrs.align }),
      },
      width: {
        default: this.options.width,
        parseHTML: (el) => embedDimension(el, 'width', this.options.width),
        renderHTML: (attrs) => ({ 'data-width': String(attrs.width ?? this.options.width) }),
      },
      height: {
        default: this.options.height,
        parseHTML: (el) => embedDimension(el, 'height', this.options.height),
        renderHTML: (attrs) => ({ 'data-height': String(attrs.height ?? this.options.height) }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-video-embed]',
        getAttrs: (el) => embedSource(el) ? null : false,
      },
      {
        tag: 'iframe[src*="youtube.com/embed"], iframe[src*="youtube-nocookie.com/embed"], iframe[src*="vk.com/video_ext"]',
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { src, width, height, align } = node.attrs;
    const marginLeft = align === 'left' ? '0' : 'auto';
    const marginRight = align === 'right' ? '0' : 'auto';
    if (!src) return ['div', { 'data-video-embed': '', class: 'video-embed-placeholder' }, 'Неверная ссылка'];

    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-video-embed': '',
        'data-src': src,
        'data-width': String(width ?? this.options.width),
        'data-height': String(height ?? this.options.height),
        class: 'video-embed-wrapper my-4 w-full max-w-full aspect-video relative overflow-hidden rounded-lg',
        style: `max-width: ${width ?? this.options.width}px; margin-left: ${marginLeft}; margin-right: ${marginRight};`,
      }),
      [
        'iframe',
        {
          src,
          width: '100%',
          height: '100%',
          frameborder: '0',
          allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
          allowfullscreen: 'true',
          title: 'Видео',
          class: 'absolute inset-0 w-full h-full rounded-lg',
        },
      ],
    ];
  },

  addCommands() {
    return {
      setVideoEmbed:
        (options) =>
        ({ commands }) => {
          const parsed = typeof options.src === 'string' ? parseVideoUrl(options.src) : null;
          if (!parsed) return false;
          const width = options.width ?? this.options.width;
          const height = options.height ?? this.options.height;
          return commands.insertContent({
            type: this.name,
            attrs: { src: parsed.src, width, height, align: options.align ?? 'left' },
          });
        },
    };
  },
});
