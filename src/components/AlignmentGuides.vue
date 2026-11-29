<template>
  <div class="guides" aria-hidden="true">
    <div
      v-for="(guide, index) in vertical"
      :key="'v-' + index + '-' + guide.pos"
      class="guide v"
      :style="{ left: worldToScreen(guide.pos, 0).x + 'px' }"
    />
    <div
      v-for="(guide, index) in horizontal"
      :key="'h-' + index + '-' + guide.pos"
      class="guide h"
      :style="{ top: worldToScreen(0, guide.pos).y + 'px' }"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Guide, Point } from '../types'

const props = defineProps<{
  guides: Guide[]
  worldToScreen: (wx: number, wy: number) => Point
}>()

const vertical = computed(() => props.guides.filter((guide) => guide.axis === 'v'))
const horizontal = computed(() => props.guides.filter((guide) => guide.axis === 'h'))
</script>

<style scoped lang="less">
.guides {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 4;
}

.guide {
  position: absolute;
  background: var(--guide);
  box-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.7);
}

.guide.v {
  top: 0;
  bottom: 0;
  width: 1px;
  transform: translateX(-0.5px);
}

.guide.h {
  left: 0;
  right: 0;
  height: 1px;
  transform: translateY(-0.5px);
}
</style>
