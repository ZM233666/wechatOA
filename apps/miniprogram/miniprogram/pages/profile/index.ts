import { runPullDownRefresh, showRefreshFailed } from '../../utils/pull-refresh';
import { syncCustomTabBar } from '../../utils/custom-tab-bar';
import {
  getStoredIdentityBinding,
  initIdentityBinding,
  submitIdentityBinding,
  type BindingVerifyMethod,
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
import { DEFAULT_USER_AVATAR } from '../../services/wechat-user.service';
import { RequestError } from '../../types/api';
import { formatDisplayDate } from '../../utils/format';
import {
  isEmployeeIdentity,
  PROFILE_OPEN_IDENTITY_BINDING_KEY,
  resolveIdentityAccessTier,
} from '../../utils/identity-access';
import { friendlyUnavailablePageData } from '../../utils/friendly-page-error';
import { PRIVACY_NOTICE_DOC, type PrivacyNoticeDoc } from './privacy-notice.data';
import {
  PERSONAL_INFO_LIST_INTRO,
  PERSONAL_INFO_LIST_ROWS,
  PERSONAL_INFO_LIST_TITLE,
  type PersonalInfoListRow,
} from './personal-info-list.data';

function isValidEntryDatePassword(value: string): boolean {
  if (!/^\d{8}$/.test(value)) {
    return false;
  }
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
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
      avatar: DEFAULT_USER_AVATAR,
    } as ProfileUser,
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
    bindSheetVisible: false,
    bindIdentifier: '',
    bindVerifyMethod: '' as '' | BindingVerifyMethod,
    bindMaskedEmail: '',
    bindVerificationCode: '',
    bindPassword: '',
    bindError: '',
    privacyAgreed: false,
    privacyNotice: null as PrivacyNoticeDoc | null,
    privacyNoticeFromMain: false,
    showEmployeePrivacyNotice: false,
    personalInfoListTitle: '',
    personalInfoListIntro: '',
    personalInfoListRows: [] as PersonalInfoListRow[],
    identityBound: false,
    boundIdentity: null as IdentityBindingRecord | null,
    showBoundEmail: false,
    showBoundEmployeeNo: false,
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

  onPullDownRefresh() {
    void runPullDownRefresh(async () => {
      const { settingView, bindSheetVisible } = this.data;
      if (settingView === 'main') {
        await syncIdentitySession({ force: true }).catch(() => undefined);
        await this.loadProfile(true);
        this.refreshEmployeePrivacyMenu();
      } else if (settingView === 'identity-binding' && !bindSheetVisible) {
        await this.loadIdentityBindingState(true);
      }
    }, ['profile:']);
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
      bindIdentifier: '',
      bindVerifyMethod: '',
      bindMaskedEmail: '',
      bindVerificationCode: '',
      bindPassword: '',
      bindError: '',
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
        showBoundEmail: false,
        showBoundEmployeeNo: false,
        boundAtDisplay: '',
        showEmployeePrivacyNotice: false,
      });
      return;
    }
    const isEmployee = resolveIdentityAccessTier(record) === 'employee';
    const showBoundEmail = Boolean(record.hasCompanyEmail && record.companyEmail);
    const showBoundEmployeeNo = Boolean(record.employeeNo && (isEmployee || !showBoundEmail));
    this.setData({
      identityBound: true,
      boundIdentity: record,
      showBoundEmail,
      showBoundEmployeeNo,
      boundAtDisplay: record.boundAt ? formatDisplayDate(record.boundAt) : '',
      bindSheetVisible: false,
      showEmployeePrivacyNotice: isEmployeeIdentity(),
    });
  },

  async loadIdentityBindingState(fromPullDown = false) {
    if (!fromPullDown) {
      this.setData({ identityBindingLoading: true });
    }
    try {
      const record = await syncIdentitySession({ force: true });
      this.applyIdentityBindingRecord(record);
    } catch {
      if (fromPullDown) {
        showRefreshFailed();
        return;
      }
      this.applyIdentityBindingRecord(getStoredIdentityBinding());
    } finally {
      this.setData({ identityBindingLoading: false });
    }
  },

  async syncIdentityAndProfile() {
    await Promise.all([syncIdentitySession(), this.loadProfile()]);
    this.refreshEmployeePrivacyMenu();
  },

  async loadProfile(fromPullDown = false) {
    const stored = getStoredIdentityBinding();
    let keepContent = this.data.pageStatus === 'success';
    const storedName = stored?.displayName || stored?.employeeNo || stored?.companyEmail || '';
    if (!keepContent && storedName && stored) {
      keepContent = true;
      this.setData({
        pageStatus: 'success',
        errorText: '',
        showEmployeePrivacyNotice: isEmployeeIdentity(),
        user: {
          ...this.data.user,
          name: storedName,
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
        if (fromPullDown) {
          showRefreshFailed();
        }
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
      bindIdentifier: '',
      bindVerifyMethod: '',
      bindMaskedEmail: '',
      bindVerificationCode: '',
      bindPassword: '',
      bindError: '',
      privacyAgreed: false,
      privacyNoticeFromMain: false,
      showEmployeePrivacyNotice: isEmployeeIdentity(),
      ...(stored
        ? {
            pageStatus: 'success' as const,
            user: {
              ...this.data.user,
              name: stored.displayName || stored.employeeNo || stored.companyEmail,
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
      bindIdentifier: '',
      bindVerifyMethod: '',
      bindMaskedEmail: '',
      bindVerificationCode: '',
      bindPassword: '',
      bindError: '',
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
      bindIdentifier: '',
      bindVerifyMethod: '',
      bindMaskedEmail: '',
      bindVerificationCode: '',
      bindPassword: '',
      bindError: '',
      privacyAgreed: false,
    });
  },

  onCloseBindSheet() {
    this.setData({
      bindSheetVisible: false,
      bindIdentifier: '',
      bindVerifyMethod: '',
      bindMaskedEmail: '',
      bindVerificationCode: '',
      bindPassword: '',
      bindError: '',
      privacyAgreed: false,
    });
  },

  onTogglePrivacyAgree() {
    this.setData({
      privacyAgreed: !this.data.privacyAgreed,
      bindError: '',
    });
  },

  onBindIdentifierInput(event: WechatMiniprogram.Input) {
    this.setData({
      bindIdentifier: event.detail.value,
      bindVerifyMethod: '',
      bindMaskedEmail: '',
      bindVerificationCode: '',
      bindPassword: '',
      bindError: '',
    });
  },

  onChangeBindIdentifier() {
    if (this.data.bindSubmitting) {
      return;
    }
    this.setData({
      bindVerifyMethod: '',
      bindMaskedEmail: '',
      bindVerificationCode: '',
      bindPassword: '',
      bindError: '',
    });
  },

  onBindCodeInput(event: WechatMiniprogram.Input) {
    this.setData({
      bindVerificationCode: event.detail.value,
      bindError: '',
    });
  },

  onBindPasswordInput(event: WechatMiniprogram.Input) {
    this.setData({
      bindPassword: event.detail.value,
      bindError: '',
    });
  },

  async onSubmitBind() {
    if (!this.data.privacyAgreed) {
      this.setData({ bindError: '请先阅读并同意《个人信息保护告知书》' });
      return;
    }
    const identifier = this.data.bindIdentifier.trim();
    if (!identifier) {
      this.setData({ bindError: '请输入工号或公司邮箱' });
      return;
    }
    if (this.data.bindSubmitting) {
      return;
    }

    const verifyMethod = this.data.bindVerifyMethod;
    if (!verifyMethod) {
      this.setData({ bindSubmitting: true, bindError: '' });
      try {
        const result = await initIdentityBinding(identifier);
        this.setData({
          bindVerifyMethod: result.verifyMethod,
          bindMaskedEmail: result.maskedEmail || '',
          bindVerificationCode: '',
          bindPassword: '',
          bindError: '',
        });
      } catch (error) {
        this.setData({
          bindError:
            error instanceof RequestError ? error.message : '验证方式查询失败，请稍后重试',
        });
      } finally {
        this.setData({ bindSubmitting: false });
      }
      return;
    }

    let code = '';
    let password = '';
    if (verifyMethod === 'EMAIL_CODE') {
      code = this.data.bindVerificationCode.trim();
      if (!code) {
        this.setData({ bindError: '请输入邮箱验证码' });
        return;
      }
    } else {
      password = this.data.bindPassword.trim();
      if (!password) {
        this.setData({ bindError: '请输入入职日期，YYYYMMDD' });
        return;
      }
      if (!isValidEntryDatePassword(password)) {
        this.setData({ bindError: '密码格式错误，请输入8位入职日期（YYYYMMDD）' });
        return;
      }
    }

    this.setData({ bindSubmitting: true, bindError: '' });
    try {
      const record = await submitIdentityBinding({
        identifier,
        verifyMethod,
        code: verifyMethod === 'EMAIL_CODE' ? code : undefined,
        password: verifyMethod === 'EMPLOYEE_PASSWORD' ? password : undefined,
      });
      applyIdentityBindingToSession(record);
      this.applyIdentityBindingRecord(record);
      this.setData({
        bindIdentifier: '',
        bindVerifyMethod: '',
        bindMaskedEmail: '',
        bindVerificationCode: '',
        bindPassword: '',
        bindError: '',
        pageStatus: 'success',
        user: {
          ...this.data.user,
          name: record.displayName || record.employeeNo || record.companyEmail,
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
      const methodMismatch =
        error instanceof RequestError && error.code === 'AUTH_METHOD_MISMATCH';
      this.setData({
        bindError:
          error instanceof RequestError ? error.message : '绑定失败，请稍后重试',
        ...(methodMismatch
          ? {
              bindVerifyMethod: '',
              bindMaskedEmail: '',
              bindVerificationCode: '',
              bindPassword: '',
            }
          : {}),
      });
    } finally {
      this.setData({ bindSubmitting: false });
    }
  },

  onAvatarError() {
    const { user } = this.data;
    if (!user || user.avatar === DEFAULT_USER_AVATAR) {
      return;
    }
    this.setData({
      user: {
        ...user,
        avatar: DEFAULT_USER_AVATAR,
      },
    });
  },
});
