import { runPullDownRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import { buildServiceFeatureIntroUrl } from '../../../constants/routes';
import { isIdentityGuardBypassEnabled } from '../../../config/env';
import { getMyDashboardModules, type MyDashboardModule } from '../../../services/services.service';
import { isEmployeeIdentity } from '../../../utils/identity-access';

Page({
  data: {
    modules: [] as MyDashboardModule[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    errorText: '',
    emptyTitle: '',
    emptyDesc: '',
  },

  onLoad() {
    if (!isIdentityGuardBypassEnabled() && !isEmployeeIdentity()) {
      wx.redirectTo({ url: buildServiceFeatureIntroUrl('fast-phm') });
      return;
    }
    void this.loadModules();
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadModules(true));
  },

  async loadModules(silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const modules = await getMyDashboardModules();
      if (!modules.length) {
        this.setData({
          modules: [],
          pageStatus: 'empty',
          emptyTitle: '暂无系统模块',
          emptyDesc: '当前没有可选择的 Dashboard。',
        });
        return;
      }
      this.setData({
        modules,
        pageStatus: 'success',
      });
    } catch {
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData({
        modules: [],
        pageStatus: 'error',
        emptyTitle: '模块暂时无法加载',
        emptyDesc: '请稍后重试。',
      });
    }
  },

  onModuleTap(event: WechatMiniprogram.TouchEvent) {
    const { id, title } = event.currentTarget.dataset as { id?: string; title?: string };
    if (id === 'fast-phm' || id === 'ftq-system') {
      wx.navigateTo({ url: buildServiceFeatureIntroUrl(id, { introOnly: true }) });
      return;
    }
    const name = title?.trim() || '该系统模块';
    wx.showModal({
      title: name,
      content: `${name}用于了解该系统的用途与关注重点。本页提供模块说明。`,
      showCancel: false,
      confirmText: '知道了',
    });
  },
});
