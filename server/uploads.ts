import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { DATA_DIR } from './db'

export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')

const MAX_BYTES = 50 * 1024 * 1024

const MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
}

export function ensureUploadDir() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true })
}

export async function saveUploadedImage(file: File): Promise<{
  filename: string
  mime: string
  bytes: number
}> {
  ensureUploadDir()

  const mime = (file.type || '').toLowerCase()
  const ext = MIME_EXT[mime]
  if (!ext) throw new Error('仅支持 JPG / PNG / GIF / WebP / BMP 图片')

  if (file.size <= 0) throw new Error('空文件')
  if (file.size > MAX_BYTES) throw new Error('图片不能超过 50MB')

  const filename = `${Date.now()}-${randomBytes(8).toString('hex')}${ext}`
  const dest = path.join(UPLOAD_DIR, filename)
  const buffer = Buffer.from(await file.arrayBuffer())
  fs.writeFileSync(dest, buffer)

  return { filename, mime, bytes: buffer.length }
}

export function resolveUploadPath(name: string): string | null {
  const base = path.basename(name)
  if (!/^[a-zA-Z0-9._-]+$/.test(base)) return null
  const root = path.resolve(UPLOAD_DIR)
  const full = path.resolve(root, base)
  if (full !== root && !full.startsWith(root + path.sep)) return null
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null
  return full
}

export function removeUpload(name: string) {
  const full = resolveUploadPath(name)
  if (!full) return
  fs.unlinkSync(full)
}

export function contentTypeFor(name: string): string {
  const ext = path.extname(name).toLowerCase()
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.png') return 'image/png'
  if (ext === '.gif') return 'image/gif'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.bmp') return 'image/bmp'
  return 'application/octet-stream'
}
