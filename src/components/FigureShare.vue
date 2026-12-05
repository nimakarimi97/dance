<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { webAnalytics } from '../lib/appwrite.js'
import { figureLocation } from '../lib/route-locations.js'
import StudioIcon from './StudioIcon.vue'

const props = defineProps({
  figure: { type: Object, required: true },
})
const router = useRouter()
const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
const busy = ref(false)
const message = ref('')
const error = ref('')
const url = computed(() => new URL(router.resolve(figureLocation(props.figure)).href, window.location.origin).href)
watch(() => props.figure.id, () => {
  message.value = ''
  error.value = ''
})

async function share(copy = false) {
  const figureId = props.figure.id
  busy.value = true
  message.value = ''
  error.value = ''
  try {
    if (copy) {
      if (!navigator.clipboard?.writeText)
        throw new Error('Copia non supportata. Copia il link qui sotto.')
      await navigator.clipboard.writeText(url.value)
      if (figureId === props.figure.id)
        message.value = 'Link copiato.'
    } else {
      await navigator.share({ title: props.figure.nome, url: url.value })
    }
    webAnalytics.track('figure_shared', {
      figureId,
      method: copy ? 'clipboard' : 'native',
    })
  } catch (cause) {
    if (cause.name !== 'AbortError' && figureId === props.figure.id) {
      error.value = `Link non ${copy ? 'copiato' : 'condiviso'}. ${cause.message}`
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="figure-share">
    <div class="share-actions">
      <button v-if="canShare" type="button" :disabled="busy" @click="share()">
        <StudioIcon name="share" />Condividi
      </button>
      <button type="button" :disabled="busy" @click="share(true)">
        <StudioIcon name="copy" />Copia link
      </button>
    </div>
    <p class="share-message" role="status">
      {{ message }}
    </p>
    <p v-if="error" role="alert">
      {{ error }} <a :href="url">{{ url }}</a>
    </p>
  </div>
</template>

<style scoped>
.figure-share {
  margin-block: 0.5rem 1rem;
  font-size: 0.85rem;
}
.share-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 44px;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: 0.75rem;
  background: var(--ink-2);
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}
button:hover:not(:disabled) {
  color: var(--text);
  border-color: var(--brand-text);
}
button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.share-message:empty {
  margin: 0;
}
p {
  color: var(--muted);
  overflow-wrap: anywhere;
}
</style>
