import { getHome } from './home.service';
import { getKbLifeEntries, prefetchCompanyActivities } from './kb-life.service';
import { getServices } from './services.service';
import { getWetalkFeatured } from './wetalk.service';
import { isEmployeeIdentity } from '../utils/identity-access';

let prefetchPromise: Promise<void> | null = null;

/** 启动后预热各 Tab 主接口（写入内存 SWR + 本地 storage）；仅员工身份预热受限接口。 */
export function prefetchMainTabData(): Promise<void> {
  if (prefetchPromise) {
    return prefetchPromise;
  }
  const job = (async () => {
    try {
      const isEmployee = isEmployeeIdentity();
      const tasks: Array<Promise<unknown>> = [
        getHome().catch(() => undefined),
        getServices().catch(() => undefined),
        getKbLifeEntries().catch(() => undefined),
      ];
      if (isEmployee) {
        tasks.push(getWetalkFeatured().catch(() => null));
      }
      await Promise.all(tasks);
      if (isEmployee) {
        prefetchCompanyActivities();
      }
    } catch {
      // ignore individual tab prefetch failures
    }
    prefetchPromise = null;
  })();
  prefetchPromise = job;
  return job;
}