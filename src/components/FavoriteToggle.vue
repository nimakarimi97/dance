<script setup>
import { computed } from 'vue'
import { isOnline } from '../lib/online.js'
import { usePersonalCatalog } from '../lib/personal-catalog.js'
import StudioIcon from './StudioIcon.vue'

const props = defineProps({
  figure: { type: Object, required: true },
  compact: Boolean,
})
const {
  favoriteIds,
  favoriteLoading: loading,
  favoritesLoaded: loaded,
  busyIds,
  favoriteError: error,
  load,
  toggleFavorite,
} = usePersonalCatalog()
const favorite = computed(() => favoriteIds.value.has(props.figure.id))
const busy = computed(() => busyIds.value.has(props.figure.id))
</script>

<template>
  <div class="favorite-wrap" :class="{ compact }">
    <button
      class="favorite-button" :class="{ saved: favorite }" type="button" :aria-pressed="loaded ? favorite : undefined"
      :aria-label="`${favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}: ${figure.nome}`"
      :title="favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'" :aria-busy="loading || busy"
      :disabled="loading || busy || !loaded || !isOnline" @click="toggleFavorite(figure.id)"
    >
      <StudioIcon name="bookmark" />
      <span v-if="!compact">{{ favorite ? 'Nei preferiti' : 'Aggiungi ai preferiti' }}</span>
    </button>
    <template v-if="!compact && error">
      <p role="alert">
        {{ error }}
      </p>
      <button v-if="!loaded" class="btn" type="button" :disabled="loading || !isOnline" @click="load(true)">
        Riprova
      </button>
    </template>
  </div>
</template>

<style scoped>
.favorite-wrap {
  min-width: 0;
}
.favorite-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-width: 44px;
  min-height: 44px;
  padding: 0.5rem 0.85rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--ink-2);
  color: var(--text);
  font-size: 0.85rem;
  font-weight: 650;
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease;
}
.favorite-button:hover:not(:disabled),
.favorite-button.saved {
  border-color: var(--brand-text);
  background: var(--brand-soft);
  color: var(--brand-text);
}
.favorite-button.saved :deep(.studio-icon) {
  fill: currentColor;
}
.favorite-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.favorite-wrap p {
  margin: 0.5rem 0;
  color: var(--muted);
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}
.compact .favorite-button {
  width: 44px;
  padding: 0;
  border-radius: 0.8rem;
}
</style>
