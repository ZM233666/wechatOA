import { getInsightReports, type InsightCover } from '../../../services/services.service';
import { ensureEmployeeAccess } from '../../../services/identity-session.service';
import { openInsightContent } from '../../../utils/insights';
import { handleIdentityAccessFailure } from '../../../utils/identity-access';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../../utils/friendly-page-error';

Page({
  data: {
    items: [] as InsightCover[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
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

  async loadInsights() {
    this.setData({ pageStatus: 'loading' });
    try {
      const items = await getInsightReports();
      this.setData({
        items,
        pageStatus: items.length ? 'success' : 'empty',
        ...(items.length ? { emptyTitle: '', emptyDesc: '' } : standbyContentFields()),
      });
    } catch (error) {
      logPageLoadIssue('insights', error);
      if (handleIdentityAccessFailure(error, { title: 'KB Insights' })) {
        return;
      }
      this.setData(friendlyUnavailablePageData());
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
