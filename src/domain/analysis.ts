import type { Item, Parameters, Result } from '../core/types'
import { computeLayout } from './layout'

export function evaluate(items: Item[], parameters: Parameters): Result {
  const plan = computeLayout(items, parameters)
  const { board, placements, pending } = plan
  const total = items.length
  const placed = placements.length
  const findings: Result['findings'] = []
  const marks: Result['plot']['marks'] = []

  for (const placement of placements) {
    const sideChar: Record<string, string> = { top: '上', right: '右', bottom: '下', left: '左' }
    const edgeNotes = placement.edges
      .filter(edge => edge.banded)
      .map(edge => `原${edge.label}→板面${sideChar[edge.boardSide]}边${edge.boardSide === edge.edge ? '（同向）' : '（随旋转映射）'}`)
    const edgeText = edgeNotes.length ? ` · 原边识别：${edgeNotes.join('，')}` : ''
    findings.push({
      id: placement.itemId,
      title: placement.name,
      detail: `第 ${placement.order} 刀序 · 毛坯起点 (${placement.x}, ${placement.y}) mm · 毛坯 ${placement.width} × ${placement.height} mm${placement.rotated ? ' · 旋转 90°' : ' · 保持朝向'}${edgeText}`,
      value: placement.rotated ? `${placement.width} × ${placement.height} mm（转）` : `${placement.width} × ${placement.height} mm`,
      tone: 'good',
    })
    marks.push({ label: placement.name, value: placement.width * placement.height / 100, group: '已入版' })
  }

  for (const item of items) {
    if (placements.some(placement => placement.itemId === item.id)) continue
    const waiting = pending.find(row => row.itemId === item.id)
    findings.push({
      id: item.id,
      title: item.name,
      detail: waiting?.reason ?? '现有净空或纹向不满足，请另找余板。',
      value: '待改板',
      tone: 'warn',
    })
    const finished = Number(item.values.width) * Number(item.values.height)
    marks.push({ label: item.name, value: 0, limit: Math.max(0, finished || 0) / 100, group: '待改板' })
  }

  const bandingNote = plan.bandedSegmentCount
    ? ` 封边 ${plan.bandedSegmentCount} 段、按成品边长合计 ${Math.round(plan.bandedLength)} mm 已随件倒算。`
    : ''
  return {
    headline: !total ? '待录入零件' : pending.length ? `${pending.length} 件待改板` : '本单零件均已入版',
    summary: `可用净尺 ${board.usableWidth} × ${board.usableHeight} mm（板 ${board.rawWidth} × ${board.rawHeight}，每边修边 ${board.trim}、锯缝 ${board.kerf}），毛坯已按各边封边厚度倒算，车间按板左上角复核试排坐标。${bandingNote}`,
    metrics: [
      { label: '入版数量', value: `${placed} / ${total}`, detail: '已分配可切毛坯矩形' },
      { label: '净面利用率', value: `${(plan.utilization * 100).toFixed(1)}%`, detail: '毛坯面积 ÷ 去修边后的净面' },
      { label: '最大连续余料', value: `${Math.round(plan.largestRemnant / 100)} cm²`, detail: '可回库的最大剩余矩形' },
      ...(plan.bandedSegmentCount ? [{ label: '封边需求', value: `${plan.bandedSegmentCount} 段`, detail: `成品边长合计 ${Math.round(plan.bandedLength)} mm` }] : []),
    ],
    findings,
    plot: { title: '各零件毛坯实际占用面积', unit: 'cm²', variant: 'bars', marks },
  }
}
