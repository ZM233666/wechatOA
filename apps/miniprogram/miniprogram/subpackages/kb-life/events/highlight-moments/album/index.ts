import { runPullDownRefresh, showRefreshFailed } from '../../../../../utils/pull-refresh';
import {
  getHighlightMomentAlbum,
  type HighlightMomentAlbumDetailView,
  type HighlightMomentAlbumImageView,
} from '../../../../../services/kb-life.service';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyPageData } from '../../../../../utils/friendly-page-error';
import {
  readHighlightAlbumWarm,
  toGridThumbUrl,
  toOriginalImageUrl,
} from '../highlight-image';
import { rejectNonEmployeeAccess } from '../../../../../utils/identity-access';

interface AlbumGridItem extends HighlightMomentAlbumImageView {
  thumbUrl: string;
}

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

function cleanAlbum(album: HighlightMomentAlbumDetailView): {
  meta: Omit<HighlightMomentAlbumDetailView, 'images'>;
  images: AlbumGridItem[];
} {
  const coverImage = stripPresignedVersion(album.coverImage);
  return {
    meta: {
      id: album.id,
      title: album.title,
      subtitle: album.subtitle,
      content: album.content,
      dateLabel: album.dateLabel,
      coverImage: toGridThumbUrl(coverImage) || coverImage,
    },
    images: album.images.map((image) => {
      const url = stripPresignedVersion(image.url);
      return {
        ...image,
        url,
        thumbUrl: toGridThumbUrl(url) || url,
      };
    }),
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
    viewerThumbs: [] as string[],
    viewerFallbacks: [] as string[],
    viewerSaves: [] as boolean[],
    viewerStart: 0,
    album: {
      id: '',
      title: '',
      subtitle: '',
      content: '',
      dateLabel: '',
      coverImage: '',
      images: [] as AlbumGridItem[],
    },
  },

  skipShowRefresh: true,
  pendingImages: [] as AlbumGridItem[],
  revealTimer: 0 as number,
  revealToken: 0,
  nextPage: 1,
  pageSize: 12,
  hasMorePages: false,
  pagingInFlight: false,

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
    const warm = readHighlightAlbumWarm(albumId);
    if (warm) {
      this.setData({
        pageStatus: 'success',
        album: {
          id: warm.id,
          title: warm.title,
          subtitle: warm.subtitle,
          content: '',
          dateLabel: warm.dateLabel,
          coverImage: toGridThumbUrl(warm.coverImage) || warm.coverImage,
          images: [],
        },
      });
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

  onUnload() {
    this.revealToken += 1;
    if (this.revealTimer) {
      clearTimeout(this.revealTimer);
      this.revealTimer = 0;
    }
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => {
      if (!this.data.albumId || this.data.viewerShow || this.pagingInFlight) {
        return;
      }
      return this.loadAlbum(true);
    }, ['kb-life:highlight-album:']);
  },

  async loadAlbum(fromPullDown = false) {
    const keepContent = this.data.pageStatus === 'success' && Boolean(this.data.album.coverImage);
    if (!keepContent) {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    const previousNextPage = this.nextPage;
    const previousHasMore = this.hasMorePages;
    try {
      this.nextPage = 1;
      this.hasMorePages = false;
      const album = await getHighlightMomentAlbum(this.data.albumId, {
        page: 1,
        pageSize: this.pageSize,
      });
      if (!album) {
        if (!keepContent) {
          this.setData(standbyPageData());
        }
        return;
      }
      const cleaned = cleanAlbum(album);
      this.pendingImages = cleaned.images;
      this.nextPage = 2;
      this.hasMorePages = album.hasMore === true;
      this.setData({
        pageStatus: 'success',
        album: {
          ...cleaned.meta,
          // 先只出封面，避免十几张图同时抢带宽
          images: [],
        },
      });
      this.startRevealImages();
      if (this.hasMorePages) {
        void this.loadMorePages();
      }
    } catch (error) {
      if (keepContent) {
        this.nextPage = previousNextPage;
        this.hasMorePages = previousHasMore;
        if (fromPullDown) {
          showRefreshFailed();
        }
        return;
      }
      logPageLoadIssue('highlight-moment-album', error);
      this.setData(friendlyUnavailablePageData());
    }
  },

  async loadMorePages() {
    if (this.pagingInFlight || !this.hasMorePages) {
      return;
    }
    this.pagingInFlight = true;
    try {
      while (this.hasMorePages) {
        const album = await getHighlightMomentAlbum(this.data.albumId, {
          page: this.nextPage,
          pageSize: this.pageSize,
        });
        if (!album) {
          this.hasMorePages = false;
          break;
        }
        const cleaned = cleanAlbum(album);
        this.pendingImages = this.pendingImages.concat(cleaned.images);
        this.nextPage += 1;
        this.hasMorePages = album.hasMore === true;
        if (!this.revealTimer) {
          this.startRevealImages();
        }
      }
    } catch {
      this.hasMorePages = false;
    } finally {
      this.pagingInFlight = false;
      if (!this.revealTimer && this.pendingImages.length) {
        this.startRevealImages();
      }
    }
  },

  startRevealImages() {
    if (this.revealTimer) {
      return;
    }
    const token = ++this.revealToken;
    const batchSize = 2;
    const tick = () => {
      if (token !== this.revealToken) {
        return;
      }
      const next = this.pendingImages.splice(0, batchSize);
      if (!next.length) {
        this.revealTimer = 0;
        if (this.hasMorePages && !this.pagingInFlight) {
          void this.loadMorePages();
        }
        return;
      }
      this.setData({
        album: {
          ...this.data.album,
          images: this.data.album.images.concat(next),
        },
      });
      this.revealTimer = setTimeout(tick, 120) as unknown as number;
    };
    // 给封面一点独占带宽的时间
    this.revealTimer = setTimeout(tick, 80) as unknown as number;
  },

  onPreviewImage(event: WechatMiniprogram.TouchEvent) {
    const { url } = event.currentTarget.dataset as { url?: string };
    if (!url) {
      return;
    }
    const shown = this.data.album.images;
    const pending = this.pendingImages;
    const images = shown.concat(pending);
    const urls = uniqueImageUrls(images.map((item) => item.url));
    const fallbackUrls = urls.length ? urls : [url];
    const start = fallbackUrls.indexOf(url);
    const byUrl = new Map(images.map((item) => [item.url, item]));
    this.setData({
      viewerShow: true,
      viewerUrls: fallbackUrls.map((itemUrl) => toOriginalImageUrl(itemUrl)),
      viewerThumbs: fallbackUrls.map((itemUrl) => byUrl.get(itemUrl)?.thumbUrl || itemUrl),
      viewerFallbacks: fallbackUrls,
      viewerSaves: fallbackUrls.map((itemUrl) => Boolean(byUrl.get(itemUrl)?.allowDownload)),
      viewerStart: start >= 0 ? start : 0,
    });
  },

  onViewerClose() {
    this.setData({ viewerShow: false });
  },
});
