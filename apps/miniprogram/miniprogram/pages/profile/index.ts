import { syncCustomTabBar } from '../../utils/custom-tab-bar';
import {
  getStoredIdentityBinding,
  submitIdentityBinding,
  type IdentityBindingRecord,
} from '../../services/identity-binding.service';
import {
  applyIdentityBindingToSession,
  syncIdentitySession,
} from '../../services/identity-session.service';
import {
  getProfile,
  type ProfileUser,
} from '../../services/profile.service';
import { RequestError } from '../../types/api';
import { fallbackImageUrl, formatDisplayDate } from '../../utils/format';
import {
  isEmployeeIdentity,
  PROFILE_OPEN_IDENTITY_BINDING_KEY,
} from '../../utils/identity-access';
import { friendlyUnavailablePageData } from '../../utils/friendly-page-error';
import { PRIVACY_NOTICE_DOC, type PrivacyNoticeDoc } from './privacy-notice.data';
import {
  PERSONAL_INFO_LIST_INTRO,
  PERSONAL_INFO_LIST_ROWS,
  PERSONAL_INFO_LIST_TITLE,
  type PersonalInfoListRow,
} from './personal-info-list.data';

function isCompanyEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

type SettingView = 'main' | 'identity-binding' | 'privacy-notice' | 'personal-info-list';

Page({
  data: {
    settingView: 'main' as SettingView,
    navTitle: 'Setting',
    user: {
      name: '',
      titleCn: '',
      titleEn: '',
      department: '',
      role: '',
      avatar: '',
    } as ProfileUser,
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
    bindSheetVisible: false,
    bindCompanyEmail: '',
    bindVerificationCode: '',
    bindCodeSent: false,
    bindEmailError: '',
    privacyAgreed: false,
    privacyNotice: null as PrivacyNoticeDoc | null,
    privacyNoticeFromMain: false,
    showEmployeePrivacyNotice: false,
    personalInfoListTitle: '',
    personalInfoListIntro: '',
    personalInfoListRows: [] as PersonalInfoListRow[],
    identityBound: false,
    boundIdentity: null as IdentityBindingRecord | null,
    boundAtDisplay: '',
    bindSubmitting: false,
    identityBindingLoading: false,
  },

  onShow() {
    syncCustomTabBar('profile');
    if (this.consumeOpenIdentityBindingRequest()) {
      return;
    }
    const { settingView } = this.data;
    if (settingView === 'main') {
      void this.syncIdentityAndProfile();
      return;
    }
    if (settingView === 'identity-binding') {
      void this.loadIdentityBindingState();
    }
  },

  /** 无权限页「前往身份绑定」：switchTab 后打开身份绑定视图 */
  consumeOpenIdentityBindingRequest(): boolean {
    let pending = '';
    try {
      pending = String(wx.getStorageSync(PROFILE_OPEN_IDENTITY_BINDING_KEY) || '');
      if (pending) {
        wx.removeStorageSync(PROFILE_OPEN_IDENTITY_BINDING_KEY);
      }
    } catch {
      pending = '';
    }
    if (!pending) {
      return false;
    }
    this.setData({
      settingView: 'identity-binding',
      navTitle: '身份绑定',
      bindCompanyEmail: '',
      bindVerificationCode: '',
      bindCodeSent: false,
      bindEmailError: '',
      privacyAgreed: false,
      bindSheetVisible: false,
    });
    void this.loadIdentityBindingState();
    return true;
  },

  refreshEmployeePrivacyMenu() {
    this.setData({
      showEmployeePrivacyNotice: isEmployeeIdentity(),
    });
  },

  applyIdentityBindingRecord(record: IdentityBindingRecord | null) {
    if (!record) {
      this.setData({
        identityBound: false,
        boundIdentity: null,
        boundAtDisplay: '',
        showEmployeePrivacyNotice: false,
      });
      return;
    }
    this.setData({
      identityBound: true,
      boundIdentity: record,
      boundAtDisplay: record.boundAt ? formatDisplayDate(record.boundAt) : '',
      bindSheetVisible: false,
      showEmployeePrivacyNotice: isEmployeeIdentity(),
    });
  },

  async loadIdentityBindingState() {
    this.setData({ identityBindingLoading: true });
    try {
      const record = await syncIdentitySession({ force: true });
      this.applyIdentityBindingRecord(record);
    } catch {
      this.applyIdentityBindingRecord(getStoredIdentityBinding());
    } finally {
      this.setData({ identityBindingLoading: false });
    }
  },

  async syncIdentityAndProfile() {
    await Promise.all([syncIdentitySession(), this.loadProfile()]);
    this.refreshEmployeePrivacyMenu();
  },

  async loadProfile() {
    const stored = getStoredIdentityBinding();
    let keepContent = this.data.pageStatus === 'success';
    if (!keepContent && stored?.displayName) {
      keepContent = true;
      this.setData({
        pageStatus: 'success',
        errorText: '',
        showEmployeePrivacyNotice: isEmployeeIdentity(),
        user: {
          ...this.data.user,
          name: stored.displayName,
          titleCn: stored.roleLabel,
          department: stored.department,
        },
      });
    } else if (!keepContent) {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const result = await getProfile();
      this.setData({
        user: result.user,
        pageStatus: 'success',
        showEmployeePrivacyNotice: isEmployeeIdentity(),
      });
    } catch {
      this.refreshEmployeePrivacyMenu();
      if (keepContent) {
        return;
      }
      this.setData({
        ...friendlyUnavailablePageData(),
      });
    }
  },

  onSettingBack() {
    if (this.data.settingView === 'privacy-notice') {
      if (this.data.privacyNoticeFromMain) {
        this.setData({
          settingView: 'main',
          navTitle: 'Setting',
          privacyNoticeFromMain: false,
        });
        this.refreshEmployeePrivacyMenu();
        return;
      }
      this.setData({
        settingView: 'identity-binding',
        navTitle: '身份绑定',
        privacyNoticeFromMain: false,
      });
      return;
    }
    if (this.data.settingView === 'personal-info-list') {
      this.setData({
        settingView: 'main',
        navTitle: 'Setting',
      });
      return;
    }
    const stored = getStoredIdentityBinding();
    this.setData({
      settingView: 'main',
      navTitle: 'Setting',
      bindSheetVisible: false,
      bindCompanyEmail: '',
      bindEmailError: '',
      privacyAgreed: false,
      privacyNoticeFromMain: false,
      showEmployeePrivacyNotice: isEmployeeIdentity(),
      ...(stored
        ? {
            pageStatus: 'success' as const,
            user: {
              ...this.data.user,
              name: stored.displayName || stored.companyEmail,
              titleCn: stored.roleLabel,
              department: stored.department,
            },
          }
        : {}),
    });
    void this.loadProfile();
  },

  onOpenPrivacyNotice() {
    this.setData({
      settingView: 'privacy-notice',
      navTitle: '个人信息保护告知书',
      privacyNoticeFromMain: false,
      ...(this.data.privacyNotice ? {} : { privacyNotice: PRIVACY_NOTICE_DOC }),
    });
  },

  onEmployeePrivacyNoticeTap() {
    if (!isEmployeeIdentity()) {
      return;
    }
    this.setData({
      settingView: 'privacy-notice',
      navTitle: '克诺尔轨道',
      privacyNoticeFromMain: true,
      ...(this.data.privacyNotice ? {} : { privacyNotice: PRIVACY_NOTICE_DOC }),
    });
  },

  onPersonalInfoListTap() {
    this.setData({
      settingView: 'personal-info-list',
      navTitle: '克诺尔轨道',
      ...(this.data.personalInfoListRows.length
        ? {}
        : {
            personalInfoListTitle: PERSONAL_INFO_LIST_TITLE,
            personalInfoListIntro: PERSONAL_INFO_LIST_INTRO,
            personalInfoListRows: PERSONAL_INFO_LIST_ROWS,
          }),
    });
  },

  onIdentityBindingTap() {
    this.setData({
      settingView: 'identity-binding',
      navTitle: '身份绑定',
      bindCompanyEmail: '',
      bindEmailError: '',
      privacyAgreed: false,
    });
    void this.loadIdentityBindingState();
  },

  onBindTap() {
    if (this.data.identityBound || this.data.bindSheetVisible) {
      return;
    }
    this.setData({
      bindSheetVisible: true,
      bindVerificationCode: '',
      bindCodeSent: false,
      bindEmailError: '',
      privacyAgreed: false,
    });
  },

  onCloseBindSheet() {
    this.setData({
      bindSheetVisible: false,
      bindVerificationCode: '',
      bindCodeSent: false,
      bindEmailError: '',
      privacyAgreed: false,
    });
  },

  onTogglePrivacyAgree() {
    this.setData({
      privacyAgreed: !this.data.privacyAgreed,
      bindEmailError: '',
    });
  },

  onBindEmailInput(event: WechatMiniprogram.Input) {
    this.setData({
      bindCompanyEmail: event.detail.value,
      bindVerificationCode: '',
      bindCodeSent: false,
      bindEmailError: '',
    });
  },

  onBindCodeInput(event: WechatMiniprogram.Input) {
    this.setData({
      bindVerificationCode: event.detail.value,
      bindEmailError: '',
    });
  },

  async onSubmitBindEmail() {
    if (!this.data.privacyAgreed) {
      this.setData({ bindEmailError: '请先阅读并同意《个人信息保护告知书》' });
      return;
    }
    const email = this.data.bindCompanyEmail.trim();
    if (!email) {
      this.setData({ bindEmailError: '请输入登记邮箱' });
      return;
    }
    if (!isCompanyEmail(email)) {
      this.setData({ bindEmailError: '请输入有效的邮箱地址' });
      return;
    }
    if (this.data.bindSubmitting) {
      return;
    }
    this.setData({ bindSubmitting: true, bindEmailError: '' });
    try {
      const record = await submitIdentityBinding(
        email,
        this.data.bindVerificationCode.trim() || undefined,
      );
      applyIdentityBindingToSession(record);
      this.applyIdentityBindingRecord(record);
      this.setData({
        bindCompanyEmail: '',
        bindVerificationCode: '',
        bindCodeSent: false,
        pageStatus: 'success',
        user: {
          ...this.data.user,
          name: record.displayName || record.companyEmail,
          titleCn: record.roleLabel,
          department: record.department,
        },
      });
      wx.showToast({
        title: '绑定成功',
        icon: 'success',
      });
      void this.loadProfile();
    } catch (error) {
      const codeRequired = error instanceof RequestError && error.code === 'CODE_REQUIRED';
      this.setData({
        bindEmailError: codeRequired
          ? ''
          : error instanceof RequestError
            ? error.message
            : '绑定失败，请稍后重试',
        bindCodeSent: codeRequired || this.data.bindCodeSent,
      });
    } finally {
      this.setData({ bindSubmitting: false });
    }
  },

  onAvatarError() {
    const { user } = this.data;
    if (!user) {
      return;
    }
    this.setData({
      user: {
        ...user,
        avatar: fallbackImageUrl(user.avatar),
      },
    });
  },
});
