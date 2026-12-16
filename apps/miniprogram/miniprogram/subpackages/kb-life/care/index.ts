import { rejectNonEmployeeAccess } from '../../../utils/identity-access';
import {
  isLanguageOnlyNavigation,
  webViewUrlOnHost,
  withWebViewCacheBust,
} from './webview-language';
import { logWarn } from '../../../utils/logger';

const CARE_HOST = 'kb-china-vdfhyrjb.sealosgzg.site';
const LOCAL_ACTIVITIES_URL =
  'https://kb-china-vdfhyrjb.sealosgzg.site/zh/cn/about-us/knorr-bremse-in-china/local-activities/';
const PAGE_PATH = '/subpackages/kb-life/care/index';

Page({
  data: {
    url: '',
  },

  currentUrl: LOCAL_ACTIVITIES_URL,
  replacedLanguage: false,

  onLoad(query: Record<string, string | undefined>) {
    if (rejectNonEmployeeAccess('Employee Care')) {
      return;
    }
    const requested = query.src ? decodeURIComponent(query.src) : '';
    const baseUrl = webViewUrlOnHost(requested, CARE_HOST, LOCAL_ACTIVITIES_URL);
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
    logWarn('webview-care', 'load error', event.detail);
    wx.showToast({ title: '页面加载失败，请返回重试', icon: 'none' });
  },
});
