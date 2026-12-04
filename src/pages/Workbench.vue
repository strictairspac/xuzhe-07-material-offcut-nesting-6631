<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta } from '../core/workspace'
import { controls, scenarios } from '../domain/controls'
import { useWorkspace, workspace } from '../store'
import FieldInput from '../components/FieldInput.vue'
import ResultPanel from '../components/ResultPanel.vue'
import ScenarioPicker from '../components/ScenarioPicker.vue'
import SectionHead from '../components/SectionHead.vue'
import BoardLayout from '../components/BoardLayout.vue'
import LayoutDetail from '../components/LayoutDetail.vue'

const app = useWorkspace()
const scenarioIndex = ref(0)
const values = ref({ ...scenarios[0].values })
const excluded = ref<string[]>([])
const error = ref('')
const run = computed(() => app.state.runs[0])
const layout = computed(() => run.value?.layout)
function choose(index: number) {
  scenarioIndex.value = index
  values.value = { ...scenarios[index].values }
  error.value = ''
}
function toggle(id: string) {
  excluded.value = excluded.value.includes(id) ? excluded.value.filter(value => value !== id) : [...excluded.value, id]
}
function submit() {
  const selected = app.state.items.filter(item => !excluded.value.includes(item.id)).map(item => item.id)
  error.value = workspace.run(values.value, scenarios[scenarioIndex.value].name, selected)
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[2]" hint="选择方案与输入记录，按封边厚度倒算毛坯并识别转向后的原边，生成可以复核的结果。" />
    <div class="work-grid">
      <form class="panel" novalidate @submit.prevent="submit">
        <h2>演算方案</h2><ScenarioPicker :active="scenarioIndex" @choose="choose" />
        <div class="form-grid compact">
          <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="values[field.key] ?? ''"
            @change="values[field.key] = $event" />
        </div>
        <fieldset class="checklist"><legend>输入记录</legend>
          <label v-for="item in app.state.items" :key="item.id"><input type="checkbox" :checked="!excluded.includes(item.id)" @change="toggle(item.id)" />{{ item.name }}</label>
        </fieldset>
        <div class="actions"><AppButton primary type="submit" :disabled="app.state.role === 'reader'">{{ meta.action }}</AppButton>
          <RouterLink v-if="run" class="app-link" to="/handoff">转到{{ meta.modules[3] }}</RouterLink>
        </div>
        <p class="banding-rule-note">零件尺寸按图纸成品尺寸录入；系统读取各边封边厚度倒算毛坯，旋转后仍映射原来的边。</p>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
      </form>
      <ResultPanel v-if="run" :result="run.result" />
      <section v-else class="panel"><h2>等待演算</h2><p>{{ meta.method }}</p></section>
    </div>
    <section v-if="layout" class="panel layout-section" data-testid="layout-section">
      <div class="layout-section-head">
        <div><h2>毛坯倒算 · 原边识别图</h2>
          <p>方案「{{ run?.scenario }}」的试排快照：彩色边条为同色批封边位置（宽度示意放大），坐标与刀序与上方结论一致；该排版留档，领料失败也不改动。</p></div>
        <RouterLink class="app-link" to="/banding" data-testid="goto-banding">带此排版去封边领料 →</RouterLink>
      </div>
      <div class="layout-grid">
        <BoardLayout :plan="layout" />
        <LayoutDetail :plan="layout" />
      </div>
    </section>
  </main>
</template>

<style scoped>
.banding-rule-note { margin: 12px 0 0; font-size: 12.5px; }
.layout-section { margin-top: 20px; }
.layout-section-head { display: flex; justify-content: space-between; gap: 18px; align-items: start; flex-wrap: wrap; margin-bottom: 16px; }
.layout-section-head h2 { margin-bottom: 4px; }
.layout-section-head p { margin: 0; max-width: 70ch; font-size: 13.5px; }
.layout-grid { display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(320px, .88fr); gap: 22px; align-items: start; }
@media (max-width: 1080px) { .layout-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
