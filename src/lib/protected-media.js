import { shallowRef, watch } from 'vue'
import { loadMedia, mediaStreamUrl, requestR2Video } from './figures.js'

export function useProtectedMedia(fileId, kind, userId) {
  const source = shallowRef('')
  const error = shallowRef('')
  const loading = shallowRef(false)
  const backend = shallowRef('')
  const resume = shallowRef(null)
  const attempt = shallowRef(0)
  let failover = () => {}

  watch([fileId, kind, userId, attempt], ([id, mediaKind, owner], _, onCleanup) => {
    let active = true
    let blobUrl = ''
    onCleanup(() => {
      active = false
      if (blobUrl)
        URL.revokeObjectURL(blobUrl)
    })
    source.value = ''
    error.value = ''
    loading.value = false
    backend.value = ''
    resume.value = null
    failover = () => {}
    if (!id || !owner)
      return

    async function load(next) {
      backend.value = next
      source.value = ''
      loading.value = true
      try {
        let url
        if (next === 'r2') {
          url = await requestR2Video(id)
        } else if (next === 'appwrite') {
          url = mediaStreamUrl(id)
        } else {
          const blob = await loadMedia(id)
          if (!active)
            return
          blobUrl = URL.createObjectURL(blob)
          url = blobUrl
        }
        if (active && backend.value === next)
          source.value = url
      } catch (cause) {
        if (!active || backend.value !== next)
          return
        if (next === 'r2') {
          console.warn('Video R2 non disponibile; uso del backup Appwrite.')
          await load('appwrite')
        } else {
          error.value = cause.message || 'Impossibile caricare il file.'
        }
      } finally {
        if (active && backend.value === next)
          loading.value = false
      }
    }

    failover = (position) => {
      if (!active || !source.value || (position?.source && position.source !== source.value))
        return
      if (position?.ready !== false || !resume.value)
        resume.value = position
      if (backend.value === 'r2') {
        console.warn('Riproduzione R2 interrotta; uso del backup Appwrite.')
        void load('appwrite')
      } else if (backend.value === 'appwrite') {
        console.warn('Streaming Appwrite non disponibile; download autenticato del backup.')
        void load('blob')
      } else {
        error.value = 'Impossibile riprodurre il video. Riprova o verifica il formato del file.'
      }
    }
    void load(mediaKind === 'video'
      ? 'r2'
      : 'blob')
  }, { immediate: true, flush: 'sync' })

  return {
    source,
    error,
    loading,
    backend,
    resume,
    attempt,
    onVideoError: position => failover(position),
  }
}
