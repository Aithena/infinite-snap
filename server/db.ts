import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'

const DATA_DIR = path.join(process.cwd(), 'data')
const DB_PATH = path.join(DATA_DIR, 'snap.db')

export { DATA_DIR, DB_PATH }

export type BoardRow = {
  id: number
  camera_x: number
  camera_y: number
  camera_zoom: number
  updated_at: string
}

export type ImageRow = {
  id: number
  filename: string
  mime: string
  width: number
  height: number
  bytes: number
  created_at: string
}

export type NodeRow = {
  id: number
  board_id: number
  image_id: number
  x: number
  y: number
  w: number
  h: number
  z: number
  created_at: string
  updated_at: string
}

export type NodeWithImage = NodeRow & {
  filename: string
  natural_width: number
  natural_height: number
}

let db: Database.Database | null = null

export function getDb(): Database.Database {
  if (db) return db

  fs.mkdirSync(DATA_DIR, { recursive: true })
  db = new Database(DB_PATH)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  db.exec(`
    CREATE TABLE IF NOT EXISTS boards (
      id INTEGER PRIMARY KEY,
      camera_x REAL NOT NULL DEFAULT 0,
      camera_y REAL NOT NULL DEFAULT 0,
      camera_zoom REAL NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      mime TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      board_id INTEGER NOT NULL,
      image_id INTEGER NOT NULL,
      x REAL NOT NULL,
      y REAL NOT NULL,
      w REAL NOT NULL,
      h REAL NOT NULL,
      z INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE,
      FOREIGN KEY (image_id) REFERENCES images(id)
    );

    CREATE INDEX IF NOT EXISTS idx_nodes_board ON nodes(board_id);
    CREATE INDEX IF NOT EXISTS idx_nodes_image ON nodes(image_id);
  `)

  const ts = nowIso()
  const board = db.prepare('SELECT id FROM boards WHERE id = 1').get()
  if (!board) {
    db.prepare(
      'INSERT INTO boards (id, camera_x, camera_y, camera_zoom, updated_at) VALUES (1, 0, 0, 1, ?)',
    ).run(ts)
  }

  return db
}

export function nowIso(): string {
  return new Date().toISOString()
}
