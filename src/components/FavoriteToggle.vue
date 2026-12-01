<script setup>
import { shallowRef, watch } from 'vue'
import { practiceRequest } from '../lib/practice-api.js'
import { isOnline } from '../lib/online.js'
import StudioIcon from './StudioIcon.vue'

const props = defineProps({ figure: { type: Object, required: true } })
const favorite = shallowRef(false)
const loading = shallowRef(true)
const busy = shallowRef(false)
const error = shallowRef('')
let record = null
let generation = 0

watch(() => props.figure.id, load, { immediate: true })
async function load() {
  const request = ++generation
  error.value = ''
  loading.value = true
  try {
    const result = await practiceRequest('list')
    if (request !== generation) return
    record = result.records.find(item => item.figureId === props.figure.id) || null
    favorite.value = Boolean(record?.favorite)
  } catch (cause) {
    if (request === generation) error.value = cause.message
  } finally {
    if (request === generation) loading.value = false
  }
}

async function toggle() {
  if (busy.value || !isOnline) return
  const next = !favorite.value
  busy.value = true
  error.value = ''
  favorite.value = next
  try {
    const result = await practiceRequest('save-figure', {
      figureId: props.figure.id,
      favorite: next,
      progress: record?.progress || null,
      notes: record?.notes || '',
    })
    record = result.record
  } catch (cause) {
    favorite.value = !next
    error.value = cause.message
      ? `Non è stato possibile aggiornare i preferiti. ${cause.message}`
      : 'Non è stato possibile aggiornare i preferiti. Controlla la connessione e riprova.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="favorite-wrap">
    <button class="favorite-button" :class="{ saved: favorite }" type="button" :aria-pressed="favorite"
      :aria-label="favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'"
      :disabled="loading || busy || !isOnline" @click="toggle">
      <StudioIcon name="bookmark" />

      <span>{{ favorite ? 'Salvata nei preferiti' : 'Aggiungi ai preferiti' }}</span>

    </button>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="loading" role="status">Caricamento dei preferiti…</p>
  </div>
</template>

<style scoped>
.favorite-wrap {
  margin-block: 1.5rem;
}

.favorite-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  min-height: 3rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--ink-2);
  color: var(--text);
  font-weight: 650;
  cursor: pointer;
  transition: transform 0.18s ease, background-color 0.18s ease, color 0.18s ease;
}

.favorite-button:hover:not(:disabled) {
  transform: translateY(-2px);
}

.favorite-button.saved {
  border-color: var(--brand);
  background: var(--brand);
  color: #fff;
}

.favorite-button.saved :deep(.studio-icon) {
  fill: currentColor;
}

.favorite-button:disabled {
  opacity: 0.6;
  cursor: wait;
}

.favorite-wrap p {
  color: var(--muted);
}
</style>
