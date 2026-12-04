<script setup lang="ts">
import type { Field, Item } from '../core/types'
import { EDGE_IDS } from '../domain/banding'
defineProps<{ items: Item[]; fields: Field[]; editable: boolean }>()
defineEmits<{ edit: [item: Item] }>()

function bandingSummary(item: Item) {
  if (!item.banding) return '未设置'
  const count = EDGE_IDS.filter(edge => item.banding?.edges[edge]?.banded).length
  return count ? `${count} 边 · ${item.banding.batch}` : '无外露边'
}
</script>

<template>
  <div v-if="!items.length" class="empty">没有符合条件的记录。请调整搜索或分组。</div>
  <div v-else class="table-scroll"><table aria-label="业务记录">
    <thead><tr><th scope="col">记录名称</th><th scope="col">分组</th>
      <th v-for="field in fields" :key="field.key" scope="col">{{ field.label }} <small v-if="field.unit">{{ field.unit }}</small></th>
      <th scope="col">封边</th>
      <th scope="col">备注</th><th v-if="editable" scope="col">操作</th>
    </tr></thead>
    <tbody><tr v-for="item in items" :key="item.id"><th scope="row">{{ item.name }}</th><td>{{ item.group }}</td>
      <td v-for="field in fields" :key="field.key">{{ item.values[field.key] }}</td>
      <td><span class="banding-cell" :class="{ unset: !item.banding }">{{ bandingSummary(item) }}</span></td>
      <td>{{ item.note || '—' }}</td>
      <td v-if="editable"><AppButton class="small-button" :aria-label="'编辑 ' + item.name" @click="$emit('edit', item)">编辑</AppButton></td>
    </tr></tbody>
  </table></div>
</template>

<style scoped>
.banding-cell { font-family: var(--code); font-size: 12px; white-space: nowrap; color: var(--accent); }
.banding-cell.unset { color: var(--muted); font-family: var(--heading); }
</style>
