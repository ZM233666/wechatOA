import { runPullDownRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import { getWetalkDetail, type WetalkItem } from '../../../services/wetalk.service';
import {
  ensureEmployeeAccess,
  getIdentitySessionSnapshot,
} from '../../../services/identity-session.service';
import { handleIdentityAccessFailure, rejectEmployeeOnlyAccess } from '../../../utils/identity-access';
import { friendlyUnavailablePageData, logPageLoadIssue } from '../../../utils/friendly-page-error';

Page({
  data: { article: null as WetalkItem | null, articleId: '', readerVisible: false, readerIssueId: '',
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error', errorText: '' },
  async onLoad(query: Record<string, string | undefined>) {
    if (!(await ensureEmployeeAccess('WeTalk'))) return;
    const id = (query.id || '').trim();
    this.setData({ articleId: id });
    if (!id) { this.setData({ pageStatus: 'empty' }); return; }
    void this.loadArticle(id);
  },
  onShow() {
    if (!getIdentitySessionSnapshot().ready) return;
    if (rejectEmployeeOnlyAccess('WeTalk')) return;
    if (this.data.articleId && this.data.pageStatus !== 'loading') void this.loadArticle(this.data.articleId);
  },
  onPullDownRefresh() {
    const { articleId, readerVisible } = this.data;
    void runPullDownRefresh(() => (articleId && !readerVisible ? this.loadArticle(articleId, true) : undefined));
  },
  onRetry() { void this.loadArticle(this.data.articleId); },
  async loadArticle(id: string, silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading', errorText: '', article: null });
    }
    try {
      const article = await getWetalkDetail('news', id);
      this.setData({ article, pageStatus: 'success' });
    } catch (error) {
      logPageLoadIssue('wetalk-detail', error);
      if (handleIdentityAccessFailure(error, { kind: 'employee', title: 'WeTalk' })) {
        return;
      }
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData(friendlyUnavailablePageData());
    }
  },
  onOpenPdf() {
    this.setData({ readerVisible: true, readerIssueId: `news:${this.data.articleId}` });
  },
  onReaderClose() { this.setData({ readerVisible: false, readerIssueId: '' }); },

});
