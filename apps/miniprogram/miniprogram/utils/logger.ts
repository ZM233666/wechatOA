import { getApiEnvironment } from '../config/env';

let realtimeLogger: WechatMiniprogram.RealtimeLogManager | null | undefined;

function getRealtimeLogger(): WechatMiniprogram.RealtimeLogManager | null {
  if (realtimeLogger !== undefined) {
    return realtimeLogger;
  }
  try {
    realtimeLogger =
      typeof wx !== 'undefined' && typeof wx.getRealtimeLogManager === 'function'
        ? wx.getRealtimeLogManager()
        : null;
  } catch {
    realtimeLogger = null;
  }
  return realtimeLogger;
}

function formatRealtimeArg(value: unknown): unknown {
  if (value instanceof Error) {
    return value.message;
  }
  return value;
}

function reportRealtime(level: 'warn' | 'error', scope: string, args: unknown[]): void {
  const logger = getRealtimeLogger();
  if (!logger) {
    return;
  }
  try {
    if (typeof logger.addFilterMsg === 'function') {
      logger.addFilterMsg(scope);
    }
    const payload = args.map(formatRealtimeArg);
    if (level === 'error') {
      logger.error(`[${scope}]`, ...payload);
    } else {
      logger.warn(`[${scope}]`, ...payload);
    }
  } catch {
    // 实时日志上报失败不影响主流程
  }
}

export function logDebug(scope: string, ...args: unknown[]): void {
  if (getApiEnvironment().enableDebugLog) {
    console.log(`[${scope}]`, ...args);
  }
}

export function logWarn(scope: string, ...args: unknown[]): void {
  if (getApiEnvironment().enableDebugLog) {
    console.warn(`[${scope}]`, ...args);
  }
  reportRealtime('warn', scope, args);
}

export function logError(scope: string, ...args: unknown[]): void {
  if (getApiEnvironment().enableDebugLog) {
    console.error(`[${scope}]`, ...args);
  }
  reportRealtime('error', scope, args);
}
