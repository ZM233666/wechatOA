/** 依据《KB Life微信小程序个人信息保护告知书》第二节整理的明示清单 */

export interface PersonalInfoListRow {
  scenario: string;
  purpose: string;
  infoType: string;
}

export const PERSONAL_INFO_LIST_TITLE = '克诺尔轨道APP收集个人信息明示清单';

export const PERSONAL_INFO_LIST_INTRO =
  '克诺尔轨道微信小程序会遵循合法、正当、必要和诚信原则，仅在实现相关功能所必要的范围内处理个人信息。本清单依据《KB Life微信小程序个人信息保护告知书》整理，便于查阅各业务场景收集的信息类型及目的。完整规则请参阅告知书全文。';

export const PERSONAL_INFO_LIST_ROWS: PersonalInfoListRow[] = [
  {
    scenario: '用户身份验证及登录',
    purpose: '识别用户身份、管理访问权限及提供相应服务',
    infoType: '微信用户标识（如OpenID）、员工编号及必要的身份验证信息',
  },
  {
    scenario: '公司资讯及企业文化',
    purpose: '展示公司新闻、企业文化及内部资讯',
    infoType: '必要的平台访问及使用记录',
  },
  {
    scenario: '园区地图',
    purpose: '提供相应园区地图及设施信息',
    infoType: '员工主动选择的园区或地点信息',
  },
  {
    scenario: '班车时刻表',
    purpose: '提供班车路线及运行时刻查询',
    infoType: '员工主动选择的园区、班车线路或地点信息',
  },
  {
    scenario: '食堂菜单',
    purpose: '提供食堂菜单及相关资讯',
    infoType: '员工主动选择的园区或食堂信息',
  },
  {
    scenario: '假期日历',
    purpose: '展示适用的节假日安排',
    infoType: '员工主动选择的地区或园区信息',
  },
  {
    scenario: '岗位机会',
    purpose: '展示内部招聘信息及提供相关申请渠道',
    infoType: '必要的平台访问记录；如通过相关功能提交申请，则可能涉及其主动提供的信息',
  },
  {
    scenario: '指导文件及员工服务',
    purpose: '提供员工指导文件及相关服务',
    infoType: '必要的身份识别信息、访问权限及功能使用记录',
  },
  {
    scenario: '系统运行及安全维护',
    purpose: '保障小程序正常运行、排查故障及维护信息安全',
    infoType: '必要的设备信息、访问时间、操作日志及异常记录',
  },
];
