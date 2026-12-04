export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string; banding?: BandingSpec }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'

/** 零件成品坐标系中的四条原边（贴封边前的图纸边） */
export type EdgeId = 'top' | 'right' | 'bottom' | 'left'
/** 转向后原边落在板面摆放矩形上的边位 */
export type BoardSide = 'top' | 'right' | 'bottom' | 'left'

export type EdgeBand = {
  /** 该边是否为外露边、需要封边 */
  banded: boolean
  /** 封边条厚度 mm：沿该边法线方向从成品尺寸倒算毛坯 */
  thickness: number
}

export type BandingSpec = {
  /** 同一件零件所有外露边共用的色批编号 */
  batch: string
  edges: Record<EdgeId, EdgeBand>
}

/** 封边卷（色批库存，remaining 为卷上实剩长度 mm） */
export type BandRoll = {
  id: string
  code: string
  batch: string
  batchName: string
  tone: string
  /** 封边条厚度 mm */
  thickness: number
  /** 封边条宽度 mm（对应板厚） */
  width: number
  /** 卷长 mm */
  length: number
  /** 卷上实剩长度 mm */
  remaining: number
}

export type SegmentDemand = {
  key: string
  partId: string
  edge: EdgeId
  /** 按成品边长领取的连续料长度 mm */
  length: number
  thickness: number
  batch: string
}

export type PartDemand = {
  partId: string
  name: string
  batch: string
  segments: SegmentDemand[]
  totalLength: number
}

export type IssuedSegment = {
  edge: EdgeId
  edgeLabel: string
  length: number
  thickness: number
  rollId: string
  rollCode: string
  batch: string
}

export type RollCheck = { rollId: string; code: string; batch: string; remaining: number }

export type RequisitionStatus = 'issued' | 'failed'
export type Requisition = {
  id: string
  partId: string
  partName: string
  station: string
  at: string
  status: RequisitionStatus
  /** 整件配齐后每边一段的发放记录；失败时为空数组（一段也不领） */
  segments: IssuedSegment[]
  reason?: string
  /** 提交核对时各卷实剩快照 */
  rollChecks?: RollCheck[]
  /** 该零件第几次领料请求 */
  attempt: number
}

export type BandingState = {
  rolls: BandRoll[]
  /** 领料请求台账（最新在前），已发封边条始终归属对应零件 */
  requisitions: Requisition[]
}

/** 试排中单个零件的原边映射信息 */
export type LayoutEdgeInfo = {
  edge: EdgeId
  label: string
  banded: boolean
  thickness: number
  /** 成品边长 mm（领条长度依据） */
  finishedLength: number
  batch: string
  /** 转向后在板面矩形上的边位 */
  boardSide: BoardSide
}

export type LayoutPlacement = {
  itemId: string
  name: string
  order: number
  /** 摆放毛坯矩形在板面坐标系中的位置与尺寸 mm */
  x: number
  y: number
  width: number
  height: number
  /** 毛坯本身的两个方向尺寸（未旋转的零件局部尺寸） */
  blankWidth: number
  blankHeight: number
  finishedWidth: number
  finishedHeight: number
  rotated: boolean
  grainLocked: boolean
  edges: LayoutEdgeInfo[]
}

export type LayoutPending = { itemId: string; name: string; reason: string }

export type LayoutPlan = {
  itemIds: string[]
  board: { rawWidth: number; rawHeight: number; trim: number; kerf: number; usableWidth: number; usableHeight: number }
  placements: LayoutPlacement[]
  pending: LayoutPending[]
  usedArea: number
  usableArea: number
  utilization: number
  largestRemnant: number
  bandedSegmentCount: number
  bandedLength: number
}

export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result; layout?: LayoutPlan }
export type Handoff = { runId: string; at: string; note: string }
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role; banding: BandingState }
