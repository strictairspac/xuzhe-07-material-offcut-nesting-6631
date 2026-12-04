<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { fields } from '../domain/records'
import { defaultBanding } from '../domain/banding'
import type { Item } from '../core/types'
import FieldInput from './FieldInput.vue'
import BandingEditor from './BandingEditor.vue'

const props = defineProps<{ source: Item; onSave: (item: Item) => string; onRemove: (id: string) => string }>()
const emit = defineEmits<{ close: [] }>()
// source 可能来自深度响应式 ref，不能直接 structuredClone 代理；封边数据为纯 JSON
function cloneBanding(spec: Item['banding']) {
  return spec ? (JSON.parse(JSON.stringify(spec)) as NonNullable<Item['banding']>) : undefined
}
const item = ref<Item>({
  ...props.source,
  values: { ...props.source.values },
  banding: cloneBanding(props.source.banding),
})
const confirm = ref(false)
const error = ref('')
const dialog = ref<HTMLElement>()
let previous: HTMLElement | null
onMounted(() => {
  previous = document.activeElement as HTMLElement | null
  dialog.value?.querySelector('input')?.focus()
})
onBeforeUnmount(() => { previous?.focus() })
function finish(message: string) {
  if (message) error.value = message
  else emit('close')
}
function addBanding() {
  item.value.banding = defaultBanding()
}
</script>

<template>
  <div class="edit-layer" @keydown.esc="$emit('close')">
    <section ref="dialog" class="edit-sheet" role="dialog" aria-modal="true" aria-labelledby="editor-heading">
      <div class="editor-title"><h2 id="editor-heading">{{ source.id ? '编辑记录' : '新增记录' }}</h2><AppButton @click="$emit('close')">关闭</AppButton></div>
      <form class="form-grid" novalidate @submit.prevent="finish(onSave(item))">
        <label class="field"><span>记录名称</span><input v-model="item.name" /></label>
        <label class="field"><span>记录分组</span><input v-model="item.group" /></label>
        <div class="form-grid compact"><FieldInput v-for="field in fields" :key="field.key" :field="field"
          :value="item.values[field.key] ?? ''" @change="item.values[field.key] = $event" /></div>
        <BandingEditor v-if="item.banding" :spec="item.banding"
          :width="Number(item.values.width) || 0" :height="Number(item.values.height) || 0" />
        <AppButton v-else class="banding-add" @click="addBanding">添加封边边别与厚度设置</AppButton>
        <label class="field"><span>备注</span><textarea v-model="item.note" rows="2" /></label>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
        <div class="actions action-row"><AppButton primary type="submit">保存记录</AppButton>
          <AppButton v-if="source.id" @click="confirm ? finish(onRemove(item.id)) : (confirm = true)">{{ confirm ? '确认删除' : '删除记录' }}</AppButton>
        </div>
      </form>
    </section>
  </div>
</template>
