import assert from 'node:assert/strict'
import { it } from 'node:test'
import { effectScope, shallowRef } from 'vue'
import { createPersonalCatalog } from '../src/lib/personal-state.js'

function fixture(t, request, flags = {}) {
  const user = shallowRef({ $id: 'first' })
  const scope = effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => createPersonalCatalog({
    user,
    request,
    favoritesEnabled: true,
    practiceEnabled: false,
    ...flags,
  }))
  return { user, state }
}

function deferred() {
  let resolve
  const promise = new Promise((complete) => {
    resolve = complete
  })
  return { promise, resolve }
}

it('favorites share one load, save only favorite fields and never request disabled practice', async (t) => {
  const calls = []
  const response = deferred()
  const { state } = fixture(t, async (action, data) => {
    calls.push({ action, data })
    if (action === 'list-favorites')
      return response.promise
    return { figureId: data.figureId, favorite: data.favorite }
  })
  const first = state.load()
  const second = state.load()
  assert.equal(calls.length, 1)
  response.resolve({
    favorites: ['70'],
  })
  await Promise.all([first, second])
  await state.toggleFavorite('70')
  assert.equal(state.favoriteIds.value.has('70'), false)
  assert.deepEqual(calls[1], {
    action: 'save-favorite',
    data: { figureId: '70', favorite: false },
  })
  await state.load()
  assert.equal(calls.length, 2)
})

it('switching accounts discards pending reads and writes and clears private state immediately', async (t) => {
  const read = deferred()
  const write = deferred()
  let reads = 0
  const { user, state } = fixture(t, async (action) => {
    if (action === 'save-favorite')
      return write.promise
    if (++reads === 1)
      return read.promise
    return {
      favorites: ['second-only'],
    }
  })
  const oldRead = state.load()
  user.value = { $id: 'second' }
  await state.load()
  read.resolve({
    favorites: ['first-only'],
  })
  await oldRead
  assert.deepEqual([...state.favoriteIds.value], ['second-only'])
  const oldWrite = state.toggleFavorite('pending')
  user.value = null
  write.resolve({ figureId: 'pending', favorite: true })
  await oldWrite
  assert.deepEqual([...state.favoriteIds.value], [])
  assert.equal(state.favoritesLoaded.value, false)
  assert.equal(state.error.value, '')
  await state.load()
  assert.equal(reads, 2)
})

it('failed saves retain confirmed bookmarks and a practice error does not disable favorites', async (t) => {
  const { state } = fixture(t, async (action) => {
    if (action === 'list-favorites') {
      return {
        favorites: ['70'],
      }
    }
    throw new Error('Unavailable')
  }, { practiceEnabled: true })
  await state.load()
  assert.equal(state.isReady('favorites', 'name'), true)
  assert.equal(state.isReady('practiced', 'name'), false)
  assert.match(state.error.value, /Pratica non disponibile/)
  await state.toggleFavorite('70')
  assert.equal(state.favoriteIds.value.has('70'), true)
  assert.match(state.favoriteError.value, /Preferito non aggiornato/)
})

it('a late refresh cannot overwrite a confirmed favorite mutation', async (t) => {
  const refresh = deferred()
  let reads = 0
  const { state } = fixture(t, async (action, data) => {
    if (action === 'list-favorites') {
      return ++reads === 1
        ? { favorites: [] }
        : refresh.promise
    }
    return { figureId: data.figureId, favorite: data.favorite }
  })
  await state.load()
  const refreshing = state.load(true)
  await state.toggleFavorite('70')
  refresh.resolve({ favorites: [] })
  await refreshing
  assert.deepEqual([...state.favoriteIds.value], ['70'])
})
