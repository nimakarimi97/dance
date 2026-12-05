import assert from 'node:assert/strict'
import { it } from 'node:test'
import { catalogOptions, filterCatalog } from '../src/lib/catalog.js'
import { browsingQuery, catalogLocation, figureLocation, figureSlug, legacyFigureSlug } from '../src/lib/route-locations.js'

it('figure routes use a normalized name slug scoped to its dance', () => {
  const figure = { id: 'figure-1', nome: 'Dile que sí!', danza: 'salsa' }

  assert.equal(figureSlug(figure), 'dile-que-si')
  assert.deepEqual(figureLocation(figure), {
    name: 'figura',
    params: { danza: 'salsa', figura: 'dile-que-si' },
  })
})

it('figure routes fall back to the ID when the name has no slug', () => {
  const figure = { id: 'figure-2', nome: '!!!', danza: 'bachata' }

  assert.equal(figureSlug(figure), 'figure-2')
  assert.equal(legacyFigureSlug(figure), 'bachata')
})

it('figure navigation and catalog return preserve supported filters without accepting redirect URLs', () => {
  const figure = { id: 'one', nome: 'Enchufla', danza: 'salsa' }
  const context = {
    origine: 'catalogo',
    q: 'giro',
    danza: 'salsa',
    ordine: 'name',
    personali: 'favorites',
    redirect: 'https://example.com',
    video: ['ready'],
    difficolta: 'unknown',
  }
  const query = {
    q: 'giro',
    danza: 'salsa',
    ordine: 'name',
    personali: 'favorites',
    origine: 'catalogo',
  }
  assert.deepEqual(figureLocation(figure, context).query, query)
  assert.deepEqual(catalogLocation(figure, context), {
    name: 'dashboard-section',
    params: { section: 'catalogo' },
    query: {
      q: 'giro',
      danza: 'salsa',
      ordine: 'name',
      personali: 'favorites',
    },
  })
  assert.deepEqual(catalogLocation(figure, { ...context, origine: 'https://example.com' }), {
    name: 'danza',
    params: { danza: 'salsa' },
    query: {
      q: 'giro',
      danza: 'salsa',
      ordine: 'name',
      personali: 'favorites',
    },
  })
  assert.deepEqual(browsingQuery({
    ordine: ['name'],
    personali: 'unknown',
    token: 'secret',
  }), {})
  assert.equal('query' in figureLocation(figure), false)
})

it('carried dance context yields the same filtered order for previous and next figures', () => {
  const figures = [
    {
      id: 'a',
      nome: 'Figura 10',
      danza: 'salsa',
      stili: ['cubana'],
    },
    {
      id: 'b',
      nome: 'Figura 2',
      danza: 'salsa',
      stili: ['cubana'],
    },
    {
      id: 'c',
      nome: 'Figura 1',
      danza: 'salsa',
      stili: ['portoricana'],
    },
  ]
  const route = figureLocation(figures[1], {
    origine: 'danza',
    q: 'figura',
    stile: 'cubana',
    ordine: 'name',
  })
  const matches = filterCatalog(figures, catalogOptions(route.query))
  assert.deepEqual(matches.map(figure => figure.id), ['b', 'a'])
  assert.equal(matches[1].id, 'a')
  assert.deepEqual(catalogLocation(matches[1], route.query), {
    name: 'danza',
    params: { danza: 'salsa' },
    query: { q: 'figura', stile: 'cubana', ordine: 'name' },
  })
})
