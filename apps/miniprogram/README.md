# 微信小程序前端

原生微信小程序（TypeScript + WXML + WXSS）。

## 必须使用微信开发者工具预览

- **不要**在浏览器中预览
- **不要**为小程序启动 Vite / Webpack Dev Server
- 编译、预览、真机调试均由微信开发者工具完成

## 导入目录

请导入：

```text
apps/miniprogram
```

不要导入：

```text
apps/miniprogram/miniprogram
```

也不要导入整个 Monorepo 根目录。

`project.config.json` 已设置：

```json
{
  "miniprogramRoot": "miniprogram/"
}
```

开发者工具会识别 `miniprogram/app.ts`、`app.json`、页面与样式文件。

## 如何填写 AppID

- `project.config.json` 中已配置项目 AppID
- 若本地需要切换为个人测试号，请在微信开发者工具导入时按需替换
- **不要**在仓库中写入 AppSecret

## 本地配置不要提交

`project.private.config.json` 属于开发者工具本地配置：

- 已加入 `.gitignore`
- 不要创建或提交带有个人机器信息的版本
- 可由微信开发者工具自动生成

## 如何修改环境 API 地址

编辑：

```text
miniprogram/config/env.ts
```

根据 `wx.getAccountInfoSync().miniProgram.envVersion` 选择（路径前缀均为 `/api/v1/mini`）：

| 环境 | 默认地址 |
| --- | --- |
| `develop` | `https://ljvbmpvvaakh.sealosgzg.site`（连本机 Django 时可临时改为 `http://127.0.0.1:8000`） |
| `trial` | `https://ljvbmpvvaakh.sealosgzg.site` |
| `release` | `https://ljvbmpvvaakh.sealosgzg.site` |

所有 API 地址集中在此文件配置，不要散落在页面代码中。

## 如何新增页面

1. 在 `miniprogram/pages/` 或对应 `miniprogram/subpackages/` 下新建页面目录（含 `.ts` / `.json` / `.wxml` / `.wxss`）
2. 在 `miniprogram/app.json` 的 `pages` 或 `subPackages` 中注册路径
3. 若为内部员工受限页，同步在 `miniprogram/sitemap.json` 中添加 `disallow` 规则
4. 使用微信开发者工具重新编译

## 如何调用后端接口

1. 在 `miniprogram/services/endpoints.ts` 中登记接口路径（不要硬编码 `/api/...`）
2. 在对应业务服务文件（如 `home.service.ts`、`news.service.ts`、`services.service.ts`、`kb-life.service.ts`、`wetalk.service.ts`、`profile.service.ts`）中封装方法
3. 底层请求统一走 `miniprogram/services/request.ts`（内置 JWT 鉴权与自动刷新、空值清洗、并发去重、缓存及实时日志上报）

示例：

```ts
import { API_ENDPOINTS } from './endpoints';
import { get } from './request';

export function getHomeData() {
  return get(API_ENDPOINTS.home);
}
```

## 当前页面结构

- **主包 4 个自定义 TabBar 一级页**：
  - `pages/index/index` — Home（Banner / 快捷入口 / 最新资讯）
  - `pages/services/index` — Services（数字化服务与洞察入口）
  - `pages/kb-life/index` — KB Life（员工服务、WeTalk、园区与活动入口）
  - `pages/profile/index` — Setting（身份绑定、个人信息收集清单、隐私保护告知书）
  - 另含通用无权限页 `pages/access-denied/index`
- **6 个业务分包**：
  - `subpackages/services`：My Dashboard、Digital CBM、Feature Intro、Insights 及阅读器
  - `subpackages/kb-life`：园区地图、班车、食堂、节假日日历、招聘、指导文件、员工手册、财务手册、员工关怀、WeTalk 新闻与电子杂志、精彩瞬间相册
  - `pages/news`、`pages/brand`、`pages/products`、`pages/cases`

设计说明见仓库根目录 `docs/frontend-demo-analysis.md`，提审检查清单见 `docs/miniprogram-submission-pages-checklist.md`。素材状态见 `miniprogram/assets/README.md`。

## 类型检查

在仓库根目录：

```bash
pnpm typecheck:miniprogram
```

或：

```bash
pnpm --filter @app/miniprogram typecheck
```

## 共享类型说明

当前阶段小程序维护本地类型（`miniprogram/types/api.ts`），不强行接入 workspace 包，以避免微信开发者工具 npm 构建复杂度。后续可通过构建、代码生成或复制声明文件与 `packages/shared` 对齐。
