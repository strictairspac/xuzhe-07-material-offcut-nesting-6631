<script setup lang="ts">
import { computed } from 'vue'
import { meta } from '../core/workspace'
import { evaluate } from '../domain/analysis'
import { scenarios } from '../domain/controls'
import { issuedPartIds } from '../domain/banding'
import { useWorkspace } from '../store'
import PlotPanel from '../components/PlotPanel.vue'

const app = useWorkspace()
const current = computed(() => app.state.runs[0]?.result ?? evaluate(app.state.items, scenarios[0].values))
const issuedCount = computed(() => issuedPartIds(app.state.banding.requisitions).size)
const rollRemaining = computed(() => app.state.banding.rolls.reduce((sum, roll) => sum + roll.remaining, 0))
</script>

<template>
  <main>
    <section class="hero">
      <div class="hero-copy">
        <span class="hero-kicker">{{ meta.direction }}</span>
        <h1>{{ meta.title.split('·').at(-1) }}</h1><p>{{ meta.intro }}</p>
        <div class="actions"><RouterLink class="app-link" to="/workbench">{{ meta.modules[2] }} →</RouterLink><RouterLink to="/records">{{ meta.modules[1] }}</RouterLink><RouterLink to="/banding">封边领料</RouterLink></div>
      </div>
      <div class="hero-figure"><PlotPanel :plot="current.plot" /></div>
    </section>
    <div class="overview-grid">
      <section class="panel"><h2>今日工作</h2><p>{{ meta.scenario }}</p><ol class="inline-list"><li v-for="step in meta.playbook.slice(0, 3)" :key="step">{{ step }}</li></ol></section>
      <section class="panel"><h2>工作区进度</h2><p>{{ app.state.items.length }} 条{{ meta.unit }} · {{ app.state.runs.length }} 份演算 · {{ app.state.handoffs.length }} 份已签发交接凭证</p>
        <p>封边卷实剩 {{ (rollRemaining / 1000).toFixed(2) }} m · {{ issuedCount }} 件已发齐归原件</p>
        <div class="actions"><RouterLink class="app-link" to="/handoff">查看{{ meta.modules[3] }}</RouterLink><RouterLink class="app-link" to="/banding">封边领料 →</RouterLink></div>
      </section>
    </div>
  </main>
</template>
