import { withForcedPersistedRefresh } from '../services/persisted-swr';
import { invalidateRequestCache } from '../services/request';

export function showRefreshFailed(): void {
  wx.showToast({ title: '刷新失败，请稍后重试', icon: 'none' });
}

/** 跳过指定前缀的接口缓存执行刷新，失败时提示用户。 */
export async function runRefreshTask(
  task: () => Promise<unknown> | void,
  cachePrefixes: string[] = [],
): Promise<void> {
  try {
    cachePrefixes.forEach((prefix) => invalidateRequestCache(prefix));
    if (cachePrefixes.length) {
      await withForcedPersistedRefresh(cachePrefixes, task);
    } else {
      await task();
    }
  } catch {
    showRefreshFailed();
  }
}

type ScrollRefreshPage = {
  data: { refreshing: boolean };
  setData: (data: { refreshing: boolean }) => void;
};

/** 执行 scroll-view 内的下拉刷新，并在结束后收起刷新动画。 */
export async function runScrollRefresh(
  page: ScrollRefreshPage,
  task: () => Promise<unknown> | void,
  cachePrefixes: string[] = [],
): Promise<void> {
  if (page.data.refreshing) {
    return;
  }
  page.setData({ refreshing: true });
  try {
    await runRefreshTask(task, cachePrefixes);
  } finally {
    page.setData({ refreshing: false });
  }
}

/** 执行页面下拉刷新，并在结束后收起刷新动画。 */
export async function runPullDownRefresh(
  task: () => Promise<unknown> | void,
  cachePrefixes: string[] = [],
): Promise<void> {
  try {
    await runRefreshTask(task, cachePrefixes);
  } finally {
    wx.stopPullDownRefresh();
  }
}
