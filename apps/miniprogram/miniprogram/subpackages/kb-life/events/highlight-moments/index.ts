import { runPullDownRefresh, showRefreshFailed } from '../../../../utils/pull-refresh';
import {
  getCompanyActivities,
  prefetchHighlightMomentAlbum,
  readPersistedCompanyActivities,
  type HighlightMomentAlbumSummaryView,
  type HighlightMomentsView,
} from '../../../../services/kb-life.service';
import { logPageLoadIssue } from '../../../../utils/friendly-page-error';
import { saveHighlightAlbumWarm, toGridThumbUrl } from './highlight-image';
import { prefetchImageUrls } from '../../../../utils/image-display-cache';
import { rejectNonEmployeeAccess } from '../../../../utils/identity-access';

function stripPresignedVersion(url: string): string {
  if (!url || url.indexOf('X-Amz-Signature=') < 0) {
    return url;
  }
  return url.replace(/&v=[^&#]*/gi, '');
}

function cleanSection(section: HighlightMomentsView): HighlightMomentsView {
  return {
    ...section,
    albums: section.albums.map((album) => {
      const coverImage = stripPresignedVersion(album.coverImage);
      return {
        ...album,
        coverImage: toGridThumbUrl(coverImage) || coverImage,
      };
    }),
  };
}

interface TimelineAlbum extends HighlightMomentAlbumSummaryView {
  monthText: string;
  monthKey: string;
  sortKey: string;
}

interface YearGroup {
  year: string;
  shortYear: string;
  albums: TimelineAlbum[];
}

interface RailTick {
  year: string;
  groupIndex: number;
  slot: number;
  tickPercent: number;
}

const MAX_RAIL_TICKS = 10;
/** 按最多 10 格铺满刻度区时的固定间距，年份少时也不拉开。 */
const RAIL_TICK_STEP = 100 / (MAX_RAIL_TICKS - 1);

function parseAlbumDate(
  occurredOn: string,
  publishedAt: string,
  dateLabel: string,
): { year: string; monthText: string; sortKey: string } {
  const dated = (occurredOn.trim() || publishedAt.trim()).match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?/,
  );
  if (dated) {
    const time = dated[4] ? `${dated[4]}:${dated[5]}:${dated[6]}` : '00:00:00';
    return {
      year: dated[1],
      monthText: `${Number(dated[2])}月`,
      sortKey: `${dated[1]}-${dated[2]}-${dated[3]}T${time}`,
    };
  }
  const label = dateLabel.trim();
  const match = label.match(/(\d{4})(?:\s*[-/.年]\s*(\d{1,2}))?/);
  if (!match) {
    return { year: '其他', monthText: '', sortKey: `0000-00-00T00:00:00-${label}` };
  }
  const month = match[2] ? match[2].padStart(2, '0') : '00';
  return {
    year: match[1],
    monthText: month === '00' ? '' : `${Number(month)}月`,
    sortKey: `${match[1]}-${month}-00T00:00:00`,
  };
}

function buildYearGroups(albums: HighlightMomentAlbumSummaryView[]): YearGroup[] {
  const sorted = albums
    .map((album) => {
      const parsed = parseAlbumDate(album.occurredOn, album.publishedAt, album.dateLabel);
      return { ...album, monthText: '', sortKey: parsed.sortKey, parsed };
    })
    .sort((a, b) => (a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0));

  const groups: YearGroup[] = [];
  sorted.forEach((album) => {
    const year = album.parsed.year;
    let group = groups.find((item) => item.year === year);
    if (!group) {
      group = { year, shortYear: year, albums: [] };
      groups.push(group);
    }
    const previous = group.albums[group.albums.length - 1];
    const monthKey = album.parsed.monthText;
    const { parsed, ...rest } = album;
    group.albums.push({
      ...rest,
      monthKey,
      monthText: monthKey && monthKey !== previous?.monthKey ? monthKey : '',
    });
  });

  const unknown = groups.filter((group) => group.year === '其他');
  const dated = groups
    .filter((group) => group.year !== '其他')
    .sort((a, b) => Number(b.year) - Number(a.year));
  return dated.concat(unknown);
}

function buildRailTicks(groups: YearGroup[], activeIndex: number): RailTick[] {
  const total = groups.length;
  if (!total) {
    return [];
  }
  const safeActive = Math.min(Math.max(activeIndex, 0), total - 1);
  let start = 0;
  if (total > MAX_RAIL_TICKS) {
    start = Math.min(
      Math.max(safeActive - Math.floor(MAX_RAIL_TICKS / 2), 0),
      total - MAX_RAIL_TICKS,
    );
  }
  const end = Math.min(start + MAX_RAIL_TICKS, total);
  const visible = end - start;
  const blockHeight = Math.max(visible - 1, 0) * RAIL_TICK_STEP;
  const origin = total > MAX_RAIL_TICKS ? 0 : (100 - blockHeight) / 2;
  return groups.slice(start, end).map((group, slot) => ({
    year: group.year,
    groupIndex: start + slot,
    slot,
    tickPercent: origin + slot * RAIL_TICK_STEP,
  }));
}

function activeSlotInTicks(ticks: RailTick[], activeIndex: number): number {
  const found = ticks.findIndex((tick) => tick.groupIndex === activeIndex);
  return found >= 0 ? found : 0;
}

function applySectionToPage(
  page: WechatMiniprogram.Page.Instance<Record<string, unknown>, Record<string, unknown>>,
  section: HighlightMomentsView,
  measure: boolean,
) {
  const groups = buildYearGroups(section.albums);
  const first = groups[0];
  const railTicks = buildRailTicks(groups, 0);
  page.setData(
    {
      section,
      groups,
      railTicks,
      activeYear: first?.year || '',
      activeIndex: 0,
      activeSlot: activeSlotInTicks(railTicks, 0),
      pointerFollow: false,
      pageStatus: 'success',
    },
    () => {
      if (measure) {
        (page as unknown as { measureTimeline: () => void }).measureTimeline();
      }
      prefetchImageUrls(section.albums.map((album) => album.coverImage).filter(Boolean));
      section.albums.slice(0, 2).forEach((album) => prefetchHighlightMomentAlbum(album.id));
    },
  );
}

Page({
  data: {
    pageStatus: 'loading' as 'loading' | 'success' | 'empty',
    errorText: '',
    section: {
      title: '精彩瞬间',
      subtitle: 'Highlights',
      intro: '',
      albums: [] as HighlightMomentAlbumSummaryView[],
    },
    groups: [] as YearGroup[],
    railTicks: [] as RailTick[],
    activeYear: '',
    activeIndex: 0,
    activeSlot: 0,
    pointerFollow: false,
    railTop: 88,
    railHeight: 360,
  },

  navLocked: false,
  navLockTimer: 0 as number,
  skipShowRefresh: true,
  scrubbing: false,
  railRect: null as { top: number; height: number } | null,
  sectionTops: [] as Array<{ year: string; top: number }>,

  onLoad() {
    if (rejectNonEmployeeAccess('Highlights')) {
      return;
    }
    this.layoutRail();
    const cached = readPersistedCompanyActivities();
    if (cached?.highlightMoments?.albums?.length) {
      applySectionToPage(this as never, cleanSection(cached.highlightMoments), false);
    }
    void this.loadAlbums();
  },

  layoutRail() {
    const windowInfo = wx.getWindowInfo();
    const menu = wx.getMenuButtonBoundingClientRect();
    const navBottom = Math.round(menu.bottom + 8);
    const safeBottom = Math.max(
      (windowInfo.screenHeight || windowInfo.windowHeight) - (windowInfo.safeArea?.bottom || windowInfo.windowHeight),
      0,
    );
    const tabHeight = (116 / 750) * windowInfo.windowWidth + safeBottom;
    const windowHeight = windowInfo.windowHeight;
    const railHeight = Math.round(windowHeight * 0.34);
    const railBottom = windowHeight - tabHeight - Math.round(windowHeight * 0.16);
    const railTop = Math.max(railBottom - railHeight, navBottom);
    this.setData({ railTop, railHeight });
  },

  onShow() {
    if (this.skipShowRefresh) {
      this.skipShowRefresh = false;
    } else {
      void this.loadAlbums();
    }
    this.navLocked = true;
    if (this.navLockTimer) {
      clearTimeout(this.navLockTimer);
    }
    this.navLockTimer = setTimeout(() => {
      this.navLocked = false;
      this.navLockTimer = 0;
    }, 350) as unknown as number;
  },

  onUnload() {
    if (this.navLockTimer) {
      clearTimeout(this.navLockTimer);
      this.navLockTimer = 0;
    }
  },

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadAlbums(true), ['kb-life:activities', 'kb-life:highlight-album:']);
  },

  async loadAlbums(fromPullDown = false) {
    const keepContent = this.data.pageStatus === 'success' && this.data.section.albums.length > 0;
    if (!keepContent) {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const result = await getCompanyActivities();
      const section = cleanSection(result.highlightMoments);
      applySectionToPage(this as never, section, true);
    } catch (error) {
      if (fromPullDown) {
        showRefreshFailed();
      }
      if (keepContent) {
        return;
      }
      logPageLoadIssue('highlight-moments', error);
      this.setData({ pageStatus: 'success' });
    }
  },

  measureTimeline() {
    wx.createSelectorQuery()
      .selectAll('.history__year')
      .boundingClientRect()
      .selectViewport()
      .scrollOffset()
      .select('.history__rail')
      .boundingClientRect()
      .exec((result) => {
        const rects = (result?.[0] || []) as WechatMiniprogram.BoundingClientRectCallbackResult[];
        const viewport = result?.[1] as { scrollTop?: number } | undefined;
        const rail = result?.[2] as { top?: number; height?: number } | undefined;
        const scrollTop = viewport?.scrollTop || 0;
        this.sectionTops = rects.map((rect, index) => ({
          year: this.data.groups[index]?.year || '',
          top: rect.top + scrollTop,
        }));
        if (rail && rail.height) {
          this.railRect = { top: rail.top || 0, height: rail.height };
        }
      });
  },

  syncRailToIndex(index: number, extra: Record<string, unknown> = {}) {
    const group = this.data.groups[index];
    if (!group) {
      return;
    }
    const railTicks = buildRailTicks(this.data.groups, index);
    this.setData({
      ...extra,
      activeIndex: index,
      activeYear: group.year,
      railTicks,
      activeSlot: activeSlotInTicks(railTicks, index),
    });
  },

  onPageScroll(event: WechatMiniprogram.Page.IPageScrollOption) {
    if (this.scrubbing || this.sectionTops.length < 1) {
      return;
    }
    const marker = event.scrollTop + this.data.railTop + 12;
    let index = 0;
    this.sectionTops.forEach((section, sectionIndex) => {
      if (marker >= section.top) {
        index = sectionIndex;
      }
    });
    if (index === this.data.activeIndex) {
      return;
    }
    this.syncRailToIndex(index);
  },

  onRailStart() {
    this.scrubbing = true;
    this.setData({ pointerFollow: true });
    this.measureTimeline();
  },

  onRailMove(event: WechatMiniprogram.TouchEvent) {
    const touch = event.touches[0];
    const rail = this.railRect;
    const ticks = this.data.railTicks;
    if (!touch || !rail || !ticks.length) {
      return;
    }
    let nearest = ticks[0];
    let best = Number.POSITIVE_INFINITY;
    ticks.forEach((tick) => {
      const y = rail.top + (tick.tickPercent / 100) * rail.height;
      const dist = Math.abs(touch.clientY - y);
      if (dist < best) {
        best = dist;
        nearest = tick;
      }
    });
    if (nearest.groupIndex === this.data.activeIndex) {
      this.setData({ pointerFollow: true });
      return;
    }
    const group = this.data.groups[nearest.groupIndex];
    if (!group) {
      return;
    }
    this.syncRailToIndex(nearest.groupIndex, { pointerFollow: true });
    this.scrollToYear(group.year);
  },

  onRailEnd() {
    this.setData({ pointerFollow: false });
    setTimeout(() => {
      this.scrubbing = false;
      this.measureTimeline();
    }, 280);
  },

  scrollToYear(year: string) {
    const section = this.sectionTops.find((item) => item.year === year);
    if (!section) {
      return;
    }
    wx.pageScrollTo({
      scrollTop: Math.max(section.top - this.data.railTop - 12, 0),
      duration: 220,
    });
  },

  onAlbumTap(event: WechatMiniprogram.TouchEvent) {
    if (this.navLocked) {
      return;
    }
    const { id } = event.currentTarget.dataset as { id?: string };
    if (!id) {
      return;
    }
    const album = this.data.groups
      .flatMap((group) => group.albums)
      .find((item) => item.id === id);
    if (album) {
      saveHighlightAlbumWarm({
        id: album.id,
        title: album.title,
        subtitle: album.subtitle,
        dateLabel: album.occurredOn || album.dateLabel,
        coverImage: album.coverImage,
      });
    }
    this.navLocked = true;
    prefetchHighlightMomentAlbum(id);
    wx.navigateTo({
      url: `/subpackages/kb-life/events/highlight-moments/album/index?id=${encodeURIComponent(id)}`,
      complete: () => {
        setTimeout(() => {
          this.navLocked = false;
        }, 350);
      },
    });
  },
});
