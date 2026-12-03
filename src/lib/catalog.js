export const difficultyLabels = { beginner: 'Base', intermediate: 'Intermedia', advanced: 'Avanzata' }
const difficultyRank = { beginner: 1, intermediate: 2, advanced: 3 }

export function normalizeSearch(text) {
  return String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

export function filterCatalog(figures, {
  search = '',
  dance = '',
  video = 'all',
  difficulty = '',
  sort = 'catalog',
  style = '',
  personal = '',
  favoriteIds = new Set(),
  practicedIds = new Set(),
} = {}) {
  const normalize = normalizeSearch
  const query = normalize(search)
  const results = figures.filter((figure) => {
    const hasVideo = Boolean(figure.videoFileId || figure.youtubeId)
    const text = [
      figure.nome,
      ...(figure.aliases || []),
      figure.description,
    ].map(normalize).join(' ')
    return (!dance || figure.danza === dance)
      && (!style || figure.stili?.includes(style))
      && (!difficulty || (difficulty === 'unset'
        ? !figure.difficulty
        : figure.difficulty === difficulty))
      && (!query || query.split(/\s+/).every(word => text.includes(word)))
      && (video === 'all' || (video === 'ready'
        ? hasVideo
        : !hasVideo))
      && (personal !== 'favorites' || favoriteIds.has(figure.id))
      && (personal !== 'practiced' || practicedIds.has(figure.id))
  })
  const byName = (a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true, sensitivity: 'base' }) || a.id.localeCompare(b.id)
  const byCreatedAt = (a, b) => (b.$createdAt || '').localeCompare(a.$createdAt || '') || byName(a, b)
  if (sort === 'name')
    results.sort(byName)
  if (sort === 'difficulty')
    results.sort((a, b) => (difficultyRank[a.difficulty] || 4) - (difficultyRank[b.difficulty] || 4) || byName(a, b))
  if (sort === 'newest')
    results.sort(byCreatedAt)
  if (sort === 'recent')
    results.sort((a, b) => (b.$updatedAt || '').localeCompare(a.$updatedAt || '') || byName(a, b))
  if (sort === 'favorites' || sort === 'practiced') {
    const ids = sort === 'favorites'
      ? favoriteIds
      : practicedIds
    results.sort((a, b) => Number(ids.has(b.id)) - Number(ids.has(a.id)) || byName(a, b))
  }
  return results
}

export function catalogOptions(query, { favorites = false, practice = false, defaultSort = 'newest' } = {}) {
  const text = key => typeof query[key] === 'string'
    ? query[key]
    : ''
  const allowedSorts = [
    'catalog',
    'newest',
    'name',
    'difficulty',
    'recent',
    ...(favorites
      ? ['favorites']
      : []),
    ...(practice
      ? ['practiced']
      : []),
  ]
  return {
    search: text('q'),
    dance: ['salsa', 'bachata'].includes(text('danza'))
      ? text('danza')
      : '',
    style: text('stile'),
    difficulty: [
      'beginner',
      'intermediate',
      'advanced',
      'unset',
    ].includes(text('difficolta'))
      ? text('difficolta')
      : '',
    video: ['ready', 'missing'].includes(text('video'))
      ? text('video')
      : 'all',
    sort: allowedSorts.includes(text('ordine'))
      ? text('ordine')
      : defaultSort,
    personal: text('personali') === 'favorites' && favorites
      ? 'favorites'
      : text('personali') === 'practiced' && practice
        ? 'practiced'
        : '',
  }
}
