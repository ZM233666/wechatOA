import { resolveTabKeyFromStack } from '../../constants/routes';
import { hasStoredIdentityBinding, openIdentityBindingInProfile } from '../../utils/identity-access';
import { syncCustomTabBar } from '../../utils/custom-tab-bar';

type AccessDeniedKind = 'unbound' | 'employee';

/** 顶栏只留一个单词，避免和两侧 logo 重叠。正文仍用完整名称。 */
function navWord(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return words[0] || 'Denied';
  }
  if (/^kb$/i.test(words[0])) {
    return words[words.length - 1];
  }
  return words[0];
}

function resolveCopy(kind: AccessDeniedKind, title: string, bound: boolean) {
  if (bound) {
    const employeeOnly = kind === 'employee';
    return {
      navTitle: title ? navWord(title) : '无访问权限',
      headline: '无访问权限',
      subtitle: title,
      desc: employeeOnly
        ? '您没有访问此内容的权限。此功能仅面向 KB 员工开放。'
        : '您没有访问此内容的权限。',
      descEn: employeeOnly
        ? 'You do not have permission to view this content. It is only available to KB employees.'
        : 'You do not have permission to view this content.',
      showBindButton: false,
    };
  }
  if (kind === 'employee') {
    return {
      navTitle: title ? navWord(title) : 'Denied',
      headline: 'Internal Only',
      subtitle: title,
      desc: '此功能仅面向 KB 员工开放。请绑定员工身份后再访问。',
      descEn: 'This feature is only open to KB employees. Bind an employee identity to continue.',
      showBindButton: true,
    };
  }
  return {
    navTitle: title ? navWord(title) : 'Denied',
    headline: 'Access Denied',
    subtitle: title,
    desc: '您无访问权限。请先完成企业身份绑定后再查看此内容。',
    descEn: 'Complete identity binding in Profile to access this content.',
    showBindButton: true,
  };
}

Page({
  data: {
    navTitle: 'Denied',
    headline: 'Access Denied',
    subtitle: '',
    desc: '',
    descEn: '',
    showBindButton: true,
  },

  onLoad(query: Record<string, string | undefined>) {
    const kind = (query.kind === 'employee' ? 'employee' : 'unbound') as AccessDeniedKind;
    const title = decodeURIComponent((query.title || '').trim());
    this.setData(resolveCopy(kind, title, hasStoredIdentityBinding()));
  },

  onShow() {
    syncCustomTabBar(resolveTabKeyFromStack());
  },

  onGoIdentityBinding() {
    openIdentityBindingInProfile();
  },
});
