import { RequestError } from '../types/api';

const REMOTE_PDF_DOWNLOAD_TIMEOUT_MS = 120_000;

function formatDownloadError(errMsg?: string): string {
  const raw = String(errMsg || '').trim();
  if (/timeout|timed out|超时/i.test(raw)) {
    return 'PDF 文件较大，下载超时，请在网络较好时重试';
  }
  if (/exceed max file size|too large|out of memory|space/i.test(raw)) {
    return 'PDF 文件过大，设备暂无法直接打开';
  }
  return 'PDF 下载失败，请稍后重试';
}

/** 下载远程 PDF 并用系统文档预览打开（支持大文件长超时与实时进度提示） */
export function openRemotePdf(url: string): Promise<void> {
  const pdfUrl = String(url || '').trim();
  if (!pdfUrl) {
    return Promise.reject(new RequestError('暂无 PDF 文件'));
  }

  let lastProgressBucket = -1;
  wx.showLoading({ title: '下载中', mask: true });
  return new Promise((resolve, reject) => {
    const task = wx.downloadFile({
      url: pdfUrl,
      timeout: REMOTE_PDF_DOWNLOAD_TIMEOUT_MS,
      success(res) {
        if (res.statusCode !== 200 || !res.tempFilePath) {
          wx.hideLoading();
          const message =
            res.statusCode === 413
              ? 'PDF 文件过大，暂不支持预览'
              : res.statusCode === 404
                ? 'PDF 文件不存在或已更新'
                : 'PDF 下载失败，请稍后重试';
          reject(new RequestError(message, res.statusCode));
          return;
        }
        wx.showLoading({ title: '打开中', mask: true });
        wx.openDocument({
          filePath: res.tempFilePath,
          fileType: 'pdf',
          showMenu: true,
          success() {
            wx.hideLoading();
            resolve();
          },
          fail(err) {
            wx.hideLoading();
            reject(new RequestError(err.errMsg || '无法打开 PDF'));
          },
        });
      },
      fail(err) {
        wx.hideLoading();
        reject(new RequestError(formatDownloadError(err.errMsg)));
      },
    });

    task?.onProgressUpdate?.((event) => {
      const progress = Math.max(0, Math.min(100, Math.floor(Number(event.progress) || 0)));
      const bucket = Math.floor(progress / 5) * 5;
      if (progress > 0 && progress < 100 && bucket !== lastProgressBucket) {
        lastProgressBucket = bucket;
        wx.showLoading({ title: `下载中 ${progress}%`, mask: true });
      }
    });
  });
}
