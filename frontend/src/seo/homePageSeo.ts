/**
 * Единый источник SEO-данных главной: Vue (usePageSeo) и сборка (inject в index.html).
 * Целевой запрос: «управление гильдией в MMORPG» (Google, Яндекс).
 */

/** Основная тема главной страницы для структурированных данных. */
export const HOME_PRIMARY_KEYWORD = 'управление гильдией в MMORPG';

export const HOME_PAGE_SEO_TITLE =
  'Управление гильдией в MMORPG — поиск гильдий, рейды и ДКП | GG Hub';

export const HOME_PAGE_SEO_DESCRIPTION =
  'Найдите гильдию по игре и серверу или создайте свою на GG Hub. Ведите персонажей, принимайте заявки, собирайте рейды и распределяйте добычу за ДКП.';

export const HOME_PAGE_LEAD =
  'Собирайте рейды, распределяйте добычу и ведите состав. Бесплатная платформа для лидеров, офицеров и игроков.';

export const HOME_ORGANIZATION_DESCRIPTION =
  'Бесплатная веб-платформа для ведения гильдии в MMORPG: инструменты для лидеров, офицеров и игроков.';

export const HOME_AUDIENCES = [
  {
    key: 'players',
    title: 'Для игроков',
    features: [
      {
        title: 'Поиск гильдии',
        text: 'Выбирайте по игре и серверу, знакомьтесь с составом и подавайте заявку.',
      },
      {
        title: 'Персонажи и КП',
        text: 'Ведите персонажей разных игр. Создайте конст-пати (постоянную группу), приглашайте игроков и ведите общее хранилище.',
      },
      {
        title: 'Жизнь гильдии',
        text: 'Записывайтесь в рейды, читайте журнал и участвуйте в голосованиях.',
      },
    ],
  },
  {
    key: 'guilds',
    title: 'Для гильдий',
    features: [
      {
        title: 'Набор и роли',
        text: 'Настройте анкету, обсуждайте кандидатов с офицерами и назначайте права.',
      },
      {
        title: 'Рейды и календарь',
        text: 'Собирайте состав по слотам, планируйте события и отмечайте посещения.',
      },
      {
        title: 'Добыча и ДКП',
        text: 'Учитывайте очки участников, выдавайте предметы и проводите аукционы.',
      },
    ],
  },
] as const;

export const HOME_START_HEADING = 'Как начать';

export const HOME_START_STEPS = [
  {
    title: 'Создать аккаунт',
    text: 'Одного аккаунта хватит для всех ваших игр и персонажей.',
    href: '/register',
  },
  {
    title: 'Выбрать игру',
    text: 'Добавьте персонажа в выбранной игре. Укажите его ник и сервер.',
    href: '/games',
  },
  {
    title: 'Открыть каталог гильдий',
    text: 'Подайте заявку в подходящую гильдию или создайте свою и пригласите друзей.',
    href: '/guilds',
  },
] as const;

export const HOME_SHADOW_TITLE = 'Теневые персонажи';
export const HOME_SHADOW_LEAD =
  'Теневой персонаж — участник гильдии без аккаунта на GG Hub. Лидер или офицер с правами на состав может добавить его по нику или импортировать состав из Excel.';
export const HOME_SHADOW_CLAIM =
  'Когда игрок зарегистрируется, он сможет привязать персонажа к аккаунту по ссылке от гильдии. Баланс ДКП и доступная история посещений и выдач сохранятся.';

export const HOME_FAQ_SECTION_HEADING = 'Частые вопросы';

/**
 * Частые вопросы — единый источник для FAQ-блока в UI и FAQPage JSON-LD.
 * Точная фраза «управление гильдией в MMORPG» — в первом вопросе.
 */
export interface HomeFaqItem {
  question: string;
  answer: string;
}

export const HOME_FAQ_ITEMS: HomeFaqItem[] = [
  {
    question: 'Что такое управление гильдией в MMORPG на gg-hub?',
    answer:
      'Это веб-платформа, где лидер и офицеры ведут состав, заявки, календарь, рейды и набор, конст-пати, аукцион, хранилище, ДКП, блог, опросы и журнал действий. Игроки находят гильдию в каталоге и подают заявку по анкете.',
  },
  {
    question: 'Нужно ли регистрироваться всем участникам гильдии?',
    answer: HOME_SHADOW_LEAD + ' ' + HOME_SHADOW_CLAIM,
  },
  {
    question: 'Как создать гильдию на gg-hub?',
    answer:
      'Зарегистрируйтесь, добавьте персонажа с игрой и сервером, затем создайте гильдию в личном кабинете: описание, роли, права и анкета заявки. После этого гильдия появится в каталоге, если включена публичная видимость.',
  },
  {
    question: 'Можно ли использовать gg-hub вместе с Discord?',
    answer:
      'Да. gg-hub не заменяет Discord: голос и основной чат остаются там. На сайте ведутся состав, заявки, календарь, рейды, конст-пати, аукцион, хранилище и ДКП. Для событий можно настроить напоминания в Discord.',
  },
  {
    question: 'Можно ли настроить анкету заявки?',
    answer:
      'Да. Лидер настраивает поля анкеты: текст, выбор, файлы — ник, класс, сервер, опыт, прайм-тайм и любые свои вопросы. Офицеры обсуждают заявку в комментариях, голосуют и принимают решение.',
  },
  {
    question: 'Есть ли роли и права для офицеров?',
    answer:
      'Да. В гильдии настраиваются роли и детальные права: кто принимает заявки, ведёт рейды, управляет хранилищем или ДКП. Офицер видит только те разделы, к которым у него есть доступ.',
  },
  {
    question: 'Как работает ДКП?',
    answer:
      'ДКП включается в настройках гильдии. Очки начисляются по событиям истории рейдов, списываются при выдаче из хранилища, корректируются вручную. Есть общий журнал движений и баланс на каждого участника.',
  },
  {
    question: 'Можно ли вести несколько персонажей?',
    answer:
      'Да. На одном аккаунте можно добавить несколько персонажей в разных играх и серверах и состоять в разных гильдиях.',
  },
  {
    question: 'Нужна ли регистрация для просмотра каталога гильдий?',
    answer:
      'Нет. Каталог гильдий и карточки открыты без входа. Для подачи заявки и работы в гильдии нужна регистрация и персонаж.',
  },
  {
    question: 'Для каких MMORPG подходит gg-hub?',
    answer:
      'Текущий список доступен в разделе «Игры». В каталоге гильдий можно выбрать игру и сервер.',
  },
  {
    question: 'Сколько стоит использование gg-hub?',
    answer:
      'Бесплатно. Регистрация и все инструменты для лидеров, офицеров и игроков доступны без платных тарифов.',
  },
  {
    question: 'Можно ли собирать заявки в рейд?',
    answer:
      'Да. Рейд-лид открывает набор в конкретный рейд, игроки подают заявки своими персонажами, после чего заявку можно принять в свободный слот или отклонить. Решение приходит игроку в уведомлении.',
  },
  {
    question: 'Как работает гильдейский аукцион?',
    answer:
      'Офицер создаёт лот из предмета в хранилище и задаёт срок торгов. Участники делают ставки выбранными персонажами, а после завершения результат и все операции сохраняются в истории.',
  },
  {
    question: 'Что такое конст-пати на gg-hub?',
    answer:
      'Это постоянная группа персонажей в рамках одной игры и сервера. У неё есть лидер, приглашения, состав и отдельное хранилище с выдачами и историей.',
  },
  {
    question: 'Можно ли посмотреть историю действий гильдии?',
    answer:
      'Да. В журнале гильдии фиксируются важные изменения состава, доступа, настроек, событий, публикаций, банка, аукциона и рулетки. Записи фильтруются по дате, категории, инициатору и тексту.',
  },
];

/** Публичный путь к герою (в проде файлы лежат в public/assets/images/). */
export const HOME_HERO_IMAGE_PATH = '/assets/images/1_2.webp';
export const HOME_HERO_MOBILE_IMAGE_PATH = '/assets/images/landing-hero-720.webp';

export const DEFAULT_PRODUCTION_ORIGIN = 'https://gg-hub.ru';

const DEFAULT_LOGO_PATH = '/favicon.svg';

export function normalizeSiteOrigin(raw: string | undefined, fallback: string): string {
  const base = fallback.replace(/\/$/, '');
  if (raw && /^https?:\/\//i.test(raw.trim())) {
    return raw.trim().replace(/\/$/, '');
  }
  return base;
}

export function resolveOgImageUrl(siteOrigin: string, envUrl?: string): string {
  const trimmed = envUrl?.trim();
  if (trimmed) {
    return trimmed;
  }
  return `${siteOrigin}${HOME_HERO_IMAGE_PATH}`;
}

export function resolveLogoUrl(siteOrigin: string, envUrl?: string): string {
  const trimmed = envUrl?.trim();
  if (trimmed) {
    return trimmed;
  }
  return `${siteOrigin}${DEFAULT_LOGO_PATH}`;
}

export interface HomeJsonLdOptions {
  ogImageUrl?: string;
  logoUrl?: string;
  sameAs?: string[];
  contactEmail?: string;
}

export function buildHomeCanonicalUrl(siteOrigin: string): string {
  return `${siteOrigin}/`;
}

export function buildHomeJsonLdGraph(
  siteOrigin: string,
  options: HomeJsonLdOptions = {},
): Record<string, unknown>[] {
  const canonicalUrl = buildHomeCanonicalUrl(siteOrigin);
  const heroImageUrl = `${siteOrigin}${HOME_HERO_IMAGE_PATH}`;
  const ogImageUrl = options.ogImageUrl ?? heroImageUrl;
  const logoUrl = resolveLogoUrl(siteOrigin, options.logoUrl);

  const organization: Record<string, unknown> = {
    '@type': 'Organization',
    '@id': `${siteOrigin}/#organization`,
    name: 'gg-hub',
    url: canonicalUrl,
    description: HOME_ORGANIZATION_DESCRIPTION,
    logo: {
      '@type': 'ImageObject',
      url: logoUrl,
    },
  };

  if (options.sameAs?.length) {
    organization.sameAs = options.sameAs;
  }
  if (options.contactEmail) {
    organization.contactPoint = {
      '@type': 'ContactPoint',
      email: options.contactEmail,
      contactType: 'customer support',
    };
  }

  const website: Record<string, unknown> = {
    '@type': 'WebSite',
    '@id': `${siteOrigin}/#website`,
    name: 'gg-hub',
    alternateName: ['gg-hub', 'gg-hub.ru'],
    url: canonicalUrl,
    description: HOME_PAGE_SEO_DESCRIPTION,
    inLanguage: 'ru-RU',
    publisher: { '@id': `${siteOrigin}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteOrigin}/guilds?name={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };

  const webPage: Record<string, unknown> = {
    '@type': 'WebPage',
    '@id': `${siteOrigin}/#webpage`,
    url: canonicalUrl,
    name: HOME_PAGE_SEO_TITLE,
    headline: HOME_PRIMARY_KEYWORD,
    description: HOME_PAGE_SEO_DESCRIPTION,
    inLanguage: 'ru-RU',
    isPartOf: { '@id': `${siteOrigin}/#website` },
    about: {
      '@type': 'Thing',
      name: HOME_PRIMARY_KEYWORD,
    },
    primaryImageOfPage: {
      '@type': 'ImageObject',
      url: ogImageUrl,
      caption: 'gg-hub — платформа для ведения гильдии в MMORPG',
    },
    breadcrumb: { '@id': `${siteOrigin}/#breadcrumb` },
    mainEntity: { '@id': `${siteOrigin}/#software-application` },
  };

  const softwareApplication: Record<string, unknown> = {
    '@type': 'SoftwareApplication',
    '@id': `${siteOrigin}/#software-application`,
    name: 'gg-hub',
    alternateName: 'gg-hub — менеджмент гильдии в MMORPG',
    description:
      'Бесплатная веб-платформа: ростер, заявки, рейды, конст-пати, аукцион, календарь, хранилище, ДКП и журнал действий для гильдий в MMORPG.',
    url: canonicalUrl,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'Guild Management',
    operatingSystem: 'Web',
    inLanguage: 'ru-RU',
    image: ogImageUrl,
    publisher: { '@id': `${siteOrigin}/#organization` },
    featureList: [
      'Ростер гильдии и права офицеров',
      'Теневые персонажи без аккаунта с последующей привязкой к игроку',
      'Заявки, приглашения и настраиваемые анкеты',
      'Календарь событий и история посещений с ДКП',
      'Рейды с составом, набором и синхронизацией',
      'Хранилище гильдии и журнал ДКП',
      'Гильдейский аукцион со ставками и историей',
      'Конст-пати со своим составом и хранилищем',
      'Рулетка и история действий гильдии',
      'Блог, опросы и уведомления',
      'Каталог гильдий и профиль игрока',
    ],
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'RUB',
      availability: 'https://schema.org/InStock',
    },
  };

  const service: Record<string, unknown> = {
    '@type': 'Service',
    '@id': `${siteOrigin}/#service-guild-management`,
    name: 'Ведение гильдии в MMORPG',
    serviceType: 'Менеджмент гильдии',
    description: HOME_PAGE_SEO_DESCRIPTION,
    provider: { '@id': `${siteOrigin}/#organization` },
    areaServed: {
      '@type': 'Country',
      name: 'Россия',
    },
    url: canonicalUrl,
    availableLanguage: 'ru-RU',
  };

  const breadcrumb: Record<string, unknown> = {
    '@type': 'BreadcrumbList',
    '@id': `${siteOrigin}/#breadcrumb`,
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'gg-hub',
        item: canonicalUrl,
      },
    ],
  };

  const faqPage: Record<string, unknown> = {
    '@type': 'FAQPage',
    '@id': `${siteOrigin}/#faq`,
    inLanguage: 'ru-RU',
    isPartOf: { '@id': `${siteOrigin}/#website` },
    mainEntity: HOME_FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  return [website, organization, webPage, softwareApplication, service, breadcrumb, faqPage];
}

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

/**
 * Фрагмент для вставки в <head> при сборке (первый HTML с полными meta + JSON-LD).
 */
export function buildHomePageStaticHeadHtml(siteOrigin: string, env: Record<string, string>): string {
  const canonicalUrl = buildHomeCanonicalUrl(siteOrigin);
  const ogImage = resolveOgImageUrl(siteOrigin, env.VITE_OG_IMAGE_URL);
  const logoUrl = resolveLogoUrl(siteOrigin, env.VITE_ORGANIZATION_LOGO_URL);
  const sameAsRaw = env.VITE_ORG_SAME_AS?.trim();
  const sameAs = sameAsRaw
    ? sameAsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const contactEmail = env.VITE_ORG_CONTACT_EMAIL?.trim();

  const graph = buildHomeJsonLdGraph(siteOrigin, {
    ogImageUrl: ogImage,
    logoUrl,
    sameAs: sameAs.length ? sameAs : undefined,
    contactEmail,
  });
  const jsonLd = { '@context': 'https://schema.org', '@graph': graph };

  const parts: string[] = [];
  parts.push(`<title>${escapeAttr(HOME_PAGE_SEO_TITLE)}</title>`);
  parts.push(`<meta name="description" content="${escapeAttr(HOME_PAGE_SEO_DESCRIPTION)}" />`);
  parts.push(
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />',
  );
  parts.push('<meta name="author" content="gg-hub" />');
  parts.push('<meta name="language" content="Russian" />');
  parts.push('<meta property="og:type" content="website" />');
  parts.push('<meta property="og:locale" content="ru_RU" />');
  parts.push(`<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`);
  parts.push(`<meta property="og:title" content="${escapeAttr(HOME_PAGE_SEO_TITLE)}" />`);
  parts.push(`<meta property="og:description" content="${escapeAttr(HOME_PAGE_SEO_DESCRIPTION)}" />`);
  parts.push('<meta property="og:site_name" content="gg-hub" />');
  parts.push(`<meta property="og:image" content="${escapeAttr(ogImage)}" />`);
  parts.push('<meta property="og:image:width" content="1200" />');
  parts.push('<meta property="og:image:height" content="630" />');
  parts.push(
    `<meta property="og:image:alt" content="${escapeAttr('gg-hub — платформа для ведения гильдии в MMORPG')}" />`,
  );
  parts.push('<meta name="twitter:card" content="summary_large_image" />');
  parts.push(`<meta name="twitter:title" content="${escapeAttr(HOME_PAGE_SEO_TITLE)}" />`);
  parts.push(`<meta name="twitter:description" content="${escapeAttr(HOME_PAGE_SEO_DESCRIPTION)}" />`);
  parts.push(`<meta name="twitter:image" content="${escapeAttr(ogImage)}" />`);
  parts.push('<meta name="geo.region" content="RU" />');
  parts.push('<meta name="geo.placename" content="Russia" />');
  parts.push(`<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`);
  parts.push(`<link rel="alternate" hreflang="ru" href="${escapeAttr(canonicalUrl)}" />`);
  parts.push(`<link rel="alternate" hreflang="x-default" href="${escapeAttr(canonicalUrl)}" />`);
  parts.push(
    `<link rel="preload" as="image" href="${escapeAttr(HOME_HERO_MOBILE_IMAGE_PATH)}" media="(max-width: 767px)" fetchpriority="high" />`,
  );
  parts.push(
    `<link rel="preload" as="image" href="${escapeAttr(HOME_HERO_IMAGE_PATH)}" media="(min-width: 768px)" fetchpriority="high" />`,
  );
  parts.push(`<script type="application/ld+json" id="gg-hub-ld-json">${JSON.stringify(jsonLd)}</script>`);

  return `\n    ${parts.join('\n    ')}\n    `;
}

export function buildHomeNoscriptHtml(): string {
  const audiencesHtml = HOME_AUDIENCES.map(({ title, features }) => {
    const items = features.map(
      (feature) => `<li><strong>${escapeAttr(feature.title)}</strong> — ${escapeAttr(feature.text)}</li>`,
    ).join('');
    return `<section><h2>${escapeAttr(title)}</h2><ul>${items}</ul></section>`;
  }).join('');
  const stepsHtml = HOME_START_STEPS.map(
    (step) => `<li><h3><a href="${escapeAttr(step.href)}">${escapeAttr(step.title)}</a></h3><p>${escapeAttr(step.text)}</p></li>`,
  ).join('');
  const faqHtml = HOME_FAQ_ITEMS.map(
    (item) =>
      `<section><h3>${escapeAttr(item.question)}</h3><p>${escapeAttr(item.answer)}</p></section>`,
  ).join('');

  return `
    <noscript>
      <div style="padding:1rem;max-width:42rem;margin:0 auto;font-family:system-ui,sans-serif">
        <h1>Управление гильдией в MMORPG</h1>
        <p>${escapeAttr(HOME_PAGE_LEAD)}</p>
        <p><a href="/register">Начать бесплатно</a> · <a href="/guilds">Найти гильдию</a></p>
        ${audiencesHtml}
        <h2>${escapeAttr(HOME_SHADOW_TITLE)}</h2>
        <p>${escapeAttr(HOME_SHADOW_LEAD)}</p>
        <p>${escapeAttr(HOME_SHADOW_CLAIM)}</p>
        <h2>${escapeAttr(HOME_START_HEADING)}</h2>
        <ol>${stepsHtml}</ol>
        <h2>${escapeAttr(HOME_FAQ_SECTION_HEADING)}</h2>
        ${faqHtml}
      </div>
    </noscript>`.trim();
}
