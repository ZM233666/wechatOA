import { getWetalkBook } from './wetalk.service';
import type { ArticleContentBlock, ImageResource } from '../types/content';
import {
  TAB_CACHE_FRESH_MS,
  TAB_CACHE_KEYS,
  TAB_CACHE_MAX_AGE_MS,
  TAB_CACHE_STALE_MS,
} from '../constants/tab-cache';
import { OPEN_POSITIONS_DISPLAY_TITLE } from '../constants/kb-life';
import { getStoredCampusLocation } from '../utils/campus-location';
import { toAssetUrl } from '../utils/format';
import { API_ENDPOINTS } from './endpoints';
import { isIdentityAuthError } from '../utils/identity-access';
import { clearAuthSession, getAccessToken } from './auth-session';
import { getLoginCodeQueryParams } from './identity-binding.service';
import { ensureMiniSession, loginMiniSession } from './identity-login.service';
import { readPersistedSnapshot, withPersistedStaleWhileRevalidate } from './persisted-swr';
import { prefetchImageUrls } from '../utils/image-display-cache';
import { get, post, withRequestCache } from './request';
import { RequestError } from '../types/api';

async function withIdentityQuery<T extends Record<string, unknown>>(
  params: T,
): Promise<T & { loginCode?: string }> {
  return { ...params, ...(await getLoginCodeQueryParams()) };
}

/**
 * 指导文件接口只认 Mini JWT。请求层只会用 refresh token 续期，refresh 也失效时
 * 需要重新 wx.login 换取会话，否则已绑定员工也会收到 401。
 */
async function withEmployeeSession<T>(loader: () => Promise<T>): Promise<T> {
  try {
    await ensureMiniSession();
  } catch {
    // 登录失败时仍发起请求，由接口返回真实错误
  }
  try {
    return await loader();
  } catch (error) {
    if (!isIdentityAuthError(error)) {
      throw error;
    }
    clearAuthSession();
    const session = await loginMiniSession();
    if (!session) {
      throw new RequestError('当前微信尚未完成身份绑定', 401, undefined, 'NEED_BIND');
    }
    return loader();
  }
}

let guestProbe: { token: string; expiresAt: number } | null = null;
let guestProbeTask: Promise<string> | null = null;

/** 未绑定用户没有 Mini JWT。园区内容接口拒绝匿名请求，改用独立访客凭证判断有没有内容，不写入登录态。 */
async function getGuestProbeToken(): Promise<string> {
  const now = Date.now();
  if (guestProbe && guestProbe.expiresAt > now + 5_000) {
    return guestProbe.token;
  }
  if (!guestProbeTask) {
    guestProbeTask = post<{ access?: string; expiresIn?: number }>(
      API_ENDPOINTS.authGuest,
      {},
      undefined,
      { auth: false },
    ).then(
      (session) => {
        guestProbeTask = null;
        const token = String(session.access || '').trim();
        if (!token) {
          throw new RequestError('访客会话无效');
        }
        const ttl = Math.max(30, Number(session.expiresIn) || 300) * 1000;
        guestProbe = { token, expiresAt: Date.now() + ttl };
        return token;
      },
      (error: unknown) => {
        guestProbeTask = null;
        throw error;
      },
    );
  }
  return guestProbeTask;
}

async function campusGet<T>(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  timeout?: number,
): Promise<T> {
  const query = await withIdentityQuery(params);
  const stored = getAccessToken();
  if (!stored) {
    return get<T>(
      endpoint,
      query,
      { Authorization: `Bearer ${await getGuestProbeToken()}` },
      timeout,
    );
  }
  try {
    return await get<T>(endpoint, query, undefined, timeout);
  } catch (error) {
    if (!isIdentityAuthError(error)) {
      throw error;
    }
    return get<T>(
      endpoint,
      query,
      { Authorization: `Bearer ${await getGuestProbeToken()}` },
      timeout,
    );
  }
}
import type { InsightReportView } from './services.service';

export interface LifeBanner {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  careId?: string;
  targetUrl?: string;
}

export interface CampusService {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  path?: string;
}

export interface CanteenMenuItem {
  id: string;
  title: string;
  description: string;
  image: string;
}

export interface CanteenSection {
  id: string;
  title: string;
  text: string;
  images: string[];
}

export interface ShuttleMapRouteLine {
  id: string;
  name: string;
  color: string;
  points: Array<{ latitude: number; longitude: number }>;
  markers: Array<{
    id: number;
    latitude: number;
    longitude: number;
    title: string;
    sequence: number;
    timesText: string;
  }>;
}

export interface ShuttleMapPayload {
  title: string;
  center: { latitude: number; longitude: number };
  routes: ShuttleMapRouteLine[];
}

export interface ShuttleStop {
  time?: string;
  name: string;
  note?: string;
}

export interface ShuttleRoute {
  id: string;
  name: string;
  stops: ShuttleStop[];
  /** 搜索用拼接文案 */
  stationsText: string;
  /** 展示用：每站一行，「时间;地点」 */
  stopLines: string[];
}

interface KbLifeEntriesDto {
  banners: Array<{
    id: string;
    title: string;
    subtitle: string;
    image: ImageResource;
    careId?: string;
    targetUrl?: string;
  }>;
  locations: string[];
  campusServices: Array<{ id: string; title: string; subtitle: string; icon: ImageResource; path?: string }>;
  employeeServices: Array<{ id: string; title: string; subtitle: string; icon: ImageResource; path?: string }>;
}

interface CanteenDto {
  intro: string;
  live?: boolean;
  title?: string;
  menuDate?: string;
  coverImage?: ImageResource;
  menuItems: Array<{ id: string; title: string; description: string; image: ImageResource }>;
  sections?: Array<{
    id: string;
    title: string;
    text: string;
    images: ImageResource[];
  }>;
}

interface ShuttleDto {
  notice: string;
  routes: Array<{
    id: string;
    name: string;
    stops: ShuttleStop[];
    stationsText?: string;
  }>;
  map?: {
    title: string;
    center: { latitude: number; longitude: number };
    routes: Array<{
      id: string;
      name: string;
      color: string;
      points: Array<{ latitude: number; longitude: number }>;
      markers: Array<{
        id: number;
        latitude: number;
        longitude: number;
        title: string;
        sequence: number;
        timesText: string;
      }>;
    }>;
  };
}

/** 班车站点展示：时间与地点用空格分隔；无时间则只显示地点 */
export function formatShuttleStopLine(stop: ShuttleStop): string {
  const place = stop.note ? `${stop.name}（${stop.note}）` : stop.name;
  if (stop.time) {
    return `${stop.time} ${place}`;
  }
  return place;
}

function mapShuttleRoute(item: ShuttleDto['routes'][number]): ShuttleRoute {
  const stopLines = item.stops.map(formatShuttleStopLine);
  return {
    id: item.id,
    name: item.name,
    stops: item.stops,
    stopLines,
    stationsText: stopLines.join('\n'),
  };
}

const KB_LIFE_MAIN_PACKAGE_ICONS = new Set([
  'map.png',
  'bus.png',
  'cafeteria.png',
  'calendar.png',
  'positions.png',
  'handbook.png',
  'care.png',
  'events.png',
]);

/**
 * 入口页在主包，接口给出的图标在 kb-life 分包。
 * 真机不允许主包页面加载分包图片，开发者工具却能显示，所以改走主包副本。
 */
function localizeKbLifeIcon(url: string): string {
  const fileName = url.split('?')[0]?.split('/').pop() ?? '';
  if (!KB_LIFE_MAIN_PACKAGE_ICONS.has(fileName)) {
    return url;
  }
  return `/assets/images/kb-life/${fileName}`;
}

function mapService(
  item: { id: string; title: string; subtitle: string; icon: ImageResource; path?: string },
): CampusService {
  const title =
    item.id === 'open-positions' ? OPEN_POSITIONS_DISPLAY_TITLE : item.title;
  return {
    id: item.id,
    title,
    subtitle: item.subtitle,
    icon: localizeKbLifeIcon(toAssetUrl(item.icon)),
    path: item.path,
  };
}

export type KbLifeEntriesView = {
  banners: LifeBanner[];
  locations: string[];
  campusServices: CampusService[];
  employeeServices: CampusService[];
};

function mapLifeBanners(items: KbLifeEntriesDto['banners']): LifeBanner[] {
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    subtitle: item.subtitle,
    image: toAssetUrl(item.image),
    careId: item.careId,
    targetUrl: item.targetUrl,
  }));
}

function withMainPackageIcons(view: KbLifeEntriesView): KbLifeEntriesView {
  return {
    ...view,
    campusServices: view.campusServices.map((item) => ({
      ...item,
      icon: localizeKbLifeIcon(item.icon),
    })),
    employeeServices: view.employeeServices.map((item) => ({
      ...item,
      icon: localizeKbLifeIcon(item.icon),
    })),
  };
}

export function readPersistedKbLifeEntries(): KbLifeEntriesView | null {
  const location = getStoredCampusLocation();
  const key = TAB_CACHE_KEYS.kbLifeEntries(location);
  const snapshot = readPersistedSnapshot<KbLifeEntriesView>(key, TAB_CACHE_MAX_AGE_MS);
  return snapshot ? withMainPackageIcons(snapshot) : null;
}

export async function getKbLifeEntries(): Promise<KbLifeEntriesView> {
  const location = getStoredCampusLocation();
  const cacheKey = TAB_CACHE_KEYS.kbLifeEntries(location);
  const view = await withPersistedStaleWhileRevalidate(cacheKey, TAB_CACHE_FRESH_MS, TAB_CACHE_STALE_MS, async () => {
    const [scoped, shared] = await Promise.all([
      get<KbLifeEntriesDto>(API_ENDPOINTS.kbLifeEntries, { location }),
      get<KbLifeEntriesDto>(API_ENDPOINTS.kbLifeEntries),
    ]);
    const bannerSource = shared.banners.length ? shared.banners : scoped.banners;
    return {
      banners: mapLifeBanners(bannerSource),
      locations: scoped.locations.length ? scoped.locations : shared.locations,
      campusServices: scoped.campusServices.map(mapService),
      employeeServices: scoped.employeeServices.map(mapService),
    };
  });
  return withMainPackageIcons(view);
}

export async function getCanteen(
  location: string = getStoredCampusLocation(),
): Promise<{
  intro: string;
  menuItems: CanteenMenuItem[];
  sections: CanteenSection[];
  live: boolean;
  title: string;
  menuDate: string;
  coverImage: string;
  location: string;
}> {
  const data = await campusGet<CanteenDto & { location?: string }>(
    API_ENDPOINTS.kbLifeCanteen,
    { location },
  );
  return {
    intro: data.intro,
    live: true,
    title: data.title || '',
    menuDate: data.menuDate || '',
    coverImage: data.coverImage ? toAssetUrl(data.coverImage) : '',
    menuItems: [],
    sections: (data.sections ?? []).map((section) => ({
      id: section.id,
      title: section.title,
      text: section.text,
      images: section.images.map((image) => toAssetUrl(image)),
    })),
    location: data.location || location,
  };
}

export async function getShuttle(
  location: string = getStoredCampusLocation(),
): Promise<{
  notice: string;
  routes: ShuttleRoute[];
  location: string;
  map?: ShuttleMapPayload;
}> {
  const data = await campusGet<ShuttleDto & { location?: string }>(
    API_ENDPOINTS.kbLifeShuttle,
    { location },
  );
  const resolvedLocation = data.location || location;
  const map = data.map
    ? {
        title: data.map.title,
        center: data.map.center,
        routes: data.map.routes ?? [],
      }
    : undefined;
  return {
    notice: data.notice,
    routes: data.routes.map(mapShuttleRoute),
    location: resolvedLocation,
    map,
  };
}

export type ShuttleTripMode = 'transit' | 'bicycling' | 'walking';

export interface ShuttleTripLegPlan {
  mode: ShuttleTripMode;
  modeLabel: string;
  durationMinutes: number;
  distanceMeters: number;
  summary: string;
}

export interface ShuttleTripNearbyStop {
  stopId: number;
  stopName: string;
  timesText: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  shuttleLineNames: string[];
  plans: ShuttleTripLegPlan[];
  distanceText?: string;
  shuttleLinesText?: string;
  stopTitle?: string;
}

export interface ShuttleTripPlanResult {
  location: string;
  destination: {
    name: string;
    latitude: number;
    longitude: number;
  };
  nearbyStops: ShuttleTripNearbyStop[];
}

function formatTripDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

export async function planShuttleTrip(
  destination: string,
  location: string = getStoredCampusLocation(),
  coords?: { latitude: number; longitude: number; name?: string },
): Promise<ShuttleTripPlanResult> {
  const params: Record<string, string | number> = { location, destination };
  if (coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)) {
    params.latitude = coords.latitude;
    params.longitude = coords.longitude;
    if (coords.name) {
      params.name = coords.name;
    }
  }
  const data = await get<ShuttleTripPlanResult>(
    API_ENDPOINTS.kbLifeShuttleTripPlan,
    await withIdentityQuery(params),
  );
  return {
    ...data,
    nearbyStops: data.nearbyStops.map((stop) => ({
      ...stop,
      timesText: stop.timesText || '',
      distanceText: formatTripDistance(stop.distanceMeters),
      shuttleLinesText: stop.shuttleLineNames.join(' · '),
      stopTitle: stop.timesText ? `${stop.stopName} · ${stop.timesText}` : stop.stopName,
    })),
  };
}

export function filterShuttleRoutes(routes: ShuttleRoute[], keyword: string): ShuttleRoute[] {
  const query = keyword.trim().toLowerCase();
  if (!query) {
    return routes;
  }
  return routes.filter((item) => {
    const haystack = `${item.id} ${item.name} ${item.stationsText}`.toLowerCase();
    return haystack.includes(query);
  });
}

// Public Mini API adapters; keep existing KB Life imports source-compatible.
export { getWetalkFeatured, getWetalkIssues, getWetalkMagazines } from './wetalk.service';
export type { WetalkContentKind, WetalkCover } from './wetalk.service';

/** Explicit type + numeric ID prevents News/Magazine ID collisions in the shared reader. */
export async function getWetalkIssueAsReport(key: string): Promise<InsightReportView> {
  const match = /^(news|emagazine):([1-9]\d*)$/.exec(key);
  if (!match) throw new RequestError('无效的 WeTalk 阅读标识');
  return getWetalkBook(match[1] as 'news' | 'emagazine', match[2]);
}

export async function getCampusMap(
  location: string = getStoredCampusLocation(),
): Promise<{
  title: string;
  image: string;
  location: string;
  pdfUrl?: string;
  pages: InsightReportView['pages'];
}> {
  return withRequestCache(`campus-map:${location}`, 5 * 60_000, async () => {
    const data = await campusGet<{
      title: string;
      image: ImageResource;
      location?: string;
      pdfUrl?: string;
      pages?: Array<{
        id: string;
        type: 'sheet';
        title: string;
        coverImage?: ImageResource;
      }>;
    }>(API_ENDPOINTS.kbLifeCampusMap, { location }, 90_000);
    return {
      title: data.title,
      image: toAssetUrl(data.image),
      location: data.location || location,
      pdfUrl: data.pdfUrl,
      pages: (data.pages ?? []).map((page) => ({
        id: page.id,
        type: page.type,
        title: page.title,
        coverImage: page.coverImage ? toAssetUrl(page.coverImage) : undefined,
        thumbTone: page.type,
      })),
    };
  });
}

/** 映射为 InsightReportView，复用 insight-reader 阅读园区地图 PDF */
export async function getCampusMapAsReport(location: string): Promise<InsightReportView> {
  const data = await getCampusMap(location);
  return {
    id: data.location,
    title: data.title,
    titleEn: data.title,
    caption: data.location,
    kicker: 'Campus Map',
    english: data.location,
    image: data.image,
    gating: false,
    pdfUrl: data.pdfUrl,
    pages: data.pages,
  };
}

export async function getHolidayCalendar(
  location: string = getStoredCampusLocation(),
  year?: number,
): Promise<{
  year: number;
  location: string;
  marks: Record<string, { name: string; type: 'holiday' | 'workday' }>;
}> {
  return campusGet(API_ENDPOINTS.kbLifeHolidayCalendar, {
    location,
    year,
  });
}

export interface EmployeeHandbookView {
  title: string;
  edition: string;
  introCn: string;
  introEn: string;
  pdfUrl: string;
}

async function fetchEmployeeHandbookDocument(
  endpoint: string,
): Promise<EmployeeHandbookView> {
  const data = await withEmployeeSession(() =>
    get<{
      title: string;
      edition: string;
      introCn: string;
      introEn: string;
      pdfUrl?: string;
    }>(endpoint),
  );
  return {
    title: data.title,
    edition: data.edition,
    introCn: data.introCn,
    introEn: data.introEn,
    pdfUrl: data.pdfUrl ? toAssetUrl(data.pdfUrl) : '',
  };
}

export async function getEmployeeHandbook(): Promise<EmployeeHandbookView> {
  return withRequestCache('kb-life:handbook', 5 * 60_000, () =>
    fetchEmployeeHandbookDocument(API_ENDPOINTS.kbLifeHandbook),
  );
}

export type FinancialGuidanceSectionId = 'notes' | 'manual';

export interface FinancialGuidanceSectionView {
  id: FinancialGuidanceSectionId;
  title: string;
  subtitle: string;
  introCn: string;
  introEn: string;
  pdfUrl: string;
  icon: string;
  iconBg: string;
}

export interface FinancialGuidanceHandbookView {
  title: string;
  edition: string;
  introCn: string;
  introEn: string;
  sections: FinancialGuidanceSectionView[];
}

const FINANCIAL_SECTION_PRESENTATION: Record<
  FinancialGuidanceSectionId,
  { icon: string; iconBg: string }
> = {
  notes: {
    icon: '/subpackages/kb-life/assets/images/handbook.png',
    iconBg: '#fef3c7',
  },
  manual: {
    icon: '/subpackages/kb-life/assets/images/handbook.png',
    iconBg: '#fff7ed',
  },
};

export async function getFinancialGuidanceHandbook(): Promise<FinancialGuidanceHandbookView> {
  return withRequestCache('kb-life:financial-handbook', 5 * 60_000, async () => {
    const data = await withEmployeeSession(() =>
      get<{
        title: string;
        edition: string;
        introCn: string;
        introEn: string;
        sections: Array<{
          id: FinancialGuidanceSectionId;
          title: string;
          subtitle: string;
          introCn: string;
          introEn: string;
          pdfUrl?: string;
        }>;
      }>(API_ENDPOINTS.kbLifeFinancialHandbook),
    );
    return {
      title: data.title,
      edition: data.edition,
      introCn: data.introCn,
      introEn: data.introEn,
      sections: data.sections.map((section) => {
        const presentation = FINANCIAL_SECTION_PRESENTATION[section.id];
        return {
          id: section.id,
          title: section.title,
          subtitle: section.subtitle,
          introCn: section.introCn,
          introEn: section.introEn,
          pdfUrl: section.pdfUrl ? toAssetUrl(section.pdfUrl) : '',
          icon: presentation.icon,
          iconBg: presentation.iconBg,
        };
      }),
    };
  });
}

/** @deprecated 使用 getFinancialGuidanceHandbook */
export async function getFinancialHandbook(): Promise<EmployeeHandbookView> {
  const handbook = await getFinancialGuidanceHandbook();
  const manual =
    handbook.sections.find((item) => item.id === 'manual') ?? handbook.sections[0];
  return {
    title: manual?.title ?? handbook.title,
    edition: handbook.edition,
    introCn: manual?.introCn ?? handbook.introCn,
    introEn: manual?.introEn ?? handbook.introEn,
    pdfUrl: manual?.pdfUrl ?? '',
  };
}

const GUIDANCE_DEFAULT_ICON = '/subpackages/kb-life/assets/images/handbook.png';

export interface GuidanceDocumentNavItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  iconBg: string;
  path: string;
}

export async function getGuidanceDocuments(): Promise<{
  items: GuidanceDocumentNavItem[];
}> {
  const data = await withEmployeeSession(() =>
    get<{
      items: Array<{
        id: string;
        title: string;
        subtitle: string;
        icon: ImageResource;
        iconBg: string;
        path: string;
      }>;
    }>(API_ENDPOINTS.kbLifeGuidanceDocuments),
  );
  return {
    items: data.items.map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      icon: toAssetUrl(item.icon) || GUIDANCE_DEFAULT_ICON,
      iconBg: item.iconBg,
      path: item.path,
    })),
  };
}

export interface EmployeeCareHeroView {
  title: string;
  subtitle: string;
  image: string;
}

export interface EmployeeCareInitiativeView {
  id: string;
  title: string;
  category: string;
  date: string;
  description: string;
  image?: string;
}

export interface EmployeeCareArticleDetailView {
  id: string;
  title: string;
  category: string;
  date: string;
  author: string;
  dateLabel: string;
  image: string;
  contentHtml: string;
  richContent: ArticleContentBlock[];
  bodyFormat?: 'html' | 'blocks';
}

export async function getEmployeeCareDetail(id: string): Promise<EmployeeCareArticleDetailView> {
  const data = await get<{
    id: string;
    title: string;
    category: string;
    date: string;
    author?: string;
    contentHtml: string;
    coverImage?: ImageResource;
    richContent?: ArticleContentBlock[];
    bodyFormat?: 'html' | 'blocks';
  }>(API_ENDPOINTS.kbLifeCareDetail(id), await withIdentityQuery({}));
  const author = (data.author || '').trim();
  return {
    id: data.id,
    title: data.title,
    category: data.category,
    date: data.date,
    author,
    dateLabel: [author, data.date].filter(Boolean).join(' · '),
    contentHtml: data.contentHtml,
    richContent: data.richContent ?? [],
    bodyFormat: data.bodyFormat,
    image: data.coverImage ? toAssetUrl(data.coverImage) : '',
  };
}

export async function getEmployeeCare(): Promise<{
  hero: EmployeeCareHeroView;
  initiatives: EmployeeCareInitiativeView[];
}> {
  const data = await get<{
    hero: { title: string; subtitle: string; image: ImageResource };
    initiatives: Array<{
      id: string;
      title: string;
      category: string;
      date: string;
      description: string;
      image?: ImageResource;
    }>;
  }>(API_ENDPOINTS.kbLifeCare, await withIdentityQuery({}));
  return {
    hero: {
      title: data.hero.title,
      subtitle: data.hero.subtitle,
      image: toAssetUrl(data.hero.image),
    },
    initiatives: data.initiatives.map((item) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      date: item.date,
      description: item.description,
      ...(item.image ? { image: toAssetUrl(item.image) } : {}),
    })),
  };
}

export interface OpenPositionSummaryView {
  id: string;
  title: string;
  department: string;
  location: string;
  type: string;
}

export interface OpenPositionDetailView extends OpenPositionSummaryView {
  description: string;
  requirements: string;
}

export async function getOpenPositions(): Promise<OpenPositionSummaryView[]> {
  const data = await get<{ items: OpenPositionSummaryView[] }>(API_ENDPOINTS.kbLifeOpenPositions);
  return data.items ?? [];
}

export async function getOpenPositionDetail(id: string): Promise<OpenPositionDetailView> {
  return get<OpenPositionDetailView>(API_ENDPOINTS.kbLifeOpenPositionDetail(id));
}

export interface CompanyEventNavItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  iconBg: string;
  path: string;
}

export interface AnnualDinnerView {
  title: string;
  subtitle: string;
  infoTitle: string;
  time: string;
  venue: string;
  dressCode: string;
  highlightsTitle: string;
  highlights: string[];
}

export interface OutingActivityView {
  id: string;
  title: string;
  descriptionCn: string;
  descriptionEn: string;
  timeLabel: string;
  status: 'open' | 'closed';
  statusText: string;
}

export interface HealthCheckupView {
  title: string;
  subtitle: string;
  pdfUrl: string;
  pdfFileName: string;
  images: string[];
}

export interface HighlightMomentAlbumSummaryView {
  id: string;
  title: string;
  subtitle: string;
  dateLabel: string;
  occurredOn: string;
  publishedAt: string;
  coverImage: string;
  imageCount: number;
}

export interface HighlightMomentsView {
  title: string;
  subtitle: string;
  intro: string;
  albums: HighlightMomentAlbumSummaryView[];
}

const HIGHLIGHT_MOMENTS_MODULE = {
  title: '精彩瞬间',
  subtitle: 'Highlights',
  intro: '',
};

export function emptyHighlightMomentsView(): HighlightMomentsView {
  return {
    ...HIGHLIGHT_MOMENTS_MODULE,
    albums: [],
  };
}

export interface HighlightMomentAlbumImageView {
  url: string;
  allowDownload: boolean;
}

export interface HighlightMomentAlbumDetailView {
  id: string;
  title: string;
  subtitle: string;
  content: string;
  dateLabel: string;
  coverImage: string;
  images: HighlightMomentAlbumImageView[];
  imageCount?: number;
  totalCount?: number;
  page?: number;
  pageSize?: number;
  hasMore?: boolean;
}

interface ActivitiesDto {
  live?: boolean;
  items: Array<{
    id: string;
    title: string;
    subtitle: string;
    icon: ImageResource;
    iconBg: string;
    path: string;
  }>;
  outingsMeta: { title: string; subtitle: string };
  annualDinner: AnnualDinnerView | null;
  outings: OutingActivityView[];
  health: {
    title: string;
    subtitle: string;
    pdfUrl?: string;
    pdfFileName?: string;
    images: ImageResource[];
  } | null;
  highlightMoments: {
    title: string;
    subtitle: string;
    intro?: string;
    description?: string;
    albums: Array<{
      id: string;
      title: string;
      subtitle: string;
      content: string;
      dateLabel?: string;
      occurred_on?: string;
      occurredOn?: string;
      publishedAt?: string;
      published_at?: string;
      coverImage: ImageResource;
      imageCount?: number;
      images: Array<ImageResource & { allowDownload: boolean }>;
    }>;
  } | null;
}

function normalizeOccurredOn(value: string | undefined): string {
  const text = (value || '').trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : '';
}

function normalizePublishedAt(value: string | undefined): string {
  const text = (value || '').trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!match) {
    return '';
  }
  const time = match[4] ? `${match[4]}:${match[5]}:${match[6] || '00'}` : '00:00:00';
  return `${match[1]}-${match[2]}-${match[3]}T${time}`;
}

function mapHighlightMomentsSection(
  section: NonNullable<ActivitiesDto['highlightMoments']>,
): HighlightMomentsView {
  const intro = (section.intro || section.description || '').trim();
  return {
    title: section.title.trim() || HIGHLIGHT_MOMENTS_MODULE.title,
    subtitle: section.subtitle.trim() || HIGHLIGHT_MOMENTS_MODULE.subtitle,
    intro: intro || HIGHLIGHT_MOMENTS_MODULE.intro,
    albums: section.albums.map((album) => ({
      id: album.id,
      title: album.title,
      subtitle: album.subtitle,
      dateLabel: album.dateLabel ?? '',
      occurredOn: normalizeOccurredOn(album.occurred_on || album.occurredOn || ''),
      publishedAt: normalizePublishedAt(album.publishedAt || album.published_at || ''),
      coverImage: toAssetUrl(album.coverImage),
      imageCount:
        typeof album.imageCount === 'number' && album.imageCount >= 0
          ? album.imageCount
          : album.images.length,
    })),
  };
}

type HighlightAlbumDetailDto = NonNullable<ActivitiesDto['highlightMoments']>['albums'][number] & {
  totalCount?: number;
  page?: number;
  pageSize?: number;
  hasMore?: boolean;
};

function mapHighlightMomentAlbumDetail(album: HighlightAlbumDetailDto): HighlightMomentAlbumDetailView {
  const total =
    typeof album.totalCount === 'number'
      ? album.totalCount
      : typeof album.imageCount === 'number'
        ? album.imageCount
        : album.images.length;
  return {
    id: album.id,
    title: album.title,
    subtitle: album.subtitle,
    content: album.content ?? '',
    dateLabel: album.dateLabel ?? '',
    coverImage: toAssetUrl(album.coverImage),
    images: album.images.map((image) => ({
      url: toAssetUrl(image),
      allowDownload: image.allowDownload === true,
    })),
    imageCount: total,
    totalCount: total,
    page: typeof album.page === 'number' ? album.page : undefined,
    pageSize: typeof album.pageSize === 'number' ? album.pageSize : undefined,
    hasMore: album.hasMore === true,
  };
}

function mapEventNavItem(item: ActivitiesDto['items'][number]): CompanyEventNavItem {
  return {
    id: item.id,
    title: item.title,
    subtitle: item.subtitle,
    icon: toAssetUrl(item.icon),
    iconBg: item.iconBg,
    path: item.path,
  };
}

export type CompanyActivitiesView = {
  live: boolean;
  items: CompanyEventNavItem[];
  outingsMeta: { title: string; subtitle: string };
  annualDinner: AnnualDinnerView | null;
  outings: OutingActivityView[];
  health: HealthCheckupView | null;
  highlightMoments: HighlightMomentsView;
};

function mapActivitiesDto(data: ActivitiesDto): CompanyActivitiesView {
  return {
    live: data.live === true,
    items: data.items.map(mapEventNavItem),
    outingsMeta: data.outingsMeta,
    annualDinner: data.annualDinner,
    outings: data.outings,
    health: data.health
      ? {
          title: data.health.title,
          subtitle: data.health.subtitle,
          pdfUrl: data.health.pdfUrl ? toAssetUrl(data.health.pdfUrl) : '',
          pdfFileName: data.health.pdfFileName ?? '',
          images: data.health.images.map((image) => toAssetUrl(image)),
        }
      : null,
    highlightMoments: data.highlightMoments
      ? mapHighlightMomentsSection(data.highlightMoments)
      : emptyHighlightMomentsView(),
  };
}

function getActivitiesDto(): Promise<ActivitiesDto> {
  return withRequestCache('kb-life:activities-dto:v10', 2 * 60_000, () =>
    get<ActivitiesDto>(API_ENDPOINTS.kbLifeActivities),
  );
}

export function readPersistedCompanyActivities(): CompanyActivitiesView | null {
  return readPersistedSnapshot<CompanyActivitiesView>(
    TAB_CACHE_KEYS.kbLifeActivities,
    TAB_CACHE_MAX_AGE_MS,
  );
}

export async function getCompanyActivities(): Promise<CompanyActivitiesView> {
  return withPersistedStaleWhileRevalidate(
    TAB_CACHE_KEYS.kbLifeActivities,
    TAB_CACHE_FRESH_MS,
    TAB_CACHE_STALE_MS,
    async () => mapActivitiesDto(await getActivitiesDto()),
  );
}

/** 进入精彩瞬间前预拉列表；可同时预热封面缩略图。 */
export function prefetchCompanyActivities(): void {
  void getCompanyActivities()
    .then((result) => {
      const covers = result.highlightMoments.albums
        .map((album) => album.coverImage)
        .filter(Boolean);
      if (covers.length) {
        prefetchImageUrls(covers);
      }
    })
    .catch(() => undefined);
}

export function prefetchHighlightMomentAlbum(albumId: string): void {
  const id = albumId.trim();
  if (!id) {
    return;
  }
  void getHighlightMomentAlbum(id, { page: 1, pageSize: 12 }).catch(() => undefined);
}

export async function getHighlightMomentAlbum(
  albumId: string,
  options?: { page?: number; pageSize?: number },
): Promise<HighlightMomentAlbumDetailView | null> {
  const id = albumId.trim();
  if (!id) {
    return null;
  }
  const page = options?.page;
  const pageSize = options?.pageSize;
  const usePaging = typeof page === 'number' && typeof pageSize === 'number';
  const cacheKey = usePaging
    ? `kb-life:highlight-album:v11:${id}:p${page}:s${pageSize}`
    : `kb-life:highlight-album:v11:${id}:all`;
  try {
    const album = await withRequestCache(cacheKey, 2 * 60_000, () =>
      get<HighlightAlbumDetailDto>(
        API_ENDPOINTS.kbLifeHighlightMomentAlbum(id),
        usePaging ? { page, page_size: pageSize } : undefined,
      ),
    );
    return mapHighlightMomentAlbumDetail(album);
  } catch (error) {
    const missing = error instanceof RequestError && error.statusCode === 404;
    if (!missing) {
      throw error;
    }
  }
  return null;
}
