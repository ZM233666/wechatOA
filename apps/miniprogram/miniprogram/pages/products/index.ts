import {
  isLanguageOnlyNavigation,
  webViewUrlOnHost,
  withWebViewCacheBust,
} from './webview-language';
import { logWarn } from '../../utils/logger';

const PRODUCT_HOST = 'kb-rail-yrvnkhkr.sealosgzg.site';
const PRODUCT_PORTFOLIO_URL =
  'https://kb-rail-yrvnkhkr.sealosgzg.site/zh/cn/portfolio/products-and-systems/';
const PAGE_PATH = '/pages/products/index';

Page({
  data: {
    url: '',
  },

  currentUrl: PRODUCT_PORTFOLIO_URL,
  replacedLanguage: false,

  onLoad(query: Record<string, string | undefined>) {
    const requested = query.src ? decodeURIComponent(query.src) : '';
    const baseUrl = webViewUrlOnHost(requested, PRODUCT_HOST, PRODUCT_PORTFOLIO_URL);
    const url = withWebViewCacheBust(baseUrl);
    this.currentUrl = baseUrl;
    this.replacedLanguage = Boolean(requested);
    this.setData({ url });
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

  onWebViewError(event: WechatMiniprogram.WebviewError) {
    logWarn('webview-products', 'load error', event.detail);
    wx.showToast({ title: '页面加载失败，请返回重试', icon: 'none' });
  },
});
