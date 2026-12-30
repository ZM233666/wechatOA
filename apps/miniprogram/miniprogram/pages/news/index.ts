import { runPullDownRefresh } from '../../utils/pull-refresh';
import {
  getNewsList,
  prefetchNewsDetails,
  type NewsListItemView,
} from '../../services/news.service';
import { getApiBaseUrl } from '../../config/env';
import { fallbackImageUrl } from '../../utils/format';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../utils/friendly-page-error';

Page({
  data: {
    apiBaseUrl: getApiBaseUrl(),
    newsList: [] as NewsListItemView[],
    keyword: '',
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    errorText: '',
    page: 1,
    hasNext: false,
    loadingMore: false,
    listRefreshing: false,
  },

  pageAlive: true,
  requesting: false,

  onLoad() {
    this.pageAlive = true;
    void this.bootstrap();
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadNews(true, true));
  },

  onUnload() {
    this.pageAlive = false;
  },

  onReachBottom() {
    if (
      !this.pageAlive ||
      this.data.pageStatus !== 'success' ||
      !this.data.hasNext ||
      this.data.loadingMore ||
      this.requesting
    ) {
      return;
    }
    void this.loadNews(false);
  },

  async bootstrap() {
    void this.loadNews(true);
  },

  async loadNews(reset: boolean, fromPullDown = false) {
    if (!this.pageAlive || this.requesting) {
      return;
    }
    this.requesting = true;
    const keepList = reset && this.data.newsList.length > 0;
    const previousPage = this.data.page;
    const previousHasNext = this.data.hasNext;
    if (reset) {
      this.data.hasNext = false;
      this.data.loadingMore = false;
      this.setData(
        keepList
          ? {
              listRefreshing: !fromPullDown,
              errorText: '',
              page: 1,
              hasNext: false,
              loadingMore: false,
            }
          : {
              listRefreshing: false,
              pageStatus: 'loading',
              errorText: '',
              page: 1,
              newsList: [],
              hasNext: false,
              loadingMore: false,
            },
      );
    } else {
      this.data.loadingMore = true;
      this.setData({ loadingMore: true });
    }
    try {
      const page = reset ? 1 : this.data.page + 1;
      const result = await getNewsList({
        page,
        pageSize: 5,
        keyword: this.data.keyword.trim() || undefined,
      });
      if (!this.pageAlive) {
        return;
      }
      const newsList = reset ? result.items : this.data.newsList.concat(result.items);
      this.requesting = false;
      this.data.loadingMore = false;
      this.data.hasNext = result.hasNext;
      this.setData({
        newsList,
        page: result.page,
        hasNext: result.hasNext,
        loadingMore: false,
        listRefreshing: false,
        pageStatus: newsList.length === 0 ? 'empty' : 'success',
        ...(newsList.length === 0
          ? !this.data.keyword.trim()
            ? standbyContentFields()
            : { emptyTitle: '暂无匹配资讯', emptyDesc: '换个关键词再试试', errorText: '' }
          : { emptyTitle: '', emptyDesc: '', errorText: '' }),
      });
      prefetchNewsDetails(result.items.slice(0, 3).map((item) => item.id));
    } catch (error) {
      if (!this.pageAlive) {
        return;
      }
      this.requesting = false;
      this.data.loadingMore = false;
      if (keepList) {
        this.setData({
          loadingMore: false,
          listRefreshing: false,
          page: previousPage,
          hasNext: previousHasNext,
        });
        wx.showToast({ title: '刷新失败，请稍后重试', icon: 'none' });
        return;
      }
      if (reset) {
        logPageLoadIssue('news-list', error);
      }
      this.setData({
        loadingMore: false,
        listRefreshing: false,
        ...(reset ? friendlyUnavailablePageData() : {}),
      });
    }
  },

  onSearchInput(event: WechatMiniprogram.Input) {
    this.setData({ keyword: event.detail.value });
  },

  onSearch() {
    void this.loadNews(true);
  },

  onRetry() {
    void this.loadNews(true);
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
});
