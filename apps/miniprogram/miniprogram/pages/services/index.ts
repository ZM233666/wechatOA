import { syncCustomTabBar } from '../../utils/custom-tab-bar';
import { isIdentityGuardBypassEnabled } from '../../config/env';
import { COMING_SOON_TOAST, MY_DASHBOARD_PAGE_PATH } from '../../constants/routes';
import { isEmployeeIdentity } from '../../utils/identity-access';
import {
  enrichHeroCardsOnlineStatus,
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

Page({
  data: {
    heroCards: [] as ServiceHeroCard[],
    insightCovers: [] as InsightCover[],
    insightItems: [] as InsightCover[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    listStatus: 'idle' as 'idle' | 'loading' | 'success' | 'empty' | 'error',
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
      const empty = persisted.heroCards.length === 0 && persisted.insightCovers.length === 0;
      this.setData({
        heroCards: persisted.heroCards,
        insightCovers: persisted.insightCovers,
        pageStatus: empty ? 'empty' : 'success',
      });
    }
    void this.loadServices(Boolean(persisted));
  },

  onUnload() {
    unbindIdentitySessionRefresh(this);
  },

  onShow() {
    syncCustomTabBar('services');
    const identityChanged = refreshIfIdentitySessionChanged(this, () => {
      void this.reloadServicesForIdentity();
    });
    if (!identityChanged && this.data.pageStatus === 'empty') {
      void this.loadServices();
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

  async loadServices(silent = false) {
    const keepContent =
      silent ||
      (this.data.pageStatus === 'success' &&
        (this.data.heroCards.length > 0 || this.data.insightCovers.length > 0));
    if (!keepContent) {
      this.setData({ pageStatus: 'loading' });
    }
    try {
      const result = await getServices();
      const empty = result.heroCards.length === 0 && result.insightCovers.length === 0;
      this.setData({
        heroCards: result.heroCards,
        insightCovers: result.insightCovers,
        pageStatus: empty ? 'empty' : 'success',
        ...(empty ? standbyContentFields() : {}),
      });
    } catch (error) {
      if (!keepContent) {
        this.setData({
          pageStatus: 'empty',
          ...friendlyUnavailablePageData(),
        });
      }
    }
  },

  async loadInsightList() {
    this.setData({ listStatus: 'loading', listErrorText: '' });
    try {
      const items = await getInsightReports();
      this.setData({
        insightItems: items,
        listStatus: items.length ? 'success' : 'empty',
        ...(items.length ? {} : standbyContentFields()),
      });
    } catch (error) {
      logPageLoadIssue('services-insights', error);
      const { emptyTitle, emptyDesc, errorText } = friendlyUnavailablePageData();
      this.setData({ listStatus: 'empty', emptyTitle, emptyDesc, errorText });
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
