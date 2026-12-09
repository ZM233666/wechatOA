/**
 * 临时版岗位机会：用 web-view 打开招聘列表。
 * 原小程序内页面保存在同目录 index.backup.ts.txt / index.backup.wxml.txt，
 * 恢复时分别覆盖 index.ts 与 index.wxml。样式仍在 index.wxss。
 */
const OPEN_POSITIONS_URL =
  'https://knorr-bremse.tupu360.com/position/list?spm=5176.28103460.0.0.359d2988rJ5aqJ&enter=menu&type=TOTALRUITMENT&lang=zh_CN';

Page({
  data: {
    url: OPEN_POSITIONS_URL,
  },
});
