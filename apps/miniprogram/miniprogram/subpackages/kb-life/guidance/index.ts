import { runPullDownRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import { getGuidanceDocuments } from '../../../services/kb-life.service';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../../utils/friendly-page-error';
import { isIdentityAuthError, openIdentityBindingGuide, rejectNonEmployeeAccess } from '../../../utils/identity-access';

Page({
  data: {
    items: [] as Array<{
      id: string;
      title: string;
      subtitle: string;
      icon: string;
      iconBg: string;
      path: string;
    }>,
    pageStatus: 'loading' as 'loading' | 'success' | 'empty',
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
  },

  navLocked: false,
  navLockTimer: 0 as number,

  onLoad() {
    if (rejectNonEmployeeAccess('Guidance Documents')) {
      return;
    }
    void this.loadItems();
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
    void runPullDownRefresh(() => this.loadItems(true));
  },

  async loadItems(silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const result = await getGuidanceDocuments();
      const empty = result.items.length === 0;
      this.setData({
        items: result.items,
        pageStatus: empty ? 'empty' : 'success',
        ...(empty ? standbyContentFields() : { emptyTitle: '', emptyDesc: '' }),
      });
    } catch (error) {
      logPageLoadIssue('guidance', error);
      if (isIdentityAuthError(error)) {
        openIdentityBindingGuide('Guidance Docs');
        return;
      }
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData(friendlyUnavailablePageData());
    }
  },

  onItemTap(event: WechatMiniprogram.TouchEvent) {
    if (this.navLocked) {
      return;
    }
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    const target = this.data.items.find((item) => item.id === id);
    if (!target?.path) {
      return;
    }
    this.navLocked = true;
    wx.navigateTo({
      url: target.path,
      complete: () => {
        setTimeout(() => {
          this.navLocked = false;
        }, 350);
      },
    });
  },
});
