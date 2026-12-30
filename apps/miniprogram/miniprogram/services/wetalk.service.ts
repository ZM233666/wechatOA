import { getApiBaseUrl, getApiEnvironment, getCurrentEnvVersion, isForbiddenProductionApiBaseUrl } from '../config/env';
import type { InsightReportView } from './services.service';
import { API_ENDPOINTS } from './endpoints';
import { buildAuthorizationHeader, clearAuthSession, getAccessToken } from './auth-session';
import { ensureMiniSession, loginMiniSession } from './identity-login.service';
import { isIdentityAuthError } from '../utils/identity-access';
import {
  TAB_CACHE_FRESH_MS,
  TAB_CACHE_KEYS,
  TAB_CACHE_MAX_AGE_MS,
  TAB_CACHE_STALE_MS,
} from '../constants/tab-cache';
import { readPersistedSnapshot, withPersistedStaleWhileRevalidate } from './persisted-swr';
import { get, invalidateRequestCache, withRequestCache } from './request';
import { RequestError } from '../types/api';
import { openRemotePdf } from '../utils/open-remote-pdf';
import { prefetchImageUrls } from '../utils/image-display-cache';

export type WetalkType = 'news' | 'emagazine';
export type WetalkContentKind = 'article' | 'pdf';
export interface WetalkItem {
  id: number; type: WetalkType; title: string; volumeNo: string;
  summary: string; author: string; coverUrl: string; pdfUrl: string;
  pdfFileName: string; publishTime: string; issueDate?: string; views: number;
}
export interface WetalkCover {
  id: string; type: WetalkType; title: string; volumeNo: string;
  date: string; image: string; kind: WetalkContentKind; kindLabel: string;
}
interface WetalkList { items: WetalkItem[]; total: number; page: number; limit: number }

function joinApiPath(path: string): string {
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalized}`;
}

function isWeakWetalkCover(url: string): boolean {
  const value = (url || '').trim().toLowerCase();
  if (!value) {
    return true;
  }
  return (
    value.includes('care.png') ||
    value.includes('placeholder') ||
    value.includes('news-001-cover') ||
    value.includes('wetalk-coverpage.')
  );
}

function withCoverIdentity(url: string, headers: Record<string, string>): string {
  if (!url) {
    return '';
  }
  const needsAuth = /\/wetalk\/(?:news|emagazines)\/\d+\/cover(?:\?|$|#)/.test(url);
  if (!needsAuth) {
    return url;
  }
  // Cover 在 Django 侧对已发布内容允许匿名；Mock 仍可用 loginCode。
  const code = headers['X-Login-Code'];
  if (!code || url.includes('loginCode=')) {
    return url;
  }
  return `${url}${url.includes('?') ? '&' : '?'}loginCode=${encodeURIComponent(code)}`;
}

function resolveWetalkCoverImage(item: WetalkItem, headers: Record<string, string>): string {
  let url = (item.coverUrl || '').trim();
  if (url && !/^https?:\/\//i.test(url)) {
    url = joinApiPath(url);
  }
  if (url && !isWeakWetalkCover(url)) {
    return withCoverIdentity(url, headers);
  }
  if (!item.pdfUrl.trim()) {
    return url;
  }
  const resource = item.type === 'news' ? 'news' : 'emagazines';
  return withCoverIdentity(joinApiPath(API_ENDPOINTS.kbLifeWetalkCover(resource, String(item.id))), headers);
}

function assertItem(value: WetalkItem, type: WetalkType): void {
  if (!value || !Number.isInteger(value.id) || value.id <= 0 || value.type !== type ||
    !['title', 'volumeNo', 'summary', 'author', 'coverUrl', 'pdfUrl', 'pdfFileName', 'publishTime']
      .every(key => typeof (value as unknown as Record<string, unknown>)[key] === 'string')) {
    throw new RequestError('WeTalk 响应格式错误');
  }
}

function magazineIssueDate(item: WetalkItem): string {
  const issueDate = typeof item.issueDate === 'string' ? item.issueDate.trim() : '';
  if (item.type === 'emagazine' && issueDate) {
    return issueDate;
  }
  return item.publishTime;
}

function toWetalkCover(item: WetalkItem, headers: Record<string, string>): WetalkCover {
  return {
    id: String(item.id),
    type: item.type,
    title: item.title,
    volumeNo: item.volumeNo,
    date: magazineIssueDate(item),
    image: resolveWetalkCoverImage(item, headers),
    kind: item.pdfUrl ? 'pdf' : 'article',
    kindLabel: item.pdfUrl ? 'PDF' : 'News',
  };
}

/** 列表和封面接口允许匿名访问；有登录凭证时带上，登录失败不阻断列表。 */
async function optionalIdentityHeaders(): Promise<Record<string, string>> {
  try {
    await ensureMiniSession();
  } catch {
    // 列表接口本身可匿名访问，登录失败时继续拉列表。
  }
  return buildAuthorizationHeader();
}

/** 阅读目录和页图必须带有效小程序登录凭证。 */
async function requiredIdentityHeaders(): Promise<Record<string, string>> {
  const ready = await ensureMiniSession();
  const headers = buildAuthorizationHeader();
  if (!ready || !headers.Authorization) {
    throw new RequestError('当前微信尚未完成身份绑定', 401, undefined, 'NEED_BIND');
  }
  return headers;
}

async function renewReaderSession(): Promise<Record<string, string>> {
  clearAuthSession();
  const session = await loginMiniSession();
  if (!session) {
    throw new RequestError('当前微信尚未完成身份绑定', 401, undefined, 'NEED_BIND');
  }
  return requiredIdentityHeaders();
}

async function withReaderSession<T>(
  loader: (headers: Record<string, string>) => Promise<T>,
): Promise<T> {
  try {
    return await loader(await requiredIdentityHeaders());
  } catch (error) {
    const needRelogin =
      isIdentityAuthError(error) ||
      (error instanceof RequestError && error.code === 'NEED_BIND');
    if (!needRelogin) {
      throw error;
    }
    return loader(await renewReaderSession());
  }
}

async function fetchCoverPage(
  type: WetalkType,
  page: number,
  headers: Record<string, string>,
): Promise<{ covers: WetalkCover[]; total: number; limit: number }> {
  const endpoint = type === 'news' ? API_ENDPOINTS.kbLifeWetalk : API_ENDPOINTS.kbLifeWetalkMagazines;
  const data = await get<WetalkList>(endpoint, { page, limit: 50 }, headers);
  if (!data || !Array.isArray(data.items) || !Number.isInteger(data.total) || data.total < 0 ||
    data.page !== page || !Number.isInteger(data.limit) || data.limit < 1 || data.limit > 100) {
    throw new RequestError('WeTalk 列表响应格式错误');
  }
  const covers = data.items.map((item) => {
    assertItem(item, type);
    return toWetalkCover(item, headers);
  });
  return { covers, total: data.total, limit: data.limit };
}

/** 列表接口可匿名访问，直接使用现有凭证，不等待重新登录。 */
async function listCovers(type: WetalkType): Promise<WetalkCover[]> {
  const headers = buildAuthorizationHeader();
  const first = await fetchCoverPage(type, 1, headers);
  const covers = first.covers.slice();
  if (covers.length >= first.total) {
    return covers;
  }
  if (covers.length === 0) throw new RequestError('WeTalk 分页数据不完整');
  const pageCount = Math.ceil(first.total / first.limit);
  const rest = await Promise.all(
    Array.from({ length: Math.max(pageCount - 1, 0) }, (_, index) => fetchCoverPage(type, index + 2, headers)),
  );
  rest.forEach((result) => covers.push(...result.covers));
  if (covers.length < first.total) throw new RequestError('WeTalk 分页数据不完整');
  return covers;
}
export function getWetalkIssues(): Promise<WetalkCover[]> { return listCovers('news'); }
export function getWetalkMagazines(): Promise<WetalkCover[]> { return listCovers('emagazine'); }

const ARCHIVE_STORAGE_KEY = 'wetalkArchive:v1';
const ARCHIVE_FRESH_MS = 60_000;
const ARCHIVE_SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
/** 带查询参数的封面地址可能过期，只短暂复用。 */
const ARCHIVE_SIGNED_MAX_AGE_MS = 2 * 60_000;
const ARCHIVE_PREFETCH_COVERS = 6;

type WetalkArchiveSnapshot = { origin: string; savedAt: number; items: WetalkCover[] };
let archiveSnapshot: WetalkArchiveSnapshot | null = null;
let archiveRequest: Promise<WetalkCover[]> | null = null;

function readArchiveSnapshot(): WetalkArchiveSnapshot | null {
  if (!archiveSnapshot) {
    try {
      const raw = wx.getStorageSync(ARCHIVE_STORAGE_KEY) as WetalkArchiveSnapshot | '';
      if (raw && typeof raw.savedAt === 'number' && Array.isArray(raw.items)) {
        archiveSnapshot = raw;
      }
    } catch {
      return null;
    }
  }
  const snapshot = archiveSnapshot;
  if (!snapshot || snapshot.origin !== getApiBaseUrl() || !snapshot.items.length) {
    return null;
  }
  const signed = snapshot.items.some((item) => (item.image || '').includes('?'));
  const maxAge = signed ? ARCHIVE_SIGNED_MAX_AGE_MS : ARCHIVE_SNAPSHOT_MAX_AGE_MS;
  return Date.now() - snapshot.savedAt <= maxAge ? snapshot : null;
}

/** 同步读取上次的 WeTalk 列表，用于进入页面时立即展示。 */
export function readWetalkArchiveSnapshot(): WetalkCover[] | null {
  return readArchiveSnapshot()?.items ?? null;
}

export function isWetalkArchiveFresh(): boolean {
  const snapshot = readArchiveSnapshot();
  return Boolean(snapshot && Date.now() - snapshot.savedAt < ARCHIVE_FRESH_MS);
}

/** 拉取新闻与杂志合集；并发调用共用同一次请求。 */
export function fetchWetalkArchive(): Promise<WetalkCover[]> {
  if (archiveRequest) {
    return archiveRequest;
  }
  const origin = getApiBaseUrl();
  const current = (async () => {
    try {
      const [news, magazines] = await Promise.all([getWetalkIssues(), getWetalkMagazines()]);
      const items = news.concat(magazines);
      archiveSnapshot = { origin, savedAt: Date.now(), items };
      try {
        wx.setStorageSync(ARCHIVE_STORAGE_KEY, archiveSnapshot);
      } catch {
        // 存储不可用时仅保留内存缓存
      }
      return items;
    } finally {
      archiveRequest = null;
    }
  })();
  archiveRequest = current;
  return current;
}

/** 在进入 WeTalk 前预取列表和首屏封面。 */
export function prefetchWetalkArchive(force = false): void {
  const cached = readWetalkArchiveSnapshot();
  const source = !force && cached && isWetalkArchiveFresh() ? Promise.resolve(cached) : fetchWetalkArchive();
  void source
    .then((items) => {
      const latest = items
        .slice()
        .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
        .slice(0, ARCHIVE_PREFETCH_COVERS);
      prefetchImageUrls(latest.map((item) => item.image));
    })
    .catch(() => undefined);
}
export function readPersistedWetalkFeatured(): WetalkCover | null {
  const value = readPersistedSnapshot<WetalkCover | null>(
    TAB_CACHE_KEYS.kbLifeWetalkFeatured,
    TAB_CACHE_MAX_AGE_MS,
  );
  return value ?? null;
}

export async function getWetalkFeatured(): Promise<WetalkCover | null> {
  return withPersistedStaleWhileRevalidate(
    TAB_CACHE_KEYS.kbLifeWetalkFeatured,
    TAB_CACHE_FRESH_MS,
    TAB_CACHE_STALE_MS,
    async () => {
      const headers = await optionalIdentityHeaders();
      const data = await get<WetalkList>(API_ENDPOINTS.kbLifeWetalk, { page: 1, limit: 1 }, headers);
      if (
        !data ||
        !Array.isArray(data.items) ||
        !Number.isInteger(data.total) ||
        data.total < 0 ||
        data.page !== 1 ||
        data.limit !== 1 ||
        data.items.length > 1
      ) {
        throw new RequestError('WeTalk 推荐响应格式错误');
      }
      const item = data.items[0];
      if (!item) {
        return null;
      }
      assertItem(item, 'news');
      return toWetalkCover(item, headers);
    },
  );
}

export async function getWetalkDetail(type: WetalkType, id: string): Promise<WetalkItem> {
  if (!/^[1-9]\d*$/.test(id)) throw new RequestError('无效的 WeTalk ID', 404);
  const endpoint = type === 'news' ? API_ENDPOINTS.kbLifeWetalkDetail(id)
    : API_ENDPOINTS.kbLifeWetalkMagazineDetail(id);
  const headers = await optionalIdentityHeaders();
  const item = await get<WetalkItem>(endpoint, undefined, headers);
  assertItem(item, type);
  if (String(item.id) !== id) throw new RequestError('WeTalk 详情 ID 不匹配');
  return { ...item, coverUrl: resolveWetalkCoverImage(item, headers) };
}
/** Every click refreshes the signed PDF URL from the matching detail endpoint. */
export async function openWetalkPdf(type: WetalkType, id: string): Promise<void> {
  const item = await getWetalkDetail(type, id);
  if (!item.pdfUrl.trim()) throw new RequestError('暂无 PDF 文件');
  await openRemotePdf(item.pdfUrl);
}


interface WetalkBookManifest {
  id: number; type: WetalkType; title: string; volumeNo: string; publishTime: string; coverUrl: string;
  version: string; pageCount: number; pages: Array<{ number: number; width: number; height: number }>;
}
/** 短缓存只覆盖快速关闭/重开；页图返回 410 时会立即失效并重新授权。 */
export async function getWetalkBook(type: WetalkType, id: string): Promise<InsightReportView> {
  if (!/^[1-9]\d*$/.test(id)) throw new RequestError('无效的 WeTalk ID', 404);
  const resource = type === 'news' ? 'news' : 'emagazines';
  return withReaderSession(async (headers) => {
  const identityScope = headers['X-Login-Code'] || getAccessToken() || 'anonymous';
  return withRequestCache(`wetalk-book:${type}:${id}:${identityScope}`, 30_000, async () => {
    const data = await get<WetalkBookManifest>(
      API_ENDPOINTS.kbLifeWetalkReader(resource, id),
      undefined,
      headers,
      90_000,
    );
    if (!data || String(data.id) !== id || data.type !== type || !/^[a-f0-9]{64}$/.test(data.version) ||
      !Array.isArray(data.pages) || !data.pages.length || data.pages.length > 120 || data.pages.length !== data.pageCount ||
      data.pages.some((page, index) => page.number !== index + 1 || !Number.isInteger(page.width) ||
        !Number.isInteger(page.height) || page.width <= 0 || page.height <= 0 || page.width * page.height > 12_000_000)) {
      throw new RequestError('WeTalk 阅读清单格式错误');
    }
    return { id: `${type}:${id}`, title: data.title, titleEn: data.title, caption: data.volumeNo || data.publishTime,
      kicker: 'WeTalk', english: data.publishTime, image: data.coverUrl, gating: false,
      pages: data.pages.map(page => ({ id: `${type}:${id}:${data.version}:${page.number}`, type: 'sheet',
        title: `第 ${page.number} 页`, thumbTone: 'sheet', protectedImage: true,
        coverImage: API_ENDPOINTS.kbLifeWetalkReaderPage(resource, id, data.version, page.number) })) };
  });
  });
}

// Short, bounded temporary-file reuse keeps the preloaded under-page ready during a flip.
// Keyed by BFF origin, content-version path AND current identity; no persistent storage.
const READER_IMAGE_CACHE_MAX = 12;
const READER_IMAGE_CACHE_TTL_MS = 3 * 60_000;
const READER_IMAGE_DOWNLOAD_TIMEOUT_MS = 45_000;
const READER_IMAGE_DOWNLOAD_ATTEMPTS = 4;
const READER_IMAGE_RETRY_DELAYS_MS = [350, 800, 1400];
const READER_IMAGE_RECOVERY_MS = 60_000;
const READER_IMAGE_RECOVERY_DELAY_MS = 1600;
const readerImages = new Map<string, { file: string; expires: number }>();
const readerImageRequests = new Map<string, Promise<string>>();
let readerManifestRefresh: Promise<void> | null = null;

function invalidateReaderImagesForPath(imagePath: string): void {
  const marker = imagePath.replace(/\/\d+$/, '/');
  readerImages.forEach((_, entry) => {
    if (entry.includes(marker)) {
      readerImages.delete(entry);
    }
  });
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function shouldRetryReaderPageDownload(statusCode?: number, message?: string): boolean {
  if (/timeout|timed out|超时/i.test(String(message || ''))) {
    return false;
  }
  return statusCode == null || statusCode === 404 || statusCode === 429 || statusCode === 502 || statusCode === 503;
}

function readerBookFromPagePath(imagePath: string): { type: WetalkType; id: string } | null {
  const matched = imagePath.match(/\/wetalk\/(news|emagazines)\/([1-9]\d*)\/reader\/pages\//);
  if (!matched) {
    return null;
  }
  return { type: matched[1] === 'news' ? 'news' : 'emagazine', id: matched[2] };
}

/** 页图 404 时目录可能只落在别的进程上。重新拉清单，让当前请求有机会补齐本地缓存。 */
function refreshReaderManifestAfterMissingPage(imagePath: string): Promise<void> {
  if (readerManifestRefresh) {
    return readerManifestRefresh;
  }
  const book = readerBookFromPagePath(imagePath);
  if (!book) {
    return Promise.resolve();
  }
  invalidateRequestCache('wetalk-book:');
  const refresh = getWetalkBook(book.type, book.id).then(
    () => {
      readerManifestRefresh = null;
    },
    (error) => {
      readerManifestRefresh = null;
      throw error;
    },
  );
  readerManifestRefresh = refresh;
  return refresh;
}

function formatReaderPageDownloadError(statusCode?: number, errMsg?: string): string {
  if (statusCode === 410) {
    return '阅读已过期，请关闭后重新打开';
  }
  if (statusCode === 413) {
    return 'PDF 文件过大，暂不支持在线预览';
  }
  if (statusCode === 429) {
    return '页面正在生成中，点击重试';
  }
  if (/timeout|timed out|超时/i.test(String(errMsg || ''))) {
    return '页面加载超时，点击重试';
  }
  return '页图暂不可用，点击重试';
}

/** 同步读取当前有效临时文件缓存，避免翻回已读页或预热页时闪现加载占位。 */
export function getCachedWetalkReaderImage(imagePath: string): string {
  if (!imagePath) {
    return '';
  }
  const env = getApiEnvironment();
  const headers = buildAuthorizationHeader();
  const key = JSON.stringify([
    env.apiBaseUrl,
    imagePath,
    headers['X-Login-Code'] || headers.Authorization || '',
  ]);
  const cached = readerImages.get(key);
  if (!cached) {
    return '';
  }
  if (cached.expires <= Date.now()) {
    readerImages.delete(key);
    return '';
  }
  return cached.file;
}

/** image tags cannot send headers: download only authenticated, same-BFF reader pages to a temporary file. */
export async function downloadWetalkReaderImage(imagePath: string): Promise<string> {
  if (!/^\/[^?#]*wetalk\/(news|emagazines)\/[1-9]\d*\/reader\/pages\/[a-f0-9]{64}\/[1-9]\d*$/.test(imagePath) || imagePath.includes('..')) {
    throw new RequestError('阅读页地址无效');
  }
  const env = getApiEnvironment();
  if (isForbiddenProductionApiBaseUrl(getCurrentEnvVersion(), env.apiBaseUrl)) throw new RequestError('尚未配置正式阅读服务地址');
  return withReaderSession((headers) => downloadWetalkReaderImageWithHeaders(imagePath, env.apiBaseUrl, headers));
}

function requestReaderPageFile(
  imagePath: string,
  apiBaseUrl: string,
  headers: Record<string, string>,
): Promise<string> {
  return new Promise((resolve, reject) => {
    wx.downloadFile({
      url: apiBaseUrl.replace(/\/+$/, '') + imagePath,
      header: headers,
      timeout: READER_IMAGE_DOWNLOAD_TIMEOUT_MS,
      success(result) {
        if (result.statusCode === 200 && result.tempFilePath) {
          resolve(result.tempFilePath);
          return;
        }
        reject(
          new RequestError(
            formatReaderPageDownloadError(result.statusCode),
            result.statusCode,
          ),
        );
      },
      fail(err) {
        reject(new RequestError(formatReaderPageDownloadError(undefined, err.errMsg)));
      },
    });
  });
}

async function downloadWetalkReaderImageWithHeaders(
  imagePath: string,
  apiBaseUrl: string,
  headers: Record<string, string>,
): Promise<string> {
  const key = JSON.stringify([
    apiBaseUrl,
    imagePath,
    headers['X-Login-Code'] || headers.Authorization || '',
  ]);
  readerImages.forEach((value, entry) => {
    if (value.expires <= Date.now()) readerImages.delete(entry);
  });
  const cached = readerImages.get(key);
  if (cached) return cached.file;
  const pending = readerImageRequests.get(key);
  if (pending) return pending;
  const download = (async () => {
    let lastError: RequestError | null = null;
    const started = Date.now();
    let attempt = 0;
    let missesSinceRefresh = 0;
    while (Date.now() - started < READER_IMAGE_RECOVERY_MS) {
      try {
        return await requestReaderPageFile(imagePath, apiBaseUrl, headers);
      } catch (error) {
        const requestError = error instanceof RequestError
          ? error
          : new RequestError('页图暂不可用，点击重试');
        lastError = requestError;
        if (requestError.statusCode === 410) {
          invalidateRequestCache('wetalk-book:');
          invalidateReaderImagesForPath(imagePath);
        }
        if (!shouldRetryReaderPageDownload(requestError.statusCode, requestError.message)) {
          throw requestError;
        }
        missesSinceRefresh += 1;
        if (requestError.statusCode === 404 && missesSinceRefresh >= READER_IMAGE_DOWNLOAD_ATTEMPTS) {
          missesSinceRefresh = 0;
          try {
            await refreshReaderManifestAfterMissingPage(imagePath);
          } catch {
            throw requestError;
          }
        }
        const delay = READER_IMAGE_RETRY_DELAYS_MS[attempt] || READER_IMAGE_RECOVERY_DELAY_MS;
        attempt += 1;
        if (Date.now() - started + delay >= READER_IMAGE_RECOVERY_MS) {
          break;
        }
        await waitMs(delay);
      }
    }
    throw lastError || new RequestError('页图暂不可用，点击重试');
  })();
  readerImageRequests.set(key, download);
  try {
    const file = await download;
    if (readerImages.size >= READER_IMAGE_CACHE_MAX) {
      const oldest = readerImages.keys().next().value;
      if (oldest !== undefined) readerImages.delete(oldest);
    }
    readerImages.set(key, { file, expires: Date.now() + READER_IMAGE_CACHE_TTL_MS });
    return file;
  } finally {
    if (readerImageRequests.get(key) === download) readerImageRequests.delete(key);
  }
}

/** 静默预拉取相邻页临时文件，配合后端邻居预热让翻页无等待。 */
export function prefetchWetalkReaderImages(imagePaths: string[]): void {
  [...new Set(imagePaths.filter(Boolean))].forEach((imagePath) => {
    void downloadWetalkReaderImage(imagePath).catch(() => {
      // 静默预取失败不影响当前页阅读，翻到目标页时会自动重试。
    });
  });
}
