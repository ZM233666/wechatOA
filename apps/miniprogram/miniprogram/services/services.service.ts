import { DIGITAL_CBM_URL } from '../constants/digital-cbm';
import {
  TAB_CACHE_FRESH_MS,
  TAB_CACHE_KEYS,
  TAB_CACHE_MAX_AGE_MS,
  TAB_CACHE_STALE_MS,
} from '../constants/tab-cache';
import type { ImageResource } from '../types/content';
import { enrichOnlineStatusFromExternalUrl } from '../utils/external-url';
import { toAssetUrl } from '../utils/format';
import { getIdentitySessionRevision } from './identity-session.service';
import { API_ENDPOINTS } from './endpoints';
import { getLoginCodeQueryParams } from './identity-binding.service';
import {
  readPersistedSnapshot,
  refreshPersistedSnapshot,
  withPersistedStaleWhileRevalidate,
} from './persisted-swr';
import { get, invalidateRequestCache, withRequestCache } from './request';
import { RequestError } from '../types/api';
import { logWarn } from '../utils/logger';

/** 首页 insightCovers 为空时，从报告列表补入的最多篇数 */
const SERVICES_INSIGHT_FALLBACK_LIMIT = 4;

export interface ServiceHeroCard {
  id: string;
  title: string;
  subtitle: string;
  footerTitle: string;
  footerHint: string;
  image: string;
  icon: string;
  iconTone: 'blue' | 'gold';
  /** 仅当配置了 externalUrl 且探测可达时为 true */
  showOnline?: boolean;
  externalUrl?: string;
}

export interface MyDashboardModule {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  iconBg: string;
  externalUrl?: string;
  showOnline?: boolean;
}

export interface InsightCover {
  id: string;
  kicker: string;
  title: string;
  english: string;
  caption: string;
  image: string;
  tag?: string;
  gating: boolean;
  /** 有值时优先打开系统 PDF 阅读器 */
  pdfUrl?: string;
}

export interface InsightTocItem {
  index: string;
  titleEn: string;
  titleCn: string;
  lines: string[];
}

export interface InsightReportPageView {
  /** Live WeTalk page images require the existing session header, not a public image URL. */
  protectedImage?: boolean;
  id: string;
  type: 'cover' | 'contents' | 'content' | 'sheet';
  title: string;
  coverImage?: string;
  headlineCn?: string[];
  headlineEn?: string;
  institute?: string;
  brand?: string;
  toc?: InsightTocItem[];
  chapterLabel?: string;
  chapterTitle?: string;
  bodyImage?: string;
  paragraphs?: string[];
  bullets?: string[];
  thumbTone: 'cover' | 'contents' | 'content' | 'sheet';
}

export interface InsightReportView {
  id: string;
  title: string;
  titleEn: string;
  caption: string;
  kicker: string;
  english: string;
  image: string;
  gating: boolean;
  tag?: string;
  pdfUrl?: string;
  pages: InsightReportPageView[];
}

interface ServiceDto {
  id: string;
  title: string;
  subtitle: string;
  footerTitle: string;
  footerHint: string;
  coverImage: ImageResource;
  icon: ImageResource;
  iconTone: 'blue' | 'gold';
  showOnline?: boolean;
  externalUrl?: string;
  kicker?: string;
  english?: string;
  caption?: string;
  tag?: string;
  gating?: boolean;
}

interface InsightReportDto {
  id: string;
  title: string;
  titleEn: string;
  caption: string;
  kicker: string;
  english: string;
  coverImage: ImageResource;
  gating: boolean;
  tag?: string;
  pdfUrl?: string;
  pages?: Array<{
    id: string;
    type: 'cover' | 'contents' | 'content' | 'sheet';
    title: string;
    coverImage?: ImageResource;
    headlineCn?: string[];
    headlineEn?: string;
    institute?: string;
    brand?: string;
    toc?: InsightTocItem[];
    chapterLabel?: string;
    chapterTitle?: string;
    bodyImage?: ImageResource;
    paragraphs?: string[];
    bullets?: string[];
  }>;
}

interface ServicesPageDto {
  heroCards: ServiceDto[];
  insightCovers: ServiceDto[];
}

/** 列表里的 coverImage 经常是空的，封面用阅读器第一页。 */
async function withInsightPageCover(cover: InsightCover): Promise<InsightCover> {
  if (cover.image) {
    return cover;
  }
  try {
    const detail = await get<InsightReportDto>(
      API_ENDPOINTS.serviceInsightDetail(cover.id),
      undefined,
      undefined,
      60_000,
    );
    const page = detail.pages?.find((item) => item.coverImage?.url);
    const image = page?.coverImage ? toAssetUrl(page.coverImage) : '';
    return image ? { ...cover, image } : cover;
  } catch {
    return cover;
  }
}

function mapInsightCover(item: {
  id: string;
  title: string;
  kicker?: string;
  english?: string;
  caption?: string;
  subtitle?: string;
  coverImage: ImageResource;
  tag?: string;
  gating?: boolean;
  pdfUrl?: string;
}): InsightCover {
  const pdfUrl = item.pdfUrl;
  return {
    id: item.id,
    kicker: item.kicker ?? 'KB Insights',
    title: item.title,
    english: item.english ?? item.subtitle ?? item.title,
    caption: item.caption ?? item.title,
    image: toAssetUrl(item.coverImage),
    tag: item.tag ?? (pdfUrl ? 'PDF' : undefined),
    gating: Boolean(item.gating),
    pdfUrl,
  };
}

function mapMyDashboardModule(item: {
  id: string;
  title: string;
  subtitle: string;
  icon: ImageResource | string;
  iconBg: string;
  externalUrl?: string;
}): MyDashboardModule {
  return {
    id: item.id,
    title: item.title,
    subtitle: item.subtitle,
    icon: typeof item.icon === 'string' ? item.icon : toAssetUrl(item.icon),
    iconBg: item.iconBg,
    externalUrl: item.externalUrl?.trim() || undefined,
    showOnline: false,
  };
}

export async function getMyDashboardModules(): Promise<MyDashboardModule[]> {
  const data = await get<{
    items: Array<{
      id: string;
      title: string;
      subtitle: string;
      icon: ImageResource;
      iconBg: string;
      externalUrl?: string;
    }>;
  }>(API_ENDPOINTS.serviceMyDashboardModules, await getLoginCodeQueryParams());
  const mapped = data.items.map((item) => mapMyDashboardModule(item));
  return enrichOnlineStatusFromExternalUrl(mapped);
}

export type ServicesPageView = {
  heroCards: ServiceHeroCard[];
  insightCovers: InsightCover[];
  /** 首页无封面且补查报告列表失败 */
  insightsLoadFailed?: boolean;
};

export function readPersistedServicesView(): ServicesPageView | null {
  const key = TAB_CACHE_KEYS.services(getIdentitySessionRevision());
  return readPersistedSnapshot<ServicesPageView>(key, TAB_CACHE_MAX_AGE_MS);
}

export async function enrichHeroCardsOnlineStatus(
  cards: ServiceHeroCard[],
): Promise<ServiceHeroCard[]> {
  return enrichOnlineStatusFromExternalUrl(cards);
}

async function loadServicesInsights(
  covers: ServiceDto[] | undefined,
): Promise<Pick<ServicesPageView, 'insightCovers' | 'insightsLoadFailed'>> {
  if (covers?.length) {
    return {
      insightCovers: await Promise.all(
        covers.map((item) => withInsightPageCover(mapInsightCover(item))),
      ),
      insightsLoadFailed: false,
    };
  }
  try {
    return {
      insightCovers: await getInsightReports(SERVICES_INSIGHT_FALLBACK_LIMIT),
      insightsLoadFailed: false,
    };
  } catch (error) {
    if (error instanceof RequestError && error.statusCode === 404) {
      return { insightCovers: [], insightsLoadFailed: false };
    }
    logWarn('services-insights-fallback', error instanceof Error ? error.message : String(error));
    return { insightCovers: [], insightsLoadFailed: true };
  }
}

export async function getServices(options?: { force?: boolean }): Promise<ServicesPageView> {
  const identityRevision = getIdentitySessionRevision();
  const cacheKey = TAB_CACHE_KEYS.services(identityRevision);
  const load = options?.force ? refreshPersistedSnapshot : withPersistedStaleWhileRevalidate;
  const view = await load<ServicesPageView>(cacheKey, TAB_CACHE_FRESH_MS, TAB_CACHE_STALE_MS, async () => {
    const data = await get<ServicesPageDto>(API_ENDPOINTS.services);
    const heroCards = data.heroCards.map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      footerTitle: item.footerTitle,
      footerHint: item.footerHint,
      image: toAssetUrl(item.coverImage),
      icon: toAssetUrl(item.icon),
      iconTone: item.iconTone,
      externalUrl:
        item.externalUrl?.trim() || (item.id === 'digital-cbm' ? DIGITAL_CBM_URL : undefined),
      showOnline: false,
    }));
    return {
      heroCards,
      ...(await loadServicesInsights(data.insightCovers)),
    };
  });
  return {
    ...view,
    heroCards: await enrichHeroCardsOnlineStatus(view.heroCards),
  };
}

export async function getInsightReports(limit?: number): Promise<InsightCover[]> {
  const data = await get<{ items: Array<Omit<InsightReportDto, 'pages'>> }>(
    API_ENDPOINTS.serviceInsights,
  );
  const items = data.items ?? [];
  const visible = limit ? items.slice(0, limit) : items;
  return Promise.all(visible.map((item) => withInsightPageCover(mapInsightCover(item))));
}

export async function getInsightReport(id: string): Promise<InsightReportView> {
  const cacheKey = `insight:${id}`;
  const report = await withRequestCache(cacheKey, 5 * 60_000, async () => {
    const data = await get<InsightReportDto>(
      API_ENDPOINTS.serviceInsightDetail(id),
      {
        ...(await getLoginCodeQueryParams()),
      },
      undefined,
      90_000,
    );
    const pages = data.pages ?? [];
    return {
      id: data.id,
      title: data.title,
      titleEn: data.titleEn,
      caption: data.caption,
      kicker: data.kicker,
      english: data.english,
      image: toAssetUrl(data.coverImage),
      gating: data.gating,
      tag: data.tag,
      pdfUrl: data.pdfUrl ? toAssetUrl(data.pdfUrl) : undefined,
      pages: pages.map((page) => ({
        id: page.id,
        type: page.type,
        title: page.title,
        coverImage: page.coverImage ? toAssetUrl(page.coverImage) : undefined,
        headlineCn: page.headlineCn,
        headlineEn: page.headlineEn,
        institute: page.institute,
        brand: page.brand,
        toc: page.toc,
        chapterLabel: page.chapterLabel,
        chapterTitle: page.chapterTitle,
        bodyImage: page.bodyImage ? toAssetUrl(page.bodyImage) : undefined,
        paragraphs: page.paragraphs,
        bullets: page.bullets,
        thumbTone: page.type,
      })),
    };
  });
  if (!report.pages.length) {
    invalidateRequestCache(cacheKey);
  }
  return report;
}
