<template>
  <div
    class="node"
    :class="{ selected }"
    :style="style"
    @pointerdown="onPointerDown"
  >
    <img :src="node.src" alt="" draggable="false" decoding="async" />
    <template v-if="selected && !movingGroup">
      <i class="handle nw" data-handle="nw" />
      <i class="handle ne" data-handle="ne" />
      <i class="handle sw" data-handle="sw" />
      <i class="handle se" data-handle="se" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { CanvasNode, ResizeHandle } from '../types'

const props = defineProps<{
  node: CanvasNode
  selected: boolean
  zoom: number
  movingGroup: boolean
}>()

const emit = defineEmits<{
  pointerdown: [event: PointerEvent, handle: ResizeHandle | null]
}>()

const style = computed(() => ({
  left: props.node.x + 'px',
  top: props.node.y + 'px',
  width: props.node.w + 'px',
  height: props.node.h + 'px',
  zIndex: props.node.z,
  '--zoom': String(props.zoom),
}))

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  const target = event.target as HTMLElement
  const handle = (target.dataset.handle as ResizeHandle | undefined) ?? null
  emit('pointerdown', event, handle)
}
</script>

<style scoped lang="less">
.node {
  position: absolute;
  user-select: none;
  cursor: default;
  touch-action: none;

  img {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
    box-shadow:
      0 1px 2px rgba(0, 0, 0, 0.06),
      0 10px 28px rgba(0, 0, 0, 0.08);
  }

  &.selected {
    outline: calc(1.5px / var(--zoom)) solid var(--accent);
    outline-offset: calc(1px / var(--zoom));
  }
}

.handle {
  position: absolute;
  width: calc(9px / var(--zoom));
  height: calc(9px / var(--zoom));
  background: #fff;
  border: calc(1.5px / var(--zoom)) solid var(--accent);
  border-radius: calc(1.5px / var(--zoom));
  box-sizing: border-box;
}

.nw {
  left: 0;
  top: 0;
  transform: translate(-50%, -50%);
  cursor: nwse-resize;
}

.ne {
  right: 0;
  top: 0;
  transform: translate(50%, -50%);
  cursor: nesw-resize;
}

.sw {
  left: 0;
  bottom: 0;
  transform: translate(-50%, 50%);
  cursor: nesw-resize;
}

.se {
  right: 0;
  bottom: 0;
  transform: translate(50%, 50%);
  cursor: nwse-resize;
}
</style>
