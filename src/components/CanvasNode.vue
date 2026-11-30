<template>
  <div
    class="node"
    :class="{ selected, waiting: !ready }"
    :style="style"
    @pointerdown="onPointerDown"
  >
    <div class="frame">
      <div v-if="!ready" class="skeleton" />
      <img
        v-if="shownSrc"
        :src="shownSrc"
        class="photo"
        :class="{ visible: ready }"
        alt=""
        draggable="false"
      />
    </div>
    <template v-if="selected && !movingGroup">
      <i class="handle nw" data-handle="nw" />
      <i class="handle ne" data-handle="ne" />
      <i class="handle sw" data-handle="sw" />
      <i class="handle se" data-handle="se" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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

const shownSrc = ref('')
const ready = ref(false)
let loadGen = 0

const style = computed(() => ({
  left: props.node.x + 'px',
  top: props.node.y + 'px',
  width: props.node.w + 'px',
  height: props.node.h + 'px',
  zIndex: props.node.z,
  '--zoom': String(props.zoom),
}))

async function reveal(src: string) {
  const mine = ++loadGen
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  try {
    if (img.decode) await img.decode()
    else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject()
      })
    }
  } catch {
    // still swap in so the node is not stuck on skeleton
  }
  if (mine !== loadGen) return
  shownSrc.value = src
  ready.value = true
}

watch(
  () => props.node.src,
  (src) => {
    if (!src) return
    void reveal(src)
  },
  { immediate: true },
)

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

  &.selected::after {
    content: '';
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    border: calc(1.5px / var(--zoom)) solid var(--accent);
    pointer-events: none;
  }
}

.frame {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #f2f2f2;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.06),
    0 10px 28px rgba(0, 0, 0, 0.08);
}

.skeleton {
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, #efefef 8%, #f7f7f7 18%, #efefef 33%);
  background-size: 200% 100%;
  animation: shimmer 1.1s linear infinite;
}

.photo {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.photo.visible {
  opacity: 1;
}

@keyframes shimmer {
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton {
    animation: none;
  }

  .photo {
    transition: none;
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
  z-index: 1;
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
