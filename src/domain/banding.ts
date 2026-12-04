import type {
  BandRoll,
  BandingSpec,
  BoardSide,
  EdgeId,
  Item,
  PartDemand,
  SegmentDemand,
} from '../core/types'

/** 零件成品坐标系的四条原边，顺序即稳定的展示/排序顺序 */
export const EDGE_IDS: EdgeId[] = ['top', 'right', 'bottom', 'left']

export const EDGE_META: Record<EdgeId, { label: string; sideLabel: string }> = {
  top: { label: '上边', sideLabel: '板面上边' },
  right: { label: '右边', sideLabel: '板面右边' },
  bottom: { label: '下边', sideLabel: '板面下边' },
  left: { label: '左边', sideLabel: '板面左边' },
}

/** 色批展示色（与封边卷一致），用于排版图边条 */
export const BATCH_TONES: Record<string, string> = {
  'WN-2026-07': '#8a5a34',
  'OK-2026-05': '#c08a4e',
}

export const BATCH_OPTIONS = [
  { id: 'WN-2026-07', name: '胡桃木色批 07', thickness: 1, width: 18, tone: '#8a5a34' },
  { id: 'OK-2026-05', name: '橡木色批 05', thickness: 0.8, width: 8, tone: '#c08a4e' },
]

export function roundMm(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function finishedSize(item: Item): { width: number; height: number } {
  return { width: Math.max(0, Number(item.values.width) || 0), height: Math.max(0, Number(item.values.height) || 0) }
}

/** 某条原边对应的成品边长：上/下边沿成品长边，左/右边沿成品短边 */
export function edgeFinishedLength(edge: EdgeId, width: number, height: number): number {
  return edge === 'top' || edge === 'bottom' ? width : height
}

export type BlankSize = {
  width: number
  height: number
  /** 每条原边封边厚度的实际扣减（未封边为 0） */
  deductions: Record<EdgeId, number>
}

/**
 * 贴好封边才到图纸（成品）尺寸：
 * 毛坯 = 成品尺寸 − 各对应边封边厚度。
 * 左/右边厚度沿宽度方向扣减，上/下边厚度沿高度方向扣减。
 */
export function blankSize(item: Item): BlankSize {
  const { width, height } = finishedSize(item)
  const edges = item.banding?.edges
  const deduction = (edge: EdgeId): number => {
    const spec = edges?.[edge]
    return spec?.banded ? Math.min(20, Math.max(0, Number(spec.thickness) || 0)) : 0
  }
  const deductions: Record<EdgeId, number> = {
    top: deduction('top'),
    right: deduction('right'),
    bottom: deduction('bottom'),
    left: deduction('left'),
  }
  return {
    width: roundMm(width - deductions.left - deductions.right),
    height: roundMm(height - deductions.top - deductions.bottom),
    deductions,
  }
}

export function defaultBanding(batch = BATCH_OPTIONS[0].id): BandingSpec {
  const edge = (thickness: number) => ({ banded: true, thickness })
  return {
    batch,
    edges: { top: edge(1), right: edge(1), bottom: edge(1), left: edge(1) },
  }
}

/** 零件的封边领料需求：只含外露边，每边一段，长度按成品边长 */
export function buildDemand(item: Item): PartDemand | undefined {
  const spec = item.banding
  if (!spec) return undefined
  const { width, height } = finishedSize(item)
  const segments: SegmentDemand[] = EDGE_IDS
    .filter(edge => spec.edges[edge]?.banded)
    .map(edge => ({
      key: `${item.id}::${edge}`,
      partId: item.id,
      edge,
      length: roundMm(edgeFinishedLength(edge, width, height)),
      thickness: Math.max(0, Number(spec.edges[edge].thickness) || 0),
      batch: spec.batch,
    }))
  segments.sort((a, b) => b.length - a.length || EDGE_IDS.indexOf(a.edge) - EDGE_IDS.indexOf(b.edge))
  return {
    partId: item.id,
    name: item.name,
    batch: spec.batch,
    segments,
    totalLength: roundMm(segments.reduce((sum, segment) => sum + segment.length, 0)),
  }
}

export function seedBandingRolls(): BandRoll[] {
  return [
    { id: 'roll-w01', code: 'FB-W01', batch: 'WN-2026-07', batchName: '胡桃木色批 07', tone: BATCH_TONES['WN-2026-07'], thickness: 1, width: 18, length: 20000, remaining: 365 },
    { id: 'roll-w02', code: 'FB-W02', batch: 'WN-2026-07', batchName: '胡桃木色批 07', tone: BATCH_TONES['WN-2026-07'], thickness: 1, width: 18, length: 15000, remaining: 300 },
    { id: 'roll-o01', code: 'FB-O01', batch: 'OK-2026-05', batchName: '橡木色批 05', tone: BATCH_TONES['OK-2026-05'], thickness: 0.8, width: 8, length: 10000, remaining: 1500 },
    { id: 'roll-o02', code: 'FB-O02', batch: 'OK-2026-05', batchName: '橡木色批 05', tone: BATCH_TONES['OK-2026-05'], thickness: 0.8, width: 8, length: 10000, remaining: 900 },
  ]
}

export function seedBandingState(): { rolls: BandRoll[]; requisitions: never[] } {
  return { rolls: seedBandingRolls(), requisitions: [] }
}

export type RollCapacity = { rollId: string; code: string; batch: string; remaining: number; tone: string }
export type SegmentAssignment = { segment: SegmentDemand; rollId: string; rollCode: string; length: number }
export type PartAllocation = { assignments: SegmentAssignment[]; consumption: Record<string, number> }

export function toRollCapacities(rolls: BandRoll[]): RollCapacity[] {
  return rolls.map(roll => ({ rollId: roll.id, code: roll.code, batch: roll.batch, remaining: roll.remaining, tone: roll.tone }))
}

type Capacity = { roll: RollCapacity; used: number }

function toCapacities(rolls: RollCapacity[]): Capacity[] {
  return rolls.map(roll => ({ roll: { ...roll }, used: 0 }))
}

/**
 * 为整件零件寻找一次性配齐的发料方案：
 * - 只能使用同色批的卷；
 * - 每条边的整段连续料只落在一卷上（不可跨卷拼接）；
 * - 同一卷可承接多段，但累计长度不得超过卷上实剩。
 * 找不到可行方案时返回 undefined —— 调用方必须一段也不发。
 */
export function findAllocation(demand: PartDemand, rolls: RollCapacity[]): PartAllocation | undefined {
  if (!demand.segments.length) return { assignments: [], consumption: {} }
  const capacities = toCapacities(rolls)
    .filter(capacity => capacity.roll.batch === demand.batch && capacity.roll.remaining > 0)
  if (!capacities.length) return undefined
  const assignments: SegmentAssignment[] = []
  const consumption: Record<string, number> = {}

  const dfs = (index: number): boolean => {
    if (index === demand.segments.length) return true
    const segment = demand.segments[index]
    for (const capacity of capacities) {
      const available = capacity.roll.remaining - capacity.used
      if (segment.length > available + 1e-9) continue
      capacity.used = roundMm(capacity.used + segment.length)
      consumption[capacity.roll.rollId] = roundMm((consumption[capacity.roll.rollId] ?? 0) + segment.length)
      assignments.push({ segment, rollId: capacity.roll.rollId, rollCode: capacity.roll.code, length: segment.length })
      if (dfs(index + 1)) return true
      assignments.pop()
      consumption[capacity.roll.rollId] = roundMm((consumption[capacity.roll.rollId] ?? 0) - segment.length)
      capacity.used = roundMm(capacity.used - segment.length)
    }
    return false
  }

  return dfs(0) ? { assignments: [...assignments], consumption } : undefined
}

/** 失败原因：按卷实剩核对，说明整件缺口 */
export function shortageReason(demand: PartDemand, rolls: BandRoll[]): string {
  const same = rolls.filter(roll => roll.batch === demand.batch)
  if (!same.length) return `色批 ${demand.batch} 没有对应的封边卷，无法配齐本件外露边。`
  const totalRemaining = roundMm(same.reduce((sum, roll) => sum + roll.remaining, 0))
  const rollText = same.map(roll => `${roll.code} 实剩 ${roll.remaining} mm`).join('、')
  const longest = Math.max(...demand.segments.map(segment => segment.length))
  const noRollForLong = same.every(roll => roll.remaining < longest - 1e-9)
  if (noRollForLong) {
    return `最长一段 ${longest} mm 超过同色批各卷实剩（${rollText}），每边须整段连续料，凑不齐整件，一段也不领。`
  }
  return `本件需 ${demand.segments.length} 段共 ${demand.totalLength} mm（按成品边长），同色批卷实剩合计 ${totalRemaining} mm（${rollText}）；按卷核对后无法整件配齐，一段也不领，原排版保留对照。`
}

/** 顺时针旋转 90° 时，原边到板面矩形边位的映射（屏幕坐标 y 向下） */
export function mapEdgeSide(edge: EdgeId, rotated: boolean): BoardSide {
  if (!rotated) return edge
  const clockwise: Record<EdgeId, BoardSide> = { top: 'right', right: 'bottom', bottom: 'left', left: 'top' }
  return clockwise[edge]
}

export type PlannedPart = {
  demand: PartDemand
  allocation: PartAllocation
}

export type OptimizeResult = {
  total: number
  /** 已签发归原件的零件数 */
  alreadyIssued: string[]
  /** 无外露封边要求、天然可完工的零件 */
  freeParts: string[]
  /** 最优方案中本次可配齐的零件（按发放顺序） */
  selected: PlannedPart[]
  skipped: { partId: string; name: string; batch: string; reason: string }[]
  /** 最优方案执行后各卷剩余 */
  remainingAfter: Record<string, number>
  /** 这批在封边约束下最多可完工的零件数 */
  completable: number
}

/**
 * 最大化可完工零件数：色批之间库存互不通用，按色批分解后做带分支限界的
 * 子集搜索（每个候选件用整件原子配包校验）。演示批次规模下为精确最优；
 * 节点超限时退化为按需求从大到小的贪心配包。
 */
export function optimizeBatch(items: Item[], rolls: BandRoll[], issuedPartIds: ReadonlySet<string>): OptimizeResult {
  const demands = items.map(buildDemand).filter((demand): demand is PartDemand => Boolean(demand))
  const freeParts = items.filter(item => {
    const demand = buildDemand(item)
    return demand && demand.segments.length === 0
  }).map(item => item.id)
  const alreadyIssued = demands.filter(demand => issuedPartIds.has(demand.partId)).map(demand => demand.partId)

  const active = demands.filter(demand => demand.segments.length > 0 && !issuedPartIds.has(demand.partId))
  const batchIds = [...new Set(active.map(demand => demand.batch))]

  const selected: PlannedPart[] = []
  const skipped: OptimizeResult['skipped'] = []
  const remainingAfter: Record<string, number> = {}
  for (const roll of rolls) remainingAfter[roll.id] = roll.remaining

  let nodeBudget = 200000
  let greedyFallback = false

  for (const batch of batchIds) {
    const batchRolls = rolls.filter(roll => roll.batch === batch)
    const candidates = active
      .filter(demand => demand.batch === batch)
      .sort((a, b) => b.totalLength - a.totalLength || a.partId.localeCompare(b.partId))

    type State = { capacities: RollCapacity[]; chosen: PlannedPart[] }
    const initial: State = {
      capacities: batchRolls.map(roll => ({ rollId: roll.id, code: roll.code, batch: roll.batch, remaining: roll.remaining, tone: roll.tone })),
      chosen: [],
    }
    let best: PlannedPart[] = []
    let bestCapacities: RollCapacity[] = initial.capacities
    const visited = new Set<string>()

    const keyOf = (index: number, capacities: RollCapacity[]) =>
      index + '|' + capacities.map(capacity => capacity.remaining.toFixed(2)).join(',')

    const search = (index: number, state: State) => {
      if (nodeBudget-- <= 0) { greedyFallback = true; return }
      const key = keyOf(index, state.capacities)
      if (visited.has(key)) return
      visited.add(key)
      if (state.chosen.length > best.length) {
        best = state.chosen.map(planned => ({ demand: planned.demand, allocation: planned.allocation }))
        bestCapacities = state.capacities.map(capacity => ({ ...capacity }))
      }
      if (index === candidates.length) return
      if (state.chosen.length + (candidates.length - index) <= best.length) return
      const demand = candidates[index]

      // 分支一：整件配齐则纳入
      const allocation = findAllocation(demand, state.capacities)
      if (allocation) {
        const nextCapacities = state.capacities.map(capacity => ({ ...capacity }))
        for (const [rollId, used] of Object.entries(allocation.consumption)) {
          const capacity = nextCapacities.find(item => item.rollId === rollId)
          if (capacity) capacity.remaining = roundMm(capacity.remaining - used)
        }
        search(index + 1, { capacities: nextCapacities, chosen: [...state.chosen, { demand, allocation }] })
      }
      // 分支二：跳过
      search(index + 1, state)
    }

    if (!greedyFallback || nodeBudget > 0) search(0, initial)

    let chosenPlans: PlannedPart[]
    let finalCapacities: RollCapacity[]
    if (greedyFallback && best.length === 0) {
      // 预算耗尽时的确定性贪心兜底
      const capacities = initial.capacities.map(capacity => ({ ...capacity }))
      chosenPlans = []
      for (const demand of candidates) {
        const allocation = findAllocation(demand, capacities)
        if (allocation) {
          chosenPlans.push({ demand, allocation })
          for (const [rollId, used] of Object.entries(allocation.consumption)) {
            const capacity = capacities.find(item => item.rollId === rollId)
            if (capacity) capacity.remaining = roundMm(capacity.remaining - used)
          }
        }
      }
      finalCapacities = capacities
    } else {
      chosenPlans = best
      finalCapacities = bestCapacities
    }

    selected.push(...chosenPlans)
    for (const capacity of finalCapacities) remainingAfter[capacity.rollId] = capacity.remaining

    const chosenIds = new Set(chosenPlans.map(plan => plan.demand.partId))
    for (const demand of candidates) {
      if (!chosenIds.has(demand.partId)) {
        const probeRolls: BandRoll[] = batchRolls.map(roll => ({ ...roll, remaining: remainingAfter[roll.id] ?? roll.remaining }))
        skipped.push({
          partId: demand.partId,
          name: demand.name,
          batch,
          reason: chosenIds.size === 0
            ? shortageReason(demand, batchRolls)
            : '最优组合优先保证可完工件数，本件所需连续料在同色批卷上凑不齐整件。',
        })
      }
    }
  }

  const completable = alreadyIssued.length + freeParts.length + selected.length
  return { total: items.length, alreadyIssued, freeParts, selected, skipped, remainingAfter, completable }
}

export function issuedPartIds(requisitions: { status: string; partId: string }[]): Set<string> {
  return new Set(requisitions.filter(req => req.status === 'issued').map(req => req.partId))
}
