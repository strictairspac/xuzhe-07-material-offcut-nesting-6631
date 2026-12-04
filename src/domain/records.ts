import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  { key: 'width', label: '成品长边尺寸', type: 'number', unit: 'mm', min: 1, max: 2000 },
  { key: 'height', label: '成品短边尺寸', type: 'number', unit: 'mm', min: 1, max: 2000 },
  { key: 'grain', label: '纹向', type: 'select', options: ['锁定长边', '允许旋转'] },
]

const walnut = 'WN-2026-07'
const oak = 'OK-2026-05'

const allEdges = (thickness: number) => ({
  top: { banded: true, thickness },
  right: { banded: true, thickness },
  bottom: { banded: true, thickness },
  left: { banded: true, thickness },
})

export const seedRecords: Item[] = [
  {
    id: 'WO-A01', name: '抽屉前板', group: '抽屉短单', values: { width: 400, height: 120, grain: '锁定长边' },
    note: '正面留完整顺纹，背面浅擦痕可用。四边外露，贴 1.0 mm 胡桃色批封边后才到 400×120 图纸尺寸。',
    banding: { batch: walnut, edges: allEdges(1) },
  },
  {
    id: 'WO-A02', name: '抽屉背板', group: '抽屉短单', values: { width: 390, height: 100, grain: '锁定长边' },
    note: '与前板同批做首件，四边同胡桃色批。',
    banding: { batch: walnut, edges: allEdges(1) },
  },
  {
    id: 'WO-A03', name: '左抽屉侧板', group: '抽屉短单', values: { width: 280, height: 85, grain: '允许旋转' },
    note: '内侧不对纹；顶边与前口外露，共用胡桃色批。',
    banding: {
      batch: walnut,
      edges: {
        top: { banded: true, thickness: 1 },
        right: { banded: true, thickness: 1 },
        bottom: { banded: false, thickness: 1 },
        left: { banded: false, thickness: 1 },
      },
    },
  },
  {
    id: 'WO-A04', name: '右抽屉侧板', group: '抽屉短单', values: { width: 280, height: 85, grain: '允许旋转' },
    note: '尺寸与左侧板一致，外露边与左件同色批。',
    banding: {
      batch: walnut,
      edges: {
        top: { banded: true, thickness: 1 },
        right: { banded: true, thickness: 1 },
        bottom: { banded: false, thickness: 1 },
        left: { banded: false, thickness: 1 },
      },
    },
  },
  {
    id: 'WO-B01', name: '卡片盒底', group: '台面小件', values: { width: 175, height: 125, grain: '允许旋转' },
    note: '厚度全批统一为 8 mm，配 0.8 mm 橡木色批窄封边。',
    banding: { batch: oak, edges: allEdges(0.8) },
  },
  {
    id: 'WO-B02', name: '长边隔条', group: '台面小件', values: { width: 235, height: 42, grain: '锁定长边' },
    note: '顺纹用于手工倒角；两条长面外露封橡木边，两端拼接口不封。',
    banding: {
      batch: oak,
      edges: {
        top: { banded: true, thickness: 0.8 },
        right: { banded: false, thickness: 0.8 },
        bottom: { banded: true, thickness: 0.8 },
        left: { banded: false, thickness: 0.8 },
      },
    },
  },
  {
    id: 'WO-B03', name: '短边隔条', group: '台面小件', values: { width: 150, height: 44, grain: '允许旋转' },
    note: '窄面有砂光余量，四边均用橡木色批。',
    banding: { batch: oak, edges: allEdges(0.8) },
  },
]
