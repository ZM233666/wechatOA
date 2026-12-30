import { runPullDownRefresh, showRefreshFailed } from '../../../../utils/pull-refresh';
import {
  getFinancialGuidanceHandbook,
  type FinancialGuidanceSectionId,
} from '../../../../services/kb-life.service';
import { RequestError } from '../../../../types/api';
import { friendlyUnavailablePageData, logPageLoadIssue } from '../../../../utils/friendly-page-error';
import { isIdentityAuthError, openIdentityBindingGuide, rejectNonEmployeeAccess } from '../../../../utils/identity-access';
import { openRemotePdf } from '../../../../utils/open-remote-pdf';

const NAV_TITLE: Record<FinancialGuidanceSectionId, string> = {
  notes: 'Fin Notes',
  manual: 'Fin Manual',
};

Page({
  data: {
    navTitle: 'Fin Handbook',
    sectionId: '' as FinancialGuidanceSectionId | '',
    title: '',
    subtitle: '',
    edition: '',
    introCn: '',
    introEn: '',
    pdfUrl: '',
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
  },

  opening: false,

  onLoad(query: Record<string, string | undefined>) {
    if (rejectNonEmployeeAccess('Financial Handbook')) {
      return;
    }
    const section = query.section;
    if (section !== 'notes' && section !== 'manual') {
      this.setData(friendlyUnavailablePageData({ title: '暂无文档' }));
      return;
    }
    this.setData({
      sectionId: section,
      navTitle: NAV_TITLE[section],
    });
    void this.loadSection(section);
  },

  onPullDownRefresh() {
    const sectionId = this.data.sectionId;
    void runPullDownRefresh(
      () => (sectionId ? this.loadSection(sectionId, true) : undefined),
      ['kb-life:financial-handbook'],
    );
  },

  async loadSection(sectionId: FinancialGuidanceSectionId, silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const handbook = await getFinancialGuidanceHandbook();
      const section = handbook.sections.find((item) => item.id === sectionId);
      if (!section) {
        this.setData(friendlyUnavailablePageData({ title: '暂无文档' }));
        return;
      }
      this.setData({
        title: section.title,
        subtitle: section.subtitle,
        edition: handbook.edition,
        introCn: section.introCn,
        introEn: section.introEn,
        pdfUrl: section.pdfUrl,
        pageStatus: 'success',
      });
    } catch (error) {
      logPageLoadIssue('financial-handbook-document', error);
      if (isIdentityAuthError(error)) {
        openIdentityBindingGuide('Guidance Docs');
        return;
      }
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData(friendlyUnavailablePageData({ title: '暂无文档' }));
    }
  },

  /** 在微信内直接打开 PDF 阅读（下载到临时文件后用系统文档预览查看） */
  async onOpenPdf() {
    if (this.opening) {
      return;
    }
    if (!this.data.pdfUrl) {
      wx.showToast({ title: '暂无 PDF 文件', icon: 'none' });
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
