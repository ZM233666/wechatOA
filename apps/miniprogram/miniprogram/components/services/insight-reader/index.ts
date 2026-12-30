import {
  getInsightReport,
  type InsightReportPageView,
  type InsightReportView,
} from '../../../services/services.service';
import { getCampusMapAsReport, getWetalkIssueAsReport } from '../../../services/kb-life.service';
import { prefetchWetalkReaderImages } from '../../../services/wetalk.service';
import {
  friendlyUnavailablePageData,
  logPageLoadIssue,
  standbyPageData,
} from '../../../utils/friendly-page-error';
import { openRemotePdf } from '../../../utils/open-remote-pdf';
import { handleIdentityAccessFailure, isIdentityAuthError } from '../../../utils/identity-access';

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

const FLIP_ANIM_MS = 420;
/** 预留视图层尾帧裕量，避免 JS 定时器提前抢跑打断最后一帧 */
const FLIP_TAIL_BUFFER_MS = 28;
/** 翻页落定后错峰后台挂载新边缘页，确保落定帧 0 解码 */
const SLOT_DEFER_MS = 50;

interface BookSlot {
  id: string;
  role: 'prev' | 'current' | 'next';
  page: ReaderPage;
}

function buildBookSlots(
  pages: ReaderPage[],
  current: number,
  options?: {
    overridePrevIndex?: number;
    overrideNextIndex?: number;
    omitPrev?: boolean;
    omitNext?: boolean;
  },
): BookSlot[] {
  const slots: BookSlot[] = [];
  const prevIdx =
    typeof options?.overridePrevIndex === 'number' ? options.overridePrevIndex : current - 1;
  const nextIdx =
    typeof options?.overrideNextIndex === 'number' ? options.overrideNextIndex : current + 1;
  if (!options?.omitPrev && prevIdx >= 0 && prevIdx < pages.length && prevIdx !== current) {
    const page = pages[prevIdx];
    slots.push({ id: page.id, role: 'prev', page });
  }
  if (current >= 0 && current < pages.length) {
    const page = pages[current];
    slots.push({ id: page.id, role: 'current', page });
  }
  if (
    !options?.omitNext &&
    nextIdx >= 0 &&
    nextIdx < pages.length &&
    nextIdx !== current &&
    nextIdx !== prevIdx
  ) {
    const page = pages[nextIdx];
    slots.push({ id: page.id, role: 'next', page });
  }
  return slots;
}

function measureStageMetrics(headerInset: number): {
  stageWidth: number;
  stageHeight: number;
  stageTop: number;
} {
  const windowInfo = wx.getWindowInfo();
  const stageWidth = Math.max(Math.floor(windowInfo.windowWidth || 375), 240);
  const stageHeight = Math.max(Math.floor((windowInfo.windowHeight || 667) - headerInset - 96), 280);
  return {
    stageWidth,
    stageHeight,
    stageTop: Math.max(Math.floor(headerInset), 0),
  };
}

/** 计算让当前高亮缩略图平滑居中的 scroll-left（px） */
function computeThumbScrollLeft(current: number, total: number): number {
  if (total <= 1) {
    return 0;
  }
  const windowWidth = Math.max(wx.getWindowInfo().windowWidth || 375, 240);
  const rpxToPx = windowWidth / 750;
  const thumbW = 96 * rpxToPx;
  const gap = 14 * rpxToPx;
  const step = thumbW + gap;
  const containerW = Math.max(windowWidth - 48 * rpxToPx, thumbW);
  const contentW = total * thumbW + Math.max(total - 1, 0) * gap;
  const maxScroll = Math.max(contentW - containerW, 0);
  if (maxScroll <= 0) {
    return 0;
  }
  const target = current * step + thumbW / 2 - containerW / 2;
  return Math.round(Math.max(0, Math.min(target, maxScroll)));
}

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
    emptyInsight: false,
    fallbackPdfUrl: '',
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
    /** 3 槽位滑窗 [prev, current, next]，靠 wx:key="id" 原地复用已解码页面 */
    bookSlots: [] as BookSlot[],
    flipping: false,
    flipDirection: '' as '' | 'next' | 'prev',
    bookEntered: false,
    pageZoomed: false,
    thumbScrollLeft: 0,
    bookGesture: {
      canPrev: false,
      canNext: false,
      resetToken: 0,
      zoomed: false,
      stageWidth: 375,
      stageHeight: 560,
      stageTop: 64,
    },
  },

  lifetimes: {
    attached() {
      this.refreshLayout();
    },
    detached() {
      this.clearSlotDeferTimer();
    },
  },

  observers: {
    // 不要把会在 refreshLayout/loadReport 里 setData 的字段放进依赖，否则会死循环卡死模拟器
    'visible, reportId, source'(visible: boolean, reportId: string) {
      if (!visible) {
        this.clearSlotDeferTimer();
        (this as WechatMiniprogram.Component.TrivialInstance & { _loadingReportId?: string })._loadingReportId =
          '';
        this.setData({
          flipping: false,
          flipDirection: '',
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
        emptyInsight: false,
        fallbackPdfUrl: '',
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
          if (this.properties.source === 'insights') {
            const fallbackPdfUrl = (report.pdfUrl || '').trim();
            this.setData({
              ...(fallbackPdfUrl
                ? friendlyUnavailablePageData({
                    title: report.title || 'KB Insights',
                    description: '可打开 PDF 查看完整报告',
                  })
                : standbyPageData()),
              emptyInsight: true,
              fallbackPdfUrl,
            });
            return;
          }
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
            bookSlots: buildBookSlots(pages, 0),
            flipping: false,
            flipDirection: '',
            bookEntered: false,
            pageZoomed: false,
            thumbScrollLeft: 0,
            bookGesture: {
              canPrev: false,
              canNext,
              resetToken: (this.data.bookGesture?.resetToken || 0) + 1,
              zoomed: false,
              ...measureStageMetrics(this.data.headerInset || 64),
            },
          },
          () => {
            self._loadingReportId = '';
            this.prefetchNeighborPages(0);
            if (isBookMode) {
              setTimeout(() => this.setData({ bookEntered: true }), 20);
            }
            if (showInsightShare) {
              this.triggerEvent('sharechange', {
                title: report.title,
                imageUrl: shareImage,
                path: `/subpackages/services/insights/reader?id=${encodeURIComponent(report.id)}`,
              });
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
        const needBind = error instanceof Error && /尚未完成身份绑定|NEED_BIND/.test(error.message);
        this.setData(
          friendlyUnavailablePageData(
            needBind
              ? { title: '需要重新绑定身份', description: '当前微信尚未绑定，请到 Setting 完成绑定' }
              : isIdentityAuthError(error)
                ? { title: '登录状态已失效', description: '点击重新打开刊物' }
                : { description: '点击重试' },
          ),
        );
      }
    },

    prefetchNeighborPages(current: number) {
      const pages = this.data.pages || [];
      if (!pages.length) {
        return;
      }
      const candidates = [current + 1, current + 2, current - 1]
        .filter((index) => index >= 0 && index < pages.length)
        .map((index) => pages[index])
        .filter((page): page is ReaderPage => Boolean(page?.protectedImage && page?.coverImage))
        .map((page) => String(page.coverImage || ''));
      if (candidates.length) {
        prefetchWetalkReaderImages(candidates);
      }
    },

    clearSlotDeferTimer() {
      const self = this as WechatMiniprogram.Component.TrivialInstance & {
        _slotDeferTimer?: number;
      };
      if (self._slotDeferTimer) {
        clearTimeout(self._slotDeferTimer);
        self._slotDeferTimer = 0;
      }
    },

    buildBookGesture(options: {
      canPrev: boolean;
      canNext: boolean;
      resetToken: number;
      zoomed?: boolean;
    }) {
      return {
        canPrev: options.canPrev,
        canNext: options.canNext,
        resetToken: options.resetToken,
        zoomed: Boolean(options.zoomed),
        ...measureStageMetrics(this.data.headerInset || 64),
      };
    },

    syncNav(current: number) {
      this.clearSlotDeferTimer();
      const total = this.data.pages.length;
      const safe = Math.max(0, Math.min(current, total - 1));
      const canPrev = safe > 0;
      const canNext = safe < total - 1;
      this.setData({
        current: safe,
        canPrev,
        canNext,
        bookSlots: buildBookSlots(this.data.pages, safe),
        flipping: false,
        flipDirection: '',
        pageZoomed: false,
        thumbScrollLeft: computeThumbScrollLeft(safe, total),
        bookGesture: this.buildBookGesture({
          canPrev,
          canNext,
          resetToken: (this.data.bookGesture?.resetToken || 0) + 1,
          zoomed: false,
        }),
      });
      this.prefetchNeighborPages(safe);
    },

    /**
     * 翻页落定：靠 wx:key="id" 原地复用已解码好的前/当前页（0 解码、0 闪烁），
     * 视野外新的一页延后 SLOT_DEFER_MS 错峰挂载并预热，彻底消除落定帧卡顿。
     */
    async finalizeBookFlip(
      targetIndex: number,
      options: { direction: 'next' | 'prev'; duration?: number; fromIndex: number },
    ) {
      if (targetIndex < 0 || targetIndex >= this.data.pages.length) {
        return;
      }
      const waitMs =
        (typeof options.duration === 'number' && options.duration > 0
          ? options.duration
          : FLIP_ANIM_MS) + FLIP_TAIL_BUFFER_MS;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      const total = this.data.pages.length;
      const safe = Math.max(0, Math.min(targetIndex, total - 1));
      const canPrev = safe > 0;
      const canNext = safe < total - 1;
      const resetToken = this.data.bookGesture?.resetToken || 0;
      const gesture = this.buildBookGesture({
        canPrev,
        canNext,
        resetToken: resetToken + 1,
        zoomed: false,
      });

      const isAdjacent = Math.abs(safe - options.fromIndex) === 1;
      // 第 1 阶段：只把刚参与翻页的已有页面原地切换角色，绝不在此帧新建组件或解码新图
      const immediateSlots = isAdjacent
        ? buildBookSlots(this.data.pages, safe, {
            omitNext: options.direction === 'next',
            omitPrev: options.direction === 'prev',
          })
        : buildBookSlots(this.data.pages, safe);

      this.setData({
        current: safe,
        canPrev,
        canNext,
        bookSlots: immediateSlots,
        flipping: false,
        flipDirection: '',
        pageZoomed: false,
        thumbScrollLeft: computeThumbScrollLeft(safe, total),
        bookGesture: gesture,
      });

      // 第 2 阶段：UI 静止后再错峰补挂视野外的新边缘页并静默预取相邻页
      this.clearSlotDeferTimer();
      const self = this as WechatMiniprogram.Component.TrivialInstance & {
        _slotDeferTimer?: number;
      };
      self._slotDeferTimer = setTimeout(() => {
        self._slotDeferTimer = 0;
        if (this.data.current !== safe || this.data.flipping) {
          return;
        }
        if (isAdjacent) {
          this.setData({
            bookSlots: buildBookSlots(this.data.pages, safe),
          });
        }
        this.prefetchNeighborPages(safe);
      }, SLOT_DEFER_MS) as unknown as number;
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

    onBookFlipCommit(payload: { direction?: string; duration?: number }) {
      this.clearSlotDeferTimer();
      const fromIndex = this.data.current;
      const direction = payload?.direction === 'prev' ? 'prev' : 'next';
      const target = direction === 'next' ? fromIndex + 1 : fromIndex - 1;
      if (target < 0 || target >= this.data.pages.length) {
        this.setData({
          bookGesture: this.buildBookGesture({
            canPrev: this.data.canPrev,
            canNext: this.data.canNext,
            resetToken: (this.data.bookGesture?.resetToken || 0) + 1,
            zoomed: this.data.pageZoomed,
          }),
        });
        return;
      }
      const duration =
        typeof payload?.duration === 'number' && payload.duration > 0
          ? payload.duration
          : FLIP_ANIM_MS;
      void this.finalizeBookFlip(target, { direction, duration, fromIndex });
    },

    /** 轻点书页左/右边缘快捷翻页 */
    onBookEdgeTap(payload: { direction?: string }) {
      const direction = payload?.direction === 'prev' ? 'prev' : 'next';
      const canMove = direction === 'next' ? this.data.canNext : this.data.canPrev;
      if (!canMove || this.data.flipping) {
        this.setData({
          bookGesture: this.buildBookGesture({
            canPrev: this.data.canPrev,
            canNext: this.data.canNext,
            resetToken: (this.data.bookGesture?.resetToken || 0) + 1,
            zoomed: this.data.pageZoomed,
          }),
        });
        return;
      }
      void this.playFlip(direction);
    },

    async playFlip(direction: 'next' | 'prev', targetIndex?: number) {
      if (this.data.flipping) {
        return;
      }
      this.clearSlotDeferTimer();
      const fromIndex = this.data.current;
      const nextIndex =
        typeof targetIndex === 'number'
          ? targetIndex
          : direction === 'next'
            ? fromIndex + 1
            : fromIndex - 1;
      if (nextIndex < 0 || nextIndex >= this.data.pages.length) {
        return;
      }

      const targetPage = this.data.pages[nextIndex];
      const expectedRole = direction === 'next' ? 'next' : 'prev';
      const alreadyMounted = this.data.bookSlots.some(
        (slot) => slot.role === expectedRole && slot.id === targetPage?.id,
      );

      // 常规相邻翻页时目标槽位早已预解码就绪，仅需开启 flipping，0 换图零卡顿！
      if (alreadyMounted) {
        this.setData({
          flipping: true,
          flipDirection: direction,
        });
      } else {
        this.setData({
          bookSlots: buildBookSlots(
            this.data.pages,
            fromIndex,
            direction === 'next'
              ? { overrideNextIndex: nextIndex }
              : { overridePrevIndex: nextIndex },
          ),
          flipping: true,
          flipDirection: direction,
        });
      }
      await this.finalizeBookFlip(nextIndex, { direction, duration: FLIP_ANIM_MS, fromIndex });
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
      let lastBucket = -1;
      wx.showLoading({ title: '准备文件', mask: true });
      const task = wx.downloadFile({
        url: pdfUrl,
        timeout: 120_000,
        success: (download) => {
          wx.hideLoading();
          if (download.statusCode !== 200 || !download.tempFilePath) {
            wx.showToast({ title: '文件下载失败', icon: 'none' });
            return;
          }
          this.setData({ shareFilePath: download.tempFilePath });
          this.sendInsightPdf(download.tempFilePath);
        },
        fail: (err) => {
          wx.hideLoading();
          const timeout = /timeout|timed out|超时/i.test(String(err.errMsg || ''));
          wx.showToast({
            title: timeout ? '文件较大，下载超时请重试' : '文件下载失败',
            icon: 'none',
          });
        },
      });
      task?.onProgressUpdate?.((event) => {
        const progress = Math.max(0, Math.min(100, Math.floor(Number(event.progress) || 0)));
        const bucket = Math.floor(progress / 5) * 5;
        if (progress > 0 && progress < 100 && bucket !== lastBucket) {
          lastBucket = bucket;
          wx.showLoading({ title: `准备文件 ${progress}%`, mask: true });
        }
      });
    },

    onPageZoom(event: WechatMiniprogram.CustomEvent) {
      const role = (event.currentTarget?.dataset as { role?: string } | undefined)?.role;
      if (this.data.isBookMode && role && role !== 'current') {
        return;
      }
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

    onRetryLoad() {
      const reportId = String(this.properties.reportId || '');
      if (!reportId || this.data.pageStatus === 'loading' || this.data.emptyInsight) {
        return;
      }
      void this.loadReport(reportId);
    },

    async onOpenFallbackPdf() {
      const self = this as WechatMiniprogram.Component.TrivialInstance & {
        _openingPdf?: boolean;
      };
      const url = this.data.fallbackPdfUrl;
      if (!url || self._openingPdf) {
        return;
      }
      self._openingPdf = true;
      try {
        await openRemotePdf(url);
      } catch (error) {
        wx.showToast({
          title: error instanceof Error && error.message ? error.message : 'PDF 打开失败，请稍后重试',
          icon: 'none',
        });
      } finally {
        self._openingPdf = false;
      }
    },

    onClose() {
      this.triggerEvent('close');
    },
  },
});
