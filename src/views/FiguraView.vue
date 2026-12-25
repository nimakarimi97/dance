<script setup>
import { gsap } from 'gsap'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import FavoriteToggle from '../components/FavoriteToggle.vue'
import FigurePractice from '../components/FigurePractice.vue'
import FigureShare from '../components/FigureShare.vue'
import ProtectedMedia from '../components/ProtectedMedia.vue'
import StudioIcon from '../components/StudioIcon.vue'
import StudioLoader from '../components/StudioLoader.vue'
import { isFeatureEnabled } from '../config/features.js'
import { figures, findDance, findFigureByRouteValue, getFiguresForDance, useFigureCatalog } from '../data/danze.js'
import { currentUser } from '../lib/auth.js'
import { catalogOptions, difficultyLabels, filterCatalog } from '../lib/catalog.js'
import { recordFigureView } from '../lib/figures.js'
import { canAnimate } from '../lib/motion.js'
import { isOnline } from '../lib/online.js'
import { usePersonalCatalog } from '../lib/personal-catalog.js'
import { catalogLocation, figureLocation } from '../lib/route-locations.js'

const props = defineProps({
  danza: { type: String, default: '' },
  figura: { type: String, required: true },
})
const practiceEnabled = isFeatureEnabled('practice')
const favoritesEnabled = isFeatureEnabled('favorites')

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

const currentFigure = computed(() => findFigureByRouteValue(props.figura, props.danza))
const dance = computed(() => (currentFigure.value
  ? findDance(currentFigure.value.danza)
  : null))
const figureStyles = computed(() =>
  currentFigure.value && dance.value
    ? currentFigure.value.stili
        .map(styleId => dance.value.stili.find(style => style.id === styleId))
        .filter(Boolean)
    : [],
)

const fromCatalog = computed(() => route.query.origine === 'catalogo')
const hasContext = computed(() => fromCatalog.value || route.query.origine === 'danza')
const options = computed(() => catalogOptions(route.query, {
  favorites: favoritesAvailable.value,
  practice: practiceAvailable.value,
  defaultSort: fromCatalog.value ? 'recent' : 'newest',
}))
const personalRequired = computed(() => Boolean(hasContext.value
  && (options.value.personal || ['favorites', 'practiced'].includes(options.value.sort))))
const navigationReady = computed(() => !hasContext.value || isReady(options.value.personal, options.value.sort))
const matchingFigures = computed(() => {
  if (!currentFigure.value)
    return []
  const source = fromCatalog.value
    ? figures.value
    : getFiguresForDance(currentFigure.value.danza)
  return hasContext.value
    ? filterCatalog(source, {
        ...options.value,
        dance: fromCatalog.value ? options.value.dance : currentFigure.value.danza,
        favoriteIds: favoriteIds.value,
        practicedIds: practicedIds.value,
      })
    : source
})
const outsideResults = computed(() => currentFigure.value
  && !matchingFigures.value.some(figure => figure.id === currentFigure.value.id))
const otherFigures = computed(() => {
  if (!currentFigure.value)
    return []
  // Keep the open figure as an anchor if a bookmark change removes it from the active filter.
  return outsideResults.value
    ? [currentFigure.value, ...matchingFigures.value]
    : matchingFigures.value
})
const backLocation = computed(() => catalogLocation(currentFigure.value, hasContext.value
  ? route.query
  : {}))
const currentIndex = computed(() => otherFigures.value.findIndex(figure => figure.id === currentFigure.value?.id))
const previousFigure = computed(() => (currentIndex.value > 0
  ? otherFigures.value[currentIndex.value - 1]
  : null))
const nextFigure = computed(() =>
  currentIndex.value >= 0 && currentIndex.value < otherFigures.value.length - 1
    ? otherFigures.value[currentIndex.value + 1]
    : null,
)

watch(
  [
    currentFigure,
    () => route.meta.legacyFigureRoute,
  ],
  ([figure, isLegacyRoute]) => {
    if (figure && isLegacyRoute)
      router.replace(figureLocation(figure, route.query))
  },
  { immediate: true },
)

const videoId = computed(() => currentFigure.value?.youtubeId ?? null)
const youtubeLink = computed(() => (videoId.value
  ? `https://www.youtube.com/watch?v=${videoId.value}`
  : null))

const root = ref(null)
let animationContext = null

function animate() {
  if (!canAnimate() || !root.value?.querySelector('.player'))
    return
  gsap.fromTo(
    '.player',
    { opacity: 0, y: 30, scale: 0.97 },
    {
      opacity: 1,
      y: 0,
      scale: 1,
      duration: 0.8,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
    },
  )
  gsap.from('.fig-title > *', {
    opacity: 0,
    y: 20,
    duration: 0.6,
    stagger: 0.08,
    delay: 0.2,
  })
  if (root.value.querySelector('.pager-link')) {
    gsap.from('.pager-link', {
      opacity: 0,
      y: 20,
      duration: 0.6,
      stagger: 0.1,
      delay: 0.5,
      clearProps: 'transform,opacity',
    })
  }
}

onMounted(async () => {
  await nextTick()
  animationContext = gsap.context(animate, root.value)
})

watch(currentFigure, async (figure) => {
  if (!figure)
    return
  await nextTick()
  animationContext?.add(animate)
})

watch(
  () => currentFigure.value?.id,
  (figureId) => {
    const userId = currentUser.value?.$id
    if (figureId)
      recordFigureView(figureId, userId)
  },
  { immediate: true },
)

onBeforeUnmount(() => animationContext?.revert())
</script>

<template>
  <main ref="root" class="figura container" :data-dance="currentFigure?.danza">
    <StudioLoader v-if="loading" class="state" label="Caricamento figura…" hide-label />

    <section v-else-if="error" class="state" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="btn" @click="retry">
        Riprova
      </button>
    </section>
    <template v-else-if="currentFigure && dance">
      <nav class="crumbs" aria-label="Percorso">
        <RouterLink :to="backLocation" class="back">
          <span aria-hidden="true">←</span> {{ fromCatalog ? 'Torna al catalogo' : `Tutte le figure di ${dance.nome}` }}
        </RouterLink>
      </nav>

      <header class="fig-title">
        <h1 class="script">
          {{ currentFigure.nome }}
        </h1>
        <div class="tags">
          <span class="tag tag-dance">{{ dance.nome }}</span>
          <span v-for="style in figureStyles" :key="style.id" class="tag">{{ style.nome }}</span>
        </div>
      </header>

      <p v-if="currentFigure.aliases?.length">
        Altri nomi: {{ currentFigure.aliases.join(', ') }}
      </p>
      <p v-if="currentFigure.description" class="figure-description">
        {{ currentFigure.description }}
      </p>
      <div class="figure-toolbar">
        <div v-if="difficultyLabels[currentFigure.difficulty]" class="figure-difficulty" :data-level="currentFigure.difficulty">
          <StudioIcon :name="`difficulty-${currentFigure.difficulty}`" />
          <span>{{ difficultyLabels[currentFigure.difficulty] }}</span>
        </div>
        <FavoriteToggle v-if="currentUser && favoritesEnabled" :figure="currentFigure" class="toolbar-favorite" />
      </div>
      <div class="player" :class="{ 'player-placeholder': !videoId && !currentFigure.videoFileId }">
        <ProtectedMedia
          v-if="currentFigure.videoFileId" :file-id="currentFigure.videoFileId" kind="video"
          :title="`Video: ${currentFigure.nome}`"
        />
        <div v-else-if="videoId" class="youtube-frame-wrap">
          <iframe
            :src="`https://www.youtube-nocookie.com/embed/${videoId}?hl=it&cc_lang_pref=it&rel=0&playsinline=1`"
            :title="`Video: ${currentFigure.nome}`"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"
          />
        </div>
        <div v-else class="placeholder-body">
          <p class="script">
            Video in arrivo
          </p>
          <p class="placeholder-note">
            Per ora puoi provare la figura con le altre {{ dance.nome }}.
          </p>
        </div>
      </div>

      <p v-if="videoId && !currentFigure.videoFileId && !isOnline" class="video-note" role="status">
        Sei offline: il video non si carica. Riprova quando torni online.
      </p>
      <a
        v-else-if="youtubeLink && !currentFigure.videoFileId" :href="youtubeLink" class="video-note yt" target="_blank"
        rel="noopener"
      >
        Il video non parte? Aprilo su YouTube
      </a>
      <FigureShare :key="currentFigure.id" :figure="currentFigure" />

      <ProtectedMedia
        v-if="currentFigure.imageFileId" :file-id="currentFigure.imageFileId" kind="image"
        :title="currentFigure.nome"
      />
      <FigurePractice v-if="currentUser && practiceEnabled" :key="currentFigure.id" :figure="currentFigure" />
      <div v-if="personalRequired && personalError" role="alert">
        <p>{{ personalError }}</p>
        <button type="button" class="btn" :disabled="personalLoading || !isOnline" @click="loadPersonal(true)">
          Riprova
        </button>
      </div>
      <p v-if="personalRequired && personalLoading" role="status">
        Caricamento delle tue figure…
      </p>
      <p v-if="navigationReady && outsideResults" class="position" role="status">
        Questa figura non è più nei risultati. Puoi continuare con le altre figure.
      </p>
      <nav v-if="navigationReady" class="pager" aria-label="Figure precedenti e successive">
        <RouterLink
          v-if="previousFigure" :to="figureLocation(previousFigure, hasContext ? route.query : undefined)"
          class="pager-link"
        >
          <span class="pager-hint">Precedente</span>
          <span class="pager-name">{{ previousFigure.nome }}</span>
        </RouterLink>
        <span v-else />
        <RouterLink
          v-if="nextFigure" :to="figureLocation(nextFigure, hasContext ? route.query : undefined)"
          class="pager-link next"
        >
          <span class="pager-hint">Prossima</span>
          <span class="pager-name">{{ nextFigure.nome }}</span>
        </RouterLink>
      </nav>
      <p v-if="navigationReady" class="position">
        Figura {{ currentIndex + 1 }} di {{ otherFigures.length }}
      </p>
    </template>

    <section v-else class="state">
      <h1 class="script">
        Figura non trovata
      </h1>
      <p>Questa figura non esiste o è stata spostata. Scegline un’altra dalla home.</p>
      <RouterLink to="/" class="btn btn-primary">Torna alla home</RouterLink>
    </section>
  </main>
</template>

<style scoped>
.figura {
  padding: clamp(0.75rem, 4vw, 2.5rem) 0 1rem;
  max-width: 960px;
}

.figure-description {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.figure-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.65rem;
  margin-block: 1.25rem 0.85rem;
}
.toolbar-favorite {
  margin-left: auto;
}

.figure-difficulty {
  --level: var(--muted);
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 44px;
  padding: 0.35rem 0.85rem 0.35rem 0.7rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--level) 14%, transparent);
  color: var(--level);
  font-size: 0.9rem;
  font-weight: 650;
  letter-spacing: 0.01em;
}

.figure-difficulty[data-level='beginner'] {
  --level: var(--success);
}
.figure-difficulty[data-level='intermediate'] {
  --level: var(--warning);
}
.figure-difficulty[data-level='advanced'] {
  --level: var(--brand-text);
}
.figure-difficulty :deep(.studio-icon) {
  width: 1rem;
  height: 1rem;
}

.back {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: var(--touch);
  color: var(--muted);
  text-decoration: none;
}

.back:hover {
  color: var(--text);
}

.fig-title {
  margin: 0.5rem 0 1.25rem;
}

.fig-title h1 {
  font-size: clamp(2.6rem, 8vw, 4rem);
  font-weight: 700;
  line-height: 1.1;
  padding-bottom: 0.1em;
  background: var(--grad-text);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  overflow-wrap: anywhere;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.6rem;
}

.tag-dance {
  background: var(--brand-soft);
  border-color: var(--brand-text);
  color: var(--brand-text);
  font-weight: 700;
}

.player {
  position: relative;
  border-radius: 1.25rem;
  background: #000;
  box-shadow: var(--shadow);
  border: 1px solid var(--line);
}

.player-placeholder {
  aspect-ratio: 16 / 9;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: var(--ink-2);
}

.youtube-frame-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: inherit;
  background: #000;
}

.youtube-frame-wrap iframe {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}

.placeholder-body {
  text-align: center;
}

.placeholder-body .script {
  margin: 0;
  font-size: 2.4rem;
  color: var(--gold);
}

.placeholder-note {
  margin: 0.25rem 0 0;
  color: var(--muted);
}

.video-note {
  display: inline-flex;
  align-items: center;
  min-height: var(--touch);
  margin: 0.5rem 0 0;
  color: var(--muted);
  font-size: 0.95rem;
}

.yt {
  color: var(--text);
}

.pager {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.pager-link {
  display: grid;
  gap: 0.1rem;
  min-height: 4.5rem;
  padding: 0.8rem 1.1rem;
  border: 1px solid var(--line);
  border-radius: 0.9rem;
  background: var(--ink-2);
  text-decoration: none;
  transition: background-color 0.2s;
}

.pager-link:hover {
  background: var(--ink-3);
  border-color: var(--line);
}

.pager-link.next {
  grid-column: 2;
  text-align: right;
  border-right: 6px solid var(--accent-text);
}

.pager-link:not(.next) {
  border-left: 6px solid var(--accent-text);
}

.pager-hint {
  font-size: 0.875rem;
  color: var(--muted);
}

.pager-name {
  font-family: 'Caveat', cursive;
  font-size: 1.9rem;
  font-weight: 700;
  line-height: 1.1;
  overflow-wrap: anywhere;
}

.position {
  margin: 1rem 0 0;
  text-align: center;
  color: var(--muted);
  font-size: 0.9rem;
}
</style>
