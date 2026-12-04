<script setup lang="ts">
import type { LayoutPlan } from '../core/types'
import { BATCH_TONES } from '../domain/banding'

defineProps<{ plan: LayoutPlan }>()

const sideText: Record<string, string> = { top: '上边', right: '右边', bottom: '下边', left: '左边' }
</script>

<template>
  <div class="layout-detail" data-testid="layout-detail">
    <div class="detail-summary">
      <span class="pill good">入版 {{ plan.placements.length }} 件</span>
      <span class="pill" :class="plan.pending.length ? 'warn' : 'good'">待改板 {{ plan.pending.length }} 件</span>
      <span class="pill neutral">封边 {{ plan.bandedSegmentCount }} 段 · {{ Math.round(plan.bandedLength) }} mm</span>
    </div>
    <div class="edge-cards">
      <article v-for="placement in plan.placements" :key="placement.itemId" class="edge-card"
        :data-testid="'edge-card-' + placement.itemId">
        <header>
          <div><h3>{{ placement.name }} <small>{{ placement.itemId }}</small></h3>
            <p>成品 {{ placement.finishedWidth }} × {{ placement.finishedHeight }} mm → 毛坯
              <strong>{{ placement.blankWidth }} × {{ placement.blankHeight }} mm</strong>
              （摆放 {{ placement.width }} × {{ placement.height }} mm，起点 {{ placement.x }}, {{ placement.y }}）</p>
          </div>
          <StatusPill :tone="placement.rotated ? 'warn' : 'neutral'">
            {{ placement.rotated ? '旋转 90°' : '保持朝向' }}{{ placement.grainLocked ? ' · 纹向锁定' : '' }}
          </StatusPill>
        </header>
        <table class="edge-map-table" aria-label="原边到板面边位映射">
          <thead><tr><th>原边（图纸）</th><th>封边厚度</th><th>成品边长领条</th><th>色批</th><th>转向后板面边位</th></tr></thead>
          <tbody>
            <tr v-for="edge in placement.edges" :key="edge.edge" :class="{ 'edge-off': !edge.banded }">
              <th scope="row">{{ edge.label }}</th>
              <td>{{ edge.banded ? edge.thickness + ' mm' : '不封边' }}</td>
              <td>{{ edge.banded ? edge.finishedLength + ' mm / 段连续料' : '—' }}</td>
              <td><span class="batch-tag"><i :style="{ background: BATCH_TONES[edge.batch] ?? '#9a7b52' }" />{{ edge.batch || '—' }}</span></td>
              <td>
                <span v-if="edge.banded" class="side-arrow" :data-testid="'edge-map-' + placement.itemId + '-' + edge.edge">
                  {{ edge.label }} → {{ sideText[edge.boardSide] }}
                </span>
                <span v-else>—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </article>
    </div>
    <section v-if="plan.pending.length" class="pending-box" data-testid="layout-pending">
      <h3>未入版零件（原排版与快照保留，可换大板复排）</h3>
      <ul><li v-for="row in plan.pending" :key="row.itemId"><strong>{{ row.name }}（{{ row.itemId }}）</strong>：{{ row.reason }}</li></ul>
    </section>
  </div>
</template>

<style scoped>
.layout-detail { display: grid; gap: 14px; min-width: 0; }
.detail-summary { display: flex; flex-wrap: wrap; gap: 8px; }
.edge-cards { display: grid; gap: 12px; max-height: 640px; overflow: auto; padding-right: 4px; }
.edge-card { border: 1px solid var(--line); background: var(--bg); padding: 13px 15px; }
.edge-card header { display: flex; justify-content: space-between; gap: 12px; align-items: start; flex-wrap: wrap; }
.edge-card h3 { margin-bottom: 2px; }
.edge-card h3 small { font-family: var(--code); color: var(--muted); font-weight: 400; font-size: 12px; }
.edge-card p { margin: 0; font-size: 12.5px; }
.edge-map-table { width: 100%; border-collapse: collapse; margin-top: 9px; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.edge-map-table th, .edge-map-table td { text-align: left; padding: 5px 8px; border-top: 1px solid var(--line); white-space: nowrap; }
.edge-map-table thead th { color: var(--muted); font-weight: 600; background: var(--panel-strong); }
.edge-map-table tr.edge-off { color: var(--muted); }
.batch-tag { display: inline-flex; align-items: center; gap: 6px; font-family: var(--code); font-size: 11.5px; }
.batch-tag i { width: 9px; height: 9px; border-radius: 50%; border: 1px solid rgba(0, 0, 0, 0.3); }
.side-arrow { font-weight: 600; color: var(--accent); }
.pending-box { border: 1px solid var(--warn); background: color-mix(in oklch, var(--warn) 8%, var(--panel)); padding: 13px 15px; }
.pending-box ul { margin: 6px 0 0; padding-left: 20px; display: grid; gap: 5px; font-size: 13px; color: var(--muted); }
</style>
