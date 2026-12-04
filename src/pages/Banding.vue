<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useWorkspace, workspace } from '../store'
import {
  EDGE_META,
  buildDemand,
  optimizeBatch,
  issuedPartIds,
} from '../domain/banding'
import type { BandingOutcome } from '../core/state'
import { exportBandingLedger } from '../core/exports'
import { numberLabel, rowTime } from '../core/workspace'
import BoardLayout from '../components/BoardLayout.vue'
import MetricsStrip from '../components/MetricsStrip.vue'
import SectionHead from '../components/SectionHead.vue'
import type { Item, Metric, Requisition } from '../core/types'

const app = useWorkspace()
const isReader = computed(() => app.state.role === 'reader')

const runs = computed(() => app.state.runs)
const runId = ref(app.state.runs[0]?.id ?? '')
const run = computed(() => runs.value.find(row => row.id === runId.value) ?? runs.value[0])

const scopeMode = ref<'placed' | 'all'>('placed')
const placedIds = computed<Set<string> | null>(() => run.value?.layout ? new Set(run.value.layout.placements.map(placement => placement.itemId)) : null)
const layoutStatus = computed(() => {
  const map = new Map<string, { placed: boolean; order?: number; reason?: string }>()
  const plan = run.value?.layout
  if (plan) {
    for (const placement of plan.placements) map.set(placement.itemId, { placed: true, order: placement.order })
    for (const pending of plan.pending) map.set(pending.itemId, { placed: false, reason: pending.reason })
  }
  return map
})
const scopeItems = computed<Item[]>(() => {
  const ids = placedIds.value
  if (scopeMode.value === 'placed' && ids) return app.state.items.filter(item => ids.has(item.id))
  return app.state.items
})

const rows = computed(() => scopeItems.value.map(item => ({ item, demand: buildDemand(item) })))
const issuedIds = computed(() => issuedPartIds(app.state.banding.requisitions))
const optTick = ref(0)
const optimizedAt = ref('')
const plan = computed(() => {
  void optTick.value
  return optimizeBatch(scopeItems.value, app.state.banding.rolls, issuedIds.value)
})
function recalcPlan() {
  optTick.value += 1
  optimizedAt.value = new Date().toISOString()
}

const segmentCount = computed(() => rows.value.reduce((sum, row) => sum + (row.demand?.segments.length ?? 0), 0))
const segmentLength = computed(() => rows.value.reduce((sum, row) => sum + (row.demand?.totalLength ?? 0), 0))
const stockLength = computed(() => app.state.banding.rolls.reduce((sum, roll) => sum + roll.remaining, 0))
const metrics = computed<Metric[]>(() => [
  { label: '领料范围', value: `${scopeItems.value.length} 件`, detail: scopeMode.value === 'placed' && placedIds.value ? '当前排版入版零件' : '全部零件记录' },
  { label: '封边段数', value: `${segmentCount.value} 段`, detail: `按成品边长合计 ${numberLabel(segmentLength.value)} mm` },
  { label: '卷上实剩', value: `${(stockLength.value / 1000).toFixed(2)} m`, detail: `${app.state.banding.rolls.length} 卷 · 提交时逐卷核对` },
  { label: '最多可完工', value: `${plan.value.completable} / ${plan.value.total}`, detail: `已发归原件 ${plan.value.alreadyIssued.length} 件 · 整件原子配包` },
])

const latestReq = computed(() => {
  const map = new Map<string, Requisition>()
  for (const req of app.state.banding.requisitions) {
    if (!map.has(req.partId)) map.set(req.partId, req)
  }
  return map
})

type PartState = 'issued' | 'failed' | 'pending' | 'free'
function partState(itemId: string): PartState {
  if (issuedIds.value.has(itemId)) return 'issued'
  const req = latestReq.value.get(itemId)
  if (req?.status === 'failed') return 'failed'
  const row = rows.value.find(candidate => candidate.item.id === itemId)
  if (!row?.demand || row.demand.segments.length === 0) return 'free'
  return 'pending'
}
function itemName(itemId: string) {
  return app.state.items.find(item => item.id === itemId)?.name ?? itemId
}
function rollPct(remaining: number, length: number) {
  return length ? Math.max(0, Math.min(100, remaining / length * 100)) : 0
}

/* ---------- 两个工位并发提交 ---------- */
const stationA = ref('')
const stationB = ref('')
const stationOptions = computed(() => rows.value.filter(row => row.demand && row.demand.segments.length > 0).map(row => row.item.id))
function ensureStationDefaults() {
  if (!stationOptions.value.includes(stationA.value)) {
    stationA.value = stationOptions.value.find(id => id === 'WO-A03') ?? stationOptions.value[0] ?? ''
  }
  if (!stationOptions.value.includes(stationB.value)) {
    stationB.value = stationOptions.value.find(id => id === 'WO-A04') ?? stationOptions.value[1] ?? stationOptions.value[0] ?? ''
  }
}
watch(stationOptions, ensureStationDefaults, { immediate: true })

const concurrentBusy = ref(false)
const concurrentBatch = ref<{ station: string; partId: string; outcome: BandingOutcome }[]>([])
const liveLog = ref<{ at: string; station: string; text: string; tone: 'good' | 'warn' | 'neutral' }[]>([])

function outcomeLabel(outcome: BandingOutcome) {
  if (!outcome.ok) return '未配齐·一段未发'
  if (outcome.kind === 'issued') return '整件已发'
  if (outcome.kind === 'already') return '原件已领'
  return '无需封边'
}
function outcomeMessage(outcome: BandingOutcome) {
  if (!outcome.ok) return outcome.reason
  if (outcome.kind === 'issued') return `已按卷上实剩核对并发放 ${outcome.requisition.segments.length} 段连续料，台账归属本件。`
  if (outcome.kind === 'already') return '该件此前已发齐，已发封边条仍归原件，本次不重复扣卷。'
  return outcome.message
}
function logOutcome(station: string, partId: string, outcome: BandingOutcome) {
  const name = itemName(partId)
  const text = !outcome.ok
    ? `${name} 领料失败：${outcome.reason}`
    : outcome.kind === 'issued'
      ? `${name} 整件配齐，发放 ${outcome.requisition.segments.length} 段`
      : outcome.kind === 'already' ? `${name} 已领过，归属不变` : `${name} 无需封边`
  liveLog.value = [{ at: new Date().toISOString(), station, text, tone: outcome.ok ? 'good' as const : 'warn' as const }, ...liveLog.value].slice(0, 20)
}
async function runConcurrent() {
  if (concurrentBusy.value || isReader.value) return
  ensureStationDefaults()
  const jobs = [
    { station: '封边一工位', partId: stationA.value },
    { station: '封边二工位', partId: stationB.value },
  ].filter(job => job.partId)
  if (!jobs.length) return
  concurrentBusy.value = true
  concurrentBatch.value = []
  try {
    const outcomes = await Promise.all(jobs.map(job =>
      workspace.requestBanding(job.station, job.partId).then(outcome => ({ ...job, outcome })),
    ))
    concurrentBatch.value = outcomes
    for (const entry of outcomes) logOutcome(entry.station, entry.partId, entry.outcome)
  } finally {
    concurrentBusy.value = false
  }
}

/* ---------- 单件领料 / 失败重试 ---------- */
const rowBusyId = ref('')
async function submitPart(partId: string) {
  if (isReader.value || rowBusyId.value) return
  rowBusyId.value = partId
  try {
    const outcome = await workspace.requestBanding('封边一工位', partId)
    logOutcome('封边一工位', partId, outcome)
  } finally {
    rowBusyId.value = ''
  }
}

/* ---------- 最优方案批量发放 ---------- */
const applying = ref(false)
const applySummary = ref('')
async function applyPlan() {
  if (isReader.value || applying.value) return
  applying.value = true
  applySummary.value = ''
  const ids = plan.value.selected.map(planned => planned.demand.partId)
  let issued = 0
  let already = 0
  let failed = 0
  for (const partId of ids) {
    const outcome = await workspace.requestBanding('排料计划工位', partId)
    if (outcome.ok && outcome.kind === 'issued') issued += 1
    else if (outcome.ok && outcome.kind === 'already') already += 1
    else failed += 1
  }
  applying.value = false
  applySummary.value = `最优方案发放完成：新领 ${issued} 件${already ? `，${already} 件已发归原件` : ''}${failed ? `，${failed} 件核对失败（可在下方重试）` : ''}。`
}

/* ---------- 重置 / 导出 ---------- */
const resetArmed = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | undefined
function resetBanding() {
  if (!resetArmed.value) {
    resetArmed.value = true
    resetTimer = setTimeout(() => { resetArmed.value = false }, 4000)
    return
  }
  clearTimeout(resetTimer)
  resetArmed.value = false
  workspace.resetBanding()
  concurrentBatch.value = []
  liveLog.value = []
  applySummary.value = ''
}
function exportLedger() {
  exportBandingLedger(app.state)
}
</script>

<template>
  <main class="banding-page">
    <SectionHead title="封边领料" hint="按成品边长领连续封边条，同件外露边同色批；并发提交按卷上实剩整件核对，让这批能完工的零件尽量多。">
      <AppButton :disabled="isReader" @click="exportLedger">导出台账 JSON</AppButton>
    </SectionHead>

    <MetricsStrip :metrics="metrics" />

    <div class="banding-grid">
      <div class="banding-main">
        <section class="panel" data-testid="roll-panel">
          <div class="panel-head-row">
            <h2>封边卷 · 卷上实剩长度</h2>
            <AppButton class="small-button" :disabled="isReader" @click="resetBanding">
              {{ resetArmed ? '再点一次确认重置' : '重置演示库存与台账' }}
            </AppButton>
          </div>
          <div class="table-scroll">
            <table aria-label="封边卷库存">
              <thead><tr><th scope="col">卷号</th><th scope="col">色批</th><th scope="col">规格</th>
                <th scope="col">卷长</th><th scope="col">实剩</th><th scope="col">余量</th></tr></thead>
              <tbody>
                <tr v-for="roll in app.state.banding.rolls" :key="roll.id" :data-testid="'roll-row-' + roll.id">
                  <th scope="row"><span class="roll-code"><i :style="{ background: roll.tone }" />{{ roll.code }}</span><small>{{ roll.id }}</small></th>
                  <td>{{ roll.batchName }}<br /><code>{{ roll.batch }}</code></td>
                  <td>{{ roll.thickness }} × {{ roll.width }} mm</td>
                  <td class="num">{{ numberLabel(roll.length) }} mm</td>
                  <td class="num strong" :data-testid="'roll-remaining-' + roll.id">{{ numberLabel(roll.remaining) }} mm<br /><small>{{ (roll.remaining / 1000).toFixed(2) }} m</small></td>
                  <td class="roll-bar-cell"><span class="roll-bar"><span class="roll-bar-fill" :style="{ width: rollPct(roll.remaining, roll.length) + '%', background: roll.tone }" /></span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel" data-testid="demand-panel">
          <div class="panel-head-row">
            <h2>零件封边需求 · 整件领料</h2>
            <div class="scope-switch" role="group" aria-label="领料范围">
              <label><input type="radio" value="placed" v-model="scopeMode" :disabled="!run?.layout" />仅排版入版</label>
              <label><input type="radio" value="all" v-model="scopeMode" />全部记录</label>
            </div>
          </div>
          <p class="panel-tip">每件零件的外露边共用一个色批；每条边领取一段等于成品边长的连续料。领料为整件原子操作：任一段凑不齐，整件一段也不发。</p>
          <div class="demand-list">
            <article v-for="row in rows" :key="row.item.id" class="demand-card" :data-testid="'demand-row-' + row.item.id">
              <header class="demand-head">
                <div class="demand-title">
                  <h3>{{ row.item.name }} <small>{{ row.item.id }} · {{ row.item.group }}</small></h3>
                  <p v-if="row.demand" class="demand-meta">色批 <code>{{ row.demand.batch }}</code> ·
                    {{ row.demand.segments.length }} 段 · 共 {{ numberLabel(row.demand.totalLength) }} mm 成品边长</p>
                  <p v-else class="demand-meta">该记录尚未设置封边边别，可在零件清单编辑中添加。</p>
                </div>
                <div class="demand-badges">
                  <StatusPill v-if="layoutStatus.get(row.item.id)" :tone="layoutStatus.get(row.item.id)?.placed ? 'good' : 'warn'">
                    {{ layoutStatus.get(row.item.id)?.placed ? '排版第 ' + layoutStatus.get(row.item.id)?.order + ' 刀' : '排版待改板' }}
                  </StatusPill>
                  <StatusPill :tone="partState(row.item.id) === 'issued' ? 'good' : partState(row.item.id) === 'failed' ? 'warn' : 'neutral'">
                    {{ partState(row.item.id) === 'issued' ? '已发齐·归原件' : partState(row.item.id) === 'failed' ? '领料失败' : partState(row.item.id) === 'free' ? '无需封边' : '待领料' }}
                  </StatusPill>
                </div>
              </header>

              <div v-if="row.demand?.segments.length" class="segment-chips">
                <span v-for="segment in row.demand.segments" :key="segment.key" class="segment-chip"
                  :data-testid="'segment-' + row.item.id + '-' + segment.edge"
                  :title="`${EDGE_META[segment.edge].label}：封边厚度 ${segment.thickness} mm，按成品边长 ${segment.length} mm 领一段连续料，色批 ${segment.batch}`">
                  <i :style="{ background: app.state.banding.rolls.find(roll => roll.batch === segment.batch)?.tone ?? '#9a7b52' }" />
                  原{{ EDGE_META[segment.edge].label }} · {{ numberLabel(segment.length) }} mm
                </span>
              </div>

              <div v-if="partState(row.item.id) === 'failed' && latestReq.get(row.item.id)?.reason" class="failure-box"
                :data-testid="'failure-reason-' + row.item.id">
                <strong>第 {{ latestReq.get(row.item.id)?.attempt }} 次核对未通过：</strong>{{ latestReq.get(row.item.id)?.reason }}
              </div>

              <footer class="demand-actions">
                <AppButton v-if="partState(row.item.id) === 'pending'" primary
                  :data-testid="'issue-' + row.item.id" :disabled="isReader || rowBusyId === row.item.id"
                  @click="submitPart(row.item.id)">
                  {{ rowBusyId === row.item.id ? '按卷核对中…' : '整件领料（' + (row.demand?.segments.length ?? 0) + ' 段）' }}
                </AppButton>
                <AppButton v-else-if="partState(row.item.id) === 'failed'"
                  :data-testid="'retry-' + row.item.id" :disabled="isReader || rowBusyId === row.item.id"
                  @click="submitPart(row.item.id)">
                  {{ rowBusyId === row.item.id ? '重新核对中…' : '重试领料' }}
                </AppButton>
                <AppButton v-else-if="partState(row.item.id) === 'issued'" disabled>已发封边条归本件</AppButton>
                <span v-else class="muted small">没有外露封边边，不产生领料。</span>
                <small v-if="latestReq.get(row.item.id)?.status === 'issued'" class="issued-at">
                  最近发放 {{ rowTime(latestReq.get(row.item.id)!.at) }} · 凭证 {{ latestReq.get(row.item.id)!.id.slice(0, 8) }}
                </small>
              </footer>
            </article>
            <div v-if="!rows.length" class="empty">当前范围没有零件，请调整范围或先在零件清单录入。</div>
          </div>
        </section>

        <section class="panel" data-testid="ledger-panel">
          <h2>领料台账 · 已发封边条始终归属原件</h2>
          <p class="panel-tip">每次提交（含并发与重试）都留痕；失败请求不扣减任何卷长，成功请求的每一段都记录零件、原边、长度与卷号。</p>
          <div v-if="!app.state.banding.requisitions.length" class="empty">暂无领料记录。可在上方逐件领料，或在右侧模拟两个工位同时提交。</div>
          <ol v-else class="ledger-list">
            <li v-for="req in app.state.banding.requisitions" :key="req.id" class="ledger-item"
              :data-testid="'ledger-' + req.id" :data-status="req.status">
              <header class="ledger-head">
                <div><strong>{{ req.partName }}</strong> <code>{{ req.partId }}</code>
                  <span class="ledger-station">{{ req.station }} · 第 {{ req.attempt }} 次请求</span></div>
                <div class="ledger-head-right"><small>{{ rowTime(req.at) }}</small>
                  <StatusPill :tone="req.status === 'issued' ? 'good' : 'warn'">{{ req.status === 'issued' ? '已发放' : '已拦截' }}</StatusPill>
                </div>
              </header>
              <ul v-if="req.segments.length" class="ledger-segments">
                <li v-for="segment in req.segments" :key="segment.edge + segment.rollId"
                  :data-testid="'ledger-segment-' + req.partId + '-' + segment.edge">
                  原{{ segment.edgeLabel }} · {{ numberLabel(segment.length) }} mm 连续料 →
                  <code>{{ segment.rollCode }}</code>（{{ segment.batch }}）
                </li>
              </ul>
              <p v-else class="ledger-reason">{{ req.reason }}</p>
              <details v-if="req.rollChecks?.length" class="roll-checks">
                <summary>提交时各卷实剩核对快照</summary>
                <span v-for="check in req.rollChecks" :key="check.rollId" class="roll-check-chip">{{ check.code }}：{{ numberLabel(check.remaining) }} mm</span>
              </details>
            </li>
          </ol>
        </section>
      </div>

      <aside class="banding-side">
        <section class="panel concurrent-panel" data-testid="concurrent-panel">
          <h2>两个工位同时提交</h2>
          <p class="panel-tip">工位 A、B 在同一刻提交各自的整件领料；服务端串行进入核对临界区，一律以提交瞬间卷上实剩为准。</p>
          <div class="station-pick">
            <label class="field"><span>工位 A 领料零件</span>
              <select v-model="stationA" data-testid="station-a">
                <option v-for="id in stationOptions" :key="id" :value="id">{{ itemName(id) }}（{{ id }}）</option>
              </select>
            </label>
            <label class="field"><span>工位 B 领料零件</span>
              <select v-model="stationB" data-testid="station-b">
                <option v-for="id in stationOptions" :key="id" :value="id">{{ itemName(id) }}（{{ id }}）</option>
              </select>
            </label>
          </div>
          <AppButton primary class="concurrent-btn" data-testid="concurrent-submit"
            :disabled="concurrentBusy || isReader || !stationA || !stationB" @click="runConcurrent">
            {{ concurrentBusy ? '并发核对中…' : '两工位同时提交领料' }}
          </AppButton>
          <div v-if="concurrentBatch.length" class="concurrent-results" data-testid="concurrent-results">
            <article v-for="entry in concurrentBatch" :key="entry.station" class="outcome-card"
              :data-testid="'concurrent-outcome-' + entry.station" :data-ok="String(entry.outcome.ok)">
              <header><strong>{{ entry.station }}</strong>
                <StatusPill :tone="entry.outcome.ok ? 'good' : 'warn'">{{ outcomeLabel(entry.outcome) }}</StatusPill>
              </header>
              <p class="outcome-part">{{ itemName(entry.partId) }} <code>{{ entry.partId }}</code></p>
              <p class="outcome-msg">{{ outcomeMessage(entry.outcome) }}</p>
              <ul v-if="entry.outcome.ok && entry.outcome.kind === 'issued'" class="issue-segments">
                <li v-for="segment in entry.outcome.requisition.segments" :key="segment.edge + segment.rollId">
                  {{ segment.edgeLabel }} {{ numberLabel(segment.length) }} mm → {{ segment.rollCode }}
                </li>
              </ul>
            </article>
          </div>
          <ol v-if="liveLog.length" class="live-log" data-testid="banding-live-log">
            <li v-for="(log, index) in liveLog" :key="index">
              <time>{{ rowTime(log.at) }}</time><span :class="log.tone">{{ log.station }}：{{ log.text }}</span>
            </li>
          </ol>
        </section>

        <section class="panel optimize-panel" data-testid="optimize-panel">
          <div class="panel-head-row">
            <h2>让这批能完工的零件尽量多</h2>
            <AppButton class="small-button" data-testid="optimize-recalc" @click="recalcPlan">重新核算</AppButton>
          </div>
          <p class="optimize-count">最优方案最多可完工 <strong data-testid="optimize-count">{{ plan.completable }}</strong> / {{ plan.total }} 件
            <small>（按色批库存做整件原子配包，已发件计入）<span v-if="optimizedAt"> · 已按当前卷实剩重新核算 {{ rowTime(optimizedAt) }}</span></small></p>
          <ul v-if="plan.selected.length" class="plan-list" data-testid="plan-selected-list">
            <li v-for="planned in plan.selected" :key="planned.demand.partId"
              :data-testid="'plan-selected-' + planned.demand.partId">
              <div><strong>{{ planned.demand.name }}</strong> <code>{{ planned.demand.partId }}</code>
                <small>{{ planned.demand.batch }} · {{ planned.demand.segments.length }} 段</small></div>
              <p class="plan-rolls">{{ planned.allocation.assignments.map(assignment =>
                EDGE_META[assignment.segment.edge].label + ' ' + numberLabel(assignment.length) + 'mm→' + assignment.rollCode).join('；') }}</p>
            </li>
          </ul>
          <p v-else class="empty">当前卷上实剩凑不齐任何一件的外露边。</p>
          <ul v-if="plan.skipped.length" class="plan-skip" data-testid="plan-skipped-list">
            <li v-for="skip in plan.skipped" :key="skip.partId"><strong>{{ skip.name }}</strong>：{{ skip.reason }}</li>
          </ul>
          <p v-if="plan.alreadyIssued.length" class="muted small">已发归原件：{{ plan.alreadyIssued.map(id => itemName(id)).join('、') }}</p>
          <div class="actions action-row">
            <AppButton primary data-testid="apply-plan" :disabled="isReader || applying || !plan.selected.length" @click="applyPlan">
              {{ applying ? '按序发放中…' : `按最优方案发放 ${plan.selected.length} 件` }}
            </AppButton>
          </div>
          <p v-if="applySummary" class="plan-summary" role="status" data-testid="apply-summary">{{ applySummary }}</p>
        </section>

        <section class="panel compare-panel" data-testid="layout-compare">
          <h2>原排版留着对照</h2>
          <label class="field"><span>试排快照（不会被领料改写）</span>
            <select v-model="runId" data-testid="run-select">
              <option v-for="row in runs" :key="row.id" :value="row.id">{{ row.scenario }} · {{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</option>
            </select>
          </label>
          <div v-if="run?.layout" class="compare-layout"><BoardLayout :plan="run.layout" compact /></div>
          <p v-else class="empty">还没有试排快照。<RouterLink class="app-link" to="/workbench">前往余板试排</RouterLink></p>
        </section>

        <section class="panel rules-panel">
          <h2>核对规则</h2>
          <ul class="rule-list">
            <li>抽屉前板贴好封边才到图纸尺寸：毛坯按各边封边厚度倒算，转向也认得原来的边。</li>
            <li>封边条按成品边长领，每边用一段连续料。</li>
            <li>同件外露边用同一色批。</li>
            <li>两个工位同时提交时，按卷上实剩长度核对；凑不齐整件就一段也不领。</li>
            <li>领料失败后可重试；已发的封边条仍归原件。</li>
          </ul>
        </section>
      </aside>
    </div>
  </main>
</template>

<style scoped>
.banding-page .metrics { margin-bottom: 20px; }
.banding-grid { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(330px, .95fr); gap: 20px; align-items: start; }
.banding-main, .banding-side { display: grid; gap: 20px; min-width: 0; }
.panel-head-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.panel-head-row h2 { margin-bottom: 0; }
.panel-tip { font-size: 13px; margin: 0 0 14px; }
.small-button { min-height: 31px !important; padding-inline: 10px !important; font-size: 12px !important; }
.num { font-family: var(--code); font-variant-numeric: tabular-nums; white-space: nowrap; }
.num.strong { font-weight: 600; color: var(--accent); }
.roll-code { display: inline-flex; align-items: center; gap: 7px; font-family: var(--code); font-size: 13px; }
.roll-code i { width: 11px; height: 11px; border-radius: 50%; border: 1px solid rgba(0,0,0,.3); }
.roll-bar-cell { min-width: 120px; }
.roll-bar { display: block; height: 10px; background: color-mix(in oklch, var(--line), var(--panel) 55%); border: 1px solid var(--line); }
.roll-bar-fill { display: block; height: 100%; }
.scope-switch { display: inline-flex; gap: 14px; font-size: 13px; color: var(--fg); }
.scope-switch label { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.scope-switch input[type=radio] { width: auto; min-height: 0; accent-color: var(--accent); }
.demand-list { display: grid; gap: 12px; }
.demand-card { border: 1px solid var(--line); background: var(--bg); padding: 14px 16px; }
.demand-head { display: flex; justify-content: space-between; gap: 12px; align-items: start; flex-wrap: wrap; }
.demand-title h3 { margin-bottom: 3px; }
.demand-title h3 small { font-family: var(--code); font-size: 11.5px; color: var(--muted); font-weight: 400; }
.demand-meta { margin: 0; font-size: 12.5px; }
.demand-badges { display: flex; gap: 7px; flex-wrap: wrap; justify-content: flex-end; }
.segment-chips { display: flex; flex-wrap: wrap; gap: 7px; margin: 10px 0 0; }
.segment-chip { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line); background: var(--panel); padding: 4px 9px; font-size: 12px; font-family: var(--code); border-radius: 2px; }
.segment-chip i { width: 9px; height: 9px; border-radius: 50%; border: 1px solid rgba(0,0,0,.25); }
.failure-box { margin-top: 10px; border-left: 3px solid var(--warn); background: color-mix(in oklch, var(--warn) 9%, var(--panel)); padding: 9px 12px; font-size: 12.5px; color: var(--fg); }
.demand-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
.issued-at { color: var(--muted); }
.ledger-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.ledger-item { border: 1px solid var(--line); background: var(--bg); padding: 12px 15px; }
.ledger-item[data-status=failed] { border-left: 3px solid var(--warn); }
.ledger-item[data-status=issued] { border-left: 3px solid var(--good); }
.ledger-head { display: flex; justify-content: space-between; gap: 10px; align-items: start; flex-wrap: wrap; }
.ledger-head code, .outcome-part code, .plan-list code { font-family: var(--code); font-size: 11.5px; color: var(--muted); }
.ledger-station { margin-left: 10px; font-size: 12px; color: var(--muted); }
.ledger-head-right { display: flex; align-items: center; gap: 10px; }
.ledger-segments { list-style: none; margin: 9px 0 0; padding: 0; display: grid; gap: 4px; font-size: 12.5px; font-family: var(--code); }
.ledger-reason { margin: 8px 0 0; font-size: 12.5px; color: var(--warn); }
.roll-checks { margin-top: 8px; font-size: 12px; color: var(--muted); }
.roll-checks summary { cursor: pointer; }
.roll-check-chip { display: inline-block; margin: 6px 8px 0 0; border: 1px solid var(--line); padding: 2px 8px; background: var(--panel); font-family: var(--code); }
.station-pick { display: grid; gap: 10px; margin-bottom: 14px; }
.concurrent-btn { width: 100%; }
.concurrent-results { display: grid; gap: 10px; margin-top: 14px; }
.outcome-card { border: 1px solid var(--line); padding: 11px 13px; background: var(--bg); }
.outcome-card[data-ok=false] { border-color: var(--warn); background: color-mix(in oklch, var(--warn) 7%, var(--panel)); }
.outcome-card header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.outcome-part { margin: 6px 0 2px; font-size: 13px; }
.outcome-msg { margin: 0; font-size: 12.5px; }
.issue-segments { margin: 8px 0 0; padding-left: 18px; display: grid; gap: 3px; font-size: 12px; font-family: var(--code); }
.live-log { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 6px; max-height: 220px; overflow: auto; }
.live-log li { display: grid; grid-template-columns: 78px 1fr; gap: 8px; font-size: 12px; border-top: 1px solid var(--line); padding-top: 6px; }
.live-log time { font-family: var(--code); color: var(--muted); }
.live-log .good { color: var(--good); }
.live-log .warn { color: var(--warn); }
.optimize-count { font-size: 15px; }
.optimize-count strong { font: 600 34px var(--code); color: var(--accent); margin: 0 4px; }
.optimize-count small { display: block; color: var(--muted); font-size: 12px; }
.plan-list { list-style: none; margin: 0 0 10px; padding: 0; display: grid; gap: 8px; }
.plan-list li { border: 1px solid var(--line); background: var(--bg); padding: 9px 12px; }
.plan-list li small { display: block; color: var(--muted); font-size: 11.5px; }
.plan-rolls { margin: 4px 0 0; font-size: 12px; font-family: var(--code); color: var(--fg); overflow-wrap: anywhere; }
.plan-skip { margin: 0 0 10px; padding-left: 18px; display: grid; gap: 6px; font-size: 12.5px; color: var(--warn); }
.plan-summary { margin: 10px 0 0; font-size: 13px; color: var(--good); }
.compare-layout { margin: 12px 0; }
.rule-list { margin: 0; padding-left: 20px; display: grid; gap: 8px; font-size: 13px; color: var(--muted); }
@media (max-width: 1080px) { .banding-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
