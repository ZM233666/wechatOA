import { buildServiceFeatureIntroUrl } from '../../../constants/routes';
import { isIdentityGuardBypassEnabled } from '../../../config/env';
import { getMyDashboardModules, type MyDashboardModule } from '../../../services/services.service';
import { isEmployeeIdentity } from '../../../utils/identity-access';

const MODULE_DESCRIPTIONS: Record<string, string> = {
  'ftq-system':
    'FTQ System 面向一次合格质量，汇总质量结果，帮助团队了解产品与过程的一次通过情况，并识别需要改进的环节。',
};

Page({
  data: {
    modules: [] as MyDashboardModule[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    errorText: '',
  },

  onLoad() {
    if (!isIdentityGuardBypassEnabled() && !isEmployeeIdentity()) {
      wx.redirectTo({ url: buildServiceFeatureIntroUrl('fast-phm') });
      return;
    }
    void this.loadModules();
  },

  async loadModules() {
    this.setData({ pageStatus: 'loading', errorText: '' });
    try {
      const modules = await getMyDashboardModules();
      if (!modules.length) {
        wx.redirectTo({ url: buildServiceFeatureIntroUrl('fast-phm') });
        return;
      }
      this.setData({
        modules,
        pageStatus: 'success',
      });
    } catch {
      wx.redirectTo({ url: buildServiceFeatureIntroUrl('fast-phm') });
    }
  },

  onModuleTap(event: WechatMiniprogram.TouchEvent) {
    const { id, title } = event.currentTarget.dataset as { id?: string; title?: string };
    if (id === 'fast-phm') {
      wx.navigateTo({ url: buildServiceFeatureIntroUrl('fast-phm') });
      return;
    }
    const name = title?.trim() || '该系统模块';
    wx.showModal({
      title: name,
      content:
        (id && MODULE_DESCRIPTIONS[id]) ||
        `${name}用于了解该系统的用途与关注重点。本页提供模块说明。`,
      showCancel: false,
      confirmText: '知道了',
    });
  },
});
