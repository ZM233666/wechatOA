import { syncIdentitySession } from '../../../services/identity-session.service';
import { runScrollRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import { DIGITAL_CBM_URL } from '../../../constants/digital-cbm';
import { MY_DASHBOARD_PAGE_PATH } from '../../../constants/routes';
import { getMyDashboardModules } from '../../../services/services.service';
import { isIdentityGuardBypassEnabled } from '../../../config/env';
import {
  hasStoredIdentityBinding,
  isEmployeeIdentity,
  isIdentityAuthError,
  openIdentityBindingInProfile,
} from '../../../utils/identity-access';
import {
  bindIdentitySessionRefresh,
  refreshIfIdentitySessionChanged,
  unbindIdentitySessionRefresh,
} from '../../../utils/identity-session-refresh';
import {
  parseServiceFeatureKey,
  SERVICE_FEATURE_INTROS,
  type ServiceFeatureKey,
} from '../../../constants/service-feature-copy';

type AccessPanel = 'checking' | 'bind' | 'denied' | 'empty' | 'enter';

const ENTER_COPY: Record<ServiceFeatureKey, { hintZh: string; hintEn: string; button: string }> = {
  'digital-cbm': {
    hintZh: '可以进入 Digital CBM 监测看板。',
    hintEn: 'You can open the Digital CBM dashboard.',
    button: '进入 Digital CBM',
  },
  'fast-phm': {
    hintZh: '可以进入 My Dashboard 并使用 Fast PHM 模块。',
    hintEn: 'You can open My Dashboard and use the Fast PHM module.',
    button: '进入 My Dashboard',
  },
  'ftq-system': {
    hintZh: '可以在 My Dashboard 中查看 FTQ System。',
    hintEn: 'You can open FTQ System from My Dashboard.',
    button: '返回 My Dashboard',
  },
};

Page({
  data: {
    refreshing: false,
    navTitle: '',
    subtitle: '',
    descZh: '',
    descEn: '',
    authHintZh: '',
    authHintEn: '',
    enterHintZh: '',
    enterHintEn: '',
    enterButtonText: '',
    tone: 'blue' as 'blue' | 'gold',
    accessPanel: 'checking' as AccessPanel,
    showAccessCard: true,
    feature: '' as ServiceFeatureKey | '',
  },

  _accessSeq: 0,

  onLoad(query: Record<string, string | undefined>) {
    const feature = parseServiceFeatureKey(query.feature);
    if (!feature) {
      wx.showToast({ title: '页面不存在', icon: 'none' });
      setTimeout(() => wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/services/index' }) }), 400);
      return;
    }
    const copy = SERVICE_FEATURE_INTROS[feature];
    const showAccessCard = query.introOnly !== '1' && feature !== 'ftq-system';
    this.setData({
      feature,
      showAccessCard,
      navTitle: copy.navTitle,
      subtitle: copy.subtitle,
      descZh: copy.descZh,
      descEn: copy.descEn,
      authHintZh: copy.authHintZh,
      authHintEn: copy.authHintEn,
      enterHintZh: ENTER_COPY[feature].hintZh,
      enterHintEn: ENTER_COPY[feature].hintEn,
      enterButtonText: ENTER_COPY[feature].button,
      tone: copy.tone,
    });
    if (!showAccessCard) {
      return;
    }
    bindIdentitySessionRefresh(this, () => this.syncAccess());
    this.syncAccess();
  },

  onUnload() {
    unbindIdentitySessionRefresh(this);
  },

  onShow() {
    if (!this.data.showAccessCard) {
      return;
    }
    refreshIfIdentitySessionChanged(this, () => this.syncAccess());
  },

  onScrollRefresh() {
    void runScrollRefresh(this, () => this.refreshAccess());
  },

  async refreshAccess() {
    if (!this.data.feature || !this.data.showAccessCard) {
      return;
    }
    await syncIdentitySession({ force: true });
    await this.syncAccess(true);
  },

  syncAccess(silent = false) {
    const seq = this._accessSeq + 1;
    this._accessSeq = seq;
    if (!hasStoredIdentityBinding()) {
      this.setData({ accessPanel: 'bind' });
      return;
    }
    if (!isIdentityGuardBypassEnabled() && !isEmployeeIdentity()) {
      this.setData({ accessPanel: 'denied' });
      return;
    }
    const keepContent = silent && this.data.accessPanel === 'enter';
    if (!silent) {
      this.setData({ accessPanel: 'checking' });
    }
    return this.resolveFeatureContent(seq, keepContent);
  },

  async resolveFeatureContent(seq: number, keepContent = false) {
    try {
      const available = await this.featureHasContent();
      if (this._accessSeq !== seq) {
        return;
      }
      this.setData({ accessPanel: available ? 'enter' : 'empty' });
    } catch (error) {
      if (this._accessSeq !== seq) {
        return;
      }
      if (keepContent && !isIdentityAuthError(error)) {
        showRefreshFailed();
        return;
      }
      this.setData({
        accessPanel: isIdentityAuthError(error) ? 'denied' : 'empty',
      });
    }
  },

  async featureHasContent(): Promise<boolean> {
    if (this.data.feature === 'digital-cbm') {
      return Boolean(DIGITAL_CBM_URL);
    }
    if (this.data.feature === 'fast-phm') {
      const modules = await getMyDashboardModules();
      return modules.length > 0;
    }
    return false;
  },

  onGoIdentityBinding() {
    openIdentityBindingInProfile();
  },

  onEnterFeature() {
    if (this.data.accessPanel !== 'enter') {
      return;
    }
    if (this.data.feature === 'digital-cbm') {
      wx.navigateTo({ url: '/subpackages/services/digital-cbm/index' });
      return;
    }
    if (this.data.feature === 'fast-phm') {
      wx.navigateTo({ url: MY_DASHBOARD_PAGE_PATH });
    }
  },
});