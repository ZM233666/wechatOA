import { runScrollRefresh, showRefreshFailed } from '../../../utils/pull-refresh';
import {
  filterShuttleRoutes,
  getShuttle,
  type ShuttleRoute,
} from '../../../services/kb-life.service';
import { KB_LIFE_NO_CONTENT_DESC, KB_LIFE_NO_CONTENT_TITLE } from '../constants/kb-life-empty';
import { friendlyUnavailablePageData, logPageLoadIssue, standbyContentFields } from '../../../utils/friendly-page-error';
import { resolveCampusLocation } from '../../../utils/campus-location';
import { handleIdentityAccessFailure } from '../../../utils/identity-access';
import { rejectVisitorCampusAccess } from '../../../utils/kb-life-access';

Page({
  data: {
    refreshing: false,
    location: '',
    keyword: '',
    routes: [] as ShuttleRoute[],
    allRoutes: [] as ShuttleRoute[],
    notice: '',
    pageStatus: 'loading' as 'loading' | 'success' | 'error' | 'empty',
    emptyTitle: KB_LIFE_NO_CONTENT_TITLE,
    emptyDesc: KB_LIFE_NO_CONTENT_DESC,
    errorText: '',
  },

  onLoad(query: Record<string, string | undefined>) {
    if (rejectVisitorCampusAccess('Shuttle Bus')) {
      return;
    }
    this.location = resolveCampusLocation(query.location);
    this.setData({
      location: this.location,
    });
    void this.loadShuttle();
  },

  location: '' as string,

  onScrollRefresh() {
    void runScrollRefresh(this, () => this.loadShuttle(true));
  },

  async loadShuttle(silent = false) {
    const keepContent = silent && this.data.pageStatus === 'success';
    if (!silent || this.data.pageStatus === 'loading') {
      this.setData({ pageStatus: 'loading' });
    }
    try {
      const result = await getShuttle(this.location);
      if (result.routes.length === 0) {
        this.setData({
          location: result.location,
          notice: result.notice,
          allRoutes: [],
          routes: [],
          pageStatus: 'empty',
          ...standbyContentFields(),
        });
        return;
      }
      this.setData({
        location: result.location,
        notice: result.notice,
        allRoutes: result.routes,
        routes: filterShuttleRoutes(result.routes, this.data.keyword),
        pageStatus: 'success',
      });
    } catch (error) {
      logPageLoadIssue('shuttle-bus', error);
      if (handleIdentityAccessFailure(error, { title: 'Shuttle Bus' })) {
        return;
      }
      if (keepContent) {
        showRefreshFailed();
        return;
      }
      this.setData(
        friendlyUnavailablePageData({
          title: KB_LIFE_NO_CONTENT_TITLE,
          description: KB_LIFE_NO_CONTENT_DESC,
        }),
      );
    }
  },

  onSearchInput(event: WechatMiniprogram.Input) {
    const keyword = event.detail.value;
    const self = this as WechatMiniprogram.Page.TrivialInstance & { _searchTimer?: number };
    this.setData({ keyword });
    if (self._searchTimer) {
      clearTimeout(self._searchTimer);
    }
    self._searchTimer = setTimeout(() => {
      self._searchTimer = undefined;
      this.setData({
        routes: filterShuttleRoutes(this.data.allRoutes, this.data.keyword),
      });
    }, 250) as unknown as number;
  },

  onUnload() {
    const self = this as WechatMiniprogram.Page.TrivialInstance & { _searchTimer?: number };
    if (self._searchTimer) {
      clearTimeout(self._searchTimer);
    }
  },
});
