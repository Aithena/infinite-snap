export type ApiSuccess<T> = {
  success: true
  data: T
}

export type ApiFail = {
  success: false
  message: string
}

export type Camera = {
  x: number
  y: number
  zoom: number
}

export type CanvasNode = {
  id: number
  imageId: number
  src: string
  x: number
  y: number
  w: number
  h: number
  z: number
  naturalWidth: number
  naturalHeight: number
  clientKey?: string
}

export type BoardState = {
  camera: Camera
  nodes: CanvasNode[]
}

export type Rect = {
  x: number
  y: number
  w: number
  h: number
}

export type Point = {
  x: number
  y: number
}

export type Guide = {
  axis: 'v' | 'h'
  pos: number
}

export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se'

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error'
