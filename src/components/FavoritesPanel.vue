<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { isOnline } from '../lib/online.js'
import { usePersonalCatalog } from '../lib/personal-catalog.js'
import { figureLocation } from '../lib/route-locations.js'
import FavoriteToggle from './FavoriteToggle.vue'
import StudioIcon from './StudioIcon.vue'
import StudioLoader from './StudioLoader.vue'

const props = defineProps({
  figures: { type: Array, required: true },
  catalogLoading: Boolean,
  catalogError: { type: String, default: '' },
})
const { favoriteIds, favoriteLoading: loading, favoriteError: error, load } = usePersonalCatalog()
const favorites = computed(() => props.figures.filter(figure => favoriteIds.value.has(figure.id)))
</script>

<template>
  <section class="favorites-panel" aria-labelledby="favorites-title">
    <h2 id="favorites-title">
      <StudioIcon name="bookmark" /> I tuoi preferiti
    </h2>
    <StudioLoader v-if="loading" block label="Caricamento dei preferiti…" hide-label />
    <p v-if="error" role="alert">
      {{ error }}
    </p>
    <button v-if="error" class="btn" type="button" :disabled="loading || !isOnline" @click="load(true)">
      Riprova
    </button>
    <StudioLoader v-if="!loading && !error && catalogLoading" block label="Caricamento catalogo…" hide-label />
    <p v-else-if="!loading && !error && catalogError" role="alert">
      Catalogo non disponibile: {{ catalogError }}
    </p>
    <ul v-else-if="!loading && !error && favorites.length">
      <li v-for="figure in favorites" :key="figure.id">
        <RouterLink :to="figureLocation(figure)">{{ figure.nome }}</RouterLink>
        <FavoriteToggle :figure="figure" compact />
      </li>
    </ul>
    <p v-else-if="!loading && !error">
      Ancora nessun preferito. Tocca il segnalibro su una figura per salvarla qui.
    </p>
  </section>
</template>

<style scoped>
.favorites-panel {
  display: grid;
  gap: 1rem;
  padding: clamp(1rem, 3vw, 1.5rem);
  background: var(--studio-panel);
  border: 1px solid var(--studio-line);
  border-radius: 1rem;
}
h2 {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 1.25rem;
}
p {
  color: var(--studio-muted);
}
ul {
  padding: 0;
  margin: 0;
  list-style: none;
}
li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 3.5rem;
  border-bottom: 1px solid var(--studio-line);
}
li a {
  display: flex;
  align-items: center;
  flex: 1;
  min-height: 3rem;
  font-weight: 600;
}
</style>
