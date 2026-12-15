import { getApiBaseUrl } from './config/env';
import {
  getIdentitySessionRevision,
  getIdentitySessionSnapshot,
  syncIdentitySession,
} from './services/identity-session.service';
import { prefetchMainTabData } from './services/tab-prefetch.service';
import { logWarn } from './utils/logger';

function checkMiniProgramUpdate(): void {
  if (typeof wx.getUpdateManager !== 'function') {
    return;
  }
  try {
    const updateManager = wx.getUpdateManager();
    updateManager.onUpdateReady(() => {
      wx.showModal({
        title: '更新提示',
        content: '新版本已经准备好，是否立即重启应用？',
        confirmText: '立即更新',
        cancelText: '稍后',
        success(res) {
          if (res.confirm) {
            updateManager.applyUpdate();
          }
        },
      });
    });
    updateManager.onUpdateFailed(() => {
      logWarn('app-update', '新版本下载失败');
    });
  } catch {
    // 低版本或非正式环境静默忽略
  }
}

App<IAppOption>({
  globalData: {
    apiBaseUrl: '',
    identitySession: getIdentitySessionSnapshot(),
    identitySessionRevision: getIdentitySessionRevision(),
  },
  onLaunch() {
    this.globalData.apiBaseUrl = getApiBaseUrl();
    this.globalData.identitySession = getIdentitySessionSnapshot();
    this.globalData.identitySessionRevision = getIdentitySessionRevision();
    try {
      wx.removeStorageSync('profileRoleKey');
    } catch {
      // ignore
    }
    checkMiniProgramUpdate();
    void syncIdentitySession().then(() => prefetchMainTabData());
  },
});
