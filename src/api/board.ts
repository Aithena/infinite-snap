import type { BoardState, Camera, CanvasNode } from '../types'
import { apiGet, apiSend, apiUpload } from './client'

export function fetchBoard() {
  return apiGet<BoardState>('/api/board')
}

export function saveBoard(camera: Camera, nodes: CanvasNode[]) {
  return apiSend<BoardState>('/api/board', 'PUT', {
    camera,
    nodes: nodes
      .filter((node) => node.id > 0)
      .map((node) => ({
        id: node.id,
        imageId: node.imageId,
        x: node.x,
        y: node.y,
        w: node.w,
        h: node.h,
        z: node.z,
      })),
  })
}

export function uploadImage(file: File, node: Pick<CanvasNode, 'x' | 'y' | 'w' | 'h' | 'z' | 'naturalWidth' | 'naturalHeight'>) {
  const form = new FormData()
  form.append('file', file)
  form.append('width', String(Math.round(node.naturalWidth)))
  form.append('height', String(Math.round(node.naturalHeight)))
  form.append('x', String(node.x))
  form.append('y', String(node.y))
  form.append('w', String(node.w))
  form.append('h', String(node.h))
  form.append('z', String(node.z))
  return apiUpload<CanvasNode>('/api/images', form)
}

export function cloneNode(node: Pick<CanvasNode, 'imageId' | 'x' | 'y' | 'w' | 'h' | 'z'>) {
  return apiSend<CanvasNode>('/api/nodes', 'POST', {
    imageId: node.imageId,
    x: node.x,
    y: node.y,
    w: node.w,
    h: node.h,
    z: node.z,
  })
}
