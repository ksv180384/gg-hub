const storageKey = 'guild-shadow-claim-return';
const claimPath = /^\/claim-(?:party-)?character\/[1-9]\d*#[0-9a-f]{64}$/;
let inThisTab: string | null = null;

type SavedReturn = {
  path: string;
  expiresAt: number;
};

export function loginLocation(routeName: unknown, fullPath: string) {
  if (routeName === 'shadow-character-claim' || routeName === 'party-character-claim') return { name: 'login' };
  return { name: 'login', query: { redirect: fullPath } };
}

function store(value: string | null): void {
  inThisTab = value;
  try {
    if (value) window.localStorage.setItem(storageKey, value);
    else window.localStorage.removeItem(storageKey);
  } catch {
    // В приватном браузере возврат внутри вкладки сохраняется в памяти.
  }
}

export function rememberShadowClaim(path: string, expiresAt: string): void {
  if (typeof window === 'undefined' || !claimPath.test(path)) return;
  const value: SavedReturn = { path, expiresAt: Date.parse(expiresAt) };
  store(JSON.stringify(value));
}

export function pendingShadowClaim(): string | null {
  if (typeof window === 'undefined') return null;
  let value = inThisTab;
  try {
    value = window.localStorage.getItem(storageKey);
  } catch {
    // Используем значение, сохранённое в текущей вкладке.
  }
  if (!value) return null;
  try {
    const saved: SavedReturn = JSON.parse(value);
    if (claimPath.test(saved.path) && saved.expiresAt > Date.now()) return saved.path;
  } catch {
    // Старый формат или повреждённое значение.
  }
  store(null);
  return null;
}

export function forgetShadowClaim(path: string): void {
  if (pendingShadowClaim() === path) store(null);
}
