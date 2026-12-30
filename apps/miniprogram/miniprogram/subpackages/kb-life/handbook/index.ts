import { runPullDownRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import { getEmployeeHandbook } from '../../../services/kb-life.service';
import { RequestError } from '../../../types/api';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../../utils/friendly-page-error';
import { isIdentityAuthError, openIdentityBindingGuide, rejectNonEmployeeAccess } from '../../../utils/identity-access';
import { openRemotePdf } from '../../../utils/open-remote-pdf';

Page({
  data: {
    title: '',
    edition: '',
    introCn: '',
    introEn: '',
    pdfUrl: '',
    pageStatus: 'loading' as 'loading' | 'success' | 'empty',
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
  },

  opening: false,

  onLoad() {
    if (rejectNonEmployeeAccess('Emp Handbook')) {
      return;
    }
    void this.loadHandbook();
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadHandbook(true), ['kb-life:handbook']);
  },

  async loadHandbook(silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const handbook = await getEmployeeHandbook();
      if (!handbook.pdfUrl) {
        this.setData({ pageStatus: 'empty', ...standbyContentFields() });
        return;
      }
      this.setData({
        title: handbook.title,
        edition: handbook.edition,
        introCn: handbook.introCn,
        introEn: handbook.introEn,
        pdfUrl: handbook.pdfUrl,
        pageStatus: 'success',
      });
    } catch (error) {
      logPageLoadIssue('handbook', error);
      if (isIdentityAuthError(error)) {
        openIdentityBindingGuide('Emp Handbook');
        return;
      }
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData(friendlyUnavailablePageData());
    }
  },

  async onOpenPdf() {
    if (this.opening || !this.data.pdfUrl) {
      return;
    }
    this.opening = true;
    try {
      await openRemotePdf(this.data.pdfUrl);
    } catch (error) {
      const message =
        error instanceof RequestError && error.message ? error.message : 'PDF 打开失败，请稍后重试';
      wx.showToast({ title: message, icon: 'none' });
    } finally {
      this.opening = false;
    }
  },
});
