export type WorkerEnv = {
  DB: D1Database
  UPLOADS: R2Bucket
  ASSETS: Fetcher
}

export type BoardRow = {
  id: number
  camera_x: number
  camera_y: number
  camera_zoom: number
  updated_at: string
}

export type NodeWithImage = {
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
  filename: string
  natural_width: number
  natural_height: number
}

export function nowIso(): string {
  return new Date().toISOString()
}
