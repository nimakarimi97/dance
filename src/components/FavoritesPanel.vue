<script setup>
import { computed, onMounted, shallowRef } from 'vue'
import { RouterLink } from 'vue-router'
import { practiceRequest } from '../lib/practice-api.js'
import { isOnline } from '../lib/online.js'
import { figureLocation } from '../lib/route-locations.js'
import StudioIcon from './StudioIcon.vue'

const props = defineProps({ figures: { type: Array, required: true }, catalogLoading: Boolean, catalogError: { type: String, default: '' } })
const records = shallowRef([])
const loading = shallowRef(true)
const error = shallowRef('')
const busy = shallowRef('')
const favorites = computed(() => {
  const ids = new Set(records.value.filter(item => item.favorite).map(item => item.figureId))
  return props.figures.filter(figure => ids.has(figure.id))
})

async function load() {
  loading.value = true
  error.value = ''
  try { records.value = (await practiceRequest('list')).records }
  catch (cause) { error.value = cause.message }
  finally { loading.value = false }
}
onMounted(load)

async function remove(figure) {
  const record = records.value.find(item => item.figureId === figure.id)
  if (!record || busy.value) return
  busy.value = figure.id
  error.value = ''
  try {
    await practiceRequest('save-figure', { figureId: figure.id, favorite: false, progress: record.progress || null, notes: record.notes || '' })
    records.value = records.value.map(item => item.figureId === figure.id ? { ...item, favorite: false } : item)
  } catch (cause) { error.value = cause.message }
  finally { busy.value = '' }
}
</script>

<template>
  <section class="favorites-panel" aria-labelledby="favorites-title">
    <h2 id="favorites-title"><StudioIcon name="bookmark" /> I tuoi preferiti</h2>
    <p v-if="loading" role="status">Caricamento dei preferiti…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="error" class="btn" type="button" :disabled="loading || !isOnline" @click="load">Riprova</button>
    <p v-if="!loading && !error && catalogLoading" role="status">Caricamento catalogo…</p>
    <p v-else-if="!loading && !error && catalogError" role="alert">Catalogo non disponibile: {{ catalogError }}</p>
    <ul v-else-if="!loading && !error && favorites.length">
      <li v-for="figure in favorites" :key="figure.id">
        <RouterLink :to="figureLocation(figure)">{{ figure.nome }}</RouterLink>
        <button type="button" :aria-label="`Rimuovi ${figure.nome} dai preferiti`" :disabled="busy === figure.id || !isOnline"
          @click="remove(figure)"><StudioIcon name="bookmark" /></button>
      </li>
    </ul>
    <p v-else-if="!loading && !error">Ancora nessun preferito. Tocca il cuore su una figura per salvarla qui.</p>
  </section>
</template>

<style scoped>
.favorites-panel { display: grid; gap: 1rem; padding: clamp(1rem, 3vw, 1.5rem); background: var(--studio-panel); border: 1px solid var(--studio-line); border-radius: 1rem; }
h2 { display: flex; align-items: center; gap: .55rem; font-size: 1.25rem; }
p { color: var(--studio-muted); }
ul { padding: 0; margin: 0; list-style: none; }
li { display: flex; align-items: center; justify-content: space-between; gap: .75rem; min-height: 3.5rem; border-bottom: 1px solid var(--studio-line); }
li a { display: flex; align-items: center; flex: 1; min-height: 3rem; font-weight: 600; }
li button { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; border: 0; border-radius: 50%; background: var(--brand-soft); color: var(--brand-text); cursor: pointer; }
li button :deep(.studio-icon) { fill: currentColor; }
</style>
