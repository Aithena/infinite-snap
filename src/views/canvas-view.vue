<template>
  <div
    ref="viewportRef"
    class="viewport"
    :class="{ panning: spaceDown || panKey || drag?.type === 'pan', dropping }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @contextmenu.prevent
  >
    <CanvasGrid
      v-if="gridVisible"
      :camera="camera"
      :world-to-screen="worldToScreen"
    />

    <div class="world" :style="worldStyle">
      <CanvasNode
        v-for="node in sortedNodes"
        :key="node.clientKey || node.id"
        :node="node"
        :selected="selected.has(node.id)"
        :zoom="camera.zoom"
        :moving-group="selected.size > 1 && drag?.type === 'move'"
        @pointerdown="(event, handle) => onNodePointerDown(node, event, handle)"
      />
    </div>

    <AlignmentGuides :guides="guides" :world-to-screen="worldToScreen" />

    <div v-if="marqueeStyle" class="marquee" :style="marqueeStyle" />

    <div v-if="nodes.length === 0 && !loading" class="hint">
      <p>截图或复制图片后，按 <kbd>Ctrl</kbd>+<kbd>V</kbd> 粘贴到画布</p>
      <p class="sub">也可把图片拖进来 · Ctrl + 拖拽平移 · Ctrl + 滚轮缩放</p>
    </div>

    <CanvasToolbar
      :zoom="camera.zoom"
      :min-zoom="MIN_ZOOM"
      :max-zoom="MAX_ZOOM"
      :can-delete="selected.size > 0"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :help-open="helpOpen"
      :grid-visible="gridVisible"
      :save-state="saveState"
      :saved-at="savedAt"
      @zoom-in="zoomFromCenter(1.15)"
      @zoom-out="zoomFromCenter(1 / 1.15)"
      @reset="resetZoom"
      @fit="fitToContent"
      @undo="undoEdit"
      @redo="redoEdit"
      @delete="deleteSelected"
      @toggle-help="helpOpen = !helpOpen"
      @toggle-grid="toggleGrid"
      @retry-save="persist(true)"
    />

    <div v-if="helpOpen" class="help" @pointerdown.stop>
      <h3>快捷键</h3>
      <ul>
        <li><kbd>Ctrl</kbd>+<kbd>V</kbd> 粘贴截图</li>
        <li><kbd>Ctrl</kbd>+拖拽 / 中键 平移</li>
        <li><kbd>Ctrl</kbd>+滚轮 缩放</li>
        <li>滚轮 / 触控板 平移</li>
        <li>拖动图片时显示对齐线</li>
        <li><kbd>Delete</kbd> 删除选中</li>
        <li><kbd>Ctrl</kbd>+<kbd>C</kbd> 复制选中图片</li>
        <li><kbd>Ctrl</kbd>+<kbd>D</kbd> 复制节点</li>
        <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> 撤销</li>
        <li><kbd>Ctrl</kbd>+<kbd>0</kbd> 100%</li>
        <li><kbd>Ctrl</kbd>+<kbd>1</kbd> 适应画布</li>
        <li><kbd>G</kbd> 显示 / 隐藏经纬线</li>
        <li>拖动时吸附经纬线（4px）</li>
        <li>位置和图片会自动保存</li>
      </ul>
    </div>

    <div v-if="dropping" class="drop-mask">放到画布</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue'
import { ElMessage } from 'element-plus'
import AlignmentGuides from '../components/alignment-guides.vue'
import CanvasGrid from '../components/canvas-grid.vue'
import CanvasNode from '../components/canvas-node.vue'
import CanvasToolbar from '../components/canvas-toolbar.vue'
import { cloneNode, fetchBoard, saveBoard, uploadImage } from '../api/board'
import { useHistory } from '../composables/use-history'
import { useViewport } from '../composables/use-viewport'
import type { CanvasNode as SnapNode, Guide, Point, Rect, ResizeHandle, SaveState } from '../types'
import {
  boundingBox,
  clamp,
  GRID_SNAP_PX,
  gridStep,
  imageFilesFromClipboard,
  imageFilesFromList,
  intersects,
  MAX_ZOOM,
  MIN_ZOOM,
  readImageSize,
  resizeRect,
  SNAP_PX,
  snapMove,
  snapResize,
} from '../utils/geometry'

type Drag =
  | { type: 'pan'; lastX: number; lastY: number }
  | { type: 'move'; start: Point; origins: Map<number, Point>; bbox: Rect; moved: boolean }
  | { type: 'resize'; handle: ResizeHandle; start: Rect; origin: Point; nodeId: number; moved: boolean }
  | { type: 'marquee'; x0: number; y0: number; x1: number; y1: number }

const viewportRef = ref<HTMLElement | null>(null)
const nodes = ref<SnapNode[]>([])
const selected = reactive(new Set<number>())
const guides = shallowRef<Guide[]>([])
const loading = ref(true)
const helpOpen = ref(false)
const GRID_KEY = 'infinite-snap.grid-visible'
const gridVisible = ref(localStorage.getItem(GRID_KEY) !== '0')
const dropping = ref(false)
const spaceDown = ref(false)
const panKey = ref(false)
const drag = ref<Drag | null>(null)
const lastPointer = ref<Point>({ x: 0, y: 0 })
let tempSeq = -1
let saveTimer = 0
let historyReady = false
const saveState = ref<SaveState>('idle')
const savedAt = ref<number | null>(null)
let saveInFlight = false
let saveQueued = false

const { camera, setCamera, screenToWorld, worldToScreen, panBy, zoomAt, setZoomAt } = useViewport()
const { canUndo, canRedo, push, undo, redo, discardLast, reset } = useHistory(nodes)

const sortedNodes = computed(() => [...nodes.value].sort((a, b) => a.z - b.z || a.id - b.id))

const worldStyle = computed(() => ({
  transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`,
}))

const marqueeStyle = computed(() => {
  const current = drag.value
  if (!current || current.type !== 'marquee') return null
  const left = Math.min(current.x0, current.x1)
  const top = Math.min(current.y0, current.y1)
  return {
    left: left + 'px',
    top: top + 'px',
    width: Math.abs(current.x1 - current.x0) + 'px',
    height: Math.abs(current.y1 - current.y0) + 'px',
  }
})

function localPoint(event: PointerEvent | MouseEvent | WheelEvent): Point {
  const rect = viewportRef.value!.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function viewportCenter(): Point {
  const el = viewportRef.value
  if (!el) return { x: 0, y: 0 }
  return { x: el.clientWidth / 2, y: el.clientHeight / 2 }
}

function nextZ() {
  return nodes.value.reduce((max, node) => Math.max(max, node.z), 0) + 1
}

function persist(immediate = false) {
  window.clearTimeout(saveTimer)
  if (saveState.value !== 'saving' && saveState.value !== 'error') {
    saveState.value = 'pending'
  }
  if (immediate) {
    void flushSave()
    return
  }
  saveTimer = window.setTimeout(() => {
    void flushSave()
  }, 400)
}

async function flushSave() {
  if (saveInFlight) {
    saveQueued = true
    return
  }
  saveInFlight = true
  saveQueued = false
  saveState.value = 'saving'
  try {
    const persisted = nodes.value.filter((node) => node.id > 0)
    await saveBoard({ x: camera.x, y: camera.y, zoom: camera.zoom }, persisted)
    if (!saveQueued) {
      saveState.value = 'saved'
      savedAt.value = Date.now()
    }
  } catch (error) {
    saveState.value = 'error'
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    saveInFlight = false
    if (saveQueued) {
      saveQueued = false
      void flushSave()
    }
  }
}

function selectOnly(ids: number[]) {
  selected.clear()
  for (const id of ids) selected.add(id)
}

function bringToFront(id: number) {
  const node = nodes.value.find((item) => item.id === id)
  if (!node) return
  node.z = nextZ()
}

async function loadBoard() {
  try {
    const board = await fetchBoard()
    nodes.value = board.nodes
    setCamera(board.camera)
    reset()
    historyReady = true
    saveState.value = 'saved'
    savedAt.value = Date.now()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '无法加载画布，请确认后端已启动')
  } finally {
    loading.value = false
  }
}

function toggleGrid() {
  gridVisible.value = !gridVisible.value
  localStorage.setItem(GRID_KEY, gridVisible.value ? '1' : '0')
}

function currentGridSnap() {
  if (!gridVisible.value) return undefined
  return {
    step: gridStep(camera.zoom),
    threshold: GRID_SNAP_PX / camera.zoom,
  }
}

function zoomFromCenter(factor: number) {
  const c = viewportCenter()
  zoomAt(factor, c.x, c.y)
  persist()
}

function resetZoom() {
  const c = viewportCenter()
  setZoomAt(1, c.x, c.y)
  persist()
}

function fitToContent() {
  const el = viewportRef.value
  if (!el) return
  const box = boundingBox(nodes.value)
  if (!box) {
    setCamera({ x: 0, y: 0, zoom: 1 })
    persist()
    return
  }
  const padding = 96
  const zoom = clamp(
    Math.min((el.clientWidth - padding * 2) / Math.max(box.w, 1), (el.clientHeight - padding * 2) / Math.max(box.h, 1)),
    MIN_ZOOM,
    1,
  )
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  setCamera({
    x: el.clientWidth / 2 - cx * zoom,
    y: el.clientHeight / 2 - cy * zoom,
    zoom,
  })
  persist()
}

function captureHistory() {
  if (historyReady) push()
}

function undoEdit() {
  if (undo()) persist(true)
}

function redoEdit() {
  if (redo()) persist(true)
}

function deleteSelected() {
  if (selected.size === 0) return
  captureHistory()
  nodes.value = nodes.value.filter((node) => !selected.has(node.id))
  selected.clear()
  if (nodes.value.length === 0) setCamera({ x: 0, y: 0, zoom: 1 })
  persist(true)
}

async function asPngBlob(blob: Blob) {
  if (blob.type === 'image/png') return blob
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法写入剪贴板')
    ctx.drawImage(img, 0, 0)
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((next) => (next ? resolve(next) : reject(new Error('无法写入剪贴板'))), 'image/png')
    })
    return png
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function copySelectedImage() {
  const targets = nodes.value.filter((node) => selected.has(node.id) && node.src)
  if (targets.length === 0) return
  if (targets.length > 1) {
    ElMessage.warning('一次只能复制一张图')
    return
  }
  if (!navigator.clipboard?.write) {
    ElMessage.error('当前浏览器不支持复制图片')
    return
  }
  const src = targets[0].src
  try {
    const item = new ClipboardItem({
      'image/png': (async () => {
        const res = await fetch(src)
        if (!res.ok) throw new Error('无法读取图片')
        return asPngBlob(await res.blob())
      })(),
    })
    await navigator.clipboard.write([item])
    ElMessage.success('已复制')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '复制失败')
  }
}

async function duplicateSelected() {
  const targets = nodes.value.filter((node) => selected.has(node.id) && node.id > 0 && node.imageId > 0)
  if (targets.length === 0) return
  captureHistory()
  const offset = 24
  const created: SnapNode[] = []
  try {
    for (const node of targets) {
      const next = await cloneNode({
        imageId: node.imageId,
        x: node.x + offset,
        y: node.y + offset,
        w: node.w,
        h: node.h,
        z: nextZ(),
      })
      nodes.value.push(next)
      created.push(next)
    }
    selectOnly(created.map((node) => node.id))
    persist(true)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '复制失败')
  }
}

function placeSize(naturalW: number, naturalH: number) {
  const el = viewportRef.value
  const maxW = el ? (el.clientWidth * 0.56) / camera.zoom : 720
  const maxH = el ? (el.clientHeight * 0.56) / camera.zoom : 480
  const scale = Math.min(1, maxW / naturalW, maxH / naturalH)
  return { w: naturalW * scale, h: naturalH * scale }
}

async function ingestFiles(files: File[], world: Point) {
  if (files.length === 0) return
  captureHistory()
  let cursorX = world.x
  const createdIds: number[] = []

  for (const file of files) {
    let preview: { url: string; width: number; height: number }
    try {
      preview = await readImageSize(file)
    } catch {
      ElMessage.error(`无法读取 ${file.name}`)
      continue
    }
    const size = placeSize(preview.width, preview.height)
    const tempId = tempSeq--
    const z = nextZ()
    const x = cursorX - size.w / 2
    const y = world.y - size.h / 2
    nodes.value.push({
      id: tempId,
      imageId: 0,
      src: preview.url,
      x,
      y,
      w: size.w,
      h: size.h,
      z,
      naturalWidth: preview.width,
      naturalHeight: preview.height,
      clientKey: `paste-${tempId}`,
    })
    createdIds.push(tempId)
    cursorX += size.w + 24

    try {
      const saved = await uploadImage(file, {
        x,
        y,
        w: size.w,
        h: size.h,
        z,
        naturalWidth: preview.width,
        naturalHeight: preview.height,
      })
      const index = nodes.value.findIndex((node) => node.id === tempId)
      if (index >= 0) {
        nodes.value[index] = { ...saved, src: preview.url, clientKey: nodes.value[index].clientKey }
        void promoteRemoteSrc(saved.id, saved.src, preview.url)
      } else {
        URL.revokeObjectURL(preview.url)
      }
      const selIndex = createdIds.indexOf(tempId)
      if (selIndex >= 0) createdIds[selIndex] = saved.id
    } catch (error) {
      nodes.value = nodes.value.filter((node) => node.id !== tempId)
      URL.revokeObjectURL(preview.url)
      ElMessage.error(error instanceof Error ? error.message : '上传失败')
    }
  }

  selectOnly(createdIds.filter((id) => nodes.value.some((node) => node.id === id)))
  persist(true)
}

async function promoteRemoteSrc(id: number, remote: string, blob: string) {
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = remote
    if (img.decode) await img.decode()
    else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject()
      })
    }
  } catch {
    // fall through and still point at the remote url
  }
  const node = nodes.value.find((item) => item.id === id)
  if (node && node.src === blob) node.src = remote
  URL.revokeObjectURL(blob)
}

function pasteWorldPoint(): Point {
  const fallback = viewportCenter()
  const el = viewportRef.value
  if (!el) return screenToWorld(fallback.x, fallback.y)
  const rect = el.getBoundingClientRect()
  const pt = lastPointer.value
  const hit = document.elementFromPoint(rect.left + pt.x, rect.top + pt.y)
  if (hit instanceof Element && hit.closest('.toolbar, .help')) {
    return screenToWorld(fallback.x, fallback.y)
  }
  return screenToWorld(pt.x || fallback.x, pt.y || fallback.y)
}

function pasteAtPointer(files: File[]) {
  void ingestFiles(files, pasteWorldPoint())
}

function isPanStart(event: PointerEvent) {
  return event.button === 1 || (event.button === 0 && (spaceDown.value || event.ctrlKey || event.metaKey))
}

function onNodePointerDown(node: SnapNode, event: PointerEvent, handle: ResizeHandle | null) {
  if (event.button !== 0 || spaceDown.value || event.ctrlKey || event.metaKey) return
  event.stopPropagation()
  event.preventDefault()
  viewportRef.value?.setPointerCapture(event.pointerId)
  const point = localPoint(event)
  lastPointer.value = point
  const world = screenToWorld(point.x, point.y)

  if (handle) {
    selectOnly([node.id])
    captureHistory()
    drag.value = { type: 'resize', handle, start: { x: node.x, y: node.y, w: node.w, h: node.h }, origin: world, nodeId: node.id, moved: false }
    return
  }

  if (event.shiftKey) {
    if (selected.has(node.id)) selected.delete(node.id)
    else selected.add(node.id)
  } else if (!selected.has(node.id)) {
    selectOnly([node.id])
  }
  bringToFront(node.id)

  const targets = nodes.value.filter((item) => selected.has(item.id))
  const bbox = boundingBox(targets)
  if (!bbox) return
  const origins = new Map<number, Point>()
  for (const item of targets) origins.set(item.id, { x: item.x, y: item.y })
  captureHistory()
  drag.value = { type: 'move', start: world, origins, bbox, moved: false }
}

function onPointerDown(event: PointerEvent) {
  if (!viewportRef.value) return
  const point = localPoint(event)
  lastPointer.value = point
  helpOpen.value = false

  if (isPanStart(event)) {
    event.preventDefault()
    viewportRef.value.setPointerCapture(event.pointerId)
    drag.value = { type: 'pan', lastX: point.x, lastY: point.y }
    return
  }
  if (event.button !== 0) return
  viewportRef.value.setPointerCapture(event.pointerId)
  if (!event.shiftKey) selected.clear()
  drag.value = { type: 'marquee', x0: point.x, y0: point.y, x1: point.x, y1: point.y }
}

function onPointerMove(event: PointerEvent) {
  const point = localPoint(event)
  lastPointer.value = point
  const current = drag.value
  if (!current) return

  if (current.type === 'pan') {
    panBy(point.x - current.lastX, point.y - current.lastY)
    current.lastX = point.x
    current.lastY = point.y
    return
  }

  if (current.type === 'marquee') {
    current.x1 = point.x
    current.y1 = point.y
    const left = Math.min(current.x0, current.x1)
    const top = Math.min(current.y0, current.y1)
    const rect: Rect = {
      x: screenToWorld(left, top).x,
      y: screenToWorld(left, top).y,
      w: Math.abs(current.x1 - current.x0) / camera.zoom,
      h: Math.abs(current.y1 - current.y0) / camera.zoom,
    }
    selected.clear()
    for (const node of nodes.value) {
      if (intersects(rect, node)) selected.add(node.id)
    }
    return
  }

  const world = screenToWorld(point.x, point.y)
  if (current.type === 'move') {
    const dx = world.x - current.start.x
    const dy = world.y - current.start.y
    const others = nodes.value.filter((node) => !selected.has(node.id))
    const proposed = { ...current.bbox, x: current.bbox.x + dx, y: current.bbox.y + dy }
    const snapped = snapMove(proposed, others, SNAP_PX / camera.zoom, currentGridSnap())
    const mx = dx + snapped.dx
    const my = dy + snapped.dy
    if (Math.abs(mx) > 0.01 || Math.abs(my) > 0.01) current.moved = true
    for (const node of nodes.value) {
      const origin = current.origins.get(node.id)
      if (!origin) continue
      node.x = origin.x + mx
      node.y = origin.y + my
    }
    guides.value = snapped.guides
    return
  }

  const node = nodes.value.find((item) => item.id === current.nodeId)
  if (!node) return
  const others = nodes.value.filter((item) => item.id !== node.id)
  const next = resizeRect(current.handle, current.start, world, current.origin, !event.shiftKey)
  const snapped = snapResize(next, current.handle, others, SNAP_PX / camera.zoom, currentGridSnap())
  if (snapped.rect.w !== current.start.w || snapped.rect.h !== current.start.h) current.moved = true
  node.x = snapped.rect.x
  node.y = snapped.rect.y
  node.w = snapped.rect.w
  node.h = snapped.rect.h
  guides.value = snapped.guides
}

function onPointerUp() {
  const current = drag.value
  drag.value = null
  guides.value = []
  if (!current) return
  if (current.type === 'pan') persist()
  if (current.type === 'move' || current.type === 'resize') {
    if (current.moved) persist(true)
    else discardLast()
  }
}

function onWheel(event: WheelEvent) {
  event.preventDefault()
  const point = localPoint(event)
  lastPointer.value = point
  if (event.ctrlKey || event.metaKey) {
    const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08
    zoomAt(factor, point.x, point.y)
    persist()
    return
  }
  panBy(-event.deltaX, -event.deltaY)
  persist()
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

function onKeyDown(event: KeyboardEvent) {
  if (isTypingTarget(event.target)) return
  if (event.code === 'Space') {
    spaceDown.value = true
    event.preventDefault()
    return
  }
  if (event.key === 'Control' || event.key === 'Meta') {
    panKey.value = true
  }
  const meta = event.ctrlKey || event.metaKey
  if (meta && event.key.toLowerCase() === 's') {
    event.preventDefault()
    persist(true)
    return
  }
  if (meta && event.key === '0') {
    event.preventDefault()
    resetZoom()
    return
  }
  if (meta && event.key === '1') {
    event.preventDefault()
    fitToContent()
    return
  }
  if (meta && event.key.toLowerCase() === 'a') {
    event.preventDefault()
    selectOnly(nodes.value.map((node) => node.id))
    return
  }
  if (meta && !event.shiftKey && event.key.toLowerCase() === 'c') {
    if (selected.size === 0) return
    event.preventDefault()
    void copySelectedImage()
    return
  }
  if (meta && event.key.toLowerCase() === 'd') {
    event.preventDefault()
    void duplicateSelected()
    return
  }
  if (meta && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey) redoEdit()
    else undoEdit()
    return
  }
  if (meta && event.key.toLowerCase() === 'y') {
    event.preventDefault()
    redoEdit()
    return
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    deleteSelected()
    return
  }
  if (event.key === 'Escape') {
    selected.clear()
    helpOpen.value = false
    return
  }
  if (!meta && event.key.toLowerCase() === 'g') {
    event.preventDefault()
    toggleGrid()
    return
  }
  if (event.key.startsWith('Arrow') && selected.size > 0) {
    event.preventDefault()
    const step = (event.shiftKey ? 10 : 1) / camera.zoom
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
    captureHistory()
    for (const node of nodes.value) {
      if (!selected.has(node.id)) continue
      node.x += dx
      node.y += dy
    }
    persist()
  }
}

function onKeyUp(event: KeyboardEvent) {
  if (event.code === 'Space') spaceDown.value = false
  if (event.key === 'Control' || event.key === 'Meta') panKey.value = false
}

function onPaste(event: ClipboardEvent) {
  if (isTypingTarget(event.target)) return
  const files = imageFilesFromClipboard(event)
  if (files.length === 0) return
  event.preventDefault()
  pasteAtPointer(files)
}

function onDragOver(event: DragEvent) {
  if (!event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  dropping.value = true
}

function onDragLeave(event: DragEvent) {
  if (event.relatedTarget instanceof Element && viewportRef.value?.contains(event.relatedTarget)) return
  dropping.value = false
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  dropping.value = false
  const files = imageFilesFromList(event.dataTransfer?.files)
  if (files.length === 0) return
  const point = localPoint(event)
  lastPointer.value = point
  void ingestFiles(files, screenToWorld(point.x, point.y))
}

onMounted(() => {
  void loadBoard()
  const el = viewportRef.value
  el?.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('paste', onPaste)
  el?.addEventListener('dragover', onDragOver)
  el?.addEventListener('dragleave', onDragLeave)
  el?.addEventListener('drop', onDrop)
})

onUnmounted(() => {
  const el = viewportRef.value
  el?.removeEventListener('wheel', onWheel)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('paste', onPaste)
  el?.removeEventListener('dragover', onDragOver)
  el?.removeEventListener('dragleave', onDragLeave)
  el?.removeEventListener('drop', onDrop)
  window.clearTimeout(saveTimer)
})
</script>

<style scoped lang="less">
.viewport {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #ffffff;
  touch-action: none;
  cursor: default;
}

.viewport.panning {
  cursor: grabbing;
}

.world {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  transform-origin: 0 0;
  will-change: transform;
  z-index: 1;
}

.marquee {
  position: absolute;
  z-index: 5;
  border: 1px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  pointer-events: none;
}

.hint {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  color: var(--color-text-secondary);
  text-align: center;

  p {
    margin: 0;
    font-size: 16px;
  }

  .sub {
    margin-top: 10px;
    font-size: 13px;
    color: var(--color-text-tertiary);
  }

  kbd {
    display: inline-block;
    padding: 1px 6px;
    border: 1px solid #e2e2e2;
    border-bottom-width: 2px;
    border-radius: 6px;
    background: #fafafa;
    font-size: 12px;
    color: #333;
  }
}

.help {
  position: absolute;
  top: 64px;
  right: 16px;
  z-index: 9;
  width: 240px;
  padding: 14px 16px 10px;
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.08);

  h3 {
    margin: 0 0 8px;
    font-size: 13px;
    font-weight: 600;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    padding: 6px 0;
    font-size: 12px;
    color: var(--color-text-secondary);
    border-bottom: 1px solid #f3f3f3;
  }

  li:last-child {
    border-bottom: 0;
  }

  kbd {
    padding: 0 5px;
    border: 1px solid #e5e5e5;
    border-radius: 5px;
    background: #f7f7f7;
    font-size: 11px;
    color: #333;
  }
}

.drop-mask {
  position: absolute;
  inset: 12px;
  z-index: 12;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px dashed color-mix(in srgb, var(--accent) 55%, #fff);
  border-radius: 16px;
  background: color-mix(in srgb, var(--accent) 8%, #fff);
  color: var(--accent);
  font-size: 18px;
  font-weight: 600;
  pointer-events: none;
}
</style>
