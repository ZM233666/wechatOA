import { runPullDownRefresh, showRefreshFailed } from '../../utils/pull-refresh';
import { syncCustomTabBar } from '../../utils/custom-tab-bar';
import { getApiBaseUrl } from '../../config/env';
import { getHome, readPersistedHomeView } from '../../services/home.service';
import { prefetchNewsDetails } from '../../services/news.service';
import { preDownloadSubpackage, preDownloadSubpackagesOnWifi } from '../../utils/preload';
import type { HomeBanner, HomeData, NewsSummary, QuickEntry } from '../../types/home';
import { fallbackImageUrl } from '../../utils/format';
import { friendlyUnavailablePageData, logPageLoadIssue } from '../../utils/friendly-page-error';

const ENTRY_PATHS: Record<string, string> = {
  news: '/pages/news/index',
  brand: '/pages/brand/index',
  product: '/pages/products/index',
  cases: '/pages/cases/index',
};

const ENTRY_PACKAGES: Record<string, string> = {
  news: 'news',
  brand: 'brand',
  product: 'products',
  cases: 'cases',
};

function isMiniProgramPagePath(url: string): boolean {
  return url.startsWith('/pages/') || url.startsWith('/subpackages/');
}

Page({
  pageAlive: true,
  requesting: false,

  data: {
    apiBaseUrl: getApiBaseUrl(),
    newsStatus: null as HomeData['newsStatus'] | null,
    banners: [] as HomeBanner[],
    entries: [] as QuickEntry[],
    newsList: [] as NewsSummary[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    errorText: '',
  },

  onLoad() {
    this.pageAlive = true;
    const persisted = readPersistedHomeView();
    if (persisted) {
      const empty =
        persisted.banners.length === 0 &&
        persisted.entries.length === 0 &&
        persisted.newsList.length === 0;
      this.setData({
        newsStatus: persisted.newsStatus,
        banners: persisted.banners,
        entries: persisted.entries,
        newsList: persisted.newsList,
        pageStatus: empty ? 'empty' : 'success',
      });
    }
    void this.loadHome(Boolean(persisted));
  },

  onShow() {
    syncCustomTabBar('home');
    if (this.data.pageStatus === 'success') {
      void this.loadHome(true);
    } else if (this.data.pageStatus === 'empty') {
      void this.loadHome(false);
    }
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadHome(true, true), ['home:']);
  },

  onUnload() {
    this.pageAlive = false;
  },

  async loadHome(silent = false, fromPullDown = false) {
    if (!this.pageAlive || this.requesting) {
      return;
    }
    this.requesting = true;
    const keepContent = silent || this.data.pageStatus === 'success';
    if (!keepContent) {
      this.setData({ pageStatus: 'loading', errorText: '' });
    } else if (this.data.errorText) {
      this.setData({ errorText: '' });
    }
    try {
      const home = await getHome();
      if (!this.pageAlive) {
        return;
      }
      const empty = home.banners.length === 0 && home.entries.length === 0 && home.newsList.length === 0;
      this.setData({
        newsStatus: home.newsStatus,
        banners: home.banners,
        entries: home.entries,
        newsList: home.newsList,
        pageStatus: empty ? 'empty' : 'success',
      });
      prefetchNewsDetails(home.newsList.slice(0, 3).map((item) => item.id));
      preDownloadSubpackagesOnWifi(['news', 'brand']);
    } catch (error) {
      if (!this.pageAlive) {
        return;
      }
      logPageLoadIssue('home', error);
      if (keepContent && fromPullDown) {
        showRefreshFailed();
      }
      if (!keepContent) {
        this.setData({
          pageStatus: 'empty',
          ...friendlyUnavailablePageData(),
        });
      }
    } finally {
      if (this.pageAlive) {
        this.requesting = false;
      }
    }
  },

  onRetry() {
    void this.loadHome();
  },

  onBannerImageError(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    this.setData({
      banners: this.data.banners.map((item) =>
        item.id === id ? { ...item, image: fallbackImageUrl(item.image) } : item,
      ),
    });
  },

  onEntryImageError(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    this.setData({
      entries: this.data.entries.map((item) =>
        item.id === id ? { ...item, icon: fallbackImageUrl(item.icon) } : item,
      ),
    });
  },

  onNewsImageError(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    this.setData({
      newsList: this.data.newsList.map((item) =>
        item.id === id ? { ...item, image: fallbackImageUrl(item.image) } : item,
      ),
    });
  },

  onBannerTap(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    const banner = this.data.banners.find((item) => item.id === id);
    if (!banner) {
      return;
    }
    if (banner.newsId) {
      wx.navigateTo({
        url: `/pages/news/detail?id=${banner.newsId}`,
      });
      return;
    }
    if (banner.targetUrl && isMiniProgramPagePath(banner.targetUrl)) {
      wx.navigateTo({ url: banner.targetUrl });
    }
  },

  onEntryTouchStart(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    const packageName = id ? ENTRY_PACKAGES[id] : undefined;
    if (packageName) {
      preDownloadSubpackage(packageName);
    }
  },

  onEntryTap(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    const path = id ? ENTRY_PATHS[id] : undefined;
    if (!path) {
      return;
    }
    wx.navigateTo({ url: path });
  },

  onNewsTouchStart(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    prefetchNewsDetails([id]);
  },

  onNewsTap(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    prefetchNewsDetails([id]);
    wx.navigateTo({
      url: `/pages/news/detail?id=${id}`,
    });
  },

  onNewsMore() {
    wx.navigateTo({
      url: '/pages/news/index',
    });
  },
});
