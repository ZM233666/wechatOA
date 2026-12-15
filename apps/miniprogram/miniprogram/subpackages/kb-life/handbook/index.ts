import { rejectNonEmployeeAccess } from '../../../utils/identity-access';

/** 本版本暂不提供员工手册，重定向至指导文件列表。 */
Page({
  onLoad() {
    if (rejectNonEmployeeAccess('Guidance Documents')) {
      return;
    }
    wx.redirectTo({
      url: '/subpackages/kb-life/guidance/index',
    });
  },
});
