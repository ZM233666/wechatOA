/**
 * 临时版本地/全球关怀：用 web-view 打开本地活动页。
 * 原小程序内页面保存在同目录 index.backup.ts.txt / index.backup.wxml.txt，
 * 恢复时分别覆盖 index.ts 与 index.wxml。样式仍在 index.wxss。
 */
import { rejectNonEmployeeAccess } from '../../../utils/identity-access';
import { isLanguageOnlyNavigation, webViewUrlOnHost } from '../../../utils/webview-language';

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
    const url = webViewUrlOnHost(requested, CARE_HOST, LOCAL_ACTIVITIES_URL);
    this.currentUrl = url;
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
});
