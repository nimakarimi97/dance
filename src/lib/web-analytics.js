import { Tracking } from 'appwrite'

const CAMPAIGN_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
]
const PROP_KEYS = new Set([
  'figureId',
  'target',
  'method',
  'favorite',
  'figureCount',
  'hasSearch',
  'filterCount',
  'hostname',
  'href',
  'filename',
  'extension',
  'message',
])

function cleanUrl(value, campaigns = false) {
  const url = new URL(value)
  const query = new URLSearchParams()
  if (campaigns) {
    for (const key of CAMPAIGN_KEYS) {
      const value = url.searchParams.get(key)
      if (value)
        query.set(key, value.slice(0, 255))
    }
  }
  url.username = ''
  url.password = ''
  url.search = query.toString()
  url.hash = ''
  return url.href
}

export function sanitizeTrackingEvent(event) {
  const props = []
  for (let index = 0; index + 1 < (event.props?.length ?? 0); index += 2) {
    const key = event.props[index]
    if (!PROP_KEYS.has(key))
      continue
    const value = key === 'href'
      ? cleanUrl(event.props[index + 1])
      : String(event.props[index + 1])
    props.push(key, value.slice(0, 255))
  }
  // Referrers and link props are stored verbatim by Appwrite; strip secrets before sending.
  return {
    propertyId: event.propertyId,
    name: event.name,
    url: cleanUrl(event.url, true),
    referrer: event.referrer
      ? cleanUrl(event.referrer)
      : undefined,
    screenWidth: event.screenWidth,
    scrollDepth: event.scrollDepth,
    engagementTime: event.engagementTime,
    interactive: event.interactive,
    props,
  }
}

export function createWebAnalytics({ analytics, propertyId, origin, enabled = true, browser = globalThis.window }) {
  let started = false
  let lastPage = ''
  const allowed = () => enabled
    && browser?.location.origin === origin
    && browser.navigator?.doNotTrack !== '1'
    && browser.navigator?.globalPrivacyControl !== true
    && browser.navigator?.webdriver !== true
  const tracking = new Tracking({
    createEvent(event) {
      if (!allowed())
        return Promise.resolve()
      const sanitized = sanitizeTrackingEvent(event)
      if (event.name === 'pageview') {
        const page = cleanUrl(event.url)
        if (page === lastPage)
          return Promise.resolve()
        lastPage = page
      }
      return analytics.createEvent(sanitized)
    },
  }, propertyId, { respectDoNotTrack: true })

  return {
    start() {
      if (started || !allowed())
        return
      started = true
      tracking.start()
      tracking.enableAutoDownloadTracking()
    },
    track(name, props = {}) {
      if (started && allowed())
        tracking.track(name, { url: browser.location.href, props })
    },
    stop() {
      tracking.disableAutoPageviews()
      tracking.disableAutoOutboundTracking()
      tracking.disableAutoDownloadTracking()
      tracking.disableAutoScrollDepth()
      tracking.disableAutoEngagementTime()
      started = false
      lastPage = ''
    },
  }
}
