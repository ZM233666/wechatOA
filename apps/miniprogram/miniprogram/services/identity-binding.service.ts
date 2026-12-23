import { API_ENDPOINTS } from './endpoints';
import { ensureMiniSession, loginMiniSession } from './identity-login.service';
import { get, post } from './request';
import { RequestError } from '../types/api';
import {
  getAccessToken,
  getTempBindToken,
  setAccessToken,
  setRefreshToken,
  setTempBindToken,
} from './auth-session';

export type BindingVerifyMethod = 'EMAIL_CODE' | 'EMPLOYEE_PASSWORD';

export type IdentityBindingRecord = {
  companyEmail: string;
  employeeNo: string;
  hasCompanyEmail: boolean;
  authMethod: BindingVerifyMethod | '';
  boundAt: string;
  displayName: string;
  department: string;
  roleLabel: string;
};

export type IdentityBindInitResult = {
  verifyMethod: BindingVerifyMethod;
  identityType: string;
  maskedEmail: string;
  expiresIn: number | null;
  expires_in?: number | null;
  passwordHint?: string;
  company: { code?: string; name?: string } | null;
};

type MiniSessionMe = {
  email: string;
  username?: string;
  hasCompanyEmail?: boolean;
  authMethod?: string;
  identityType: string;
  company: { name?: string } | null;
  boundAt: string;
  displayName: string;
  department: string;
  roleLabel: string;
};

const STORAGE_KEY = 'identityBindingRecord';

function normalizeAuthMethod(raw: unknown): BindingVerifyMethod | '' {
  if (raw === 'EMAIL_CODE' || raw === 'EMPLOYEE_PASSWORD') {
    return raw;
  }
  return '';
}

export function getStoredIdentityBinding(): IdentityBindingRecord | null {
  try {
    const raw = wx.getStorageSync(STORAGE_KEY);
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const record = raw as Partial<IdentityBindingRecord>;
    const email = String(record.companyEmail ?? '').trim();
    const employeeNo = String(record.employeeNo ?? '').trim();
    if (!email && !employeeNo) {
      return null;
    }
    const hasCompanyEmail =
      typeof record.hasCompanyEmail === 'boolean' ? record.hasCompanyEmail : Boolean(email);
    return {
      companyEmail: email,
      employeeNo,
      hasCompanyEmail,
      authMethod: normalizeAuthMethod(record.authMethod),
      boundAt: String(record.boundAt ?? ''),
      displayName: String(record.displayName ?? ''),
      department: String(record.department ?? ''),
      roleLabel: String(record.roleLabel ?? ''),
    };
  } catch {
    return null;
  }
}

export function saveIdentityBinding(record: IdentityBindingRecord): void {
  try {
    wx.setStorageSync(STORAGE_KEY, record);
  } catch {
    // ignore
  }
}

export function clearIdentityBinding(): void {
  try {
    wx.removeStorageSync(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** 兼容旧调用签名；正式后端统一使用 Authorization Bearer。 */
export async function getLoginCodeQueryParams(): Promise<Record<string, never>> {
  return {};
}

/** 从服务端拉取绑定状态（以 Mini JWT 查询 session/me）。 */
export async function fetchIdentityBindingFromServer(): Promise<IdentityBindingRecord | null> {
  const authenticated = await ensureMiniSession();
  if (!authenticated) {
    // 微信换票失败时保留上次绑定，避免每次打开都要求重新绑定。
    return getStoredIdentityBinding();
  }
  let session: MiniSessionMe;
  try {
    session = await get<MiniSessionMe>(API_ENDPOINTS.miniappSessionMe);
  } catch {
    // 旧 access/refresh token 均过期被清空时，用 wx.login() 静默换新 JWT 并重试一次
    if (!getAccessToken()) {
      try {
        const relogged = await loginMiniSession();
        if (relogged && getAccessToken()) {
          session = await get<MiniSessionMe>(API_ENDPOINTS.miniappSessionMe);
        } else {
          return getStoredIdentityBinding();
        }
      } catch {
        return getStoredIdentityBinding();
      }
    } else {
      return getStoredIdentityBinding();
    }
  }
  const email = String(session.email ?? '').trim();
  const employeeNo = String(session.username ?? '').trim();
  if (!email && !employeeNo) {
    clearIdentityBinding();
    return null;
  }
  const hasCompanyEmail =
    typeof session.hasCompanyEmail === 'boolean' ? session.hasCompanyEmail : Boolean(email);
  const record: IdentityBindingRecord = {
    companyEmail: email,
    employeeNo,
    hasCompanyEmail,
    authMethod: normalizeAuthMethod(session.authMethod),
    boundAt: session.boundAt,
    displayName: session.displayName,
    department: session.department || session.company?.name || '',
    roleLabel: session.roleLabel || session.identityType,
  };
  saveIdentityBinding(record);
  return record;
}

/**
 * 第一步：提交工号或邮箱，由后端判定验证方式（有公司邮箱则同步触发发码）。
 */
export async function initIdentityBinding(identifier: string): Promise<IdentityBindInitResult> {
  return post<IdentityBindInitResult>(
    API_ENDPOINTS.authBindInit,
    {
      identifier: identifier.trim(),
    },
    undefined,
    { auth: false, timeout: 60_000 },
  );
}

/**
 * 兼容旧版调用：直接发送邮箱验证码。
 */
export async function sendIdentityEmailCode(companyEmail: string): Promise<{
  expires_in: number;
}> {
  return post(
    API_ENDPOINTS.authEmailCode,
    {
      email: companyEmail.trim(),
      scene: 'BIND',
    },
    undefined,
    { auth: false, timeout: 60_000 },
  );
}

/**
 * 第二步：根据后端判定的 verifyMethod 提交验证码或入职日期密码完成绑定。
 */
export async function submitIdentityBinding(params: {
  identifier: string;
  verifyMethod: BindingVerifyMethod;
  code?: string;
  password?: string;
}): Promise<IdentityBindingRecord> {
  const identifier = params.identifier.trim();
  if (!identifier) {
    throw new RequestError('请输入工号或公司邮箱', undefined, undefined, 'IDENTIFIER_REQUIRED');
  }
  const payload =
    params.verifyMethod === 'EMPLOYEE_PASSWORD'
      ? { identifier, password: (params.password ?? '').trim() }
      : { identifier, code: (params.code ?? '').trim() };

  let tempToken = getTempBindToken();
  if (!tempToken) {
    await loginMiniSession();
    tempToken = getTempBindToken();
  }
  if (!tempToken) {
    throw new RequestError('绑定会话已失效，请重试', undefined, undefined, 'UNAUTHORIZED');
  }
  const session = await post<{ access: string; refresh: string }>(
    API_ENDPOINTS.authBind,
    payload,
    { Authorization: `JWT ${tempToken}` },
    { auth: false },
  );
  setAccessToken(session.access);
  setRefreshToken(session.refresh);
  setTempBindToken('');
  const record = await fetchIdentityBindingFromServer();
  if (!record) {
    throw new RequestError('绑定成功，但登录会话刷新失败，请重试');
  }
  return record;
}
