import {
  downloadWetalkReaderImage,
  getCachedWetalkReaderImage,
} from '../../../services/wetalk.service';
import { RequestError } from '../../../types/api';

type ReaderPageInstance = WechatMiniprogram.Component.TrivialInstance & {
  _imageRequest?: number;
  _loadedCoverImage?: string;
};

Component({
  properties: {
    page: { type: Object, value: {} },
    isMapMode: { type: Boolean, value: false },
    catchMove: { type: Boolean, value: false },
  },
  data: { protectedImagePath: '', imageLoading: false, imageError: '' },
  observers: {
    page() {
      void this.loadProtectedImage();
    },
  },
  lifetimes: {
    detached() {
      const self = this as ReaderPageInstance;
      self._imageRequest = (self._imageRequest || 0) + 1;
      self._loadedCoverImage = '';
    },
  },
  methods: {
    async loadProtectedImage(force = false) {
      const self = this as ReaderPageInstance;
      const page = this.properties.page as { protectedImage?: boolean; coverImage?: string };
      if (!page?.protectedImage) {
        self._imageRequest = (self._imageRequest || 0) + 1;
        self._loadedCoverImage = '';
        if (this.data.protectedImagePath || this.data.imageLoading || this.data.imageError) {
          this.setData({ protectedImagePath: '', imageLoading: false, imageError: '' });
        }
        return;
      }
      const coverImage = String(page.coverImage || '').trim();
      if (!coverImage) {
        self._imageRequest = (self._imageRequest || 0) + 1;
        self._loadedCoverImage = '';
        this.setData({
          protectedImagePath: '',
          imageLoading: false,
          imageError: '阅读页地址缺失，请重新打开',
        });
        return;
      }
      if (!force && self._loadedCoverImage === coverImage && this.data.protectedImagePath) {
        return;
      }
      if (!force) {
        const cached = getCachedWetalkReaderImage(coverImage);
        if (cached) {
          self._imageRequest = (self._imageRequest || 0) + 1;
          self._loadedCoverImage = coverImage;
          if (
            this.data.protectedImagePath !== cached ||
            this.data.imageLoading ||
            this.data.imageError
          ) {
            this.setData({ protectedImagePath: cached, imageLoading: false, imageError: '' });
          }
          return;
        }
      }
      const sequence = (self._imageRequest || 0) + 1;
      self._imageRequest = sequence;
      self._loadedCoverImage = '';
      this.setData({ protectedImagePath: '', imageError: '', imageLoading: true });
      try {
        const file = await downloadWetalkReaderImage(coverImage);
        if (self._imageRequest === sequence) {
          self._loadedCoverImage = coverImage;
          this.setData({ protectedImagePath: file, imageLoading: false, imageError: '' });
        }
      } catch (error) {
        if (self._imageRequest === sequence) {
          const message =
            error instanceof RequestError && error.message
              ? error.message
              : '页图暂不可用，点击重试';
          this.setData({ imageLoading: false, imageError: message });
        }
      }
    },
    onRetryImage() {
      if (this.data.imageLoading) return;
      return this.loadProtectedImage(true);
    },
    onZoomChange(event: WechatMiniprogram.CustomEvent) {
      const zoomed = Boolean((event.detail as { zoomed?: boolean })?.zoomed);
      this.triggerEvent('zoomchange', { zoomed });
    },
  },
});
