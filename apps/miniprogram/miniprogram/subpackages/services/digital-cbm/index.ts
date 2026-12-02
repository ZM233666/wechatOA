import { DIGITAL_CBM_URL } from '../../../constants/digital-cbm';
import { buildServiceFeatureIntroUrl } from '../../../constants/service-feature-copy';
import { isIdentityGuardBypassEnabled } from '../../../config/env';
import { isEmployeeIdentity } from '../../../utils/identity-access';

Page({
  data: {
    url: '',
  },

  onLoad() {
    if (!isIdentityGuardBypassEnabled() && !isEmployeeIdentity()) {
      wx.redirectTo({ url: buildServiceFeatureIntroUrl('digital-cbm') });
      return;
    }
    if (!DIGITAL_CBM_URL) {
      wx.redirectTo({ url: buildServiceFeatureIntroUrl('digital-cbm') });
      return;
    }
    this.setData({ url: DIGITAL_CBM_URL });
  },
});
