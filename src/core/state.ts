import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import {
  buildDemand,
  findAllocation,
  seedBandingState,
  shortageReason,
  toRollCapacities,
} from '../domain/banding'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type {
  BandingState,
  IssuedSegment,
  Item,
  Parameters,
  Requisition,
  Role,
  State,
} from './types'

export type BandingOutcome =
  | { ok: true; kind: 'issued'; requisition: Requisition }
  | { ok: true; kind: 'already'; requisition: Requisition }
  | { ok: true; kind: 'free'; partId: string; message: string }
  | { ok: false; reason: string; requisition?: Requisition }

function normalizeState(raw: State | undefined): State {
  if (!raw) {
    return { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator', banding: seedBandingState() }
  }
  const banding: BandingState = raw.banding && Array.isArray(raw.banding.rolls) && Array.isArray(raw.banding.requisitions)
    ? raw.banding
    : seedBandingState()
  return {
    items: Array.isArray(raw.items) && raw.items.length ? raw.items : structuredClone(seedRecords),
    runs: Array.isArray(raw.runs) ? raw.runs : [],
    handoffs: Array.isArray(raw.handoffs) ? raw.handoffs : [],
    role: ['operator', 'reviewer', 'reader'].includes(raw.role) ? raw.role : 'operator',
    banding,
  }
}

export function createWorkspace() {
  let current: State = normalizeState(readState())
  const observers = new Set<() => void>()
  /** 领料临界区串行链：两个工位同时提交时，核对与扣减仍按提交顺序逐件生效 */
  let bandingQueue: Promise<unknown> = Promise.resolve()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function submitBanding(station: string, partId: string): BandingOutcome {
    try {
      if (current.role === 'reader') return { ok: false, reason: '访客身份只能查看封边库存与领料记录。' }
      const item = current.items.find(row => row.id === partId)
      if (!item) return { ok: false, reason: '零件记录不存在，可能已被删除。' }
      const demand = buildDemand(item)
      if (!demand || demand.segments.length === 0) {
        return { ok: true, kind: 'free', partId, message: '该零件没有需要封边的外露边，无需领取封边条。' }
      }

      // 已发放的封边条始终归原件：重复提交直接回指原凭证，不重复扣卷
      const existing = current.banding.requisitions.find(req => req.partId === partId && req.status === 'issued')
      if (existing) {
        return { ok: true, kind: 'already', requisition: existing }
      }

      const attempt = current.banding.requisitions.filter(req => req.partId === partId).length + 1
      const at = new Date().toISOString()
      const rollChecks = current.banding.rolls.map(roll => ({ rollId: roll.id, code: roll.code, batch: roll.batch, remaining: roll.remaining }))
      const allocation = findAllocation(demand, toRollCapacities(current.banding.rolls))

      if (!allocation) {
        // 凑不齐整件：一段也不领，卷上实剩原样保留，失败留痕以便重试
        const requisition: Requisition = {
          id: crypto.randomUUID(),
          partId,
          partName: item.name,
          station: station.trim() || '未命名工位',
          at,
          status: 'failed',
          segments: [],
          reason: shortageReason(demand, current.banding.rolls),
          rollChecks,
          attempt,
        }
        const error = commit({ ...current, banding: { ...current.banding, requisitions: [requisition, ...current.banding.requisitions] } })
        if (error) return { ok: false, reason: error }
        return { ok: false, reason: requisition.reason ?? '无法整件配齐。', requisition }
      }

      const segments: IssuedSegment[] = allocation.assignments.map(assignment => {
        const edgeMeta = assignment.segment.edge
        return {
          edge: edgeMeta,
          edgeLabel: { top: '上边', right: '右边', bottom: '下边', left: '左边' }[edgeMeta],
          length: assignment.length,
          thickness: assignment.segment.thickness,
          rollId: assignment.rollId,
          rollCode: assignment.rollCode,
          batch: demand.batch,
        }
      })
      const rolls = current.banding.rolls.map(roll => {
        const used = allocation.consumption[roll.id] ?? 0
        return used ? { ...roll, remaining: Math.round((roll.remaining - used) * 100) / 100 } : roll
      })
      const requisition: Requisition = {
        id: crypto.randomUUID(),
        partId,
        partName: item.name,
        station: station.trim() || '未命名工位',
        at,
        status: 'issued',
        segments,
        rollChecks,
        attempt,
      }
      const error = commit({ ...current, banding: { rolls, requisitions: [requisition, ...current.banding.requisitions] } })
      if (error) return { ok: false, reason: error }
      return { ok: true, kind: 'issued', requisition }
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '领料核对未完成，请重试。' }
    }
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = {
        ...source,
        name: source.name.trim(),
        group: source.group.trim(),
        values: { ...source.values },
        banding: source.banding ? (JSON.parse(JSON.stringify(source.banding)) as Item['banding']) : undefined,
      }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    /** 工位领料入口：进入串行队列，模拟两工位同时提交时的实剩核对 */
    requestBanding(station: string, partId: string): Promise<BandingOutcome> {
      const task = bandingQueue
        .then(() => new Promise<void>(resolve => setTimeout(resolve, 150)))
        .then(() => submitBanding(station, partId))
      bandingQueue = task.catch(() => undefined)
      return task
    },
    resetBanding() {
      if (current.role === 'reader') return '访客身份不能重置封边库存。'
      return commit({ ...current, banding: seedBandingState() })
    },
  }
}

export const workspace = createWorkspace()
