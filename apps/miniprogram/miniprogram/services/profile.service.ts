import { API_ENDPOINTS } from './endpoints';
import { getStoredIdentityBinding } from './identity-binding.service';
import { ensureMiniSession } from './identity-login.service';
import { get, withRequestCache } from './request';
import {
  getWeChatAvatarFromStorage,
  pickUserDisplayAvatar,
} from './wechat-user.service';

export interface ProfileUser {
  name: string;
  titleCn: string;
  titleEn: string;
  department: string;
  role: string;
  avatar: string;
}

export interface ProfileField {
  id: string;
  labelCn: string;
  labelEn: string;
  value: string;
  icon: string;
}

interface MiniSessionProfileDto {
  email: string;
  username?: string;
  hasCompanyEmail?: boolean;
  identityType: string;
  company: { name?: string } | null;
  displayName: string;
  department: string;
  roleLabel: string;
}

const emptyUser: ProfileUser = {
  name: 'Guest',
  titleCn: '未登录',
  titleEn: 'Guest',
  department: 'External',
  role: 'Visitor',
  avatar: '',
};

/** 拉取个人资料（读取 Mini JWT 会话）。 */
export async function getProfile() {
  const authenticated = await ensureMiniSession();
  if (!authenticated) {
    const stored = getStoredIdentityBinding();
    if (stored?.displayName || stored?.employeeNo || stored?.companyEmail) {
      return {
        user: {
          ...emptyUser,
          name: stored.displayName || stored.employeeNo || stored.companyEmail,
          titleCn: stored.roleLabel,
          department: stored.department,
          role: '',
          avatar: pickUserDisplayAvatar('', getWeChatAvatarFromStorage()),
        },
        fields: [],
        isLoggedIn: true,
      };
    }
    return {
      user: {
        ...emptyUser,
        avatar: pickUserDisplayAvatar('', getWeChatAvatarFromStorage()),
      },
      fields: [],
      isLoggedIn: false,
    };
  }
  return withRequestCache('profile:mini-session:role-label', 60_000, async () => {
    const data = await get<MiniSessionProfileDto>(API_ENDPOINTS.miniappSessionMe);
    const department = data.department || data.company?.name || '';
    return {
      isLoggedIn: true,
      user: {
        name: data.displayName || data.username || data.email,
        titleCn: data.roleLabel || '',
        titleEn: '',
        department,
        role: data.identityType,
        avatar: pickUserDisplayAvatar('', getWeChatAvatarFromStorage()),
      },
      fields: [
        { id: 'email', labelCn: '邮箱', labelEn: 'Email', value: data.email, icon: '' },
        { id: 'department', labelCn: '部门', labelEn: 'Department', value: department, icon: '' },
        { id: 'identityType', labelCn: '身份', labelEn: 'Identity', value: data.identityType, icon: '' },
      ],
    };
  });
}
