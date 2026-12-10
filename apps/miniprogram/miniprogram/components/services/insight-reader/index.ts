import {
  getInsightReport,
  type InsightReportPageView,
  type InsightReportView,
} from '../../../services/services.service';
import { getCampusMapAsReport, getWetalkIssueAsReport } from '../../../services/kb-life.service';
import { friendlyUnavailablePageData, logPageLoadIssue } from '../../../utils/friendly-page-error';
import { handleIdentityAccessFailure } from '../../../utils/identity-access';

type ReaderPage = InsightReportPageView & { thumbLabel: string };

function withThumbLabels(pages: InsightReportPageView[]): ReaderPage[] {
  return pages.map((page, index) => ({
    ...page,
    thumbLabel: index === 0 ? 'COVER' : String(index),
  }));
}

function getNavHeaderHeight(): number {
  const windowInfo = wx.getWindowInfo();
  const menuButton = wx.getMenuButtonBoundingClientRect();
  const statusBarHeight = windowInfo.statusBarHeight || 20;
  const gap = Math.max(menuButton.top - statusBarHeight, 4);
  const navBarHeight = menuButton.height + gap * 2;
  return statusBarHeight + navBarHeight;
}

/** 与 app-tab-bar placeholder：116rpx + safe-area-inset-bottom 对齐 */
function getTabBarHeight(): number {
  const windowInfo = wx.getWindowInfo();
  const tabBarRpx = 116;
  const tabBarPx = (tabBarRpx / 750) * windowInfo.windowWidth;
  const safeBottom = Math.max(
    (windowInfo.screenHeight || windowInfo.windowHeight) -
      (windowInfo.safeArea?.bottom || windowInfo.windowHeight),
    0,
  );
  return tabBarPx + safeBottom;
}

function measureReaderHeight(options: {
  fullWindow?: boolean;
  hasNavBar?: boolean;
  hasTabBar?: boolean;
} = {}): number {
  const windowInfo = wx.getWindowInfo();
  if (options.fullWindow) {
    return Math.max(Math.floor(windowInfo.windowHeight), 320);
  }
  let height = windowInfo.windowHeight;
  if (options.hasNavBar) {
    height -= getNavHeaderHeight();
  }
  if (options.hasTabBar) {
    height -= getTabBarHeight();
  }
  return Math.max(Math.floor(height), 320);
}

function shareFileName(title: string): string {
  const base = title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'KB Insights';
  const clipped = base.slice(0, 60);
  return /\.pdf$/i.test(clipped) ? clipped : `${clipped}.pdf`;
}

function isPdfUrl(url: string): boolean {
  const path = url.split('?')[0].split('#')[0];
  return /\.pdf$/i.test(path);
}

const FLIP_ANIM_MS = 400;
/** 遮罩换页时等一帧再露出顶层，避免底层先换成下一页被看见 */
const FLIP_SWAP_FRAME_MS = 24;

Component({
  options: {
    // 让根节点直接参与父级 flex，页码栏才能贴底
    virtualHost: true,
  },

  properties: {
    visible: {
      type: Boolean,
      value: false,
    },
    reportId: {
      type: String,
      value: '',
    },
    /** insights | wetalk | campus-map */
    source: {
      type: String,
      value: 'insights',
    },
    /**
     * 仅自定义 app-tab-bar 占位时传 true。
     * 原生 tabBar 页的 windowHeight 已不含底栏，勿再传 true，否则会出现黑色空档。
     */
    withTabBar: {
      type: Boolean,
      value: false,
    },
    /** 上方是否还有 nav-brand 占位；阅读态隐藏导航时传 false */
    hasNavBar: {
      type: Boolean,
      value: true,
    },
    /** 由父级 flex 撑满剩余高度（推荐），避免像素高度与底栏错位 */
    fillParent: {
      type: Boolean,
      value: true,
    },
  },

  data: {
    report: null as InsightReportView | null,
    pages: [] as ReaderPage[],
    current: 0,
    canPrev: false,
    canNext: false,
    pageStatus: 'idle' as 'idle' | 'loading' | 'success' | 'empty',
    emptyTitle: '暂无内容',
    emptyDesc: '当前暂无可展示的信息，请稍后再试。',
    errorText: '',
    shareTitle: '',
    shareImage: '',
    showInsightShare: false,
    shareFilePath: '',
    shareSheetVisible: false,
    shareIsPdf: false,
    readerHeight: 0,
    /** 与 nav-brand 同高，内容从标题栏下沿开始 */
    headerInset: 64,
    /** 关闭/分享与胶囊垂直居中对齐 */
    chromeTop: 12,
    isMapMode: false,
    isBookMode: false,
    hideDock: false,
    currentPage: null as ReaderPage | null,
    underPage: null as ReaderPage | null,
    /** 参与 3D 动效的页（向前翻为当前页，向后翻为即将盖回的上页） */
    flipLeafPage: null as ReaderPage | null,
    flipping: false,
    flipDirection: '' as '' | 'next' | 'prev',
    /** 向前翻页落定：先藏起顶层叶再复位 transform，避免 -92° 弹回闪烁 */
    bookSwapMask: false,
    bookEntered: false,
    pageZoomed: false,
    bookGesture: {
      canPrev: false,
      canNext: false,
      resetToken: 0,
      zoomed: false,
    },
  },

  lifetimes: {
    attached() {
      this.refreshLayout();
    },
  },

  observers: {
    // 不要把会在 refreshLayout/loadReport 里 setData 的字段放进依赖，否则会死循环卡死模拟器
    'visible, reportId, source'(visible: boolean, reportId: string) {
      if (!visible) {
        (this as WechatMiniprogram.Component.TrivialInstance & { _loadingReportId?: string })._loadingReportId =
          '';
        this.setData({
          flipping: false,
          flipDirection: '',
          bookSwapMask: false,
          bookEntered: false,
          shareSheetVisible: false,
        });
        return;
      }
      this.refreshLayout();
      if (!reportId) {
        return;
      }
      const self = this as WechatMiniprogram.Component.TrivialInstance & {
        _loadingReportId?: string;
      };
      if (this.data.report?.id === reportId && this.data.pageStatus === 'success') {
        return;
      }
      if (self._loadingReportId === reportId) {
        return;
      }
      void this.loadReport(reportId);
    },
  },

  methods: {
    refreshLayout() {
      const isMapMode = this.properties.source === 'campus-map';
      const isBookMode = this.properties.source === 'wetalk' || this.properties.source === 'insights';
      const withTabBar = Boolean(this.properties.withTabBar);
      const hasNavBar = Boolean(this.properties.hasNavBar);
      const fillParent = this.properties.fillParent !== false;
      const fullWindow = isMapMode && !withTabBar && !hasNavBar;
      const menuButton = wx.getMenuButtonBoundingClientRect();
      const headerInset = getNavHeaderHeight();
      // 无外部 nav 时：按钮与胶囊垂直居中；有 nav 时贴在内容区顶部
      const btnSize = 32;
      const chromeTop = !hasNavBar
        ? Math.max(Math.round(menuButton.top + (menuButton.height - btnSize) / 2), 8)
        : 12;
      const next = {
        readerHeight: fillParent
          ? 0
          : measureReaderHeight({
              fullWindow,
              hasNavBar: fullWindow ? false : hasNavBar,
              hasTabBar: withTabBar,
            }),
        headerInset,
        chromeTop,
        isMapMode,
        isBookMode,
      };
      // 值未变则跳过，减少无意义 setData
      if (
        this.data.readerHeight === next.readerHeight &&
        this.data.headerInset === next.headerInset &&
        this.data.chromeTop === next.chromeTop &&
        this.data.isMapMode === next.isMapMode &&
        this.data.isBookMode === next.isBookMode
      ) {
        return;
      }
      this.setData(next);
    },

    async loadReport(id: string) {
      const self = this as WechatMiniprogram.Component.TrivialInstance & {
        _loadingReportId?: string;
      };
      self._loadingReportId = id;
      this.setData({
        pageStatus: 'loading',
        errorText: '',
        current: 0,
        flipping: false,
        flipDirection: '',
        bookEntered: false,
        showInsightShare: false,
        shareFilePath: '',
        shareSheetVisible: false,
      });
      this.refreshLayout();
      try {
        const report =
          this.properties.source === 'wetalk'
            ? await getWetalkIssueAsReport(id)
            : this.properties.source === 'campus-map'
              ? await getCampusMapAsReport(id)
              : await getInsightReport(id);

        // 若期间切换了报告，丢弃过期结果
        if (self._loadingReportId !== id) {
          return;
        }

        const isMapMode = this.properties.source === 'campus-map';
        const isBookMode = this.properties.source === 'wetalk' || this.properties.source === 'insights';
        const pages = withThumbLabels(report.pages).map((page, index) => ({
          ...page,
          thumbLabel: isMapMode
            ? report.pages.length <= 1
              ? 'MAP'
              : String(index + 1)
            : page.thumbLabel,
        }));
        if (!pages.length) {
          self._loadingReportId = '';
          this.setData(friendlyUnavailablePageData());
          return;
        }

        const canNext = pages.length > 1;
        const pdfUrl = (report.pdfUrl || '').trim();
        const shareIsPdf = isPdfUrl(pdfUrl);
        const showInsightShare = this.properties.source === 'insights' && Boolean(pdfUrl);
        const shareImage = report.image || pages[0]?.coverImage || pages[0]?.bodyImage || '';
        this.setData(
          {
            report,
            pages,
            current: 0,
            canPrev: false,
            canNext,
            pageStatus: 'success',
            shareTitle: report.title,
            shareImage,
            showInsightShare,
            shareFilePath: '',
            shareSheetVisible: false,
            shareIsPdf,
            isMapMode,
            isBookMode,
            hideDock: isMapMode && pages.length <= 1,
            currentPage: pages[0],
            underPage: pages[1] || pages[0],
            flipLeafPage: pages[0],
            flipping: false,
            flipDirection: '',
            bookEntered: false,
            pageZoomed: false,
            bookGesture: {
              canPrev: false,
              canNext,
              resetToken: 1,
              zoomed: false,
            },
          },
          () => {
            self._loadingReportId = '';
            if (isBookMode) {
              setTimeout(() => this.setData({ bookEntered: true }), 20);
            }
            if (showInsightShare) {
              this.triggerEvent('sharechange', {
                title: report.title,
                imageUrl: shareImage,
                path: `/subpackages/services/insights/reader?id=${encodeURIComponent(report.id)}`,
              });
              if (shareIsPdf) {
                this.prepareInsightPdf(pdfUrl);
              }
            }
          },
        );
      } catch (error) {
        if (self._loadingReportId === id) {
          self._loadingReportId = '';
        }
        logPageLoadIssue('insight-reader', error);
        const source = String(this.properties.source || 'insights');
        const denied =
          source === 'wetalk'
            ? { kind: 'employee' as const, title: 'WeTalk' }
            : source === 'campus-map'
              ? { title: 'Campus Map' }
              : { title: 'KB Insights' };
        if (handleIdentityAccessFailure(error, denied)) {
          this.triggerEvent('close');
          return;
        }
        this.setData(friendlyUnavailablePageData());
      }
    },

    syncNav(current: number) {
      const total = this.data.pages.length;
      const safe = Math.max(0, Math.min(current, total - 1));
      const currentPage = this.data.pages[safe] || null;
      const underPage =
        this.data.pages[Math.min(safe + 1, total - 1)] || currentPage;
      const canPrev = safe > 0;
      const canNext = safe < total - 1;
      this.setData({
        current: safe,
        canPrev,
        canNext,
        currentPage,
        underPage,
        flipLeafPage: currentPage,
        flipping: false,
        flipDirection: '',
        pageZoomed: false,
        bookGesture: {
          canPrev,
          canNext,
          resetToken: (this.data.bookGesture?.resetToken || 0) + 1,
          zoomed: false,
        },
      });
    },

  /**
   * 翻页落定：向前翻结束时顶层叶在 -92°，须先遮罩藏叶、换正面内容并复位 transform，再露出；
   * 向后翻结束时叶已在 0°，只同步索引并尽量不改 flipLeafPage 以免重载图片。
   */
    async finalizeBookFlip(
      targetIndex: number,
      options: { direction: 'next' | 'prev' },
    ) {
      if (targetIndex < 0 || targetIndex >= this.data.pages.length) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, FLIP_ANIM_MS));
      const total = this.data.pages.length;
      const safe = Math.max(0, Math.min(targetIndex, total - 1));
      const currentPage = this.data.pages[safe] || null;
      const underPage =
        this.data.pages[Math.min(safe + 1, total - 1)] || currentPage;
      const canPrev = safe > 0;
      const canNext = safe < total - 1;
      const resetToken = this.data.bookGesture?.resetToken || 0;
      const gesture = {
        canPrev,
        canNext,
        resetToken: resetToken + 1,
        zoomed: false,
      };

      if (options.direction === 'next') {
        this.setData({
          current: safe,
          canPrev,
          canNext,
          currentPage,
          flipLeafPage: currentPage,
          flipping: false,
          flipDirection: '',
          bookSwapMask: true,
          pageZoomed: false,
          bookGesture: gesture,
        });
        await new Promise((resolve) => setTimeout(resolve, FLIP_SWAP_FRAME_MS));
        this.setData({
          underPage,
          bookSwapMask: false,
        });
        return;
      }

      const settle: Record<string, unknown> = {
        current: safe,
        canPrev,
        canNext,
        currentPage,
        underPage,
        pageZoomed: false,
        flipping: false,
        flipDirection: '',
        bookSwapMask: false,
        bookGesture: gesture,
      };
      if (this.data.flipLeafPage?.id !== currentPage?.id) {
        settle.flipLeafPage = currentPage;
      }
      this.setData(settle);
    },

    onSwiperChange(event: WechatMiniprogram.SwiperChange) {
      this.syncNav(Number(event.detail.current) || 0);
    },

    onThumbTap(event: WechatMiniprogram.TouchEvent) {
      const { index } = event.currentTarget.dataset as { index?: number };
      if (typeof index !== 'number' || this.data.flipping) {
        return;
      }
      if (this.data.isBookMode) {
        const delta = index - this.data.current;
        if (delta === 0) {
          return;
        }
        void this.playFlip(delta > 0 ? 'next' : 'prev', index);
        return;
      }
      this.syncNav(index);
    },

    onPrev() {
      if (!this.data.canPrev || this.data.flipping) {
        return;
      }
      if (this.data.isBookMode) {
        void this.playFlip('prev');
        return;
      }
      this.syncNav(this.data.current - 1);
    },

    onNext() {
      if (!this.data.canNext || this.data.flipping) {
        return;
      }
      if (this.data.isBookMode) {
        void this.playFlip('next');
        return;
      }
      this.syncNav(this.data.current + 1);
    },

    onBookFlipProgress(payload: { progress?: number; direction?: string }) {
      const progress = Number(payload?.progress) || 0;
      if (progress <= 0.02) {
        if (this.data.flipDirection) {
          this.setData({ flipDirection: '' });
        }
        return;
      }
      const direction = payload?.direction === 'prev' ? 'prev' : 'next';
      if (this.data.flipDirection !== direction) {
        this.applyBookDragLayers(direction);
      }
    },

    applyBookDragLayers(direction: 'next' | 'prev') {
      if (direction === 'next') {
        const idx = this.data.current + 1;
        this.setData({
          flipDirection: 'next',
          flipLeafPage: this.data.currentPage,
          underPage: this.data.pages[idx] || this.data.currentPage,
        });
        return;
      }
      const idx = this.data.current - 1;
      const prevPage = this.data.pages[idx];
      if (!prevPage) {
        return;
      }
      this.setData({
        flipDirection: 'prev',
        flipLeafPage: prevPage,
        underPage: this.data.currentPage,
      });
    },

    /** 方向锁定：只换底页一次 */
    onBookDirLock(payload: { direction?: string }) {
      if (this.data.flipping) {
        return;
      }
      const direction = payload?.direction === 'prev' ? 'prev' : 'next';
      if (this.data.flipDirection === direction) {
        return;
      }
      this.applyBookDragLayers(direction);
    },

    onBookFlipCancel() {
      if (this.data.flipping) {
        return;
      }
      const currentPage = this.data.currentPage;
      const underPage =
        this.data.pages[Math.min(this.data.current + 1, this.data.pages.length - 1)] ||
        currentPage;
      this.setData({
        flipDirection: '',
        flipLeafPage: currentPage,
        underPage,
      });
    },

    onBookFlipCommit(payload: { direction?: string }) {
      const direction = payload?.direction === 'prev' ? 'prev' : 'next';
      const target =
        direction === 'next' ? this.data.current + 1 : this.data.current - 1;
      if (target < 0 || target >= this.data.pages.length) {
        this.onBookFlipCancel();
        return;
      }
      void this.finalizeBookFlip(target, { direction });
    },

    async playFlip(direction: 'next' | 'prev', targetIndex?: number) {
      if (this.data.flipping) {
        return;
      }
      const nextIndex =
        typeof targetIndex === 'number'
          ? targetIndex
          : direction === 'next'
            ? this.data.current + 1
            : this.data.current - 1;
      if (nextIndex < 0 || nextIndex >= this.data.pages.length) {
        return;
      }

      if (direction === 'next') {
        this.setData({
          flipping: true,
          flipDirection: 'next',
          flipLeafPage: this.data.currentPage,
          underPage: this.data.pages[nextIndex],
        });
      } else {
        this.setData({
          flipping: true,
          flipDirection: 'prev',
          flipLeafPage: this.data.pages[nextIndex],
          underPage: this.data.currentPage,
        });
      }
      await this.finalizeBookFlip(nextIndex, { direction });
    },

    prepareInsightPdf(url: string) {
      const self = this as WechatMiniprogram.Component.TrivialInstance & { _sharePdfUrl?: string };
      self._sharePdfUrl = url;
      wx.downloadFile({
        url,
        success: (res) => {
          if (self._sharePdfUrl !== url || res.statusCode !== 200 || !res.tempFilePath) {
            return;
          }
          this.setData({ shareFilePath: res.tempFilePath });
        },
      });
    },

    sendInsightPdf(filePath: string) {
      const title = this.data.report?.title || this.data.shareTitle || 'KB Insights';
      wx.shareFileMessage({
        filePath,
        fileName: shareFileName(title),
        fail(err) {
          const message = err.errMsg || '';
          if (/cancel/i.test(message)) {
            return;
          }
          wx.showToast({ title: '无法分享文件', icon: 'none' });
        },
      });
    },

    preventMove() {},

    onShareSheetClose() {
      this.setData({ shareSheetVisible: false });
    },

    onShareTap() {
      const pdfUrl = (this.data.report?.pdfUrl || '').trim();
      if (!pdfUrl) {
        wx.showToast({ title: '暂无可分享内容', icon: 'none' });
        return;
      }
      this.setData({ shareSheetVisible: true, shareIsPdf: isPdfUrl(pdfUrl) });
    },

    onShareFile() {
      const pdfUrl = (this.data.report?.pdfUrl || '').trim();
      const filePath = this.data.shareFilePath;
      this.setData({ shareSheetVisible: false });
      if (!pdfUrl) {
        return;
      }
      if (filePath) {
        this.sendInsightPdf(filePath);
        return;
      }
      wx.showLoading({ title: '准备文件', mask: true });
      wx.downloadFile({
        url: pdfUrl,
        success: (download) => {
          wx.hideLoading();
          if (download.statusCode !== 200 || !download.tempFilePath) {
            wx.showToast({ title: '文件下载失败', icon: 'none' });
            return;
          }
          this.setData({ shareFilePath: download.tempFilePath });
          this.sendInsightPdf(download.tempFilePath);
        },
        fail: () => {
          wx.hideLoading();
          wx.showToast({ title: '文件下载失败', icon: 'none' });
        },
      });
    },

    onPageZoom(event: WechatMiniprogram.CustomEvent) {
      const zoomed = Boolean((event.detail as { zoomed?: boolean })?.zoomed);
      if (zoomed === this.data.pageZoomed && zoomed === this.data.bookGesture.zoomed) {
        return;
      }
      this.setData({
        pageZoomed: zoomed,
        bookGesture: {
          ...this.data.bookGesture,
          zoomed,
        },
      });
    },

    onClose() {
      this.triggerEvent('close');
    },
  },
});
