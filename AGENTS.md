# infinite-snap 项目地图

本地优先无限画布：粘贴截图、平移缩放、对齐线。单页、无登录、无路由、无 Pinia。

新会话：先按下面路径打开文件，不要全库扫描。

## 双轨：本机调试 + CF 正式

| 轨 | 用途 | 入口 |
| --- | --- | --- |
| 本机 | 开发/调试 | `http://127.0.0.1:18910`（`pnpm dev`） |
| CF | 正式访问 | `https://snap.awall.cc` |

两边数据独立（本机 SQLite vs D1/R2），不自动同步。

## 栈与端口

- 前端：Vue 3 + Vite + Element Plus + Less → `http://127.0.0.1:18910`
- 后端：Hono + better-sqlite3 → `http://127.0.0.1:18710`（Vite 把 `/api` 代理过去）
- 云端：Worker + D1 + R2 + Assets → `worker/`、`wrangler.toml`
- 数据（本机）：`data/snap.db`，上传 `data/uploads/`
- 开发：`pnpm dev`；部署：`pnpm cf:deploy`

## 按功能找文件

| 要改什么 | 先读 |
| --- | --- |
| 画布交互 / 粘贴 / 快捷键 | `src/views/canvas-view.vue` |
| 平移缩放 | `src/composables/use-viewport.ts` |
| 对齐线 / 几何 | `src/utils/geometry.ts` → `src/components/alignment-guides.vue` |
| 图片节点 / 控制点 | `src/components/canvas-node.vue` |
| 右上角工具栏 | `src/components/canvas-toolbar.vue` |
| 撤销 | `src/composables/use-history.ts` |
| API 客户端 | `src/api/board.ts` → `src/api/client.ts` |
| HTTP 入口（本机） | `server/index.ts` |
| SQLite | `server/db.ts` → `server/board.ts` |
| 图片落盘（本机） | `server/uploads.ts` |
| CF Worker / 路由 | `worker/index.ts` → `worker/board.ts` |
| CF 图片（R2） | `worker/uploads.ts` |
| D1 迁移 | `worker/migrations/` |
| 类型 | `src/types/index.ts` |
| 样式 token | `src/styles/tokens.less` |

## 约定

- `src/` 文件名一律 kebab-case：`canvas-view.vue`、`use-viewport.ts`。禁止 `CanvasView.vue`、`useViewport.ts`
- API 一律 `{ success: true, data }` / `{ success: false, message }`
- 画布状态 debounce 400ms 自动保存；`PUT /api/board` 按节点列表全量对齐（可撤销删除）
- 本机轨：不要引入路由、Pinia、ORM；CF 轨用 D1/R2，与本机库分开
