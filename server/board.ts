import { getDb, nowIso, type BoardRow, type NodeWithImage } from './db'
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

export function getDefaultBoard(): { board: BoardRow; nodes: NodeWithImage[] } {
  const db = getDb()
  const board = db.prepare('SELECT * FROM boards WHERE id = 1').get() as BoardRow
  const nodes = db
    .prepare(
      `SELECT n.*, i.filename, i.width AS natural_width, i.height AS natural_height
       FROM nodes n
       JOIN images i ON i.id = n.image_id
       WHERE n.board_id = 1
       ORDER BY n.z ASC, n.id ASC`,
    )
    .all() as NodeWithImage[]
  return { board, nodes }
}

export function saveBoard(
  camera: { x: number; y: number; zoom: number },
  nodes: NodePatch[],
): { board: BoardRow; nodes: NodeWithImage[] } {
  const db = getDb()
  const ts = nowIso()
  const incoming = nodes.filter((node) => node.id > 0 && node.imageId > 0)

  const tx = db.transaction(() => {
    db.prepare(
      'UPDATE boards SET camera_x = ?, camera_y = ?, camera_zoom = ?, updated_at = ? WHERE id = 1',
    ).run(camera.x, camera.y, camera.zoom, ts)

    const ids = incoming.map((node) => node.id)
    if (ids.length === 0) {
      db.prepare('DELETE FROM nodes WHERE board_id = 1').run()
    } else {
      const placeholders = ids.map(() => '?').join(',')
      db.prepare(`DELETE FROM nodes WHERE board_id = 1 AND id NOT IN (${placeholders})`).run(...ids)
    }

    const upsert = db.prepare(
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
    for (const node of incoming) {
      upsert.run(node.id, node.imageId, node.x, node.y, node.w, node.h, node.z, ts, ts)
    }
  })
  tx()

  return getDefaultBoard()
}

export function createImageNode(input: NewImageInput): NodeWithImage {
  const db = getDb()
  const ts = nowIso()
  const tx = db.transaction(() => {
    const image = db
      .prepare(
        'INSERT INTO images (filename, mime, width, height, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(input.filename, input.mime, input.width, input.height, input.bytes, ts)

    const imageId = Number(image.lastInsertRowid)
    const node = db
      .prepare(
        `INSERT INTO nodes (board_id, image_id, x, y, w, h, z, created_at, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(imageId, input.x, input.y, input.w, input.h, input.z, ts, ts)

    db.prepare('UPDATE boards SET updated_at = ? WHERE id = 1').run(ts)
    return Number(node.lastInsertRowid)
  })

  const id = tx()
  const row = db
    .prepare(
      `SELECT n.*, i.filename, i.width AS natural_width, i.height AS natural_height
       FROM nodes n
       JOIN images i ON i.id = n.image_id
       WHERE n.id = ?`,
    )
    .get(id) as NodeWithImage
  return row
}

export function duplicateNode(input: NewNodeInput): NodeWithImage {
  const db = getDb()
  const image = db.prepare('SELECT id FROM images WHERE id = ?').get(input.imageId) as { id: number } | undefined
  if (!image) throw new Error('图片不存在')

  const ts = nowIso()
  const result = db
    .prepare(
      `INSERT INTO nodes (board_id, image_id, x, y, w, h, z, created_at, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(input.imageId, input.x, input.y, input.w, input.h, input.z, ts, ts)
  db.prepare('UPDATE boards SET updated_at = ? WHERE id = 1').run(ts)

  const row = db
    .prepare(
      `SELECT n.*, i.filename, i.width AS natural_width, i.height AS natural_height
       FROM nodes n
       JOIN images i ON i.id = n.image_id
       WHERE n.id = ?`,
    )
    .get(Number(result.lastInsertRowid)) as NodeWithImage
  return row
}

export function deleteNodes(ids: number[]): number {
  const db = getDb()
  const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))]
  if (unique.length === 0) return 0

  const getNode = db.prepare('SELECT id, image_id FROM nodes WHERE id = ? AND board_id = 1')
  const delNode = db.prepare('DELETE FROM nodes WHERE id = ? AND board_id = 1')
  const countImage = db.prepare('SELECT COUNT(*) AS n FROM nodes WHERE image_id = ?')
  const getImage = db.prepare('SELECT filename FROM images WHERE id = ?')
  const delImage = db.prepare('DELETE FROM images WHERE id = ?')

  const filesToRemove: string[] = []
  const tx = db.transaction(() => {
    let removed = 0
    for (const id of unique) {
      const node = getNode.get(id) as { id: number; image_id: number } | undefined
      if (!node) continue
      delNode.run(id)
      removed += 1
      const used = countImage.get(node.image_id) as { n: number }
      if (used.n === 0) {
        const image = getImage.get(node.image_id) as { filename: string } | undefined
        if (image) {
          delImage.run(node.image_id)
          filesToRemove.push(image.filename)
        }
      }
    }
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = 1').run(nowIso())
    return removed
  })

  const removed = tx()
  for (const filename of filesToRemove) {
    try {
      removeUpload(filename)
    } catch {
      // ignore missing files
    }
  }
  return removed
}
