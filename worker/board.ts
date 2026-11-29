import { nowIso, type BoardRow, type NodeWithImage } from './env'
import { removeUpload } from './uploads'

export type NodePatch = {
  id: number
  imageId: number
  x: number
  y: number
  w: number
  h: number
  z: number
}

export type NewNodeInput = {
  imageId: number
  x: number
  y: number
  w: number
  h: number
  z: number
}

export type NewImageInput = {
  filename: string
  mime: string
  width: number
  height: number
  bytes: number
  x: number
  y: number
  w: number
  h: number
  z: number
}

async function ensureBoard(db: D1Database): Promise<BoardRow> {
  const existing = await db.prepare('SELECT * FROM boards WHERE id = 1').first<BoardRow>()
  if (existing) return existing
  const ts = nowIso()
  await db
    .prepare(
      'INSERT INTO boards (id, camera_x, camera_y, camera_zoom, updated_at) VALUES (1, 0, 0, 1, ?)',
    )
    .bind(ts)
    .run()
  return { id: 1, camera_x: 0, camera_y: 0, camera_zoom: 1, updated_at: ts }
}

export async function getDefaultBoard(
  db: D1Database,
): Promise<{ board: BoardRow; nodes: NodeWithImage[] }> {
  const board = await ensureBoard(db)
  const { results } = await db
    .prepare(
      `SELECT n.*, i.filename, i.width AS natural_width, i.height AS natural_height
       FROM nodes n
       JOIN images i ON i.id = n.image_id
       WHERE n.board_id = 1
       ORDER BY n.z ASC, n.id ASC`,
    )
    .all<NodeWithImage>()
  return { board, nodes: results ?? [] }
}

export async function saveBoard(
  db: D1Database,
  camera: { x: number; y: number; zoom: number },
  nodes: NodePatch[],
): Promise<{ board: BoardRow; nodes: NodeWithImage[] }> {
  const ts = nowIso()
  const incoming = nodes.filter((node) => node.id > 0 && node.imageId > 0)
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        'UPDATE boards SET camera_x = ?, camera_y = ?, camera_zoom = ?, updated_at = ? WHERE id = 1',
      )
      .bind(camera.x, camera.y, camera.zoom, ts),
  ]

  const ids = incoming.map((node) => node.id)
  if (ids.length === 0) {
    stmts.push(db.prepare('DELETE FROM nodes WHERE board_id = 1'))
  } else {
    const placeholders = ids.map(() => '?').join(',')
    stmts.push(
      db.prepare(`DELETE FROM nodes WHERE board_id = 1 AND id NOT IN (${placeholders})`).bind(...ids),
    )
  }

  for (const node of incoming) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO nodes (id, board_id, image_id, x, y, w, h, z, created_at, updated_at)
           VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             image_id = excluded.image_id,
             x = excluded.x,
             y = excluded.y,
             w = excluded.w,
             h = excluded.h,
             z = excluded.z,
             updated_at = excluded.updated_at`,
        )
        .bind(node.id, node.imageId, node.x, node.y, node.w, node.h, node.z, ts, ts),
    )
  }

  await db.batch(stmts)
  return getDefaultBoard(db)
}

export async function createImageNode(db: D1Database, input: NewImageInput): Promise<NodeWithImage> {
  const ts = nowIso()
  const image = await db
    .prepare(
      'INSERT INTO images (filename, mime, width, height, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(input.filename, input.mime, input.width, input.height, input.bytes, ts)
    .run()
  const imageId = Number(image.meta.last_row_id)

  const node = await db
    .prepare(
      `INSERT INTO nodes (board_id, image_id, x, y, w, h, z, created_at, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(imageId, input.x, input.y, input.w, input.h, input.z, ts, ts)
    .run()

  await db.prepare('UPDATE boards SET updated_at = ? WHERE id = 1').bind(ts).run()

  const row = await db
    .prepare(
      `SELECT n.*, i.filename, i.width AS natural_width, i.height AS natural_height
       FROM nodes n
       JOIN images i ON i.id = n.image_id
       WHERE n.id = ?`,
    )
    .bind(Number(node.meta.last_row_id))
    .first<NodeWithImage>()
  if (!row) throw new Error('创建节点失败')
  return row
}

export async function duplicateNode(db: D1Database, input: NewNodeInput): Promise<NodeWithImage> {
  const image = await db.prepare('SELECT id FROM images WHERE id = ?').bind(input.imageId).first<{ id: number }>()
  if (!image) throw new Error('图片不存在')

  const ts = nowIso()
  const result = await db
    .prepare(
      `INSERT INTO nodes (board_id, image_id, x, y, w, h, z, created_at, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(input.imageId, input.x, input.y, input.w, input.h, input.z, ts, ts)
    .run()
  await db.prepare('UPDATE boards SET updated_at = ? WHERE id = 1').bind(ts).run()

  const row = await db
    .prepare(
      `SELECT n.*, i.filename, i.width AS natural_width, i.height AS natural_height
       FROM nodes n
       JOIN images i ON i.id = n.image_id
       WHERE n.id = ?`,
    )
    .bind(Number(result.meta.last_row_id))
    .first<NodeWithImage>()
  if (!row) throw new Error('复制失败')
  return row
}

export async function deleteNodes(db: D1Database, bucket: R2Bucket, ids: number[]): Promise<number> {
  const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))]
  if (unique.length === 0) return 0

  let removed = 0
  const filesToRemove: string[] = []
  for (const id of unique) {
    const node = await db
      .prepare('SELECT id, image_id FROM nodes WHERE id = ? AND board_id = 1')
      .bind(id)
      .first<{ id: number; image_id: number }>()
    if (!node) continue
    await db.prepare('DELETE FROM nodes WHERE id = ? AND board_id = 1').bind(id).run()
    removed += 1
    const used = await db
      .prepare('SELECT COUNT(*) AS n FROM nodes WHERE image_id = ?')
      .bind(node.image_id)
      .first<{ n: number }>()
    if ((used?.n ?? 0) === 0) {
      const image = await db
        .prepare('SELECT filename FROM images WHERE id = ?')
        .bind(node.image_id)
        .first<{ filename: string }>()
      if (image) {
        await db.prepare('DELETE FROM images WHERE id = ?').bind(node.image_id).run()
        filesToRemove.push(image.filename)
      }
    }
  }
  await db.prepare('UPDATE boards SET updated_at = ? WHERE id = 1').bind(nowIso()).run()
  for (const filename of filesToRemove) {
    try {
      await removeUpload(bucket, filename)
    } catch {
      // ignore missing files
    }
  }
  return removed
}
