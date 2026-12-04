<script setup lang="ts">
import { computed } from 'vue'
import type { LayoutPlan, LayoutPlacement } from '../core/types'
import { BATCH_TONES } from '../domain/banding'

const props = defineProps<{ plan: LayoutPlan; compact?: boolean }>()

const board = computed(() => props.plan.board)
const viewBox = computed(() => `0 0 ${board.value.rawWidth} ${board.value.rawHeight}`)
const batchLegend = computed(() => {
  const ids = [...new Set(props.plan.placements.flatMap(placement => placement.edges.filter(edge => edge.banded).map(edge => edge.batch)))]
  return ids.map(id => ({ id, tone: BATCH_TONES[id] ?? '#9a7b52', label: id }))
})

function bandWidth(thickness: number) {
  return Math.max(2.4, Math.min(12, thickness * 5))
}

function bandRect(placement: LayoutPlacement, side: string, thickness: number) {
  const w = bandWidth(thickness)
  const { x, y, width, height } = placement
  switch (side) {
    case 'top': return { x, y, width, height: w }
    case 'bottom': return { x, y: y + height - w, width, height: w }
    case 'left': return { x, y, width: w, height }
    default: return { x: x + width - w, y, width: w, height }
  }
}

function labelSize(placement: LayoutPlacement) {
  const minSide = Math.min(placement.width, placement.height)
  return Math.max(8.5, Math.min(13, minSide * 0.17))
}

function center(placement: LayoutPlacement) {
  return { x: placement.x + placement.width / 2, y: placement.y + placement.height / 2 }
}
</script>

<template>
  <figure class="board-figure" :class="{ compact }" data-testid="board-layout">
    <div class="board-svg-wrap">
      <svg class="board-svg" :viewBox="viewBox" role="img"
        :aria-label="`余板排版图，板尺寸 ${board.rawWidth} 乘 ${board.rawHeight} 毫米，入版 ${plan.placements.length} 件`">
        <rect :x="0" :y="0" :width="board.rawWidth" :height="board.rawHeight" class="board-base" />
        <rect :x="board.trim" :y="board.trim" :width="board.usableWidth" :height="board.usableHeight"
          class="board-trim" />
        <g v-for="placement in plan.placements" :key="placement.itemId" :data-testid="'board-place-' + placement.itemId"
          class="board-place">
          <rect :x="placement.x" :y="placement.y" :width="placement.width" :height="placement.height"
            class="part-rect" />
          <rect v-for="edge in placement.edges.filter(item => item.banded)" :key="edge.edge"
            :x="bandRect(placement, edge.boardSide, edge.thickness).x"
            :y="bandRect(placement, edge.boardSide, edge.thickness).y"
            :width="bandRect(placement, edge.boardSide, edge.thickness).width"
            :height="bandRect(placement, edge.boardSide, edge.thickness).height"
            :fill="BATCH_TONES[edge.batch] ?? '#9a7b52'"
            class="edge-band">
            <title>{{ placement.name }} · 原{{ edge.label }}（封边 {{ edge.thickness }} mm，成品边长 {{ edge.finishedLength }} mm）→ 板面{{ { top: '上', right: '右', bottom: '下', left: '左' }[edge.boardSide] }}边 · 色批 {{ edge.batch }}</title>
          </rect>
          <text :x="center(placement).x" :y="center(placement).y - (placement.rotated ? 4 : 2)"
            :font-size="labelSize(placement)" class="part-label" text-anchor="middle">
            <tspan :x="center(placement).x" class="part-id">{{ placement.itemId }}</tspan>
            <tspan :x="center(placement).x" dy="1.25em" class="part-size">{{ placement.width }}×{{ placement.height }}</tspan>
          </text>
          <text v-if="placement.rotated" :x="placement.x + placement.width - 7" :y="placement.y + 13"
            :font-size="13" class="rotate-mark" text-anchor="middle">↻</text>
        </g>
      </svg>
    </div>
    <figcaption class="board-legend">
      <span class="legend-item"><i class="legend-swatch board" />余板净尺（虚线为每边修边 {{ board.trim }} mm）</span>
      <span v-for="batch in batchLegend" :key="batch.id" class="legend-item">
        <i class="legend-swatch" :style="{ background: batch.tone }" />{{ batch.label }} 封边（条宽示意放大）
      </span>
      <span class="legend-item muted">↻ 表示毛坯相对成品图纸旋转 90°，原边随件映射</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.board-figure { margin: 0; }
.board-svg-wrap { border: 1px solid var(--line); background: var(--bg); padding: 8px; }
.board-svg { display: block; width: 100%; height: auto; max-height: 560px; }
.board-figure.compact .board-svg { max-height: 380px; }
.board-base { fill: var(--panel-strong); }
.board-trim { fill: none; stroke: var(--muted); stroke-width: 1; stroke-dasharray: 6 5; }
.part-rect { fill: color-mix(in oklch, var(--accent-soft) 72%, var(--panel)); stroke: var(--accent); stroke-width: 1.4; }
.edge-band { stroke: rgba(0, 0, 0, 0.28); stroke-width: 0.4; }
.part-label { font-family: var(--code); fill: var(--fg); pointer-events: none; }
.part-id { font-weight: 600; }
.part-size { fill: var(--muted); font-size: 0.82em; }
.rotate-mark { fill: var(--accent); font-weight: 700; font-family: var(--heading); }
.board-legend { display: flex; flex-wrap: wrap; gap: 8px 18px; margin-top: 10px; font-size: 12.5px; color: var(--muted); }
.legend-item { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
.legend-swatch { width: 14px; height: 10px; display: inline-block; border: 1px solid rgba(0, 0, 0, 0.25); }
.legend-swatch.board { background: var(--panel-strong); border-style: dashed; }
</style>
