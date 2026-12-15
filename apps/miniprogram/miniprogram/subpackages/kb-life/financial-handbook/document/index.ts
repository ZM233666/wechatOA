import {
  getFinancialGuidanceHandbook,
  type FinancialGuidanceSectionId,
} from '../../../../services/kb-life.service';
import { friendlyUnavailablePageData, logPageLoadIssue } from '../../../../utils/friendly-page-error';
import { isIdentityAuthError, openIdentityBindingGuide, rejectNonEmployeeAccess } from '../../../../utils/identity-access';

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

  async loadSection(sectionId: FinancialGuidanceSectionId) {
    this.setData({ pageStatus: 'loading', errorText: '' });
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
      this.setData(friendlyUnavailablePageData({ title: '暂无文档' }));
    }
  },
});
