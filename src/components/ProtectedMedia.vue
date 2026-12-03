<script setup>
import { computed, shallowRef, watch } from 'vue'
import { currentUser } from '../lib/auth.js'
import { loadMedia, mediaStreamUrl } from '../lib/figures.js'
import StudioLoader from './StudioLoader.vue'
import VideoPlayer from './VideoPlayer.vue'

const props = defineProps({
  fileId: { type: String, required: true },
  kind: { type: String, required: true },
  title: { type: String, required: true },
})
const source = shallowRef('')
const error = shallowRef('')
const loading = shallowRef(false)
const attempt = shallowRef(0)
const streamFailedFileId = shallowRef('')
const useBlob = computed(() => props.kind !== 'video' || streamFailedFileId.value === props.fileId)

function onVideoError() {
  if (!useBlob.value)
    streamFailedFileId.value = props.fileId
}

watch(
  [
    () => props.fileId,
    () => currentUser.value?.$id,
    () => props.kind,
    useBlob,
    attempt,
  ],
  async ([fileId, userId, kind, blobMode], _, onCleanup) => {
    let active = true
    let url = ''
    onCleanup(() => {
      active = false
      if (url)
        URL.revokeObjectURL(url)
    })
    source.value = ''
    error.value = ''
    loading.value = false
    if (!userId || !fileId)
      return
    if (kind === 'video' && !blobMode) {
      source.value = mediaStreamUrl(fileId)
      return
    }
    loading.value = true
    try {
      const blob = await loadMedia(fileId)
      if (active) {
        url = URL.createObjectURL(blob)
        source.value = url
      }
    } catch (cause) {
      if (active)
        error.value = cause.message || 'Impossibile caricare il file.'
    } finally {
      if (active)
        loading.value = false
    }
  },
  { immediate: true, flush: 'sync' },
)
</script>

<template>
  <div class="media">
    <StudioLoader v-if="loading" class="message" :label="`Caricamento ${kind === 'video' ? 'video' : 'immagine'}…`" hide-label />
    <div v-if="error" class="message" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="btn" @click="attempt++">
        Riprova
      </button>
    </div>
    <VideoPlayer v-if="source && kind === 'video'" :key="source" :source="source" :title="title" @error="onVideoError" />
    <img v-else-if="source" :src="source" :alt="title" @error="error = 'Impossibile visualizzare questa immagine.'">
  </div>
</template>

<style scoped>
.media {
  width: 100%;
}

img {
  display: block;
  width: 100%;
  max-height: 70dvh;
  object-fit: contain;
}

.message {
  padding: 1rem;
  color: var(--text);
}
</style>
