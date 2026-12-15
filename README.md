# 微信小程序 + DVAdmin Portal + Django/DRF 后端

yao'de基于 pnpm workspace 的 Monorepo。目标架构为：**原生微信小程序** + **DVAdmin Vue Portal** + **Django/DRF 业务后端**。当前小程序已直接对接已部署的 Django/DRF Mini API（`/api/v1/mini/*`）。

> **重要**：小程序前端必须使用「微信开发者工具」导入、编译和预览。不要在浏览器中预览，也不要为小程序启动 Vite / Webpack Dev Server。

**后端接入与迁移参考**：见根目录 [README-MIGRATION.md](./README-MIGRATION.md)（Mini API 契约、分阶段清单与验收要点）。

## 当前实现 vs 目标架构

| 状态 | 目录 / 组件 | 说明 |
| --- | --- | --- |
| 已实现 | `apps/miniprogram` | 原生微信小程序（主包 4 Tab + 6 个分包，直连 Django Mini API） |
| 已实现（停扩） | `apps/server` | 旧 NestJS 原型骨架，**不再新增业务**，仅保留兼容/参考 |
| 外部部署 / 未来并仓 | `apps/backend` | DVAdmin Django/DRF 正式后端（当前独立部署，按需接入仓库） |
| 未来接入 | `apps/portal` | DVAdmin Vue Portal 管理端（接入时再创建） |
| 共享类型 | `packages/shared` | 当前 TypeScript DTO 与 Mini API 路由表；未来逐步改为 OpenAPI 生成类型 |

小程序与 Portal **共用同一套 Django 业务后端**，不单独建设小程序后端。正式 API 按端隔离：

- Admin API：`/api/v1/admin/*`
- Mini API：`/api/v1/mini/*`

## 技术栈

| 端 / 层 | 技术 |
| --- | --- |
| 小程序 | 原生微信小程序、TypeScript、WXML、WXSS |
| 管理端（未来） | DVAdmin Vue Portal |
| 正式后端 | DVAdmin、Django、Django REST Framework |
| 旧骨架（停扩） | NestJS（`apps/server`，仅兼容/参考） |
| 主库 | PostgreSQL |
| 缓存 / 限流 / 锁 | Redis |
| 图片与附件 | 对象存储 + CDN |
| 异步任务 | Celery + RabbitMQ |
| 工程 | pnpm workspace、ESLint、Prettier、EditorConfig |

## 目录结构

```text
.
├── apps/
│   ├── miniprogram/          # 微信小程序（开发者工具导入此目录）
│   └── server/               # 旧 NestJS 原型（停扩，兼容/参考）
│   # 未来并仓时再创建：
│   # ├── backend/            # Django/DRF 正式后端
│   # └── portal/             # DVAdmin Vue Portal
├── packages/
│   └── shared/               # 共享 DTO 与 Mini API 路由表
├── docs/                     # 架构、API 契约与提审文档
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

## 环境要求

- Node.js >= 20
- pnpm >= 9（推荐与根目录 `packageManager` 字段一致）
- 微信开发者工具（用于小程序编译与预览）

### 安装 pnpm

若尚未安装：

```bash
npm install -g pnpm
```

或使用 Corepack：

```bash
corepack enable
corepack prepare pnpm@10.26.2 --activate
```

## 安装依赖

在仓库根目录执行：

```bash
pnpm install
```

## 启动旧 NestJS 骨架（兼容/参考）

`apps/server` 为历史 NestJS 原型，**已停止扩展业务**。下列命令仅用于本地兼容验证或对照参考：

```bash
pnpm dev:server
```

- 地址：`http://127.0.0.1:3000`
- 健康检查：`http://127.0.0.1:3000/api/health`

新业务在 Django/DRF 后端实现，**不要**在 `apps/server` 继续开发业务。

## 微信开发者工具导入方式

1. 打开微信开发者工具
2. 选择「导入项目」
3. **导入目录必须是**：`apps/miniprogram`（不要导入 `apps/miniprogram/miniprogram`，也不要导入整个 Monorepo 根目录）
4. `project.config.json` 已配置项目 AppID；若使用个人测试号，导入时可按需替换
5. 等待开发者工具完成 TypeScript 编译

`project.config.json` 中已配置：

```json
{
  "miniprogramRoot": "miniprogram/"
}
```

## 本地开发者工具联调

1. 在仓库根目录执行 `pnpm install`（如需运行类型检查或 ESLint）
2. 用微信开发者工具导入 `apps/miniprogram`
3. 默认 `develop` / `trial` / `release` 均连接已部署的 Django Mini API（配置在 `apps/miniprogram/miniprogram/config/env.ts`）
4. 如需连接本机 Django 服务，可将 `config/env.ts` 中 `develop.apiBaseUrl` 临时改为 `http://127.0.0.1:8000`，并在开发者工具「详情 → 本地设置」勾选「不校验合法域名」

## 真机调试注意事项

- `127.0.0.1` / `localhost` 只适合开发者工具访问电脑本机服务
- 真机上的 `127.0.0.1` 指向手机自身，不是开发电脑
- 真机连本机服务时，需将 `develop.apiBaseUrl` 改为电脑局域网 IP（例如 `http://192.168.x.x:8000`），且不要提交个人固定 IP
- 体验版与正式版必须使用已在微信公众平台配置为合法域名 / 业务域名的 HTTPS 地址，并关闭「不校验合法域名」做全链路回归

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm install` | 安装全部依赖 |
| `pnpm typecheck` | 全仓 TypeScript 检查（server + miniprogram + shared） |
| `pnpm typecheck:miniprogram` | 仅小程序类型检查 |
| `pnpm typecheck:server` | 仅检查旧 NestJS 骨架类型 |
| `pnpm build:shared` | 构建 `@app/shared` 共享包 |
| `pnpm dev:server` | 启动旧 NestJS 骨架（兼容/参考，停扩） |
| `pnpm build:server` | 构建旧 NestJS 骨架 |
| `pnpm lint` | ESLint 检查 |
| `pnpm lint:fix` | ESLint 自动修复 |
| `pnpm format` | Prettier 格式化 |
| `pnpm format:check` | Prettier 格式校验 |

> 没有 `dev:miniprogram` Web 服务。小程序编译与预览由微信开发者工具负责。

## 架构与演进说明（摘要）

1. **当前状态**：独立 `apps/mock-server` 与本地 `miniprogram/mock/` 已移除；小程序默认直连已部署的 Django Mini API（`/api/v1/mini/*`），请求统一走 `services/request.ts` + `services/endpoints.ts`。
2. **契约管理**：共享 DTO 与冻结路由表维护在 `packages/shared`，后续可逐步切换为 OpenAPI 自动生成。
3. **退役 NestJS**：`apps/server` 仅作兼容/参考，不承接正式业务。

完整映射表、上线清单与回滚原则见 [Mock 迁移到 DVAdmin Django/DRF](docs/mock-to-real-backend.md)；架构基线见 [目标架构](docs/target-architecture.md)。

## 后续开发建议

1. **业务接口**：在 Django/DRF 后端实现，不要在 `apps/server` 新增模块
2. **新增页面**：在 `apps/miniprogram/miniprogram/pages` 或 `subpackages/` 下新增页面，在 `app.json` 注册，并同步检查 `sitemap.json` 索引规则
3. **新增接口**：同步更新 `packages/shared/src/constants/mini-api-routes.ts` 与 `apps/miniprogram/miniprogram/services/endpoints.ts`
4. **日志上报**：统一使用 `apps/miniprogram/miniprogram/utils/logger.ts`（自动接入微信实时日志），不要散落 `console.*`
5. API 约定见 `docs/api-conventions.md`；目标隔离见 `docs/target-architecture.md`

## 相关文档

- [目标架构](docs/target-architecture.md)
- [架构说明](docs/architecture.md)
- [API 约定](docs/api-conventions.md)
- [开发流程](docs/development.md)
- [小程序提审检查清单](docs/miniprogram-submission-pages-checklist.md)
- [API 契约](docs/api-contracts.md)
- [富文本模型](docs/rich-content-schema.md)
- [迁移到 DVAdmin Django/DRF](docs/mock-to-real-backend.md)
