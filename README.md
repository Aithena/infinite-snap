# infinite-snap

无限画布：把截图、复制的图片贴进来，自由平移、缩放、对齐。

开发时打开 [http://127.0.0.1:18910](http://127.0.0.1:18910)。

```bash
pnpm install
pnpm dev
```

## 功能

- 纯白无限画布，滚轮平移，`Ctrl` + 滚轮缩放（对准光标）
- `Space` + 拖拽或鼠标中键平移
- `Ctrl+V` / 拖入文件，把截图放到画布上
- 拖动图片时出现横、竖对齐线（边缘 / 中心 / 原点）
- 选中、框选、缩放、删除、复制、撤销重做
- 右上角工具栏：缩放百分比、适应画布、撤销、删除、快捷键

## 架构

和 work-studio 同一套本地优先配方：

| 层 | 技术 | 地址 |
| --- | --- | --- |
| 前端 | Vue 3 + Vite 8 + Element Plus + Less | `http://127.0.0.1:18910` |
| 后端 | Hono + better-sqlite3 | `http://127.0.0.1:18710` |
| 数据 | `data/snap.db`，图片 `data/uploads/` | 单页、无登录、无路由、无 Pinia |
| 正式 | Worker + D1 + R2 | `https://snap.awall.cc` |

画布本身不是 `<canvas>`，而是 CSS `translate + scale` 的世界坐标层（和 tldraw、[dither-ui](https://github.com/drvova/dither-ui) 同类做法），图片用 DOM 渲染，对齐线画在屏幕叠加层上。

参考过的开源白板：[tldraw](https://github.com/tldraw/tldraw)、[inkboard](https://github.com/pjrus/inkboard)、[DraftInk](https://github.com/davidelvar/DraftInk)、[dskripchenko/board](https://github.com/dskripchenko/board)。

## 脚本

```bash
pnpm dev        # 同时起 API + Vite
pnpm build      # 类型检查 + 打包
pnpm start      # 生产模式：Node 托管 dist，端口 18710
pnpm cf:deploy  # 构建并发布到 Cloudflare（https://snap.awall.cc）
```
