import { rejectNonEmployeeAccess } from '../../../utils/identity-access';

Page({
  data: {
    reportId: '',
    readerVisible: false,
    shareTitle: 'KB Insights',
    shareImage: '',
  },

  onLoad(query: Record<string, string | undefined>) {
    if (rejectNonEmployeeAccess('KB Insights')) {
      return;
    }
    const id = query.id ?? '';
    this.setData({ reportId: id });
    if (!id) {
      return;
    }
    this.setData({ readerVisible: true, reportId: id });
  },

  onReaderShareChange(event: WechatMiniprogram.CustomEvent) {
    const detail = event.detail as { title?: string; imageUrl?: string };
    this.setData({
      shareTitle: detail.title || 'KB Insights',
      shareImage: detail.imageUrl || '',
    });
  },

  onShareAppMessage() {
    const id = this.data.reportId.trim();
    return {
      title: this.data.shareTitle || 'KB Insights',
      path: id
        ? `/subpackages/services/insights/reader?id=${encodeURIComponent(id)}`
        : '/subpackages/services/insights/index',
      imageUrl: this.data.shareImage || undefined,
    };
  },

  onReaderClose() {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/services/index' }),
    });
  },
});
