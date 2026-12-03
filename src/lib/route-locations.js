function slugify(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function figureSlug(figure) {
  return slugify(figure.nome ?? '') || figure.id
}

export function legacyFigureSlug(figure) {
  return slugify([figure.danza, figure.nome].filter(Boolean).join('-')) || figure.id
}

export function browsingQuery(query = {}) {
  const result = {}
  for (const key of ['q', 'stile']) {
    if (typeof query[key] === 'string' && query[key])
      result[key] = query[key]
  }
  const allowed = {
    danza: ['salsa', 'bachata'],
    difficolta: [
      'beginner',
      'intermediate',
      'advanced',
      'unset',
    ],
    video: ['all', 'ready', 'missing'],
    ordine: [
      'catalog',
      'newest',
      'name',
      'difficulty',
      'recent',
      'favorites',
      'practiced',
    ],
    personali: ['favorites', 'practiced'],
  }
  for (const [key, values] of Object.entries(allowed)) {
    if (values.includes(query[key]))
      result[key] = query[key]
  }
  if (query.origine === 'catalogo' || query.origine === 'danza')
    result.origine = query.origine
  return result
}

export function figureLocation(figure, context) {
  const location = {
    name: 'figura',
    params: {
      danza: figure.danza,
      figura: figureSlug(figure),
    },
  }
  if (context)
    location.query = browsingQuery(context)
  return location
}

export function catalogLocation(figure, context = {}) {
  const query = browsingQuery(context)
  const dashboard = query.origine === 'catalogo'
  delete query.origine
  return dashboard
    ? {
        name: 'dashboard-section',
        params: { section: 'catalogo' },
        query,
      }
    : {
        name: 'danza',
        params: { danza: figure.danza },
        query,
      }
}
