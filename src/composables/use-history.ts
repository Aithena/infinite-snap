import { computed, ref, type Ref } from 'vue'
import type { CanvasNode } from '../types'

const LIMIT = 80

export function useHistory(nodes: Ref<CanvasNode[]>) {
  const past = ref<string[]>([])
  const future = ref<string[]>([])

  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)

  function snapshot() {
    return JSON.stringify(nodes.value.filter((node) => node.id > 0))
  }

  function push() {
    const next = snapshot()
    if (past.value[past.value.length - 1] === next) return
    past.value.push(next)
    if (past.value.length > LIMIT) past.value.shift()
    future.value = []
  }

  function apply(raw: string) {
    nodes.value = JSON.parse(raw) as CanvasNode[]
  }

  function undo() {
    if (!canUndo.value) return false
    const current = snapshot()
    const prev = past.value.pop()
    if (prev == null) return false
    future.value.push(current)
    apply(prev)
    return true
  }

  function redo() {
    if (!canRedo.value) return false
    const current = snapshot()
    const next = future.value.pop()
    if (next == null) return false
    past.value.push(current)
    apply(next)
    return true
  }

  function discardLast() {
    past.value.pop()
  }

  function reset() {
    past.value = []
    future.value = []
  }

  return { canUndo, canRedo, push, undo, redo, discardLast, reset, snapshot }
}
