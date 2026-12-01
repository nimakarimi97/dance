import { watch } from 'vue'
import { currentUser } from './auth.js'
import { isFeatureEnabled } from '../config/features.js'
import { practiceRequest } from './practice-api.js'
import { createPersonalCatalog } from './personal-state.js'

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
