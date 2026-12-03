import { computed, shallowRef, watch } from 'vue'

export function createPersonalCatalog({ user, request, favoritesEnabled, practiceEnabled }) {
  const favoriteIds = shallowRef(new Set())
  const practicedIds = shallowRef(new Set())
  const loading = shallowRef(false)
  const favoriteLoading = shallowRef(false)
  const favoritesLoaded = shallowRef(false)
  const practiceLoaded = shallowRef(false)
  const favoriteError = shallowRef('')
  const practiceError = shallowRef('')
  const error = computed(() => [favoriteError.value, practiceError.value].filter(Boolean).join(' '))
  const busyIds = shallowRef(new Set())
  let generation = 0
  let pending = null
  let attempted = false
  let changes = null

  watch(() => user.value?.$id, () => {
    generation++
    pending = null
    attempted = false
    changes = null
    favoriteIds.value = new Set()
    practicedIds.value = new Set()
    busyIds.value = new Set()
    favoriteError.value = ''
    practiceError.value = ''
    loading.value = false
    favoriteLoading.value = false
    favoritesLoaded.value = false
    practiceLoaded.value = false
  }, { flush: 'sync' })

  async function load(force = false) {
    if (!user.value || (!favoritesEnabled && !practiceEnabled))
      return
    if (pending)
      return pending
    if (attempted && !force)
      return
    const version = generation
    const edits = {
      favorites: new Map(),
      progress: new Map(),
    }
    changes = edits
    attempted = true
    loading.value = true
    favoriteLoading.value = favoritesEnabled
    favoriteError.value = ''
    practiceError.value = ''
    pending = (async () => {
      try {
        const tasks = []
        if (favoritesEnabled) {
          tasks.push((async () => {
            try {
              const result = await request('list-favorites')
              if (version !== generation)
                return
              const ids = new Set(result.favorites)
              for (const [id, favorite] of edits.favorites) {
                if (favorite)
                  ids.add(id)
                else ids.delete(id)
              }
              favoriteIds.value = ids
              favoritesLoaded.value = true
            } catch (cause) {
              if (version === generation)
                favoriteError.value = `Preferiti non disponibili. ${cause.message}`
            } finally {
              if (version === generation)
                favoriteLoading.value = false
            }
          })())
        }
        if (practiceEnabled) {
          tasks.push((async () => {
            try {
              const result = await request('list')
              if (version !== generation)
                return
              const ids = new Set(result.records
                .filter(record => ['practicing', 'mastered'].includes(record.progress))
                .map(record => record.figureId))
              for (const [id, practiced] of edits.progress) {
                if (practiced)
                  ids.add(id)
                else ids.delete(id)
              }
              practicedIds.value = ids
              practiceLoaded.value = true
            } catch (cause) {
              if (version === generation)
                practiceError.value = `Pratica non disponibile. ${cause.message}`
            }
          })())
        }
        await Promise.all(tasks)
      } finally {
        if (version === generation) {
          loading.value = false
          pending = null
          changes = null
        }
      }
    })()
    return pending
  }

  async function toggleFavorite(figureId) {
    const version = generation
    if (!user.value || !favoritesEnabled) {
      favoriteError.value = 'Accedi per aggiornare i preferiti.'
      return
    }
    if (busyIds.value.has(figureId))
      return
    if (!favoritesLoaded.value)
      await load()
    if (version !== generation || !favoritesLoaded.value || busyIds.value.has(figureId))
      return
    const favorite = !favoriteIds.value.has(figureId)
    busyIds.value = new Set([...busyIds.value, figureId])
    favoriteError.value = ''
    try {
      await request('save-favorite', { figureId, favorite })
      if (version !== generation)
        return
      const ids = new Set(favoriteIds.value)
      if (favorite)
        ids.add(figureId)
      else ids.delete(figureId)
      favoriteIds.value = ids
      changes?.favorites.set(figureId, favorite)
    } catch (cause) {
      if (version === generation)
        favoriteError.value = `Preferito non aggiornato. ${cause.message}`
    } finally {
      if (version === generation) {
        busyIds.value = new Set([...busyIds.value].filter(id => id !== figureId))
      }
    }
  }

  function updateProgress(figureId, progress) {
    const practiced = ['practicing', 'mastered'].includes(progress)
    const ids = new Set(practicedIds.value)
    if (practiced)
      ids.add(figureId)
    else ids.delete(figureId)
    practicedIds.value = ids
    changes?.progress.set(figureId, practiced)
  }

  function isReady(personal, sort) {
    return (!(personal === 'favorites' || sort === 'favorites') || favoritesLoaded.value)
      && (!(personal === 'practiced' || sort === 'practiced') || practiceLoaded.value)
  }

  return {
    favoriteIds,
    practicedIds,
    loading,
    favoriteLoading,
    favoritesLoaded,
    practiceLoaded,
    error,
    favoriteError,
    busyIds,
    load,
    toggleFavorite,
    updateProgress,
    isReady,
    favoritesAvailable: computed(() => Boolean(user.value && favoritesEnabled)),
    practiceAvailable: computed(() => Boolean(user.value && practiceEnabled)),
  }
}
