<script setup>
import { currentUser } from '../lib/auth.js'
import { useProtectedMedia } from '../lib/protected-media.js'
import StudioLoader from './StudioLoader.vue'
import VideoPlayer from './VideoPlayer.vue'

const props = defineProps({
  fileId: { type: String, required: true },
  kind: { type: String, required: true },
  title: { type: String, required: true },
})
const { source, error, loading, backend, resume, attempt, onVideoError } = useProtectedMedia(
  () => props.fileId,
  () => props.kind,
  () => currentUser.value?.$id,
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
    <p v-if="kind === 'video' && backend && backend !== 'r2'" class="backup-status" role="status">
      Video servito dal backup Appwrite.
    </p>
    <VideoPlayer
      v-if="source && kind === 'video'" :key="source" :source="source" :title="title"
      :resume="resume" :failover-timeout="backend === 'r2' ? 12000 : 0"
      :cross-origin="backend === 'r2' ? 'anonymous' : undefined" @error="onVideoError"
    />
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

.backup-status {
  margin: 0 0 0.5rem;
  color: var(--muted);
  font-size: 0.85rem;
}
</style>
