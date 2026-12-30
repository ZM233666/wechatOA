import { runPullDownRefresh, showRefreshFailed } from '../../utils/pull-refresh';
import { getCaseDetail, peekCaseDetail, type ProjectCaseView } from './cases.service';
import { fallbackImageUrl } from '../../utils/format';
import { friendlyUnavailablePageData, logPageLoadIssue } from '../../utils/friendly-page-error';

Page({
  pageAlive: true,
  requesting: false,

  data: {
    caseId: '',
    item: null as ProjectCaseView | null,
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    errorText: '',
  },

  onLoad(query: Record<string, string | undefined>) {
    this.pageAlive = true;
    this.setData({ caseId: query.id ?? '' });
    void this.loadDetail();
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadDetail(true), ['cases:detail:']);
  },

  onUnload() {
    this.pageAlive = false;
  },

  async loadDetail(force = false) {
    if (!this.pageAlive || this.requesting) {
      return;
    }
    const id = this.data.caseId;
    if (!id) {
      this.setData({ pageStatus: 'empty', item: null });
      return;
    }
    const cached = force ? null : peekCaseDetail(id);
    if (cached) {
      this.setData({ item: cached, pageStatus: 'success', errorText: '' });
      return;
    }
    const keepContent = Boolean(this.data.item);
    this.requesting = true;
    if (!keepContent) {
      this.setData({ pageStatus: 'loading', errorText: '' });
    } else if (this.data.errorText) {
      this.setData({ errorText: '' });
    }
    try {
      const item = await getCaseDetail(id);
      if (!this.pageAlive) {
        return;
      }
      this.requesting = false;
      this.setData({ item, pageStatus: 'success' });
    } catch (error) {
      if (!this.pageAlive) {
        return;
      }
      this.requesting = false;
      logPageLoadIssue('case-detail', error);
      if (this.data.item) {
        showRefreshFailed();
        return;
      }
      this.setData({
        item: null,
        ...friendlyUnavailablePageData(),
      });
    }
  },

  onRetry() {
    void this.loadDetail(true);
  },

  onCoverImageError() {
    if (!this.data.item) {
      return;
    }
    this.setData({
      item: {
        ...this.data.item,
        image: fallbackImageUrl(this.data.item.image),
      },
    });
  },
});
