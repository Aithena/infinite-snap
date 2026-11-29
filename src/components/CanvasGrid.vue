<template>
  <svg ref="rootRef" class="grid" aria-hidden="true">
    <line
      v-for="x in vertical"
      :key="'v-' + x"
      :x1="screenX(x)"
      y1="0"
      :x2="screenX(x)"
      :y2="size.h"
    />
    <line
      v-for="y in horizontal"
      :key="'h-' + y"
      x1="0"
      :y1="screenY(y)"
      :x2="size.w"
      :y2="screenY(y)"
    />
  </svg>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import type { Camera, Point } from '../types'

const props = defineProps<{
  camera: Camera
  worldToScreen: (wx: number, wy: number) => Point
}>()

const rootRef = ref<SVGSVGElement | null>(null)
const size = reactive({ w: 0, h: 0 })
let observer: ResizeObserver | null = null

const BASE = 40
const MIN_SCREEN = 24
const MAX_LINES = 200

function stepForZoom(zoom: number) {
  let step = BASE
  while (step * zoom < MIN_SCREEN) step *= 2
  while (step * zoom > MIN_SCREEN * 2.4 && step > 10) step /= 2
  return step
}

function screenX(worldX: number) {
  return Math.round(props.worldToScreen(worldX, 0).x)
}

function screenY(worldY: number) {
  return Math.round(props.worldToScreen(0, worldY).y)
}

function ticks(from: number, to: number, step: number) {
  const first = Math.floor(from / step) * step
  const out: number[] = []
  for (let value = first; value <= to + 0.01 && out.length < MAX_LINES; value += step) {
    out.push(value)
  }
  return out
}

const vertical = computed(() => {
  const { x, zoom } = props.camera
  if (size.w <= 0) return []
  const step = stepForZoom(zoom)
  const a = (0 - x) / zoom
  const b = (size.w - x) / zoom
  return ticks(Math.min(a, b), Math.max(a, b), step)
})

const horizontal = computed(() => {
  const { y, zoom } = props.camera
  if (size.h <= 0) return []
  const step = stepForZoom(zoom)
  const a = (0 - y) / zoom
  const b = (size.h - y) / zoom
  return ticks(Math.min(a, b), Math.max(a, b), step)
})

onMounted(() => {
  const el = rootRef.value
  if (!el) return
  const update = () => {
    size.w = el.clientWidth
    size.h = el.clientHeight
  }
  update()
  observer = new ResizeObserver(update)
  observer.observe(el)
})

onUnmounted(() => {
  observer?.disconnect()
})
</script>

<style scoped lang="less">
.grid {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: hidden;

  line {
    stroke: #e8e8e8;
    stroke-width: 0.5px;
  }
}
</style>
