import { runPullDownRefresh } from '../../utils/pull-refresh';
import { getCases, prefetchCaseDetail, type ProjectCaseView } from './cases.service';
import { fallbackImageUrl } from '../../utils/format';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../utils/friendly-page-error';

Page({
  pageAlive: true,
  requesting: false,

  data: {
    cases: [] as ProjectCaseView[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    errorText: '',
    listRefreshing: false,
  },

  onLoad() {
    this.pageAlive = true;
    void this.loadCases();
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadCases(true), ['cases:list']);
  },

  onUnload() {
    this.pageAlive = false;
  },

  async loadCases(fromPullDown = false) {
    if (!this.pageAlive || this.requesting) {
      return;
    }
    this.requesting = true;
    const keepList = this.data.cases.length > 0;
    this.setData(
      keepList
        ? { listRefreshing: !fromPullDown, errorText: '' }
        : { listRefreshing: false, pageStatus: 'loading', errorText: '' },
    );
    try {
      const cases = await getCases();
      if (!this.pageAlive) {
        return;
      }
      this.requesting = false;
      this.setData({
        cases,
        listRefreshing: false,
        pageStatus: cases.length === 0 ? 'empty' : 'success',
        ...(cases.length === 0 ? standbyContentFields() : { emptyTitle: '', emptyDesc: '' }),
      });
    } catch (error) {
      if (!this.pageAlive) {
        return;
      }
      this.requesting = false;
      logPageLoadIssue('cases', error);
      if (keepList) {
        this.setData({ listRefreshing: false });
        wx.showToast({ title: '刷新失败，请稍后重试', icon: 'none' });
        return;
      }
      this.setData({
        listRefreshing: false,
        ...friendlyUnavailablePageData(),
      });
    }
  },

  onRetry() {
    void this.loadCases();
  },

  onCaseImageError(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    this.setData({
      cases: this.data.cases.map((item) =>
        item.id === id ? { ...item, image: fallbackImageUrl(item.image) } : item,
      ),
    });
  },

  onCaseTouchStart(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    prefetchCaseDetail(id);
  },

  onCaseTap(event: WechatMiniprogram.TouchEvent) {
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    prefetchCaseDetail(id);
    wx.navigateTo({
      url: `/pages/cases/detail?id=${id}`,
    });
  },
});
