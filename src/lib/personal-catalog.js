import { watch } from 'vue'
import { isFeatureEnabled } from '../config/features.js'
import { currentUser } from './auth.js'
import { createPersonalCatalog } from './personal-state.js'
import { practiceRequest } from './practice-api.js'

const personal = createPersonalCatalog({
  user: currentUser,
  request: practiceRequest,
  favoritesEnabled: isFeatureEnabled('favorites'),
  practiceEnabled: isFeatureEnabled('practice'),
})

export function usePersonalCatalog() {
  watch(() => currentUser.value?.$id, () => personal.load(), { immediate: true })
  return personal
}
