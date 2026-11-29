<template>
  <div class="toolbar" @pointerdown.stop>
    <button type="button" title="缩小" :disabled="zoom <= minZoom" @click="$emit('zoom-out')">
      <ZoomOut />
    </button>
    <button type="button" class="zoom" title="重置为 100%" @click="$emit('reset')">
      {{ Math.round(zoom * 100) }}%
    </button>
    <button type="button" title="放大" :disabled="zoom >= maxZoom" @click="$emit('zoom-in')">
      <ZoomIn />
    </button>
    <span class="split" />
    <button type="button" title="适应画布" @click="$emit('fit')">
      <FullScreen />
    </button>
    <button
      type="button"
      :title="gridVisible ? '隐藏经纬线 G' : '显示经纬线 G'"
      :class="{ on: gridVisible }"
      @click="$emit('toggle-grid')"
    >
      <Grid />
    </button>
    <button type="button" title="撤销 Ctrl+Z" :disabled="!canUndo" @click="$emit('undo')">
      <RefreshLeft />
    </button>
    <button type="button" title="重做 Ctrl+Shift+Z" :disabled="!canRedo" @click="$emit('redo')">
      <RefreshRight />
    </button>
    <button type="button" class="danger" title="删除 Delete" :disabled="!canDelete" @click="$emit('delete')">
      <Delete />
    </button>
    <span class="split" />
    <button type="button" title="快捷键" :class="{ on: helpOpen }" @click="$emit('toggle-help')">
      <QuestionFilled />
    </button>
  </div>
</template>

<script setup lang="ts">
import { Delete, FullScreen, Grid, QuestionFilled, RefreshLeft, RefreshRight, ZoomIn, ZoomOut } from '@element-plus/icons-vue'

defineProps<{
  zoom: number
  minZoom: number
  maxZoom: number
  canDelete: boolean
  canUndo: boolean
  canRedo: boolean
  helpOpen: boolean
  gridVisible: boolean
}>()

defineEmits<{
  'zoom-in': []
  'zoom-out': []
  reset: []
  fit: []
  undo: []
  redo: []
  delete: []
  'toggle-help': []
  'toggle-grid': []
}>()
</script>

<style scoped lang="less">
.toolbar {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 8;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 12px;
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.08);
}

button {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 32px;
  height: 32px;
  padding: 0 8px;
  border-radius: 8px;
  color: var(--color-text);

  :deep(svg) {
    width: 16px;
    height: 16px;
  }
}

button:hover:not(:disabled) {
  background: rgba(0, 0, 0, 0.05);
}

button:disabled {
  opacity: 0.35;
}

button.on {
  background: rgba(76, 111, 255, 0.12);
  color: var(--accent);
}

.zoom {
  min-width: 52px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.danger:hover:not(:disabled) {
  background: rgba(209, 67, 67, 0.1);
  color: var(--color-danger);
}

.split {
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: rgba(0, 0, 0, 0.08);
}
</style>
