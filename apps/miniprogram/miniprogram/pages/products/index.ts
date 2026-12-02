/**
 * 临时版产品介绍：用 web-view 打开产品页。
 * 原小程序内页面保存在同目录 index.backup.ts.txt / index.backup.wxml.txt，
 * 恢复时分别覆盖 index.ts 与 index.wxml。样式仍在 index.wxss。
 */
import { isLanguageOnlyNavigation, webViewUrlOnHost } from '../../utils/webview-language';

const PRODUCT_HOST = 'kb-rail-yrvnkhkr.sealosgzg.site';
const PRODUCT_PORTFOLIO_URL =
  'https://kb-rail-yrvnkhkr.sealosgzg.site/zh/cn/portfolio/products-and-systems/';
const PAGE_PATH = '/pages/products/index';

Page({
  data: {
    url: PRODUCT_PORTFOLIO_URL,
  },

  currentUrl: PRODUCT_PORTFOLIO_URL,
  replacedLanguage: false,

  onLoad(query: Record<string, string | undefined>) {
    const requested = query.src ? decodeURIComponent(query.src) : '';
    const url = webViewUrlOnHost(requested, PRODUCT_HOST, PRODUCT_PORTFOLIO_URL);
    this.currentUrl = url;
    this.replacedLanguage = Boolean(requested);
    if (url !== this.data.url) {
      this.setData({ url });
    }
  },

  onWebViewLoad(event: WechatMiniprogram.WebviewLoad) {
    const nextUrl = event.detail.src;
    if (!nextUrl || nextUrl === this.currentUrl) {
      return;
    }
    if (this.replacedLanguage || !isLanguageOnlyNavigation(this.currentUrl, nextUrl)) {
      this.currentUrl = nextUrl;
      return;
    }
    this.replacedLanguage = true;
    wx.redirectTo({
      url: `${PAGE_PATH}?src=${encodeURIComponent(nextUrl)}`,
    });
  },
});
