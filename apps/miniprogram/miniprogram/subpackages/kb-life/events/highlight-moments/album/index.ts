import {
  getHighlightMomentAlbum,
  type HighlightMomentAlbumDetailView,
  type HighlightMomentAlbumImageView,
} from '../../../../../services/kb-life.service';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyPageData } from '../../../../../utils/friendly-page-error';
import { rejectNonEmployeeAccess } from '../../../../../utils/identity-access';

function stripPresignedVersion(url: string): string {
  if (!url || url.indexOf('X-Amz-Signature=') < 0) {
    return url;
  }
  return url.replace(/&v=[^&#]*/gi, '');
}

function uniqueImageUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  urls.forEach((url) => {
    if (!url || seen.has(url)) {
      return;
    }
    seen.add(url);
    result.push(url);
  });
  return result;
}

function cleanAlbum(album: HighlightMomentAlbumDetailView): HighlightMomentAlbumDetailView {
  return {
    ...album,
    coverImage: stripPresignedVersion(album.coverImage),
    images: album.images.map((image) => ({
      ...image,
      url: stripPresignedVersion(image.url),
    })),
  };
}

Page({
  data: {
    albumId: '',
    pageStatus: 'loading' as 'loading' | 'success' | 'empty',
    emptyTitle: '',
    emptyDesc: '',
    errorText: '',
    viewerShow: false,
    viewerUrls: [] as string[],
    viewerSaves: [] as boolean[],
    viewerStart: 0,
    album: {
      id: '',
      title: '',
      subtitle: '',
      content: '',
      dateLabel: '',
      coverImage: '',
      images: [] as HighlightMomentAlbumImageView[],
    },
  },

  skipShowRefresh: true,

  onLoad(query: Record<string, string | undefined>) {
    if (rejectNonEmployeeAccess('Highlights')) {
      return;
    }
    const albumId = query.id?.trim() ?? '';
    this.setData({ albumId });
    if (!albumId) {
      this.setData(standbyPageData());
      return;
    }
    void this.loadAlbum();
  },

  onShow() {
    if (this.skipShowRefresh) {
      this.skipShowRefresh = false;
      return;
    }
    if (this.data.albumId) {
      void this.loadAlbum();
    }
  },

  async loadAlbum() {
    const keepContent = this.data.pageStatus === 'success' && this.data.album.images.length > 0;
    if (!keepContent) {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const album = await getHighlightMomentAlbum(this.data.albumId);
      if (!album) {
        this.setData(standbyPageData());
        return;
      }
      this.setData({ album: cleanAlbum(album), pageStatus: 'success' });
    } catch (error) {
      if (keepContent) {
        return;
      }
      logPageLoadIssue('highlight-moment-album', error);
      this.setData(friendlyUnavailablePageData());
    }
  },

  onPreviewImage(event: WechatMiniprogram.TouchEvent) {
    const { url } = event.currentTarget.dataset as { url?: string };
    if (!url) {
      return;
    }
    const images = this.data.album.images;
    const urls = uniqueImageUrls(images.map((item) => item.url));
    const viewerUrls = urls.length ? urls : [url];
    const start = viewerUrls.indexOf(url);
    this.setData({
      viewerShow: true,
      viewerUrls,
      viewerSaves: viewerUrls.map((itemUrl) => Boolean(images.find((item) => item.url === itemUrl)?.allowDownload)),
      viewerStart: start >= 0 ? start : 0,
    });
  },

  onViewerClose() {
    this.setData({ viewerShow: false });
  },
});
