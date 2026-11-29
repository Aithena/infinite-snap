import { reactive } from 'vue'
import type { Camera, Point } from '../types'
import { clamp, MAX_ZOOM, MIN_ZOOM } from '../utils/geometry'

export function useViewport() {
  const camera = reactive<Camera>({ x: 0, y: 0, zoom: 1 })

  function setCamera(next: Camera) {
    camera.x = next.x
    camera.y = next.y
    camera.zoom = clamp(next.zoom, MIN_ZOOM, MAX_ZOOM)
  }

  function screenToWorld(sx: number, sy: number): Point {
    return {
      x: (sx - camera.x) / camera.zoom,
      y: (sy - camera.y) / camera.zoom,
    }
  }

  function worldToScreen(wx: number, wy: number): Point {
    return {
      x: wx * camera.zoom + camera.x,
      y: wy * camera.zoom + camera.y,
    }
  }

  function panBy(dx: number, dy: number) {
    camera.x += dx
    camera.y += dy
  }

  function zoomAt(factor: number, sx: number, sy: number) {
    const world = screenToWorld(sx, sy)
    const next = clamp(camera.zoom * factor, MIN_ZOOM, MAX_ZOOM)
    camera.zoom = next
    camera.x = sx - world.x * next
    camera.y = sy - world.y * next
  }

  function setZoomAt(nextZoom: number, sx: number, sy: number) {
    const world = screenToWorld(sx, sy)
    const next = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM)
    camera.zoom = next
    camera.x = sx - world.x * next
    camera.y = sy - world.y * next
  }

  return { camera, setCamera, screenToWorld, worldToScreen, panBy, zoomAt, setZoomAt }
}
