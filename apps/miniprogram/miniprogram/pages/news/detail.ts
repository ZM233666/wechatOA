import { runPullDownRefresh, showRefreshFailed } from '../../utils/pull-refresh';
import { getApiBaseUrl } from '../../config/env';
import { getNewsDetail, peekNewsDetail, type NewsDetailView } from '../../services/news.service';
import { RequestError } from '../../types/api';
import { fallbackImageUrl } from '../../utils/format';
import { friendlyUnavailablePageData } from '../../utils/friendly-page-error';

Page({
  pageAlive: true,
  requesting: false,

  data: {
    apiBaseUrl: getApiBaseUrl(),
    newsId: '',
    news: null as NewsDetailView | null,
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'not-found' | 'error',
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
    favorited: false,
  },

  onLoad(query: Record<string, string | undefined>) {
    this.pageAlive = true;
    this.setData({ newsId: query.id ?? '' });
    void this.loadDetail();
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadDetail(true));
  },

  onUnload() {
    this.pageAlive = false;
  },

  onShareAppMessage() {
    const news = this.data.news;
    if (!news) {
      return {
        title: '新闻详情',
        path: '/pages/news/index',
      };
    }
    return {
      title: news.shareTitle || news.title,
      path: `/pages/news/detail?id=${encodeURIComponent(news.id)}`,
      imageUrl: news.shareImage || news.image,
    };
  },

  async loadDetail(force = false) {
    if (!this.pageAlive || this.requesting) {
      return;
    }
    const id = this.data.newsId;
    if (!id) {
      this.setData({ pageStatus: 'not-found', news: null });
      return;
    }
    const cached = force ? null : peekNewsDetail(id);
    if (cached) {
      this.setData({ news: cached, pageStatus: 'success', errorText: '' });
      return;
    }
    const keepContent = Boolean(this.data.news);
    this.requesting = true;
    if (!keepContent) {
      this.setData({ pageStatus: 'loading', errorText: '', favorited: false });
    } else if (this.data.errorText) {
      this.setData({ errorText: '' });
    }
    try {
      const news = await getNewsDetail(id, force);
      if (!this.pageAlive) {
        return;
      }
      this.requesting = false;
      this.setData({
        news,
        pageStatus: 'success',
      });
    } catch (error) {
      if (!this.pageAlive) {
        return;
      }
      const status = error instanceof RequestError && error.statusCode === 404 ? 'not-found' : 'empty';
      this.requesting = false;
      if (this.data.news) {
        showRefreshFailed();
        return;
      }
      this.setData({
        ...friendlyUnavailablePageData(),
        news: null,
        pageStatus: status,
      });
    }
  },

  onRetry() {
    void this.loadDetail(true);
  },

  onCoverImageError() {
    if (!this.data.news) {
      return;
    }
    this.setData({
      news: {
        ...this.data.news,
        image: fallbackImageUrl(this.data.news.image),
      },
    });
  },

  onToggleFavorite() {
    const next = !this.data.favorited;
    this.setData({ favorited: next });
    wx.showToast({
      title: next ? '已加入收藏' : '已取消收藏',
      icon: 'none',
    });
  },
});
