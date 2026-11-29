import { decodeHTML } from 'entities';
import type { GameCatalogItem } from '@/shared/api/gamesApi';
import type { Guild, GuildApplicationFormData } from '@/shared/api/guildsApi';
import type { Post } from '@/shared/api/postsApi';
import type { PageSeoOptions } from '@/shared/lib/usePageSeo';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { getGameSiteUrl } from '@/shared/lib/gameSiteUrl';

function plainText(html?: string | null): string {
  return decodeHTML((html ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function truncateSeoText(text: string, maxLen = 160): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function gameOrigin(origin: string, gameSlug?: string | null): string {
  const slug = gameSlug?.trim();
  if (!slug) return origin;

  try {
    const url = new URL(origin);
    const baseDomain = ['gg-hub.local', 'gg-hub.ru'].find(
      (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
    );
    if (!baseDomain) return origin;

    const port = url.port ? `:${url.port}` : '';
    return `${url.protocol}//${slug}.${baseDomain}${port}`;
  } catch {
    return origin;
  }
}

export function postHeading(post: Post): string {
  return post.title?.trim() || `Публикация №${post.id}`;
}

export function buildPostSeo(post: Post, origin: string, guild?: Guild | null): PageSeoOptions {
  const title = postHeading(post);
  const context = guild?.name || post.game_name;
  const titleContext = context && !title.toLowerCase().includes(context.toLowerCase()) ? context : null;
  const canonicalUrl = guild
    ? `${origin}/guilds/${guild.id}/posts/${post.id}`
    : `${gameOrigin(origin, post.game_slug)}/posts/${post.id}`;
  const excerpt = plainText(post.preview) || plainText(post.body);
  const description = truncateSeoText(
    [`«${title}».`, excerpt || (context ? `Публикация в журнале ${context}.` : 'Публикация в журнале GG Hub.')].join(' '),
    170,
  );
  return {
    title: [title, titleContext, 'gg-hub'].filter(Boolean).join(' — '),
    description,
    canonicalUrl,
    ogType: 'article',
    keywords: [title, context, post.author_name, 'журнал', 'gg-hub'].filter(Boolean).join(', '),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: title,
      description,
      mainEntityOfPage: canonicalUrl,
      datePublished: (guild ? post.published_at_guild : post.published_at_global) ?? post.created_at,
      dateModified: post.updated_at,
      author: post.author_name ? { '@type': 'Person', name: post.author_name } : undefined,
    },
  };
}

function buildGuildDescription(guild: Guild): string {
  const aboutText = plainText(guild.about_text) || plainText(guild.description);
  const gameName = guild.game?.name?.trim() ?? '';
  const serverName = guild.server?.name?.trim() ?? '';
  const tagText = (guild.tags ?? []).map((tag) => tag.name).filter(Boolean).slice(0, 8).join(', ');
  const parts = [
    `Гильдия «${guild.name}».`,
    aboutText,
    gameName ? `Игра: ${gameName}.` : '',
    serverName ? `Сервер: ${serverName}.` : '',
    tagText ? `Теги: ${tagText}.` : '',
  ].filter(Boolean);

  return truncateSeoText(parts.join(' '));
}

function buildGuildKeywords(guild: Guild): string {
  const gameName = guild.game?.name?.trim() ?? '';
  const serverName = guild.server?.name?.trim() ?? '';
  const parts = [
    guild.name,
    gameName ? `гильдия ${gameName}` : 'гильдия',
    serverName ? `сервер ${serverName}` : '',
    ...(guild.tags ?? []).map((tag) => tag.name),
    'каталог гильдий',
    'gg-hub',
  ]
    .map((value) => value.trim())
    .filter(Boolean);

  return [...new Set(parts)].slice(0, 18).join(', ');
}

export function buildGuildInfoSeo(guild: Guild, origin: string): PageSeoOptions {
  const gameName = guild.game?.name?.trim() ?? '';
  const serverName = guild.server?.name?.trim() ?? '';
  const titleBase = gameName ? `${guild.name} — гильдия ${gameName}` : `${guild.name} — гильдия`;
  const guildOrigin = gameOrigin(origin, guild.game?.slug);
  const canonicalUrl = `${guildOrigin}/guilds/${guild.id}/info`;

  return {
    title: `${titleBase} — gg-hub`,
    description: buildGuildDescription(guild),
    ogImageUrl: guild.logo_url ? new URL(storageImageUrl(guild.logo_url), guildOrigin).href : undefined,
    keywords: buildGuildKeywords(guild),
    canonicalUrl,
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: guild.name,
      url: canonicalUrl,
      description: buildGuildDescription(guild),
      member: guild.members_count != null ? { '@type': 'QuantitativeValue', value: guild.members_count } : undefined,
      areaServed: serverName || undefined,
      knowsAbout: gameName || undefined,
    },
  };
}

export function buildGuildApplicationSeo(
  formData: GuildApplicationFormData,
  origin: string,
): PageSeoOptions {
  const guildName = formData.name.trim();
  const gameName = formData.game?.name?.trim() ?? '';
  const serverName = formData.server?.name?.trim() ?? '';
  const titleGame = gameName ? ` — ${gameName}` : '';
  const guildOrigin = gameOrigin(origin, formData.game?.slug);
  const canonicalUrl = `${guildOrigin}/guilds/${formData.id}/application-form`;
  const description = [
    `Подать заявку в гильдию «${guildName}» на gg-hub.`,
    gameName ? `Игра: ${gameName}.` : '',
    serverName ? `Сервер: ${serverName}.` : '',
    formData.is_recruiting
      ? 'Заполните анкету и отправьте заявку руководству гильдии.'
      : 'Набор в гильдию сейчас закрыт.',
  ].filter(Boolean).join(' ');
  const keywords = [
    `заявка в гильдию ${guildName}`,
    gameName ? `заявка в гильдию ${gameName}` : '',
    serverName ? `гильдия ${serverName}` : '',
    'анкета в гильдию',
    'вступить в гильдию',
    'gg-hub',
  ]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(', ');

  return {
    title: `Заявка в гильдию ${guildName}${titleGame} — gg-hub`,
    ogImageUrl: formData.logo_card_url || formData.logo_url
      ? new URL(storageImageUrl(formData.logo_card_url || formData.logo_url), guildOrigin).href
      : undefined,
    description: truncateSeoText(description),
    keywords,
    canonicalUrl,
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: `Заявка в гильдию ${guildName}`,
      url: canonicalUrl,
      description: truncateSeoText(description),
      isPartOf: {
        '@type': 'WebSite',
        name: 'gg-hub',
        url: guildOrigin,
      },
    },
  };
}

export function buildGuildDirectorySeo(gameName: string | undefined, origin: string): PageSeoOptions {
  const title = gameName ? `Каталог гильдий — ${gameName} — gg-hub` : 'Каталог гильдий — gg-hub';
  const description = gameName
    ? `Каталог гильдий по игре ${gameName}: поиск по названию, локализации, серверу и тегам. Найдите гильдию или создайте свою на gg-hub.`
    : 'Каталог гильдий MMORPG: фильтры по игре, локализации, серверу и тегам. Найдите гильдию или создайте свою на gg-hub.';
  const keywords = gameName
    ? `гильдии ${gameName}, каталог гильдий ${gameName}, найти гильдию ${gameName}, ${gameName} кланы, gg-hub`
    : 'каталог гильдий, гильдии MMORPG, найти гильдию, поиск гильдии, клан MMORPG, gg-hub';

  return {
    title,
    description,
    keywords,
    canonicalUrl: `${origin}/guilds`,
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description,
      url: `${origin}/guilds`,
    },
  };
}

export function buildGameJournalSeo(gameName: string, origin: string): PageSeoOptions {
  return {
    title: `Журнал — ${gameName} — gg-hub`,
    description: `Новости, гайды и публикации сообщества ${gameName}. Читайте журнал игры и находите её гильдии на GG Hub.`,
    canonicalUrl: `${origin}/`,
    ogType: 'website',
  };
}

export function buildGamesCatalogSeo(games: GameCatalogItem[], origin: string): PageSeoOptions {
  const canonicalUrl = `${origin}/games`;
  const title = 'Каталог игр MMORPG — GG Hub';
  const description =
    'Список поддерживаемых игр на gg-hub: выберите игру и перейдите на её сайт с каталогом гильдий, журналом и инструментами сообщества.';

  return {
    title,
    description,
    keywords: ['MMORPG', ...games.map(game => game.name), 'gg-hub'].join(', '),
    canonicalUrl,
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description,
      url: canonicalUrl,
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: games.map((game, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: game.name,
          url: getGameSiteUrl(game.slug, origin),
        })),
      },
    },
  };
}
