import { logWarn } from '../../../utils/logger';

const OPEN_POSITIONS_URL =
  'https://knorr-bremse.tupu360.com/position/list?enter=menu&type=TOTALRUITMENT&lang=zh_CN';

Page({
  data: {
    url: OPEN_POSITIONS_URL,
  },

  onWebViewError(event: WechatMiniprogram.WebviewError) {
    logWarn('webview-open-positions', 'load error', event.detail);
    wx.showToast({ title: '页面加载失败，请返回重试', icon: 'none' });
  },
});
