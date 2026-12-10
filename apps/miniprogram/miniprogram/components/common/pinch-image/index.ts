Component({
  properties: {
    src: { type: String, value: '' },
    mode: { type: String, value: 'aspectFit' },
    heightMode: { type: String, value: 'auto' },
    showMenu: { type: Boolean, value: false },
    resetKey: { type: String, value: '' },
  },
  data: {
    zoomState: { resetKey: '' },
  },
  observers: {
    resetKey(value: string) {
      this.setData({ zoomState: { resetKey: value || '' } });
    },
  },
  methods: {
    onZoomed(payload: { zoomed?: boolean }) {
      this.triggerEvent('zoomchange', { zoomed: Boolean(payload && payload.zoomed) });
    },
    onError() {
      this.triggerEvent('error');
    },
  },
});
