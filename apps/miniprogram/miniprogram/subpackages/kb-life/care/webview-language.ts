const LANG_PREFIX = /^\/(?:zh|en)(?:\/[a-z]{2})?(?=\/|$)/i;

function splitWebUrl(rawUrl: string): { origin: string; path: string } | null {
  const match = /^(https:\/\/[^/?#]+)(\/[^?#]*)?/i.exec(rawUrl.trim());
  if (!match) {
    return null;
  }
  return { origin: match[1], path: match[2] || '/' };
}

/** 去掉语言前缀后的页面身份。中英文是同一页，不应各算一次浏览。 */
export function webViewPageIdentity(rawUrl: string): string {
  const url = splitWebUrl(rawUrl);
  if (!url) {
    return rawUrl;
  }
  let path = url.path.replace(LANG_PREFIX, '') || '/';
  if (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  return `${url.origin}${path}`;
}

function languageKey(rawUrl: string): string {
  const url = splitWebUrl(rawUrl);
  if (!url) {
    return '';
  }
  const match = /^\/(zh|en)(?:\/([a-z]{2}))?(?=\/|$)/i.exec(url.path);
  if (!match) {
    return '';
  }
  return `${match[1].toLowerCase()}/${(match[2] || '').toLowerCase()}`;
}

export function isLanguageOnlyNavigation(previousUrl: string, nextUrl: string): boolean {
  if (!previousUrl || !nextUrl || previousUrl === nextUrl) {
    return false;
  }
  const previousLanguage = languageKey(previousUrl);
  const nextLanguage = languageKey(nextUrl);
  if (!previousLanguage || !nextLanguage || previousLanguage === nextLanguage) {
    return false;
  }
  return webViewPageIdentity(previousUrl) === webViewPageIdentity(nextUrl);
}

export function webViewUrlOnHost(rawUrl: string, host: string, fallback: string): string {
  const url = splitWebUrl(rawUrl);
  if (!url || url.origin !== `https://${host}`) {
    return fallback;
  }
  return rawUrl.trim();
}

/** 附加一次性时间戳参数，绕过微信 WebView 对无 Cache-Control HTML 的启发式强缓存 */
export function withWebViewCacheBust(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[?&]_t=/.test(trimmed)) {
    return trimmed;
  }
  const [withoutHash, hash] = trimmed.split('#');
  const sep = withoutHash.includes('?') ? '&' : '?';
  return `${withoutHash}${sep}_t=${Date.now()}${hash !== undefined ? `#${hash}` : ''}`;
}
