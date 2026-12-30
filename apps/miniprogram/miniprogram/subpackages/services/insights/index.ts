import { runPullDownRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import { getInsightReports, type InsightCover } from '../../../services/services.service';
import { ensureEmployeeAccess } from '../../../services/identity-session.service';
import { openInsightContent } from '../../../utils/insights';
import { handleIdentityAccessFailure } from '../../../utils/identity-access';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../../utils/friendly-page-error';

Page({
  data: {
    items: [] as InsightCover[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    loadFailed: false,
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
    readerVisible: false,
    readerReportId: '',
    shareTitle: 'KB Insights',
    shareImage: '',
    sharePath: '',
  },

  async onLoad() {
    if (!(await ensureEmployeeAccess('KB Insights'))) {
      return;
    }
    void this.loadInsights();
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => {
      if (this.data.readerVisible) {
        return;
      }
      return this.loadInsights(true);
    }, ['insight:']);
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
      title: 'KB Insights',
      path: '/subpackages/services/insights/index',
    };
  },

  async loadInsights(silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading', loadFailed: false });
    }
    try {
      const items = await getInsightReports();
      this.setData({
        items,
        loadFailed: false,
        pageStatus: items.length ? 'success' : 'empty',
        ...(items.length ? { emptyTitle: '', emptyDesc: '' } : standbyContentFields()),
      });
    } catch (error) {
      logPageLoadIssue('insights', error);
      if (handleIdentityAccessFailure(error, { title: 'KB Insights' })) {
        return;
      }
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData({
        loadFailed: true,
        ...friendlyUnavailablePageData({ description: '点击重试' }),
      });
    }
  },

  onRetry() {
    if (this.data.loadFailed) {
      void this.loadInsights();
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
});
