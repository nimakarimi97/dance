import assert from 'node:assert/strict'
import { test } from 'node:test'
import { figureLocation, figureSlug, legacyFigureSlug } from '../src/lib/route-locations.js'

test('figure routes use a normalized name slug scoped to its dance', () => {
  const figure = { id: 'figure-1', nome: 'Dile que sí!', danza: 'salsa' }

  assert.equal(figureSlug(figure), 'dile-que-si')
  assert.deepEqual(figureLocation(figure), {
    name: 'figura',
    params: { danza: 'salsa', figura: 'dile-que-si' },
  })
})

test('figure routes fall back to the ID when the name has no slug', () => {
  const figure = { id: 'figure-2', nome: '!!!', danza: 'bachata' }

  assert.equal(figureSlug(figure), 'figure-2')
  assert.equal(legacyFigureSlug(figure), 'bachata')
})
