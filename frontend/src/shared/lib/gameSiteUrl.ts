/** URL игрового сообщества из каталога на основном домене. */
export function getGameSiteUrl(slug: string, mainOrigin: string): string {
  const url = new URL(mainOrigin);
  const baseHost = import.meta.env.VITE_APP_HOST || url.hostname;
  url.hostname = `${slug}.${baseHost}`;
  return url.origin;
}
