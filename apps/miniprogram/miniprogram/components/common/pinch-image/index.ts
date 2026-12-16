Component({
  properties: {
    src: { type: String, value: '' },
    mode: { type: String, value: 'aspectFit' },
    heightMode: { type: String, value: 'auto' },
    showMenu: { type: Boolean, value: false },
    catchMove: { type: Boolean, value: false },
    resetKey: { type: String, value: '' },
    zoomId: { type: Number, value: 0 },
    zoomX: { type: Number, value: 0 },
    zoomY: { type: Number, value: 0 },
  },
  data: {
    zoomState: { resetKey: '', zoomId: 0, zoomX: 0, zoomY: 0 },
  },
  observers: {
    'resetKey, zoomId, zoomX, zoomY'() {
      this.setData({
        zoomState: {
          resetKey: String(this.properties.resetKey || ''),
          zoomId: Number(this.properties.zoomId) || 0,
          zoomX: Number(this.properties.zoomX) || 0,
          zoomY: Number(this.properties.zoomY) || 0,
        },
      });
    },
  },
  methods: {
    onZoomed(payload: { zoomed?: boolean }) {
      this.triggerEvent('zoomchange', { zoomed: Boolean(payload && payload.zoomed) });
    },
    onFingerUp(payload: { x?: number; y?: number }) {
      this.triggerEvent('fingerup', {
        x: Number(payload && payload.x) || 0,
        y: Number(payload && payload.y) || 0,
      });
    },
    onLoad() {
      this.triggerEvent('load');
    },
    onError() {
      this.triggerEvent('error');
    },
  },
});
