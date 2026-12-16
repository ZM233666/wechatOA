import { DIGITAL_CBM_URL } from '../../../constants/digital-cbm';
import { buildServiceFeatureIntroUrl } from '../../../constants/service-feature-copy';
import { isIdentityGuardBypassEnabled } from '../../../config/env';
import { isEmployeeIdentity } from '../../../utils/identity-access';
import { logWarn } from '../../../utils/logger';

Page({
  data: {
    url: '',
  },

  onLoad() {
    if (!isIdentityGuardBypassEnabled() && !isEmployeeIdentity()) {
      wx.redirectTo({ url: buildServiceFeatureIntroUrl('digital-cbm') });
      return;
    }
    if (!DIGITAL_CBM_URL) {
      wx.redirectTo({ url: buildServiceFeatureIntroUrl('digital-cbm') });
      return;
    }
    const sep = DIGITAL_CBM_URL.includes('?') ? '&' : '?';
    this.setData({ url: `${DIGITAL_CBM_URL}${sep}_t=${Date.now()}` });
  },

  onWebViewError(event: WechatMiniprogram.WebviewError) {
    logWarn('webview-digital-cbm', 'load error', event.detail);
    wx.showToast({ title: '页面加载失败，请返回重试', icon: 'none' });
  },
});
