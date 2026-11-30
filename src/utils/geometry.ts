import type { Guide, Point, Rect, ResizeHandle } from '../types'

export const MIN_ZOOM = 0.08
export const MAX_ZOOM = 8
export const SNAP_PX = 6
export const GRID_SNAP_PX = 4
export const GRID_BASE = 40
export const GRID_MIN_SCREEN = 24
export const MIN_NODE = 24

export function gridStep(zoom: number) {
  let step = GRID_BASE
  while (step * zoom < GRID_MIN_SCREEN) step *= 2
  while (step * zoom > GRID_MIN_SCREEN * 2.4 && step > 10) step /= 2
  return step
}

function nearestGrid(value: number, step: number) {
  return Math.round(value / step) * step
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

export function boundingBox(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const r of rects) {
    minX = Math.min(minX, r.x)
    minY = Math.min(minY, r.y)
    maxX = Math.max(maxX, r.x + r.w)
    maxY = Math.max(maxY, r.y + r.h)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

function edges(r: Rect) {
  return {
    left: r.x,
    cx: r.x + r.w / 2,
    right: r.x + r.w,
    top: r.y,
    cy: r.y + r.h / 2,
    bottom: r.y + r.h,
  }
}

type AxisHit = { dist: number; delta: number; pos: number; hit: boolean }

function emptyHit(): AxisHit {
  return { dist: Infinity, delta: 0, pos: 0, hit: false }
}

function consider(hit: AxisHit, edge: number, target: number, threshold: number): AxisHit {
  const dist = Math.abs(edge - target)
  if (dist <= threshold && dist < hit.dist) {
    return { dist, delta: target - edge, pos: target, hit: true }
  }
  return hit
}

export type GridSnap = {
  step: number
  threshold: number
}

function snapAxes(moving: Rect, others: Rect[], objectThreshold: number, grid?: GridSnap): { x: AxisHit; y: AxisHit } {
  const m = edges(moving)
  let bestX = emptyHit()
  let bestY = emptyHit()

  const xTargets = [0, ...others.flatMap((r) => {
    const e = edges(r)
    return [e.left, e.cx, e.right]
  })]
  const yTargets = [0, ...others.flatMap((r) => {
    const e = edges(r)
    return [e.top, e.cy, e.bottom]
  })]

  for (const mx of [m.left, m.cx, m.right]) {
    for (const ox of xTargets) bestX = consider(bestX, mx, ox, objectThreshold)
    if (grid) bestX = consider(bestX, mx, nearestGrid(mx, grid.step), grid.threshold)
  }
  for (const my of [m.top, m.cy, m.bottom]) {
    for (const oy of yTargets) bestY = consider(bestY, my, oy, objectThreshold)
    if (grid) bestY = consider(bestY, my, nearestGrid(my, grid.step), grid.threshold)
  }

  return { x: bestX, y: bestY }
}

export function snapMove(
  moving: Rect,
  others: Rect[],
  objectThreshold: number,
  grid?: GridSnap,
): { dx: number; dy: number; guides: Guide[] } {
  const hit = snapAxes(moving, others, objectThreshold, grid)
  const snapped: Rect = {
    x: moving.x + (hit.x.hit ? hit.x.delta : 0),
    y: moving.y + (hit.y.hit ? hit.y.delta : 0),
    w: moving.w,
    h: moving.h,
  }
  return {
    dx: hit.x.hit ? hit.x.delta : 0,
    dy: hit.y.hit ? hit.y.delta : 0,
    guides: collectGuides(snapped, others, 0.51, grid?.step),
  }
}

function considerEdge(
  hit: AxisHit,
  edge: number,
  others: Rect[],
  objectThreshold: number,
  axis: 'x' | 'y',
  grid?: GridSnap,
): AxisHit {
  let next = hit
  for (const other of others) {
    const e = edges(other)
    const targets = axis === 'x' ? [e.left, e.cx, e.right] : [e.top, e.cy, e.bottom]
    for (const target of targets) next = consider(next, edge, target, objectThreshold)
  }
  if (grid) next = consider(next, edge, nearestGrid(edge, grid.step), grid.threshold)
  return next
}

export function snapResize(
  rect: Rect,
  handle: ResizeHandle,
  others: Rect[],
  objectThreshold: number,
  grid?: GridSnap,
): { rect: Rect; guides: Guide[] } {
  const m = edges(rect)
  let xHit = emptyHit()
  let yHit = emptyHit()
  if (handle.includes('e')) xHit = considerEdge(xHit, m.right, others, objectThreshold, 'x', grid)
  if (handle.includes('w')) xHit = considerEdge(xHit, m.left, others, objectThreshold, 'x', grid)
  if (handle.includes('s')) yHit = considerEdge(yHit, m.bottom, others, objectThreshold, 'y', grid)
  if (handle.includes('n')) yHit = considerEdge(yHit, m.top, others, objectThreshold, 'y', grid)

  let { x, y, w, h } = rect
  const ratio = rect.w / Math.max(rect.h, 0.0001)
  const lockAspect = handle.length === 2
  const useX = xHit.hit && (!lockAspect || !yHit.hit || xHit.dist <= yHit.dist)
  const useY = yHit.hit && (!lockAspect || !useX)

  if (useX) {
    if (handle.includes('e')) w = Math.max(MIN_NODE, rect.w + xHit.delta)
    else {
      w = Math.max(MIN_NODE, rect.w - xHit.delta)
      x = rect.x + rect.w - w
    }
    if (lockAspect) {
      h = w / ratio
      if (handle.includes('n')) y = rect.y + rect.h - h
    }
  } else if (useY) {
    if (handle.includes('s')) h = Math.max(MIN_NODE, rect.h + yHit.delta)
    else {
      h = Math.max(MIN_NODE, rect.h - yHit.delta)
      y = rect.y + rect.h - h
    }
    if (lockAspect) {
      w = h * ratio
      if (handle.includes('w')) x = rect.x + rect.w - w
    }
  }

  const next = { x, y, w, h }
  return { rect: next, guides: collectGuides(next, others, 0.51, grid?.step) }
}

export function collectGuides(moving: Rect, others: Rect[], eps: number, step?: number): Guide[] {
  const m = edges(moving)
  const v = new Set<number>()
  const h = new Set<number>()
  const xTargets = [0, ...others.flatMap((r) => {
    const e = edges(r)
    return [e.left, e.cx, e.right]
  })]
  const yTargets = [0, ...others.flatMap((r) => {
    const e = edges(r)
    return [e.top, e.cy, e.bottom]
  })]

  for (const mx of [m.left, m.cx, m.right]) {
    for (const ox of xTargets) {
      if (Math.abs(mx - ox) <= eps) v.add(ox)
    }
    if (step != null) {
      const g = nearestGrid(mx, step)
      if (Math.abs(mx - g) <= eps) v.add(g)
    }
  }
  for (const my of [m.top, m.cy, m.bottom]) {
    for (const oy of yTargets) {
      if (Math.abs(my - oy) <= eps) h.add(oy)
    }
    if (step != null) {
      const g = nearestGrid(my, step)
      if (Math.abs(my - g) <= eps) h.add(g)
    }
  }

  const guides: Guide[] = []
  for (const pos of v) guides.push({ axis: 'v', pos })
  for (const pos of h) guides.push({ axis: 'h', pos })
  return guides
}

export function intersects(a: Rect, b: Rect) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

export function resizeRect(
  handle: ResizeHandle,
  start: Rect,
  worldNow: Point,
  worldStart: Point,
  lockAspect: boolean,
): Rect {
  const dx = worldNow.x - worldStart.x
  const dy = worldNow.y - worldStart.y
  const ratio = start.w / Math.max(start.h, 0.0001)
  let { x, y, w, h } = start

  if (lockAspect) {
    if (handle === 'se') {
      w = Math.max(MIN_NODE, start.w + dx)
      h = w / ratio
    } else if (handle === 'ne') {
      w = Math.max(MIN_NODE, start.w + dx)
      h = w / ratio
      y = start.y + start.h - h
    } else if (handle === 'sw') {
      w = Math.max(MIN_NODE, start.w - dx)
      h = w / ratio
      x = start.x + start.w - w
    } else {
      w = Math.max(MIN_NODE, start.w - dx)
      h = w / ratio
      x = start.x + start.w - w
      y = start.y + start.h - h
    }
    return { x, y, w, h }
  }

  if (handle.includes('e')) w = start.w + dx
  if (handle.includes('s')) h = start.h + dy
  if (handle.includes('w')) {
    w = start.w - dx
    x = start.x + dx
  }
  if (handle.includes('n')) {
    h = start.h - dy
    y = start.y + dy
  }
  if (w < MIN_NODE) {
    if (handle.includes('w')) x = start.x + start.w - MIN_NODE
    w = MIN_NODE
  }
  if (h < MIN_NODE) {
    if (handle.includes('n')) y = start.y + start.h - MIN_NODE
    h = MIN_NODE
  }
  return { x, y, w, h }
}

export function imageFilesFromClipboard(event: ClipboardEvent): File[] {
  const files: File[] = []
  const items = event.clipboardData?.items
  if (items) {
    for (const item of items) {
      if (!item.type.startsWith('image/')) continue
      const file = item.getAsFile()
      if (file) files.push(namedPaste(file))
    }
  }
  if (files.length) return files
  const list = event.clipboardData?.files
  if (list) {
    for (const file of list) {
      if (file.type.startsWith('image/')) files.push(namedPaste(file))
    }
  }
  return files
}

export function imageFilesFromList(list: FileList | File[] | null | undefined): File[] {
  if (!list) return []
  const files: File[] = []
  for (const file of list) {
    if (file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name)) {
      files.push(file)
    }
  }
  return files
}

function namedPaste(file: File): File {
  if (file.name && file.name !== 'image.png') return file
  const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1] || 'png'
  return new File([file], `paste-${Date.now()}.${ext}`, { type: file.type || 'image/png' })
}

export function readImageSize(file: File): Promise<{ url: string; width: number; height: number }> {
  const url = URL.createObjectURL(file)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      resolve({ url, width: img.naturalWidth, height: img.naturalHeight })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('无法读取图片'))
    }
    img.src = url
  })
}
