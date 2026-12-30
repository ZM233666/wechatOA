import { runScrollRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import {
  fetchWetalkArchive,
  isWetalkArchiveFresh,
  readWetalkArchiveSnapshot,
  type WetalkCover,
} from '../../../services/wetalk.service';
import {
  ensureEmployeeAccess,
  getIdentitySessionSnapshot,
} from '../../../services/identity-session.service';
import { handleIdentityAccessFailure, isEmployeeIdentity, rejectEmployeeOnlyAccess } from '../../../utils/identity-access';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../../utils/friendly-page-error';

const RENDER_BATCH_SIZE = 10;

type PageStatus = 'loading' | 'success' | 'empty' | 'error';
type WetalkListItem = WetalkCover & { listKey: string; issueLabel: string; displayDate: string };

function formatYearMonthDay(date: string): string {
  const match = String(date || '').match(/(20\d{2}|19\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (!match) {
    return date;
  }
  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
}

function issueLabelFromDate(date: string): string {
  const match = String(date || '').match(/(20\d{2}|19\d{2})[-/.](\d{1,2})/);
  if (!match) {
    return '';
  }
  const month = match[2].padStart(2, '0');
  return `${match[1]}.${month}`;
}

function withListKey(items: WetalkCover[]): WetalkListItem[] {
  return items.map((item) => ({
    ...item,
    listKey: `${item.type}:${item.id}`,
    issueLabel: item.type === 'emagazine' ? issueLabelFromDate(item.date) : '',
    displayDate: formatYearMonthDay(item.date),
  }));
}

function extractYear(date: string): number | null {
  const match = String(date || '').match(/(20\d{2}|19\d{2})/);
  if (!match) {
    return null;
  }
  return Number(match[1]);
}

function sortByDateDesc(items: WetalkCover[]): WetalkCover[] {
  return items.slice().sort((a, b) => {
    const ta = Date.parse(a.date) || 0;
    const tb = Date.parse(b.date) || 0;
    if (tb !== ta) {
      return tb - ta;
    }
    return String(b.id).localeCompare(String(a.id));
  });
}

function buildYearOptions(items: WetalkCover[]): string[] {
  const years = new Set<number>();
  items.forEach((item) => {
    const year = extractYear(item.date);
    if (year) {
      years.add(year);
    }
  });
  return ['All'].concat(Array.from(years).sort((a, b) => b - a).map(String));
}

function filterByYear<T extends WetalkCover>(items: T[], yearLabel: string): T[] {
  if (!yearLabel || yearLabel === 'All') {
    return items;
  }
  return items.filter((item) => String(extractYear(item.date) || '') === yearLabel);
}

Page({
  allItems: [] as WetalkListItem[],
  filteredItems: [] as WetalkListItem[],
  listSignature: '',
  loadSeq: 0,
  skipShowRefresh: true,

  data: {
    pageStatus: 'loading' as PageStatus,
    refreshing: false,
    readerVisible: false, readerIssueId: '',
    errorText: '',
    displayItems: [] as WetalkListItem[],
    yearOptions: ['All'] as string[],
    yearIndex: 0,
    selectedYear: 'All',
    shareTitle: 'WeTalk',
    shareImage: '',
  },

  async onLoad() {
    const snapshot = isEmployeeIdentity() ? readWetalkArchiveSnapshot() : null;
    if (snapshot) {
      this.applyItems(snapshot);
    }
    if (!(await ensureEmployeeAccess('WeTalk'))) {
      return;
    }
    if (snapshot && isWetalkArchiveFresh()) {
      return;
    }
    void this.loadList(Boolean(snapshot));
  },

  onShow() {
    const isFirstShow = this.skipShowRefresh;
    this.skipShowRefresh = false;
    if (!getIdentitySessionSnapshot().ready) {
      return;
    }
    if (rejectEmployeeOnlyAccess('WeTalk')) {
      return;
    }
    // Returning from a detail/PDF view refreshes potentially expired cover URLs.
    if (!isFirstShow && this.data.pageStatus !== 'loading' && !isWetalkArchiveFresh()) void this.loadList(true);
  },

  onShareAppMessage() {
    return {
      title: this.data.shareTitle || 'WeTalk',
      path: '/subpackages/kb-life/wetalk/index',
      imageUrl: this.data.shareImage || undefined,
    };
  },

  onScrollRefresh() {
    void runScrollRefresh(this, () => this.loadList(true, true));
  },

  async loadList(silent = false, fromPullDown = false) {
    const keepContent =
      silent && this.data.pageStatus === 'success' && this.allItems.length > 0;
    if (!keepContent && !(fromPullDown && this.data.pageStatus !== 'loading')) {
      this.setData({ pageStatus: 'loading', errorText: '' });
    }
    const seq = ++this.loadSeq;
    try {
      const covers = await fetchWetalkArchive();
      if (seq !== this.loadSeq) {
        return;
      }
      this.applyItems(covers);
    } catch (error) {
      if (seq !== this.loadSeq) {
        return;
      }
      if (keepContent) {
        if (fromPullDown) {
          showRefreshFailed();
        }
        return;
      }
      this.listSignature = '';
      logPageLoadIssue('wetalk', error);
      if (handleIdentityAccessFailure(error, { kind: 'employee', title: 'WeTalk' })) {
        return;
      }
      this.setData(friendlyUnavailablePageData());
    }
  },

  applyItems(covers: WetalkCover[]) {
    const signature = JSON.stringify(covers);
    if (signature === this.listSignature && this.data.pageStatus !== 'loading') {
      return;
    }
    this.listSignature = signature;
    const items = withListKey(sortByDateDesc(covers));
    const yearOptions = buildYearOptions(items);
    const previousIndex = yearOptions.indexOf(this.data.selectedYear);
    const yearIndex = previousIndex >= 0 ? previousIndex : 0;
    const selectedYear = yearOptions[yearIndex] || 'All';
    const filtered = filterByYear(items, selectedYear);
    const renderCount = Math.max(RENDER_BATCH_SIZE, this.data.displayItems.length);
    const moduleEmpty = items.length === 0;
    this.allItems = items;
    this.filteredItems = filtered;
    this.setData({
      displayItems: filtered.slice(0, renderCount),
      yearOptions,
      yearIndex,
      selectedYear,
      pageStatus: filtered.length ? 'success' : 'empty',
      ...(filtered.length
        ? { emptyTitle: '', emptyDesc: '' }
        : moduleEmpty
          ? standbyContentFields()
          : { emptyTitle: '当前年份没有可展示的内容', emptyDesc: '换一个年份再看看', errorText: '' }),
      shareTitle: items[0]?.title || 'WeTalk',
      shareImage: items[0]?.image || '',
    });
  },

  onReachListBottom() {
    const shown = this.data.displayItems.length;
    const filtered = this.filteredItems as WetalkListItem[];
    if (shown >= filtered.length) {
      return;
    }
    const patch: Record<string, WetalkListItem> = {};
    filtered.slice(shown, shown + RENDER_BATCH_SIZE).forEach((item, offset) => {
      patch[`displayItems[${shown + offset}]`] = item;
    });
    this.setData(patch);
  },

  onYearChange(event: WechatMiniprogram.PickerChange) {
    const yearIndex = Number(event.detail.value);
    const selectedYear = this.data.yearOptions[yearIndex] || 'All';
    const allItems = this.allItems as WetalkListItem[];
    const displayItems = filterByYear<WetalkListItem>(allItems, selectedYear);
    this.filteredItems = displayItems;
    this.setData({
      yearIndex,
      selectedYear,
      displayItems: displayItems.slice(0, RENDER_BATCH_SIZE),
      pageStatus: displayItems.length ? 'success' : 'empty',
      ...(displayItems.length
        ? { emptyTitle: '', emptyDesc: '' }
        : { emptyTitle: '当前年份没有可展示的内容', emptyDesc: '换一个年份再看看', errorText: '' }),
    });
  },

  onNewsTap(event: WechatMiniprogram.TouchEvent) {
    const id = String(event.currentTarget.dataset.id || '');
    const type = String(event.currentTarget.dataset.type || 'news');
    if (!id) return;
    const allItems = this.allItems as WetalkListItem[];
    const item = allItems.find((value: WetalkListItem) => value.id === id && value.type === type);
    if (item?.type === 'emagazine' || item?.kind === 'pdf') {
      const readerType = item.type === 'emagazine' ? 'emagazine' : 'news';
      this.setData({ readerVisible: true, readerIssueId: `${readerType}:${id}` });
      return;
    }
    wx.navigateTo({ url: `/subpackages/kb-life/wetalk/detail?id=${encodeURIComponent(id)}` });
  },

  onReaderClose() { this.setData({ readerVisible: false, readerIssueId: '' }); },

  onRetry() {
    void this.loadList();
  },
});
