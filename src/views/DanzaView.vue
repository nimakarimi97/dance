<script setup>
import { gsap } from 'gsap'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import FavoriteToggle from '../components/FavoriteToggle.vue'
import StudioIcon from '../components/StudioIcon.vue'
import StudioLoader from '../components/StudioLoader.vue'
import { findDance, getFiguresForDance, useFigureCatalog } from '../data/danze.js'
import { ANALYTICS_EVENTS } from '../lib/analytics.js'
import { currentUser } from '../lib/auth.js'
import { catalogOptions, difficultyLabels, filterCatalog } from '../lib/catalog.js'
import { recordAnalyticsEvent } from '../lib/figures.js'
import { canAnimate } from '../lib/motion.js'
import { isOnline } from '../lib/online.js'
import { usePersonalCatalog } from '../lib/personal-catalog.js'
import { figureLocation } from '../lib/route-locations.js'

const props = defineProps({
  danza: { type: String, required: true },
})
const route = useRoute()
const router = useRouter()
const { loading, error, retry } = useFigureCatalog()
const {
  favoriteIds,
  practicedIds,
  favoritesAvailable,
  practiceAvailable,
  loading: personalLoading,
  error: personalError,
  load: loadPersonal,
  isReady,
} = usePersonalCatalog()
const options = computed(() => catalogOptions(route.query, {
  favorites: favoritesAvailable.value,
  practice: practiceAvailable.value,
}))

const dance = computed(() => findDance(props.danza))
const danceFigures = computed(() => getFiguresForDance(props.danza))

const activeStyle = computed(() => options.value.style)
const searchText = ref(typeof route.query.q === 'string'
  ? route.query.q
  : '')
const difficulty = computed(() => options.value.difficulty)
const sort = computed(() => options.value.sort)
const personal = computed(() => options.value.personal)
const personalRequired = computed(() => Boolean(personal.value || ['favorites', 'practiced'].includes(sort.value)))
const resultsReady = computed(() => !loading.value && !error.value && isReady(personal.value, sort.value))
const hasFilters = computed(() => Boolean(activeStyle.value || searchText.value.trim() || difficulty.value || sort.value !== 'newest' || personal.value))

const filteredFigures = computed(() => filterCatalog(danceFigures.value, {
  ...options.value,
  video: 'all',
  dance: props.danza,
  search: searchText.value,
  favoriteIds: favoriteIds.value,
  practicedIds: practicedIds.value,
}))

const countLabel = computed(() => {
  const n = filteredFigures.value.length
  return `${n} ${n === 1
    ? 'figura'
    : 'figure'}`
})

function styleName(id) {
  return dance.value?.stili.find(style => style.id === id)?.nome
}

function trackFigureClick(figureId) {
  const userId = currentUser.value?.$id
  if (!userId)
    return
  recordAnalyticsEvent({
    eventType: ANALYTICS_EVENTS.FIGURE_CARD_CLICK,
    figureId,
    eventTarget: figureId,
    userId,
  })
}

function updateQuery(patch) {
  const query = {
    ...route.query,
    ...patch,
  }
  Object.keys(query).forEach((k) => {
    if (!query[k])
      delete query[k]
  })
  router.replace({ query })
}

function selectStyle(id) {
  updateQuery({
    stile: activeStyle.value === id
      ? undefined
      : id,
  })
}

let searchTimer = null
function onSearch() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => updateQuery({ q: searchText.value.trim() || undefined }), 250)
}

function resetFilters() {
  clearTimeout(searchTimer)
  searchText.value = ''
  updateQuery({
    stile: undefined,
    q: undefined,
    difficolta: undefined,
    video: undefined,
    ordine: undefined,
    personali: undefined,
  })
}

watch(() => route.query.q, (value) => {
  searchText.value = typeof value === 'string'
    ? value
    : ''
})

// The same component instance is reused when switching dance, so resync the search box.
watch(
  () => props.danza,
  () => {
    clearTimeout(searchTimer)
    searchText.value = typeof route.query.q === 'string'
      ? route.query.q
      : ''
  },
)

const root = ref(null)
let animationContext = null

function animateGrid() {
  if (!canAnimate() || !root.value?.querySelector('.figure-item'))
    return
  gsap.fromTo(
    '.figure-item',
    { opacity: 0, y: 30, scale: 0.96 },
    {
      opacity: 1,
      y: 0,
      scale: 1,
      duration: 0.5,
      ease: 'power3.out',
      stagger: 0.05,
      clearProps: 'transform,opacity',
    },
  )
}

onMounted(async () => {
  await nextTick()
  if (!canAnimate())
    return
  animationContext = gsap.context(() => {
    gsap.from('.danza-header > *', {
      opacity: 0,
      y: 24,
      duration: 0.7,
      stagger: 0.1,
      ease: 'power3.out',
    })
    gsap.from('.controls > *', {
      opacity: 0,
      y: 16,
      duration: 0.5,
      stagger: 0.08,
      delay: 0.25,
      clearProps: 'transform,opacity',
    })
    animateGrid()
  }, root.value)
})

// Replay the entrance only when the visible set changes, not on every keystroke.
watch(
  () => filteredFigures.value.map(figure => figure.id).join(),
  async () => {
    await nextTick()
    animateGrid()
  },
)

onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  animationContext?.revert()
})
</script>

<template>
  <main ref="root" class="danza container" :data-dance="danza">
    <template v-if="dance">
      <header class="danza-header">
        <h1 class="danza-title script">
          {{ dance.nome }}
        </h1>
        <p class="danza-desc">
          {{ dance.descrizione }}
        </p>
      </header>

      <div class="controls">
        <label class="search">
          <span class="visually-hidden">Cerca una figura</span>
          <StudioIcon name="search" aria-hidden="true" />
          <input
            v-model="searchText" type="search" name="figura" autocomplete="off" enterkeyhint="search"
            placeholder="Cerca, ad esempio Enchufla…" @input="onSearch"
          >
        </label>

        <div class="stili" role="group" aria-label="Filtra per stile">
          <button
            v-for="style in dance.stili" :key="style.id" type="button" class="chip"
            :class="{ active: activeStyle === style.id }" :aria-pressed="activeStyle === style.id"
            @click="selectStyle(style.id)"
          >
            {{ style.nome }}
          </button>
        </div>
      </div>

      <details class="advanced-filters">
        <summary>
          <StudioIcon name="filters" />Filtri e ordine
        </summary>
        <div class="extra-filters">
          <label v-if="favoritesAvailable || practiceAvailable">Le mie figure
            <select :value="personal" @change="updateQuery({ personali: $event.target.value })">
              <option value="">Tutte</option>
              <option v-if="favoritesAvailable" value="favorites">Solo preferiti</option>
              <option v-if="practiceAvailable" value="practiced">Già praticate</option>
            </select>
          </label>
          <label>Difficoltà
            <select :value="difficulty" @change="updateQuery({ difficolta: $event.target.value })">
              <option value="">Tutte</option>
              <option v-for="(label, value) in difficultyLabels" :key="value" :value="value">{{ label }}</option>
              <option value="unset">Non indicata</option>
            </select>
          </label>
          <label>Ordina
            <select :value="sort" @change="updateQuery({ ordine: $event.target.value })">
              <option value="newest">Più recenti</option>
              <option value="name">Nome A–Z</option>
              <option value="difficulty">Difficoltà crescente</option>
              <option value="recent">Aggiornate di recente</option>
              <option v-if="favoritesAvailable" value="favorites">Preferiti prima</option>
              <option v-if="practiceAvailable" value="practiced">Già praticate prima</option>
            </select>
          </label>
        </div>
      </details>

      <div v-if="personalError" class="personal-feedback" role="alert">
        <p>{{ personalError }}</p>
        <button type="button" class="btn" :disabled="personalLoading || !isOnline" @click="loadPersonal(true)">
          Riprova
        </button>
      </div>
      <p v-if="personalRequired && personalLoading" role="status">
        Caricamento delle tue figure…
      </p>
      <StudioLoader v-if="loading" label="Caricamento figure…" hide-label />

      <section v-else-if="error" class="state" role="alert">
        <p>{{ error }}</p>
        <button type="button" class="btn" @click="retry">
          Riprova
        </button>
      </section>
      <div v-else-if="resultsReady" class="result-summary">
        <p class="count" role="status">
          {{ countLabel }}
        </p>
        <button v-if="hasFilters" type="button" class="reset-filters" @click="resetFilters">
          Rimuovi filtri
        </button>
      </div>

      <ul v-if="resultsReady && filteredFigures.length" class="grid">
        <li v-for="figure in filteredFigures" :key="figure.id" class="figure-item">
          <RouterLink
            :to="figureLocation(figure, { ...route.query, q: searchText.trim(), origine: 'danza' })" class="figura-card"
            :class="{ 'has-bookmark': favoritesAvailable }"
            @click="trackFigureClick(figure.id)"
          >
            <span class="figura-nome">{{ figure.nome }}</span>
            <span class="figura-metadata">
              <span v-if="difficultyLabels[figure.difficulty]" class="difficulty-tag" :data-level="figure.difficulty">
                <StudioIcon :name="`difficulty-${figure.difficulty}`" />{{ difficultyLabels[figure.difficulty] }}
              </span>
              <span v-for="styleId in figure.stili" :key="styleId" class="tag">{{ styleName(styleId) }}</span>
            </span>
            <span v-if="!figure.youtubeId && !figure.videoFileId" class="figura-stato">
              <StudioIcon name="clock" />Video in arrivo
            </span>
          </RouterLink>
          <FavoriteToggle v-if="favoritesAvailable" class="card-bookmark" :figure="figure" compact />
        </li>
      </ul>

      <section v-else-if="resultsReady" class="state">
        <h2 class="script">
          Nessuna figura trovata
        </h2>
        <p>Prova con un altro nome oppure togli i filtri per vedere tutte le figure di {{ dance.nome }}.</p>
        <button v-if="hasFilters" type="button" class="btn btn-primary" @click="resetFilters">
          Mostra tutte le figure
        </button>
      </section>
    </template>

    <section v-else class="state">
      <h1 class="script">
        Danza non trovata
      </h1>
      <p>Questa danza non esiste. Scegline una dalla home.</p>
      <RouterLink to="/" class="btn btn-primary">Torna alla home</RouterLink>
    </section>
  </main>
</template>

<style scoped>
.advanced-filters {
  margin-block: 0.75rem;
}

.advanced-filters summary {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: fit-content;
  min-height: 44px;
  font-weight: 600;
}

.advanced-filters summary::after {
  content: '+';
  margin-left: 0.5rem;
}

.advanced-filters[open] summary::after {
  content: '-';
}

.extra-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-block: 1rem;
}

.extra-filters label {
  flex: 1 1 9rem;
  display: grid;
  gap: 0.4rem;
}

.extra-filters select {
  width: 100%;
  min-width: 0;
  min-height: 3rem;
  padding: 0.6rem;
  font: inherit;
  background: var(--ink-2);
  color: var(--text);
  border: 1px solid var(--input-line);
  border-radius: 0.6rem;
}

.danza {
  padding: clamp(1.5rem, 5vw, 3rem) 0 1rem;
}

.danza-header {
  margin-bottom: 1.5rem;
}

.danza-title {
  font-size: clamp(4.5rem, 16vw, 7.5rem);
  font-weight: 700;
  line-height: 1;
  padding-bottom: 0.1em;
  background: var(--grad-text);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.danza-desc {
  margin: 0.5rem 0 0;
  color: var(--muted);
  font-size: 1.1rem;
  max-width: 56ch;
}

.controls {
  display: grid;
  gap: 0.75rem;
  padding: 1.25rem;
  border-radius: 1rem;
  background: var(--ink-2);
  border: 1px solid var(--line);
}

.stili {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.stili .chip {
  flex: none;
}

.search {
  position: relative;
  display: flex;
  align-items: center;
}

.search > .studio-icon {
  position: absolute;
  left: 1rem;
  width: 1.1rem;
  height: 1.1rem;
  color: var(--muted);
  pointer-events: none;
}

.search input {
  width: 100%;
  min-height: 3rem;
  padding: 0.6rem 1.1rem 0.6rem 2.8rem;
  border-radius: 999px;
  border: 1px solid var(--input-line);
  background: var(--input-bg);
  color: var(--text);
  font-size: 1rem;
}

.search input:focus {
  border-color: var(--accent-text);
}

.search input::placeholder {
  color: var(--muted);
}

.count {
  color: var(--muted);
  font-size: 0.95rem;
  margin: 1rem 0 0.75rem;
}

.result-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.reset-filters {
  min-height: 44px;
  padding: 0.5rem;
  border: 0;
  background: none;
  color: var(--brand-text);
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}

.grid {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
  gap: 0.85rem;
}

.figure-item {
  position: relative;
  min-width: 0;
}
.card-bookmark {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
}

.figura-card {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  height: 100%;
  min-height: 144px;
  padding: 1.15rem;
  border: 1px solid var(--line);
  border-radius: 1.1rem;
  text-decoration: none;
  background: var(--ink-2);
  transition:
    background-color 0.2s,
    border-color 0.2s;
}

.figure-item:hover .figura-card,
.figure-item:focus-within .figura-card {
  background: var(--ink-3);
  border-color: var(--accent-text);
}

.has-bookmark .figura-nome {
  padding-right: 2.9rem;
}

.figura-nome {
  font-family: 'Caveat', cursive;
  font-size: clamp(1.9rem, 5vw, 2.3rem);
  font-weight: 700;
  line-height: 1.1;
  overflow-wrap: anywhere;
}

.figura-metadata {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: auto;
  align-items: center;
}

.figura-metadata .tag {
  font-size: 0.75rem;
  padding: 0.2rem 0.55rem;
}
.difficulty-tag {
  --level: var(--muted);
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--level) 12%, transparent);
  color: var(--level);
  font-size: 0.75rem;
  font-weight: 650;
}
.difficulty-tag[data-level='beginner'] {
  --level: var(--success);
}
.difficulty-tag[data-level='intermediate'] {
  --level: var(--warning);
}
.difficulty-tag[data-level='advanced'] {
  --level: var(--brand-text);
}
.difficulty-tag :deep(.studio-icon) {
  width: 0.9rem;
  height: 0.9rem;
}
.personal-feedback {
  margin-block: 1rem;
}

.figura-stato {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
  color: var(--muted);
}

@media (min-width: 760px) {
  .controls {
    grid-template-columns: minmax(0, 340px) minmax(0, 1fr);
    align-items: center;
    column-gap: 1rem;
    padding-inline: 1.5rem;
  }
}

@media (max-width: 759px) {
  .controls {
    padding: 1rem;
  }
}
</style>
