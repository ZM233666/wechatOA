export type ServiceFeatureKey = 'digital-cbm' | 'fast-phm' | 'ftq-system';

export interface ServiceFeatureIntroCopy {
  navTitle: string;
  subtitle: string;
  descZh: string;
  descEn: string;
  authHintZh: string;
  authHintEn: string;
  tone: 'blue' | 'gold';
}

export const SERVICE_FEATURE_INTROS: Record<ServiceFeatureKey, ServiceFeatureIntroCopy> = {
  'digital-cbm': {
    navTitle: 'Digital CBM',
    subtitle: 'Condition Based Maintenance',
    descZh:
      'Digital CBM 通过整合车辆状态与运行数据，实现关键部件状态监测、趋势分析和维护决策支持，推动传统定期维护向数据驱动、预测性维护转型，降低维护成本与故障风险，并为智能化数字服务奠定基础。',
    descEn:
      'Digital CBM integrates vehicle condition and operational data to enable condition monitoring, trend analysis, and maintenance decision support, shifting traditional scheduled maintenance toward data-driven and predictive maintenance, reducing maintenance costs and failure risks while building the foundation for intelligent digital services.',
    authHintZh: '完成企业身份绑定后，获准用户可访问 Digital CBM 监测看板与相关数据服务。',
    authHintEn:
      'After enterprise identity binding, authorized users may access the Digital CBM dashboard and data services.',
    tone: 'blue',
  },
  'fast-phm': {
    navTitle: 'Fast PHM',
    subtitle: 'Predictive Health Management',
    descZh:
      'FastPHM 是面向 PHM 应用的快速开发与复用方案，通过标准化架构和模块化组件，提高跨项目复用能力，大幅减少重复开发工作，加速 PHM 解决方案从需求到交付。',
    descEn:
      'FastPHM is a rapid development and reuse solution for PHM applications. Through standardized architecture and modular components, it enables cross-project reuse, significantly reduces repetitive development effort, and accelerates PHM solutions from requirements to delivery.',
    authHintZh: '完成企业身份绑定后，获准用户可进入 My Dashboard 并使用 Fast PHM 模块。',
    authHintEn:
      'After enterprise identity binding, authorized users may open My Dashboard and use the Fast PHM module.',
    tone: 'gold',
  },
  'ftq-system': {
    navTitle: 'FTQ System',
    subtitle: 'First Time Quality',
    descZh:
      'FTQ System 面向一次合格质量，汇总质量结果，帮助团队了解产品与过程的一次通过情况，并识别需要改进的环节。',
    descEn:
      'FTQ System focuses on first time quality. It brings quality results together so teams can see how products and processes pass the first time, and identify the steps that need improvement.',
    authHintZh: '完成企业身份绑定后，获准用户可在 My Dashboard 中查看 FTQ System。',
    authHintEn:
      'After enterprise identity binding, authorized users may open FTQ System from My Dashboard.',
    tone: 'blue',
  },
};

export function buildServiceFeatureIntroUrl(
  feature: ServiceFeatureKey,
  options?: { introOnly?: boolean },
): string {
  const base = `/subpackages/services/feature-intro/index?feature=${feature}`;
  return options?.introOnly ? `${base}&introOnly=1` : base;
}

export function parseServiceFeatureKey(raw: string | undefined): ServiceFeatureKey | null {
  if (raw === 'digital-cbm' || raw === 'fast-phm' || raw === 'ftq-system') {
    return raw;
  }
  return null;
}