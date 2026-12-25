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

// Defer the Appwrite health ping until the browser is idle: it is only a
// diagnostic, and the first real API call proves connectivity anyway.
const pingWhenIdle = () => client.ping().catch(err => console.warn('Appwrite ping failed:', err))
if ('requestIdleCallback' in window)
  requestIdleCallback(pingWhenIdle, { timeout: 10000 })
else
  setTimeout(pingWhenIdle, 5000)

// Report uncaught client errors to the existing Appwrite analytics
// (message only, capped and de-duplicated; no stack traces or user data).
const reportedErrors = new Set()
function reportClientError(message) {
  const text = String(message || 'Unknown error').slice(0, 255)
  if (reportedErrors.has(text) || reportedErrors.size >= 5)
    return
  reportedErrors.add(text)
  webAnalytics.track('client_error', { message: text })
}
window.addEventListener('error', event => reportClientError(event.message))
window.addEventListener('unhandledrejection', event => reportClientError(event.reason?.message || event.reason))
