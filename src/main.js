import { createApp } from 'vue'
import App from './App.vue'
import { client, webAnalytics } from './lib/appwrite.js'
import { router } from './router.js'
import './style.css'

createApp(App).use(router).mount('#app')

router.isReady().then(() => webAnalytics.start()).catch(err => console.error('Analytics initialization failed:', err))
let filterTimer
const removeAnalyticsHook = router.afterEach((to, from, failure) => {
  clearTimeout(filterTimer)
  const catalog = to.name === 'danza'
    || (to.name === 'dashboard-section' && to.params.section === 'catalogo')
  if (failure || !catalog || to.path !== from.path || to.fullPath === from.fullPath)
    return
  filterTimer = setTimeout(() => webAnalytics.track('catalog_filters_changed', {
    hasSearch: Boolean(to.query.q),
    filterCount: [
      'danza',
      'stile',
      'difficolta',
      'video',
      'ordine',
      'personali',
    ].filter(key => to.query[key]).length,
  }), 500)
})
const trackInstall = () => webAnalytics.track('app_installed')
window.addEventListener('appinstalled', trackInstall)
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    webAnalytics.stop()
    clearTimeout(filterTimer)
    removeAnalyticsHook()
    window.removeEventListener('appinstalled', trackInstall)
  })
}

client.ping().catch(err => console.warn('Appwrite ping failed:', err))
