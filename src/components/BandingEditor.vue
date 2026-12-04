<script setup lang="ts">
import type { BandingSpec, EdgeId } from '../core/types'
import { BATCH_OPTIONS, EDGE_IDS, EDGE_META, edgeFinishedLength } from '../domain/banding'

const props = defineProps<{ spec: BandingSpec; width: number; height: number }>()

function lengthOf(edge: EdgeId) {
  return edgeFinishedLength(edge, props.width, props.height)
}
</script>

<template>
  <fieldset class="banding-editor" data-testid="banding-editor">
    <legend>封边设置 · 贴好封边才到图纸尺寸</legend>
    <label class="field band-batch-field">
      <span>外露边色批（同件所有外露边共用）</span>
      <input v-model="spec.batch" list="band-batch-options" placeholder="选择或输入色批编号" />
      <datalist id="band-batch-options">
        <option v-for="option in BATCH_OPTIONS" :key="option.id" :value="option.id">
          {{ option.name }} · 条厚 {{ option.thickness }} mm · 条宽 {{ option.width }} mm
        </option>
      </datalist>
    </label>
    <div class="edge-edit-grid">
      <label v-for="edge in EDGE_IDS" :key="edge" class="edge-edit-row" :class="{ off: !spec.edges[edge].banded }">
        <span class="edge-check"><input type="checkbox" v-model="spec.edges[edge].banded" />{{ EDGE_META[edge].label }}</span>
        <span class="edge-length">成品边长 {{ lengthOf(edge) }} mm</span>
        <span class="edge-thickness">封边厚
          <input type="number" min="0" max="5" step="0.1" v-model.number="spec.edges[edge].thickness"
            :disabled="!spec.edges[edge].banded" aria-label="封边厚度毫米" /> mm
        </span>
      </label>
    </div>
    <p class="banding-hint">勾选的边按成品边长各领一段连续封边条；毛坯沿对应方向扣除该边厚度，零件旋转后系统仍按原边识别。</p>
  </fieldset>
</template>

<style scoped>
.banding-editor { border: 1px solid var(--line); padding: 12px 14px 14px; margin: 0; background: var(--bg); }
.banding-editor legend { padding: 0 7px; font-weight: 600; font-size: 13.5px; color: var(--fg); }
.band-batch-field { margin-bottom: 10px; }
.edge-edit-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 10px; }
.edge-edit-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 8px; align-items: center;
  border: 1px solid var(--line); padding: 8px 10px; background: var(--panel); font-size: 13px; cursor: pointer; }
.edge-edit-row.off { opacity: .55; }
.edge-check { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; white-space: nowrap; }
.edge-length { color: var(--muted); font-family: var(--code); font-size: 11px; white-space: nowrap; text-align: right; }
.edge-thickness { grid-column: 1 / -1; display: inline-flex; align-items: center; gap: 5px; color: var(--muted);
  white-space: nowrap; font-size: 12px; }
.edge-thickness input { width: 72px; min-height: 30px; padding: 3px 6px; }
.banding-hint { margin: 10px 0 0; font-size: 12.5px; }
@media (max-width: 560px) { .edge-edit-grid { grid-template-columns: 1fr; } }
</style>
