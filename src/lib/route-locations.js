function slugify(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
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

export function figureLocation(figure) {
  return { name: 'figura', params: { danza: figure.danza, figura: figureSlug(figure) } }
}
