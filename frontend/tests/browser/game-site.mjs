import { after, before } from 'node:test';
import { chromium } from 'playwright';

let browser;
let server;
export let origin = process.env.BROWSER_TEST_ORIGIN;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
  if (!origin) {
    const { preview } = await import('vite');
    server = await preview({
      build: { outDir: 'dist/client' },
      preview: { host: '127.0.0.1', port: 0, open: false },
      logLevel: 'error',
    });
    origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  }
});

after(async () => {
  await browser?.close();
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
});

export const guide = {
  id: 7,
  guild_id: 8,
  title: 'Гайд (basic) / T3 в Throne and Liberty',
  preview: '<div data-video-embed=""><iframe src="https://vk.com/video_ext.php?oid=-10&amp;id=123&amp;js_api=1"></iframe></div><p>Описание гайда</p>',
  published_at_global: '2026-03-14T15:46:12Z',
  author_name: 'ILum',
  views_count: 2,
  comments_count: 17,
};

export async function sitePage(t, {
  width = 1280,
  member = false,
  posts = [guide],
  mode = 'game',
  hasTouch = false,
  isMobile = false,
} = {}) {
  const context = await browser.newContext({
    viewport: { width, height: 860 },
    hasTouch,
    isMobile,
    reducedMotion: 'reduce',
  });
  t.after(() => context.close());
  await context.addCookies([{ name: 'gg-cookie-choice-v1', value: 'necessary', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.route('https://vk.com/video_ext.php*', route => route.fulfill({
    contentType: 'text/html',
    body: '<video></video>',
  }));
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const data = {
      '/context': { data: { mode, game: mode === 'game' ? { id: 4, slug: 'tl', name: 'Throne and Liberty' } : null } },
      '/user': member ? { id: 9, name: 'Участник', email: 'member@example.test', theme_preference: 'dark', guild_ids: [8] } : null,
      '/user/guilds': { data: [{ id: 8, name: 'Гильдия теста', dkp_enabled: false, can_access_roles: false }] },
      '/games/4/journal-posts': { data: posts },
    };
    return route.fulfill({ json: data[path] ?? { data: [] } });
  });
  return page;
}

export async function journal(t, options) {
  const page = await sitePage(t, options);
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
  return page;
}
