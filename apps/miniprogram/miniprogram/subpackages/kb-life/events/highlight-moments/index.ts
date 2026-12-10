import {
  getCompanyActivities,
  type HighlightMomentAlbumSummaryView,
  type HighlightMomentsView,
} from '../../../../services/kb-life.service';
import { logPageLoadIssue } from '../../../../utils/friendly-page-error';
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
    albums: section.albums.map((album) => ({
      ...album,
      coverImage: stripPresignedVersion(album.coverImage),
    })),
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
  tickPercent: number;
  albums: TimelineAlbum[];
}

function parseAlbumDate(dateLabel: string): { year: string; monthText: string; sortKey: string } {
  const label = dateLabel.trim();
  const match = label.match(/(\d{4})(?:\s*[-/.年]\s*(\d{1,2}))?/);
  if (!match) {
    return { year: '其他', monthText: '', sortKey: `0000-00-${label}` };
  }
  const month = match[2] ? match[2].padStart(2, '0') : '';
  return {
    year: match[1],
    monthText: month ? `${Number(month)}月` : '',
    sortKey: `${match[1]}-${month || '00'}-${label}`,
  };
}

function buildYearGroups(albums: HighlightMomentAlbumSummaryView[]): YearGroup[] {
  const sorted = albums
    .map((album) => {
      const parsed = parseAlbumDate(album.dateLabel);
      return { ...album, monthText: '', sortKey: parsed.sortKey, parsed };
    })
    .sort((a, b) => (a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0));

  const groups: YearGroup[] = [];
  sorted.forEach((album) => {
    const year = album.parsed.year;
    let group = groups.find((item) => item.year === year);
    if (!group) {
      group = { year, shortYear: year, tickPercent: 0, albums: [] };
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
  const ordered = dated.concat(unknown);
  const last = Math.max(ordered.length - 1, 1);
  return ordered.map((group, index) => ({
    ...group,
    tickPercent: ordered.length === 1 ? 50 : 12 + (index / last) * 76,
  }));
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
    activeYear: '',
    activeIndex: 0,
    pointerPercent: 50,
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

  async loadAlbums() {
    const keepContent = this.data.pageStatus === 'success' && this.data.section.albums.length > 0;
    if (!keepContent) {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    try {
      const result = await getCompanyActivities();
      const section = cleanSection(result.highlightMoments);
      const groups = buildYearGroups(section.albums);
      const first = groups[0];
      this.setData(
        {
          section,
          groups,
          activeYear: first?.year || '',
          activeIndex: 0,
          pointerPercent: first?.tickPercent ?? 50,
          pointerFollow: false,
          pageStatus: 'success',
        },
        () => this.measureTimeline(),
      );
    } catch (error) {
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

  onPageScroll(event: WechatMiniprogram.Page.IPageScrollOption) {
    if (this.scrubbing || this.sectionTops.length < 2) {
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
    const group = this.data.groups[index];
    if (!group) {
      return;
    }
    this.setData({
      activeIndex: index,
      activeYear: group.year,
      pointerPercent: group.tickPercent,
    });
  },

  onRailStart() {
    this.scrubbing = true;
    this.setData({ pointerFollow: true });
    this.measureTimeline();
  },

  onRailMove(event: WechatMiniprogram.TouchEvent) {
    const touch = event.touches[0];
    const rail = this.railRect;
    if (!touch || !rail || !this.data.groups.length) {
      return;
    }
    const pad = rail.height * 0.12;
    const ratio = Math.min(Math.max((touch.clientY - rail.top - pad) / (rail.height - pad * 2), 0), 1);
    const last = this.data.groups.length - 1;
    const index = Math.round(ratio * last);
    const group = this.data.groups[index];
    if (!group) {
      return;
    }
    const next: { pointerPercent: number; pointerFollow: boolean; activeYear?: string; activeIndex?: number } = {
      pointerPercent: ratio * 100,
      pointerFollow: true,
    };
    if (index !== this.data.activeIndex) {
      next.activeIndex = index;
      next.activeYear = group.year;
      this.scrollToYear(group.year);
    }
    this.setData(next);
  },

  onRailEnd() {
    const group = this.data.groups[this.data.activeIndex];
    this.setData({
      pointerFollow: false,
      pointerPercent: group?.tickPercent ?? this.data.pointerPercent,
    });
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
    this.navLocked = true;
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
