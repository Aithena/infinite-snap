<template>
  <div class="toolbar" @pointerdown.stop>
    <template v-if="saveState !== 'idle'">
      <button
        type="button"
        class="save"
        :class="saveState"
        :title="saveTitle"
        :disabled="saveState !== 'error'"
        @click="saveState === 'error' && $emit('retry-save')"
      >
        <Loading v-if="saveState === 'pending' || saveState === 'saving'" />
        <CircleCheck v-else-if="saveState === 'saved'" />
        <WarningFilled v-else-if="saveState === 'error'" />
        <span>{{ saveLabel }}</span>
      </button>
      <span class="split" />
    </template>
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
import { CircleCheck, Delete, FullScreen, Grid, Loading, QuestionFilled, RefreshLeft, RefreshRight, WarningFilled, ZoomIn, ZoomOut } from '@element-plus/icons-vue'
import { computed } from 'vue'
import type { SaveState } from '../types'

const props = defineProps<{
  zoom: number
  minZoom: number
  maxZoom: number
  canDelete: boolean
  canUndo: boolean
  canRedo: boolean
  helpOpen: boolean
  gridVisible: boolean
  saveState: SaveState
  savedAt: number | null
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
  'retry-save': []
}>()

const saveLabel = computed(() => {
  if (props.saveState === 'pending' || props.saveState === 'saving') return '保存中'
  if (props.saveState === 'saved') return '已保存'
  if (props.saveState === 'error') return '保存失败'
  return '已保存'
})

const saveTitle = computed(() => {
  if (props.saveState === 'error') return '点击重试保存'
  if (props.saveState === 'pending') return '正在等待写入'
  if (props.saveState === 'saving') return '正在写入云端'
  if (props.savedAt) {
    return `上次保存 ${new Date(props.savedAt).toLocaleTimeString('zh-CN', { hour12: false })}`
  }
  return '画布会自动保存'
})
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

button.save {
  gap: 5px;
  min-width: 88px;
  padding: 0 10px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  color: var(--color-text-secondary);
  cursor: default;

  &.pending,
  &.saving {
    color: var(--color-text);

    :deep(svg) {
      animation: spin 0.9s linear infinite;
    }
  }

  &.saved {
    color: var(--color-saved);
  }

  &.error {
    color: var(--color-danger);
    cursor: pointer;
  }
}

button.save:disabled {
  opacity: 1;
}

.zoom {
  min-width: 52px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .save.pending :deep(svg),
  .save.saving :deep(svg) {
    animation: none;
  }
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
