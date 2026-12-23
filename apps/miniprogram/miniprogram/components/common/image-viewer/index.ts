import { getStoredIdentityBinding } from '../../../services/identity-binding.service';

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function barMetrics(): { top: number; height: number } {
  try {
    const menu = wx.getMenuButtonBoundingClientRect();
    if (menu && menu.top) {
      return { top: menu.top, height: menu.height || 32 };
    }
    const system = wx.getSystemInfoSync();
    return { top: (system.statusBarHeight || 20) + 6, height: 32 };
  } catch {
    return { top: 24, height: 32 };
  }
}

function viewerLabel(): string {
  const record = getStoredIdentityBinding();
  const displayName = record?.displayName?.trim() ?? '';
  const employeeNo = record?.employeeNo?.trim() ?? '';
  const emailName = record?.companyEmail?.split('@')[0]?.trim() ?? '';
  const name = displayName || employeeNo || emailName;
  const now = new Date();
  const time = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return name ? `${name}  ${time}` : time;
}

Component({
  properties: {
    urls: { type: Array, value: [] },
    thumbs: { type: Array, value: [] },
    fallbacks: { type: Array, value: [] },
    saves: { type: Array, value: [] },
    startIndex: { type: Number, value: 0 },
  },
  data: {
    ready: false,
    index: 0,
    activeSrc: '',
    placeholderSrc: '',
    hdLoaded: false,
    zoomed: false,
    label: '',
    allowSave: false,
    barTop: 24,
    barHeight: 32,
    chrome: true,
    zoomCue: { id: 0, x: 0, y: 0 },
    rows: [2, 15, 28, 41, 54, 67, 80, 93],
  },
  lifetimes: {
    attached() {
      const urls = (this.properties.urls as string[]) || [];
      const thumbs = (this.properties.thumbs as string[]) || [];
      const requested = Number(this.properties.startIndex) || 0;
      const index = requested >= 0 && requested < urls.length ? requested : 0;
      const saves = (this.properties.saves as boolean[]) || [];
      const bar = barMetrics();
      const activeSrc = urls[index] || '';
      const thumb = thumbs[index] || '';
      const placeholderSrc = thumb && thumb !== activeSrc ? thumb : '';
      this.setData({
        ready: true,
        index,
        activeSrc,
        placeholderSrc,
        hdLoaded: !placeholderSrc,
        zoomed: false,
        label: viewerLabel(),
        allowSave: Boolean(saves[index]),
        barTop: bar.top,
        barHeight: bar.height,
      });
    },
    detached() {
      if (this.chromeTimer) {
        clearTimeout(this.chromeTimer);
      }
    },
  },
  methods: {
    onTouchStart(event: WechatMiniprogram.TouchEvent) {
      if (this.chromeTimer) {
        clearTimeout(this.chromeTimer);
        this.chromeTimer = 0;
      }
      const touches = event.touches || [];
      const point = touches[0];
      this.swipeArmed = Boolean(point) && touches.length === 1 && !this.zoomed;
      this.swipeX = point ? point.clientX : 0;
      this.swipeY = point ? point.clientY : 0;
    },
    onFingerUp(event: WechatMiniprogram.CustomEvent<{ x?: number; y?: number }>) {
      const x = Number(event.detail && event.detail.x) || 0;
      const y = Number(event.detail && event.detail.y) || 0;
      const now = Date.now();
      const near = Math.abs(x - (this.lastTapX || 0)) < 48 && Math.abs(y - (this.lastTapY || 0)) < 48;
      if (this.lastTapAt && now - this.lastTapAt < 320 && near) {
        this.lastTapAt = 0;
        if (this.chromeTimer) {
          clearTimeout(this.chromeTimer);
          this.chromeTimer = 0;
        }
        const id = (this.zoomSeq || 0) + 1;
        this.zoomSeq = id;
        this.setData({ zoomCue: { id, x, y } });
        return;
      }
      this.lastTapAt = now;
      this.lastTapX = x;
      this.lastTapY = y;
      if (this.chromeTimer) {
        clearTimeout(this.chromeTimer);
      }
      this.chromeTimer = setTimeout(() => {
        this.chromeTimer = 0;
        this.setData({ chrome: !this.data.chrome });
      }, 320);
    },
    onTouchEnd(event: WechatMiniprogram.TouchEvent) {
      if (!this.swipeArmed || this.zoomed) {
        this.swipeArmed = false;
        return;
      }
      this.swipeArmed = false;
      const point = (event.changedTouches || [])[0];
      if (!point) {
        return;
      }
      const dx = point.clientX - this.swipeX;
      const dy = point.clientY - this.swipeY;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy)) {
        return;
      }
      const urls = (this.properties.urls as string[]) || [];
      const next = this.data.index + (dx < 0 ? 1 : -1);
      if (next < 0 || next >= urls.length) {
        return;
      }
      const saves = (this.properties.saves as boolean[]) || [];
      const thumbs = (this.properties.thumbs as string[]) || [];
      const activeSrc = urls[next] || '';
      const thumb = thumbs[next] || '';
      const placeholderSrc = thumb && thumb !== activeSrc ? thumb : '';
      this.zoomed = false;
      this.setData({
        index: next,
        activeSrc,
        placeholderSrc,
        hdLoaded: !placeholderSrc,
        zoomed: false,
        allowSave: Boolean(saves[next]),
        chrome: true,
      });
    },
    onImageLoad() {
      if (!this.data.hdLoaded) {
        this.setData({ hdLoaded: true });
      }
    },
    onImageError() {
      const fallbacks = (this.properties.fallbacks as string[]) || [];
      const fallback = fallbacks[this.data.index] || '';
      if (fallback && fallback !== this.data.activeSrc) {
        this.setData({ activeSrc: fallback });
        return;
      }
      if (!this.data.hdLoaded) {
        this.setData({ hdLoaded: true });
      }
    },
    onZoom(event: WechatMiniprogram.CustomEvent<{ zoomed?: boolean }>) {
      const zoomed = Boolean(event.detail && event.detail.zoomed);
      this.zoomed = zoomed;
      this.swipeArmed = false;
      this.setData({ zoomed });
    },
    onClose() {
      this.triggerEvent('close');
    },
  },
});
