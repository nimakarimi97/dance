import assert from 'node:assert/strict'
import { it } from 'node:test'
import { catalogOptions, filterCatalog } from '../src/lib/catalog.js'

const figures = [
  {
    id: 'salsa-one',
    nome: 'Enchufla',
    danza: 'salsa',
    videoFileId: 'private-video',
    youtubeId: null,
  },
  {
    id: 'salsa-two',
    nome: 'Enchufla mista',
    danza: 'salsa',
    videoFileId: null,
    youtubeId: null,
  },
  {
    id: 'bachata-one',
    nome: 'Pasé básico',
    danza: 'bachata',
    videoFileId: null,
    youtubeId: 'youtube-id',
  },
]

it('catalog combines search, dance and missing-video filters', () => {
  const result = filterCatalog(figures, { search: ' ENCHUFLA ', dance: 'salsa', video: 'missing' })
  assert.deepEqual(result.map(figure => figure.id), ['salsa-two'])
})

it('catalog finds accented names and recognizes both video sources', () => {
  assert.deepEqual(filterCatalog(figures, { search: 'pase basico', video: 'ready' }).map(figure => figure.id), ['bachata-one'])
  assert.deepEqual(filterCatalog(figures, { video: 'ready' }).map(figure => figure.id), ['salsa-one', 'bachata-one'])
})

it('catalog can recover the full list after filters are reset', () => {
  assert.equal(filterCatalog(figures, { search: 'no matching figure' }).length, 0)
  assert.equal(filterCatalog(figures).length, 3)
})

it('personal filters combine with catalog filters and favorite ordering has a stable name tie-break', () => {
  const favoriteIds = new Set(['salsa-two', 'bachata-one'])
  const practicedIds = new Set(['salsa-one'])
  assert.deepEqual(filterCatalog(figures, {
    personal: 'favorites',
    favoriteIds,
    dance: 'salsa',
    video: 'missing',
  }).map(figure => figure.id), ['salsa-two'])
  assert.deepEqual(filterCatalog(figures, {
    personal: 'practiced',
    practicedIds,
  }).map(figure => figure.id), ['salsa-one'])
  assert.deepEqual(filterCatalog(figures, {
    sort: 'favorites',
    favoriteIds,
  }).map(figure => figure.id), ['salsa-two', 'bachata-one', 'salsa-one'])
  assert.deepEqual(filterCatalog(figures, {
    sort: 'practiced',
    practicedIds,
  }).map(figure => figure.id), ['salsa-one', 'salsa-two', 'bachata-one'])
  assert.deepEqual(figures.map(figure => figure.id), ['salsa-one', 'salsa-two', 'bachata-one'])
})

it('route options reject malformed values and ignore unpublished personal features', () => {
  const query = {
    personali: 'practiced',
    ordine: 'practiced',
    video: ['ready'],
    difficolta: 'impossible',
    q: ['private'],
  }
  const disabled = catalogOptions(query, { favorites: true })
  assert.equal(disabled.personal, '')
  assert.equal(disabled.sort, 'newest')
  assert.equal(disabled.video, 'all')
  assert.equal(disabled.difficulty, '')
  assert.equal(disabled.search, '')
  const enabled = catalogOptions(query, { practice: true })
  assert.equal(enabled.personal, 'practiced')
  assert.equal(enabled.sort, 'practiced')
  const favorites = catalogOptions({ personali: 'favorites', ordine: 'favorites' }, { favorites: true })
  assert.equal(favorites.personal, 'favorites')
  assert.equal(favorites.sort, 'favorites')
})

it('structured aliases and descriptions are accent-insensitive and case-insensitive', () => {
  const entries = [
    {
      id: '70',
      nome: '70',
      danza: 'salsa',
      aliases: ['Settànta'],
      description: 'Giro básico',
    },
  ]
  assert.equal(filterCatalog(entries, { search: ' SETTANTA ' })[0].id, '70')
  assert.equal(filterCatalog(entries, { search: 'GIRO BASICO' })[0].id, '70')
  assert.equal(filterCatalog(entries, { search: 'settanta giro' })[0].id, '70')
})

it('difficulty video dance and style filters compose with sorting without mutating input', () => {
  const entries = [
    {
      id: 'b',
      nome: 'Figura 10',
      danza: 'salsa',
      stili: ['cubana'],
      difficulty: 'beginner',
      youtubeId: 'video',
      $createdAt: '2026-01-01',
      $updatedAt: '2026-03-01',
    },
    {
      id: 'a',
      nome: 'Figura 2',
      danza: 'salsa',
      stili: ['cubana'],
      difficulty: 'beginner',
      videoFileId: 'file',
      $createdAt: '2026-02-01',
      $updatedAt: '2026-02-01',
    },
    {
      id: 'c',
      nome: 'Advanced',
      danza: 'salsa',
      stili: ['cubana'],
      difficulty: 'advanced',
    },
    {
      id: 'd',
      nome: 'Legacy',
      danza: 'bachata',
      stili: [],
    },
  ]
  const result = filterCatalog(entries, {
    dance: 'salsa',
    video: 'ready',
    style: 'cubana',
    difficulty: 'beginner',
    sort: 'name',
  })
  assert.deepEqual(result.map(item => item.id), ['a', 'b'])
  assert.deepEqual(filterCatalog(entries, { sort: 'newest' }).map(item => item.id), ['a', 'b', 'c', 'd'])
  assert.deepEqual(filterCatalog(entries, { sort: 'recent' }).map(item => item.id), ['b', 'a', 'c', 'd'])
  assert.deepEqual(filterCatalog(entries, { sort: 'difficulty' }).map(item => item.id), ['a', 'b', 'c', 'd'])
  assert.deepEqual(filterCatalog(entries, { difficulty: 'unset' }).map(item => item.id), ['d'])
  assert.deepEqual(entries.map(item => item.id), ['b', 'a', 'c', 'd'])
})
