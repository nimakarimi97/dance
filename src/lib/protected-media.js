import { shallowRef, watch } from 'vue'
import { requestR2Image, requestR2Video } from './figures.js'

export function useProtectedMedia(fileId, kind, userId) {
  const source = shallowRef('')
  const error = shallowRef('')
  const loading = shallowRef(false)
  const backend = shallowRef('')
  const resume = shallowRef(null)
  const attempt = shallowRef(0)
  let activeFailover = () => {}

  watch([fileId, kind, userId, attempt], ([id, mediaKind, owner], _, onCleanup) => {
    let active = true
    onCleanup(() => {
      active = false
    })
    source.value = ''
    error.value = ''
    loading.value = false
    backend.value = ''
    resume.value = null
    activeFailover = () => {}
    if (!id || !owner)
      return

    async function load() {
      backend.value = 'r2'
      loading.value = true
      try {
        const url = mediaKind === 'video'
          ? await requestR2Video(id)
          : await requestR2Image(id)
        if (active && backend.value === 'r2')
          source.value = url
      } catch (cause) {
        if (active)
          error.value = cause.message || 'Impossibile caricare il file.'
      } finally {
        if (active)
          loading.value = false
      }
    }

    activeFailover = (position) => {
      if (!active || (position?.source && position.source !== source.value)) {
        return
      }
      if (position?.ready !== false || !resume.value) {
        resume.value = {
          ...position,
          source: source.value,
        }
      }
      error.value = 'Impossibile riprodurre il file da R2. Riprova o verifica il formato del file.'
    }
    void load()
  }, { immediate: true, flush: 'sync' })

  return {
    source,
    error,
    loading,
    backend,
    resume,
    attempt,
    onVideoError: position => activeFailover(position),
  }
}
