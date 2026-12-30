import { runPullDownRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import {
  getFinancialGuidanceHandbook,
  type FinancialGuidanceSectionView,
} from '../../../services/kb-life.service';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../../utils/friendly-page-error';
import { isIdentityAuthError, openIdentityBindingGuide, rejectNonEmployeeAccess } from '../../../utils/identity-access';

Page({
  data: {
    title: '',
    edition: '',
    introCn: '',
    introEn: '',
    sections: [] as FinancialGuidanceSectionView[],
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    errorText: '',
  },

  navLocked: false,
  navLockTimer: 0 as number,

  onLoad() {
    if (rejectNonEmployeeAccess('Financial Handbook')) {
      return;
    }
    void this.loadHandbook();
  },

  onShow() {
    this.navLocked = true;
    if (this.navLockTimer) {
      clearTimeout(this.navLockTimer);
    }
    this.navLockTimer = setTimeout(() => {
      this.navLocked = false;
      this.navLockTimer = 0;
    }, 350) as unknown as number;
  },

  onUnload() {
    if (this.navLockTimer) {
      clearTimeout(this.navLockTimer);
      this.navLockTimer = 0;
    }
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadHandbook(true), ['kb-life:financial-handbook']);
  },

  async loadHandbook(silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const result = await getFinancialGuidanceHandbook();
      const empty =
        !(result.introCn || '').trim() &&
        !(result.introEn || '').trim() &&
        result.sections.length === 0;
      this.setData({
        title: result.title,
        edition: result.edition,
        introCn: result.introCn,
        introEn: result.introEn,
        sections: result.sections,
        pageStatus: empty ? 'empty' : 'success',
        ...(empty ? standbyContentFields() : {}),
      });
    } catch (error) {
      logPageLoadIssue('financial-handbook', error);
      if (isIdentityAuthError(error)) {
        openIdentityBindingGuide('Guidance Docs');
        return;
      }
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData({
        pageStatus: 'empty',
        ...friendlyUnavailablePageData(),
      });
    }
  },

  onSectionTap(event: WechatMiniprogram.TouchEvent) {
    if (this.navLocked) {
      return;
    }
    const { id } = event.currentTarget.dataset as { id?: string };
    if (id !== 'notes' && id !== 'manual') {
      return;
    }
    this.navLocked = true;
    wx.navigateTo({
      url: `/subpackages/kb-life/financial-handbook/document/index?section=${id}`,
      complete: () => {
        setTimeout(() => {
          this.navLocked = false;
        }, 350);
      },
    });
  },
});
