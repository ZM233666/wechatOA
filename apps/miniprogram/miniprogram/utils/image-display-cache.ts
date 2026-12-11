/** 轻量预热：只触发下载进微信图片缓存，不阻塞页面渲染，也不再二次 compress。 */

const warmed = new Set<string>();
const queue: string[] = [];
let active = 0;
const MAX_CONCURRENCY = 4;

function pump(): void {
  while (active < MAX_CONCURRENCY && queue.length) {
    const url = queue.shift();
    if (!url || warmed.has(url)) {
      continue;
    }
    warmed.add(url);
    active += 1;
    wx.getImageInfo({
      src: url,
      complete() {
        active -= 1;
        pump();
      },
    });
  }
}

/** 预热远端图，尽快写入微信侧缓存，供后续 <image> 命中。 */
export function prefetchImageUrls(urls: string[]): void {
  urls.forEach((raw) => {
    const url = (raw || '').trim();
    if (!url || warmed.has(url) || queue.indexOf(url) >= 0) {
      return;
    }
    queue.push(url);
  });
  pump();
}
