import { runPullDownRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import {
  HOLIDAY_YEAR,
  MONTHS_CN,
  MONTHS_EN,
  WEEKDAYS,
  buildCalendarCells,
  buildMonthSchedule,
  getDefaultMonthIndex,
  getTodayDateKey,
  type HolidayMark,
} from '../holiday-calendar.data';
import { getHolidayCalendar } from '../../../services/kb-life.service';
import { resolveCampusLocation } from '../../../utils/campus-location';
import { handleIdentityAccessFailure } from '../../../utils/identity-access';
import { rejectVisitorCampusAccess } from '../../../utils/kb-life-access';
import { friendlyUnavailablePageData, logPageLoadIssue } from '../../../utils/friendly-page-error';

function getMonthView(
  year: number,
  monthIndex: number,
  marks: Record<string, HolidayMark>,
  bounds: { minYear: number; maxYear: number },
  todayKey = getTodayDateKey(),
) {
  return {
    year,
    monthIndex,
    monthCn: MONTHS_CN[monthIndex],
    monthEn: MONTHS_EN[monthIndex],
    canPrev: year > bounds.minYear || monthIndex > 0,
    canNext: year < bounds.maxYear || monthIndex < 11,
    cells: buildCalendarCells(year, monthIndex, todayKey, marks),
    schedules: buildMonthSchedule(year, monthIndex, marks),
  };
}

function groupMarksByYear(marks: Record<string, HolidayMark>): Record<number, Record<string, HolidayMark>> {
  const grouped: Record<number, Record<string, HolidayMark>> = {};
  Object.entries(marks).forEach(([dateKey, mark]) => {
    const year = Number(dateKey.slice(0, 4));
    if (!year) {
      return;
    }
    if (!grouped[year]) {
      grouped[year] = {};
    }
    grouped[year][dateKey] = mark;
  });
  return grouped;
}

Page({
  data: {
    location: '',
    navTitle: 'Holiday',
    year: HOLIDAY_YEAR,
    weekdays: WEEKDAYS,
    todayKey: '',
    pageStatus: 'loading' as 'loading' | 'success' | 'empty' | 'error',
    errorText: '',
    marks: {} as Record<string, HolidayMark>,
    ...getMonthView(HOLIDAY_YEAR, getDefaultMonthIndex(), {}, { minYear: HOLIDAY_YEAR, maxYear: HOLIDAY_YEAR }),
  },

  yearMarks: {} as Record<number, Record<string, HolidayMark>>,
  minYear: HOLIDAY_YEAR,
  maxYear: HOLIDAY_YEAR,

  onLoad(query: Record<string, string | undefined>) {
    if (rejectVisitorCampusAccess('Holiday')) {
      return;
    }
    this.location = resolveCampusLocation(query.location);
    void this.loadHoliday();
  },

  location: '' as string,

  onPullDownRefresh() {
    void runPullDownRefresh(() => this.loadHoliday(true));
  },

  async loadHoliday(silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading' });
    }
    try {
      const result = await getHolidayCalendar(this.location);
      const todayKey = getTodayDateKey();
      const baseYear = result.year || HOLIDAY_YEAR;
      const previousNextMarks = keepContent ? this.yearMarks[baseYear + 1] : undefined;
      this.yearMarks = groupMarksByYear(result.marks);
      if (!this.yearMarks[baseYear]) {
        this.yearMarks[baseYear] = {};
      }
      this.minYear = baseYear;
      this.maxYear = Math.max(baseYear, ...Object.keys(this.yearMarks).map(Number));
      const today = new Date();
      const initialYear = keepContent
        ? Math.max(this.data.year, baseYear)
        : today.getFullYear() >= baseYear && today.getFullYear() <= this.maxYear
          ? today.getFullYear()
          : baseYear;
      const initialMonth = keepContent
        ? this.data.monthIndex
        : today.getFullYear() === initialYear ? today.getMonth() : getDefaultMonthIndex(today);
      const initialMarks =
        this.yearMarks[initialYear] || (initialYear === baseYear + 1 ? previousNextMarks : undefined) || {};
      this.setData({
        location: result.location,
        todayKey,
        marks: initialMarks,
        pageStatus: 'success',
        ...getMonthView(
          initialYear,
          initialMonth,
          initialMarks,
          {
            minYear: this.minYear,
            maxYear: previousNextMarks ? Math.max(this.maxYear, baseYear + 1) : this.maxYear,
          },
          todayKey,
        ),
      });
      const following = this.loadFollowingYear(baseYear, result.location || this.location, todayKey);
      if (silent) {
        await following;
        if (previousNextMarks && !this.yearMarks[baseYear + 1]) {
          this.yearMarks[baseYear + 1] = previousNextMarks;
          this.maxYear = Math.max(this.maxYear, baseYear + 1);
          this.refreshMonthNav(todayKey);
        }
        if (this.data.year > this.maxYear) {
          this.showMonth(this.maxYear, 11);
        }
      }
    } catch (error) {
      logPageLoadIssue('holiday-calendar', error);
      if (handleIdentityAccessFailure(error, { title: 'Holiday' })) {
        return;
      }
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData(friendlyUnavailablePageData());
    }
  },

  async loadFollowingYear(baseYear: number, location: string, todayKey: string) {
    const nextYear = baseYear + 1;
    if (this.yearMarks[nextYear]) {
      this.maxYear = Math.max(this.maxYear, nextYear);
      this.refreshMonthNav(todayKey);
      return;
    }
    try {
      const next = await getHolidayCalendar(location, nextYear);
      const grouped = groupMarksByYear(next.marks);
      const marks = next.year === nextYear ? next.marks : grouped[nextYear];
      if (!marks || (next.year !== nextYear && Object.keys(marks).length === 0)) {
        return;
      }
      this.yearMarks[nextYear] = marks;
      this.maxYear = Math.max(this.maxYear, nextYear);
      this.refreshMonthNav(todayKey);
    } catch {
      // 下一年安排尚未发布时，保持停在已有年份。
    }
  },

  refreshMonthNav(todayKey: string) {
    if (this.data.pageStatus !== 'success') {
      return;
    }
    this.setData(
      getMonthView(
        this.data.year,
        this.data.monthIndex,
        this.yearMarks[this.data.year] || {},
        { minYear: this.minYear, maxYear: this.maxYear },
        todayKey,
      ),
    );
  },

  showMonth(year: number, monthIndex: number) {
    this.setData(
      getMonthView(
        year,
        monthIndex,
        this.yearMarks[year] || {},
        { minYear: this.minYear, maxYear: this.maxYear },
        this.data.todayKey,
      ),
    );
  },

  onPrevMonth() {
    let year = this.data.year;
    let monthIndex = this.data.monthIndex - 1;
    if (monthIndex < 0) {
      year -= 1;
      monthIndex = 11;
    }
    if (year < this.minYear) {
      return;
    }
    this.showMonth(year, monthIndex);
  },

  onNextMonth() {
    let year = this.data.year;
    let monthIndex = this.data.monthIndex + 1;
    if (monthIndex > 11) {
      year += 1;
      monthIndex = 0;
    }
    if (year > this.maxYear) {
      return;
    }
    this.showMonth(year, monthIndex);
  },
});
