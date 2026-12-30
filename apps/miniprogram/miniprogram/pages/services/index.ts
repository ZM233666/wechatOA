import { syncCustomTabBar } from '../../utils/custom-tab-bar';
import { isIdentityGuardBypassEnabled } from '../../config/env';
import { COMING_SOON_TOAST, MY_DASHBOARD_PAGE_PATH } from '../../constants/routes';
import { isEmployeeIdentity } from '../../utils/identity-access';
import {
  getInsightReports,
  getServices,
  readPersistedServicesView,
  type InsightCover,
  type ServiceHeroCard,
} from '../../services/services.service';
import {
  bindIdentitySessionRefresh,
  refreshIfIdentitySessionChanged,
  unbindIdentitySessionRefresh,
} from '../../utils/identity-session-refresh';
import { openInsightContent } from '../../utils/insights';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../utils/friendly-page-error';
import {
  openServiceFeatureIntro,
  resolveServiceHeroFeature,
} from '../../utils/service-hero-navigation';
import { preDownloadSubpackage } from '../../utils/preload';

const SERVICES_REFRESH_INTERVAL_MS = 60_000;
const RETRY_DESC = '点击重试';

Page({
  servicesLoadedAt: 0,
  servicesSeq: 0,
  listSeq: 0,

  data: {
    heroCards: [] as ServiceHeroCard[],
    insightCovers: [] as InsightCover[],
    insightsLoadFailed: false,
    insightItems: [] as InsightCover[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    listStatus: 'idle' as 'idle' | 'loading' | 'success' | 'empty' | 'error',
    pageLoadFailed: false,
    listLoadFailed: false,
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
    listErrorText: '',
    listVisible: false,
    readerVisible: false,
    readerReportId: '',
    navTitle: 'Services',
    shareTitle: 'KB Insights',
    shareImage: '',
    sharePath: '',
  },

  onLoad() {
    preDownloadSubpackage('services');
    bindIdentitySessionRefresh(this, () => {
      void this.reloadServicesForIdentity();
    });
    const persisted = readPersistedServicesView();
    if (persisted) {
      const empty =
        persisted.heroCards.length === 0 &&
        persisted.insightCovers.length === 0 &&
        !persisted.insightsLoadFailed;
      this.setData({
        heroCards: persisted.heroCards,
        insightCovers: persisted.insightCovers,
        insightsLoadFailed: Boolean(persisted.insightsLoadFailed),
        pageStatus: empty ? 'empty' : 'success',
      });
    }
    void this.loadServices(Boolean(persisted), Boolean(persisted));
  },

  onUnload() {
    unbindIdentitySessionRefresh(this);
  },

  onShow() {
    syncCustomTabBar('services');
    const identityChanged = refreshIfIdentitySessionChanged(this, () => {
      void this.reloadServicesForIdentity();
    });
    if (identityChanged || !this.servicesLoadedAt) {
      return;
    }
    if (this.data.pageStatus === 'empty') {
      void this.loadServices(false, true);
      return;
    }
    if (
      this.data.pageStatus === 'success' &&
      !this.data.readerVisible &&
      (this.data.insightsLoadFailed ||
        Date.now() - this.servicesLoadedAt >= SERVICES_REFRESH_INTERVAL_MS)
    ) {
      void this.loadServices(true, true);
      if (this.data.listVisible) {
        void this.loadInsightList(true);
      }
    }
  },

  async onPullDownRefresh() {
    try {
      if (this.data.readerVisible) {
        return;
      }
      const tasks: Array<Promise<boolean>> = [this.loadServices(true, true)];
      if (this.data.listVisible) {
        tasks.push(this.loadInsightList(true));
      }
      const results = await Promise.all(tasks);
      if (results.includes(false)) {
        wx.showToast({ title: '刷新失败，请稍后重试', icon: 'none' });
      }
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  reloadServicesForIdentity() {
    if (this.data.pageStatus === 'loading') {
      return;
    }
    void this.loadServices();
    if (this.data.listVisible) {
      void this.loadInsightList();
    }
  },

  onRetryServices() {
    if (this.data.pageLoadFailed) {
      void this.loadServices(false, true);
    }
  },

  async onRetryInsights() {
    wx.showLoading({ title: '加载中', mask: true });
    await this.loadServices(true, true);
    wx.hideLoading();
  },

  onRetryInsightList() {
    if (this.data.listLoadFailed) {
      void this.loadInsightList();
    }
  },

  onReaderShareChange(event: WechatMiniprogram.CustomEvent) {
    const detail = event.detail as { title?: string; imageUrl?: string; path?: string };
    this.setData({
      shareTitle: detail.title || 'KB Insights',
      shareImage: detail.imageUrl || '',
      sharePath: detail.path || '',
    });
  },

  onShareAppMessage() {
    if (this.data.readerVisible && this.data.sharePath) {
      return {
        title: this.data.shareTitle || 'KB Insights',
        path: this.data.sharePath,
        imageUrl: this.data.shareImage || undefined,
      };
    }
    return {
      title: this.data.shareTitle || 'KB Insights',
      path: '/pages/services/index',
      imageUrl: this.data.shareImage || undefined,
    };
  },

  async loadServices(silent = false, force = false): Promise<boolean> {
    const seq = ++this.servicesSeq;
    const keepContent =
      this.data.pageStatus === 'success' &&
      (silent || this.data.heroCards.length > 0 || this.data.insightCovers.length > 0);
    if (!keepContent) {
      this.setData({ pageStatus: 'loading', pageLoadFailed: false });
    }
    try {
      const result = await getServices({ force });
      if (seq !== this.servicesSeq) {
        return true;
      }
      this.servicesLoadedAt = Date.now();
      const insightsLoadFailed = Boolean(result.insightsLoadFailed);
      const keepInsights =
        silent && keepContent && insightsLoadFailed && this.data.insightCovers.length > 0;
      const insightCovers = keepInsights ? this.data.insightCovers : result.insightCovers;
      const empty = result.heroCards.length === 0 && insightCovers.length === 0 && !insightsLoadFailed;
      this.setData({
        heroCards: result.heroCards,
        insightCovers,
        insightsLoadFailed: insightsLoadFailed && !keepInsights,
        pageLoadFailed: false,
        pageStatus: empty ? 'empty' : 'success',
        ...(empty ? standbyContentFields() : {}),
      });
      return !insightsLoadFailed;
    } catch (error) {
      if (seq !== this.servicesSeq) {
        return true;
      }
      this.servicesLoadedAt = Date.now();
      logPageLoadIssue('services', error);
      if (!keepContent) {
        this.setData({
          pageLoadFailed: true,
          ...friendlyUnavailablePageData({ description: RETRY_DESC }),
        });
      }
      return false;
    }
  },

  async loadInsightList(silent = false): Promise<boolean> {
    const seq = ++this.listSeq;
    const keepContent = silent && this.data.listStatus === 'success';
    if (!keepContent) {
      this.setData({ listStatus: 'loading', listErrorText: '', listLoadFailed: false });
    }
    try {
      const items = await getInsightReports();
      if (seq !== this.listSeq) {
        return true;
      }
      this.setData({
        insightItems: items,
        listStatus: items.length ? 'success' : 'empty',
        listLoadFailed: false,
        ...(items.length ? {} : standbyContentFields()),
      });
      return true;
    } catch (error) {
      if (seq !== this.listSeq) {
        return true;
      }
      logPageLoadIssue('services-insights', error);
      if (!keepContent) {
        const { emptyTitle, emptyDesc, errorText } = friendlyUnavailablePageData({
          description: RETRY_DESC,
        });
        this.setData({ listStatus: 'empty', listLoadFailed: true, emptyTitle, emptyDesc, errorText });
      }
      return false;
    }
  },

  onInsightTap(event: WechatMiniprogram.TouchEvent) {
    const { id, gating } = event.currentTarget.dataset as { id?: string; gating?: boolean | string };
    if (!id) {
      return;
    }
    const isGated = gating === true || gating === 'true';
    void openInsightContent({
      id,
      gating: isGated,
      onOpenReader: (reportId) => {
        this.setData({
          readerVisible: true,
          readerReportId: reportId,
        });
      },
    });
  },

  onReaderClose() {
    this.setData({
      readerVisible: false,
      readerReportId: '',
      sharePath: '',
      shareTitle: 'KB Insights',
      shareImage: '',
    });
  },

  onExploreMore() {
    this.setData({
      listVisible: true,
      navTitle: 'KB Insights',
    });
    void this.loadInsightList();
  },

  onListBack() {
    this.setData({
      listVisible: false,
      readerVisible: false,
      readerReportId: '',
      navTitle: 'Services',
    });
  },

  onHeroTap(event: WechatMiniprogram.TouchEvent) {
    const { heroId, title, index } = event.currentTarget.dataset as {
      heroId?: string;
      title?: string;
      index?: number | string;
    };
    const cardIndex = typeof index === 'number' ? index : Number(index);
    const card =
      Number.isInteger(cardIndex) && cardIndex >= 0 ? this.data.heroCards[cardIndex] : undefined;
    const feature = resolveServiceHeroFeature(heroId || card?.id, title || card?.title);
    if (feature === 'fast-phm' && (isIdentityGuardBypassEnabled() || isEmployeeIdentity())) {
      wx.navigateTo({
        url: MY_DASHBOARD_PAGE_PATH,
        fail: () => wx.redirectTo({ url: MY_DASHBOARD_PAGE_PATH }),
      });
      return;
    }
    if (feature === 'digital-cbm' || feature === 'fast-phm') {
      openServiceFeatureIntro(feature);
      return;
    }
    this.onComingSoon();
  },

  onComingSoon() {
    wx.showToast({
      title: COMING_SOON_TOAST,
      icon: 'none',
    });
  },
});
