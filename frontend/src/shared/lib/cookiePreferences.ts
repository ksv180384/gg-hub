export type CookieChoice = 'necessary' | 'analytics';

const choiceCookie = 'gg-cookie-choice-v1';
const lifetimeDays = 180;
const productionDomain = 'gg-hub.ru';

function sharedDomain(): string | undefined {
  const host = window.location.hostname;
  return [productionDomain, 'gg-hub.local'].find(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
}

export function readCookieChoice(): CookieChoice | null {
  try {
    const value = document.cookie.split('; ')
      .find((cookie) => cookie.startsWith(`${choiceCookie}=`))
      ?.slice(choiceCookie.length + 1);
    return value === 'necessary' || value === 'analytics' ? value : null;
  } catch {
    return null;
  }
}

export function saveCookieChoice(choice: CookieChoice): boolean {
  const parts = [
    `${choiceCookie}=${choice}`,
    'Path=/',
    `Max-Age=${lifetimeDays * 86400}`,
    'SameSite=Lax',
  ];
  const domain = sharedDomain();
  if (domain) parts.push(`Domain=${domain}`);
  if (window.location.protocol === 'https:') parts.push('Secure');
  try {
    document.cookie = parts.join('; ');
    return readCookieChoice() === choice;
  } catch {
    return false;
  }
}

const counterId = 108400591;
type CounterCommand = (id: number, command: string, options: Record<string, unknown>) => void;
type QueuedCounter = CounterCommand & { a?: unknown[][]; l?: number };

declare global {
  interface Window {
    ym?: QueuedCounter;
    disableYaCounter108400591?: boolean;
  }
}

let counterScript: HTMLScriptElement | null = null;

function clearAnalyticsStorage() {
  try {
    const domain = sharedDomain();
    for (const cookie of document.cookie.split('; ')) {
      const name = cookie.split('=')[0];
      if (!name?.startsWith('_ym_')) continue;
      const expired = `${name}=; Path=/; Max-Age=0`;
      document.cookie = expired;
      document.cookie = `${expired}; Domain=${window.location.hostname}`;
      if (domain) document.cookie = `${expired}; Domain=${domain}`;
    }
    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (const key of Object.keys(storage)) {
        if (key.startsWith('_ym')) storage.removeItem(key);
      }
    }
  } catch {
    // Browser privacy settings can block access to storage.
  }
}

export function applyCookieChoice(choice: CookieChoice | null) {
  if (choice !== 'analytics') {
    window.disableYaCounter108400591 = true;
    clearAnalyticsStorage();
    if (counterScript) {
      counterScript.onload = null;
      counterScript.remove();
      counterScript = null;
      // End the running third-party script and its event listeners.
      if (readCookieChoice() !== 'analytics') window.location.reload();
    }
    return;
  }

  if (sharedDomain() !== productionDomain || counterScript) return;
  window.disableYaCounter108400591 = false;
  if (!window.ym) {
    const queue: QueuedCounter = (...args) => {
      queue.a?.push(args);
    };
    queue.a = [];
    queue.l = Date.now();
    window.ym = queue;
  }

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://mc.yandex.ru/metrika/tag.js?id=${counterId}`;
  script.referrerPolicy = 'no-referrer';
  script.onload = () => {
    if (readCookieChoice() !== 'analytics' || window.disableYaCounter108400591) return;
    window.ym?.(counterId, 'init', {
      ssr: true,
      url: window.location.origin + window.location.pathname,
      referrer: document.referrer ? new URL(document.referrer).origin : '',
      sendTitle: false,
      webvisor: false,
      clickmap: false,
      trackLinks: false,
      disableYtm: true,
    });
  };
  script.onerror = () => {
    script.remove();
    counterScript = null;
  };
  counterScript = script;
  document.head.appendChild(script);
}
