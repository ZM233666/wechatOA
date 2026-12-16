const WARM_ALBUM_KEY = 'highlightAlbumWarm:v1';

export type HighlightAlbumWarm = {
  id: string;
  title: string;
  subtitle: string;
  dateLabel: string;
  coverImage: string;
};

/** 列表/网格优先用更小的 w360；预览仍可用原 URL。 */
export function toGridThumbUrl(url: string): string {
  const value = (url || '').trim();
  if (!value) {
    return '';
  }
  if (/[?&]variant=w360(?:&|$)/i.test(value)) {
    return value;
  }
  if (/[?&]variant=w720(?:&|$)/i.test(value)) {
    return value.replace(/([?&]variant=)w720(?=&|$)/i, '$1w360');
  }
  if (/[?&]variant=/i.test(value)) {
    return value;
  }
  return `${value}${value.includes('?') ? '&' : '?'}variant=w360`;
}

/**
 * 预览单张图片时请求高清原图：
 * 对非预签名 URL（无 X-Amz-Signature）剥离 variant=w360/w720 缩略图参数。
 */
export function toOriginalImageUrl(url: string): string {
  const value = (url || '').trim();
  if (!value || value.indexOf('X-Amz-Signature=') >= 0) {
    return value;
  }
  const cleaned = value
    .replace(/([?&])variant=w(?:360|720)(?:&|$)/gi, (_, sep: string) => (sep === '?' ? '?' : '&'))
    .replace(/[?&]$/, '');
  return cleaned || value;
}

export function saveHighlightAlbumWarm(album: HighlightAlbumWarm): void {
  try {
    wx.setStorageSync(WARM_ALBUM_KEY, album);
  } catch {
    // ignore
  }
}

export function readHighlightAlbumWarm(albumId: string): HighlightAlbumWarm | null {
  try {
    const raw = wx.getStorageSync(WARM_ALBUM_KEY) as Partial<HighlightAlbumWarm> | undefined;
    if (!raw || raw.id !== albumId || !raw.coverImage) {
      return null;
    }
    return {
      id: String(raw.id),
      title: String(raw.title || ''),
      subtitle: String(raw.subtitle || ''),
      dateLabel: String(raw.dateLabel || ''),
      coverImage: String(raw.coverImage || ''),
    };
  } catch {
    return null;
  }
}
