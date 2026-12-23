import { buildMiniApiPath } from './api-path';

function p(resourcePath: string): string {
  return buildMiniApiPath(resourcePath);
}

/**
 * 小程序 API 路径（随 env.miniApiPathPrefix 切换 Mock / Django Mini）。
 * 页面与 service 只引用此处，禁止硬编码 /api/...。
 */
export const API_ENDPOINTS = {
  authWxLogin: '/api/auth/wx-login/',
  authGuest: '/api/auth/guest/',
  authRefresh: '/api/auth/refresh/',
  authEmailCode: '/api/auth/email-code/',
  authBindInit: '/api/auth/bind/init/',
  authBind: '/api/auth/bind/',
  miniappSessionMe: '/api/miniapp/session/me/',
  get health() {
    return p('/health');
  },
  get appConfig() {
    return p('/app/config');
  },
  get home() {
    return p('/home');
  },
  get newsCategories() {
    return p('/news/categories');
  },
  get newsList() {
    return p('/news');
  },
  newsDetail: (id: string) => p(`/news/${encodeURIComponent(id)}`),
  get brand() {
    return p('/brand');
  },
  get brandArticles() {
    return p('/brand/articles');
  },
  brandArticleDetail: (id: string) => p(`/brand/articles/${encodeURIComponent(id)}`),
  get productCategories() {
    return p('/products/categories');
  },
  get products() {
    return p('/products');
  },
  productDetail: (id: string) => p(`/products/${encodeURIComponent(id)}`),
  get caseCategories() {
    return p('/cases/categories');
  },
  get cases() {
    return p('/cases');
  },
  caseDetail: (id: string) => p(`/cases/${encodeURIComponent(id)}`),
  get services() {
    return p('/services');
  },
  get serviceMyDashboardModules() {
    return p('/services/my-dashboard/modules');
  },
  serviceDetail: (id: string) => p(`/services/${encodeURIComponent(id)}`),
  get serviceInsights() {
    return p('/services/insights');
  },
  serviceInsightDetail: (id: string) => p(`/services/insights/${encodeURIComponent(id)}`),
  get kbLifeEntries() {
    return p('/kb-life/entries');
  },
  get kbLifeCanteen() {
    return p('/kb-life/canteen');
  },
  get kbLifeShuttle() {
    return p('/kb-life/shuttle');
  },
  get kbLifeShuttleTripPlan() {
    return p('/kb-life/shuttle/trip-plan');
  },
  get kbLifeActivities() {
    return p('/kb-life/activities');
  },
  kbLifeHighlightMomentAlbum: (id: string) =>
    p(`/kb-life/highlight-moments/albums/${encodeURIComponent(id)}`),
  get kbLifeWetalk() {
    return p('/wetalk/news/');
  },
  kbLifeWetalkDetail: (id: string) => p(`/wetalk/news/${encodeURIComponent(id)}/`),
  get kbLifeWetalkMagazines() { return p('/wetalk/emagazines/'); },
  kbLifeWetalkMagazineDetail: (id: string) => p(`/wetalk/emagazines/${encodeURIComponent(id)}/`),
  kbLifeWetalkReader: (resource: 'news' | 'emagazines', id: string) =>
    p(`/wetalk/${resource}/${encodeURIComponent(id)}/reader`),
  kbLifeWetalkReaderPage: (resource: 'news' | 'emagazines', id: string, version: string, page: number) =>
    p(`/wetalk/${resource}/${encodeURIComponent(id)}/reader/pages/${version}/${page}`),
  kbLifeWetalkCover: (resource: 'news' | 'emagazines', id: string) =>
    p(`/wetalk/${resource}/${encodeURIComponent(id)}/cover`),
  get kbLifeCampusMap() {
    return p('/kb-life/campus-map');
  },
  get kbLifeHolidayCalendar() {
    return p('/kb-life/holiday-calendar');
  },
  get kbLifeHandbook() {
    return p('/kb-life/handbook');
  },
  get kbLifeGuidanceDocuments() {
    return p('/kb-life/guidance-documents');
  },
  get kbLifeFinancialHandbook() {
    return p('/kb-life/financial-handbook');
  },
  get kbLifeCare() {
    return p('/kb-life/local-global-care');
  },
  kbLifeCareDetail: (id: string) =>
    p(`/kb-life/local-global-care/articles/${encodeURIComponent(id)}`),
  get kbLifeOpenPositions() {
    return p('/kb-life/open-positions');
  },
  kbLifeOpenPositionDetail: (id: string) =>
    p(`/kb-life/open-positions/${encodeURIComponent(id)}`),
  get profile() {
    return p('/profile');
  },
  get profileIdentityBinding() {
    return p('/profile/identity-binding');
  },
} as const;
