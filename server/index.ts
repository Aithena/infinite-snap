import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { getDb, type NodeWithImage } from './db'
import {
  createImageNode,
  deleteNodes,
  duplicateNode,
  getDefaultBoard,
  saveBoard,
} from './board'
import { contentTypeFor, ensureUploadDir, resolveUploadPath, saveUploadedImage } from './uploads'

const app = new Hono()

function ok(data: unknown) {
  return { success: true as const, data }
}

function fail(message: string) {
  return { success: false as const, message }
}

function mapNode(row: NodeWithImage) {
  return {
    id: row.id,
    imageId: row.image_id,
    src: `/api/uploads/${row.filename}`,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    z: row.z,
    naturalWidth: row.natural_width,
    naturalHeight: row.natural_height,
  }
}

function mapBoard() {
  const { board, nodes } = getDefaultBoard()
  return {
    camera: {
      x: board.camera_x,
      y: board.camera_y,
      zoom: board.camera_zoom,
    },
    nodes: nodes.map(mapNode),
  }
}

function parseFinite(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(n)) return null
  return n
}

function parsePositiveInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isInteger(n) || n <= 0) return null
  return n
}

getDb()
ensureUploadDir()

app.get('/api/health', (c) => c.json(ok({ ok: true })))

app.get('/api/board', (c) => c.json(ok(mapBoard())))

app.put('/api/board', async (c) => {
  let body: {
    camera?: { x?: unknown; y?: unknown; zoom?: unknown }
    nodes?: unknown
  }
  try {
    body = (await c.req.json()) as typeof body
  } catch {
    return c.json(fail('请求体不是合法 JSON'), 400)
  }

  const x = parseFinite(body.camera?.x)
  const y = parseFinite(body.camera?.y)
  const zoom = parseFinite(body.camera?.zoom)
  if (x == null || y == null || zoom == null) {
    return c.json(fail('camera.x / camera.y / camera.zoom 必须是数字'), 400)
  }
  if (zoom <= 0) return c.json(fail('camera.zoom 必须大于 0'), 400)

  if (!Array.isArray(body.nodes)) return c.json(fail('nodes 必须是数组'), 400)

  const nodes = []
  for (const item of body.nodes) {
    if (!item || typeof item !== 'object') return c.json(fail('节点格式不正确'), 400)
    const rec = item as Record<string, unknown>
    const id = parsePositiveInt(rec.id)
    const imageId = parsePositiveInt(rec.imageId)
    const nx = parseFinite(rec.x)
    const ny = parseFinite(rec.y)
    const nw = parseFinite(rec.w)
    const nh = parseFinite(rec.h)
    const z = parseFinite(rec.z)
    if (id == null || imageId == null || nx == null || ny == null || nw == null || nh == null || z == null) {
      return c.json(fail('节点缺少有效的 id / imageId / x / y / w / h / z'), 400)
    }
    if (nw <= 0 || nh <= 0) return c.json(fail('节点宽高必须大于 0'), 400)
    nodes.push({ id, imageId, x: nx, y: ny, w: nw, h: nh, z: Math.round(z) })
  }

  try {
    saveBoard({ x, y, zoom }, nodes)
    return c.json(ok(mapBoard()))
  } catch (error) {
    return c.json(fail(error instanceof Error ? error.message : '保存失败'), 400)
  }
})

app.post('/api/images', async (c) => {
  try {
    const body = await c.req.parseBody()
    const file = body.file
    if (!(file instanceof File)) return c.json(fail('缺少图片文件'), 400)

    const width = parsePositiveInt(body.width)
    const height = parsePositiveInt(body.height)
    const x = parseFinite(body.x)
    const y = parseFinite(body.y)
    const w = parseFinite(body.w)
    const h = parseFinite(body.h)
    const z = parseFinite(body.z)
    if (width == null || height == null) return c.json(fail('缺少图片宽高'), 400)
    if (x == null || y == null || w == null || h == null || z == null) {
      return c.json(fail('缺少节点位置'), 400)
    }

    const saved = await saveUploadedImage(file)
    const node = createImageNode({
      filename: saved.filename,
      mime: saved.mime,
      width,
      height,
      bytes: saved.bytes,
      x,
      y,
      w,
      h,
      z: Math.round(z),
    })
    return c.json(ok(mapNode(node)), 201)
  } catch (error) {
    return c.json(fail(error instanceof Error ? error.message : '上传失败'), 400)
  }
})

app.post('/api/nodes', async (c) => {
  let body: { imageId?: unknown; x?: unknown; y?: unknown; w?: unknown; h?: unknown; z?: unknown }
  try {
    body = (await c.req.json()) as typeof body
  } catch {
    return c.json(fail('请求体不是合法 JSON'), 400)
  }

  const imageId = parsePositiveInt(body.imageId)
  const x = parseFinite(body.x)
  const y = parseFinite(body.y)
  const w = parseFinite(body.w)
  const h = parseFinite(body.h)
  const z = parseFinite(body.z)
  if (imageId == null || x == null || y == null || w == null || h == null || z == null) {
    return c.json(fail('缺少 imageId 或位置信息'), 400)
  }

  try {
    const node = duplicateNode({ imageId, x, y, w, h, z: Math.round(z) })
    return c.json(ok(mapNode(node)), 201)
  } catch (error) {
    return c.json(fail(error instanceof Error ? error.message : '复制失败'), 400)
  }
})

app.delete('/api/nodes', async (c) => {
  let body: { ids?: unknown }
  try {
    body = (await c.req.json()) as typeof body
  } catch {
    return c.json(fail('请求体不是合法 JSON'), 400)
  }
  if (!Array.isArray(body.ids)) return c.json(fail('ids 必须是数组'), 400)
  const ids = body.ids.map((value) => parsePositiveInt(value)).filter((id): id is number => id != null)
  const removed = deleteNodes(ids)
  return c.json(ok({ removed }))
})

app.get('/api/uploads/:name', (c) => {
  const name = c.req.param('name')
  const full = resolveUploadPath(name)
  if (!full) return c.json(fail('文件不存在'), 404)
  const buf = fs.readFileSync(full)
  return new Response(buf, {
    headers: {
      'Content-Type': contentTypeFor(name),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
})

if (process.env.NODE_ENV === 'production') {
  app.use('/*', serveStatic({ root: './dist' }))
  app.get('*', (c) => {
    const indexPath = path.join(process.cwd(), 'dist', 'index.html')
    return c.html(fs.readFileSync(indexPath, 'utf8'))
  })
}

const port = Number(process.env.PORT || 18710)

serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, (info) => {
  console.log(`[infinite-snap] http://127.0.0.1:${info.port}`)
})
