import type {
  Item,
  LayoutEdgeInfo,
  LayoutPlan,
  LayoutPlacement,
  LayoutPending,
  Parameters,
} from '../core/types'
import { EDGE_IDS, EDGE_META, blankSize, buildDemand, edgeFinishedLength, mapEdgeSide } from './banding'

type Rect = { x: number; y: number; width: number; height: number }
type Space = Rect
type Choice = { rect: Space; width: number; height: number; rotated: boolean; short: number; long: number }

function choose(spaces: Space[], width: number, height: number, lock: boolean): Choice | undefined {
  const orientations = [{ width, height, rotated: false }]
  if (!lock && width !== height) orientations.push({ width: height, height: width, rotated: true })
  return spaces.flatMap(rect => orientations.filter(value => value.width <= rect.width && value.height <= rect.height).map(value => {
    const across = rect.width - value.width
    const down = rect.height - value.height
    return { rect, ...value, short: Math.min(across, down), long: Math.max(across, down) }
  })).sort((a, b) => a.short - b.short || a.long - b.long || a.rect.y - b.rect.y || a.rect.x - b.rect.x)[0]
}

function cut(choice: Choice, kerf: number): Space[] {
  const { rect, width, height } = choice
  const horizontal = rect.width - width - kerf
  const vertical = rect.height - height - kerf
  const right = { x: rect.x + width + kerf, y: rect.y, width: horizontal, height }
  const bottom = { x: rect.x, y: rect.y + height + kerf, width, height: vertical }
  if (horizontal > vertical) right.height = rect.height
  else bottom.width = rect.width
  return [right, bottom].filter(space => space.width > 0 && space.height > 0)
}

function edgeInfos(item: Item, rotated: boolean): LayoutEdgeInfo[] {
  const blank = blankSize(item)
  const demand = buildDemand(item)
  const batch = item.banding?.batch ?? ''
  const finished = { width: Number(item.values.width) || 0, height: Number(item.values.height) || 0 }
  return EDGE_IDS.map(edge => {
    const spec = item.banding?.edges[edge]
    return {
      edge,
      label: EDGE_META[edge].label,
      banded: Boolean(spec?.banded),
      thickness: blank.deductions[edge],
      finishedLength: edgeFinishedLength(edge, finished.width, finished.height),
      batch: spec?.banded ? batch : demand?.batch ?? batch,
      boardSide: mapEdgeSide(edge, rotated),
    }
  })
}

/**
 * 余板试排：
 * 1. 零件尺寸取按各边封边厚度倒算后的毛坯尺寸；
 * 2. 沿用既有快速首件排版（面积降序、短边余量/长边余量/坐标平局）；
 * 3. 旋转 90° 后每条原边仍映射到摆放矩形的对应板面边位。
 */
export function computeLayout(items: Item[], parameters: Parameters): LayoutPlan {
  const trim = Math.max(0, Number(parameters.trim) || 0)
  const kerf = Math.max(0, Number(parameters.kerf) || 0)
  const rawWidth = Math.max(0, Number(parameters.width) || 0)
  const rawHeight = Math.max(0, Number(parameters.height) || 0)
  const usableWidth = Math.max(0, rawWidth - 2 * trim)
  const usableHeight = Math.max(0, rawHeight - 2 * trim)
  let spaces: Space[] = usableWidth && usableHeight ? [{ x: trim, y: trim, width: usableWidth, height: usableHeight }] : []

  const queue = items.map(item => ({ item, blank: blankSize(item) }))
    .sort((a, b) => b.blank.width * b.blank.height - a.blank.width * a.blank.height || a.item.id.localeCompare(b.item.id))

  const placements: LayoutPlacement[] = []
  const pending: LayoutPending[] = []
  let usedArea = 0
  let bandedSegmentCount = 0
  let bandedLength = 0
  let order = 0

  for (const entry of queue) {
    const { item, blank } = entry
    const lock = item.values.grain === '锁定长边'
    const fit = blank.width > 0 && blank.height > 0 ? choose(spaces, blank.width, blank.height, lock) : undefined
    if (!fit) {
      pending.push({
        itemId: item.id,
        name: item.name,
        reason: item.values.grain === '锁定长边'
          ? '毛坯（含封边倒算）或纹向锁定不满足当前净空，请另找余板或改板再排。'
          : '毛坯尺寸在当前余板净空内找不到不重叠位置，请改板再排。',
      })
      continue
    }
    spaces = [...spaces.filter(rect => rect !== fit.rect), ...cut(fit, kerf)]
    order += 1
    usedArea += fit.width * fit.height
    const edges = edgeInfos(item, fit.rotated)
    for (const edge of edges) {
      if (edge.banded) {
        bandedSegmentCount += 1
        bandedLength += edge.finishedLength
      }
    }
    placements.push({
      itemId: item.id,
      name: item.name,
      order,
      x: Math.round(fit.rect.x * 100) / 100,
      y: Math.round(fit.rect.y * 100) / 100,
      width: Math.round(fit.width * 100) / 100,
      height: Math.round(fit.height * 100) / 100,
      blankWidth: blank.width,
      blankHeight: blank.height,
      finishedWidth: Math.max(0, Number(item.values.width) || 0),
      finishedHeight: Math.max(0, Number(item.values.height) || 0),
      rotated: fit.rotated,
      grainLocked: lock,
      edges,
    })
  }

  const usableArea = usableWidth * usableHeight
  const largestRemnant = Math.max(0, ...spaces.map(rect => rect.width * rect.height))
  return {
    itemIds: items.map(item => item.id),
    board: { rawWidth, rawHeight, trim, kerf, usableWidth, usableHeight },
    placements,
    pending,
    usedArea,
    usableArea,
    utilization: usableArea ? usedArea / usableArea : 0,
    largestRemnant,
    bandedSegmentCount,
    bandedLength: Math.round(bandedLength * 100) / 100,
  }
}
