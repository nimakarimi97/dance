import assert from 'node:assert/strict'
import { afterEach, it, mock } from 'node:test'
import { Tracking } from 'appwrite'
import { createWebAnalytics, sanitizeTrackingEvent } from '../src/lib/web-analytics.js'

const origin = 'https://dance.nimakarimi.me'
const descriptors = new Map(['window', 'history', 'navigator'].map(key => [
  key,
  Object.getOwnPropertyDescriptor(globalThis, key),
]))

afterEach(() => {
  mock.restoreAll()
  for (const [key, descriptor] of descriptors) {
    if (descriptor)
      Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})

function setup({ enabled = true, hostname = origin, privacy = {} } = {}) {
  const events = []
  const listeners = new Map()
  const browser = {
    location: new URL(hostname),
    navigator: privacy,
    addEventListener(name, handler) { listeners.set(name, handler) },
    removeEventListener(name) { listeners.delete(name) },
  }
  const history = {
    pushState(data, title, url) { browser.location = new URL(url, browser.location) },
    replaceState(data, title, url) { browser.location = new URL(url, browser.location) },
  }
  for (const [key, value] of Object.entries({ window: browser, history, navigator: privacy })) {
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  for (const method of [
    'enableAutoOutboundTracking',
    'enableAutoDownloadTracking',
    'enableAutoScrollDepth',
    'enableAutoEngagementTime',
  ]) {
    mock.method(Tracking.prototype, method, () => {})
  }
  const analytics = {
    createEvent(event) {
      events.push(event)
      return Promise.resolve()
    },
  }
  const web = createWebAnalytics({
    analytics,
    propertyId: 'dance-web',
    origin,
    browser,
    enabled,
  })
  return { web, events, browser, analytics }
}

it('removes authentication secrets, search text, user overrides and unapproved props before transport', () => {
  const event = sanitizeTrackingEvent({
    propertyId: 'dance-web',
    name: 'pageview',
    url: `${origin}/auth/success?secret=private&userId=member&q=private&utm_source=newsletter#token`,
    referrer: `${origin}/auth?secret=private&q=private`,
    userId: 'member',
    props: [
      'email',
      'private@example.test',
      'notes',
      'private',
      'method',
      'google',
      'href',
      'https://example.test/download.pdf?token=private#secret',
    ],
  })
  assert.equal(event.url, `${origin}/auth/success?utm_source=newsletter`)
  assert.equal(event.referrer, `${origin}/auth`)
  assert.equal(event.userId, undefined)
  assert.deepEqual(event.props, [
    'method',
    'google',
    'href',
    'https://example.test/download.pdf',
  ])
  assert.ok(!JSON.stringify(event).includes('private'))
})

it('tracks initial and SPA pageviews once, not search/filter-only URL changes, and stops cleanly', () => {
  const { web, events } = setup()
  web.start()
  web.start()
  history.replaceState(null, '', '/?q=private')
  history.pushState(null, '', '/salsa/basic?secret=private')
  history.replaceState(null, '', '/salsa/basic?ordine=nome')
  history.pushState(null, '', '/')
  assert.deepEqual(events.map(event => event.url), [`${origin}/`, `${origin}/salsa/basic`, `${origin}/`])
  assert.ok(events.every(event => event.name === 'pageview'))
  web.stop()
  history.pushState(null, '', '/bachata')
  web.track('figure_shared')
  assert.equal(events.length, 3)
})

it('does not track development, disabled features, DNT, GPC or automated browsers', () => {
  for (const options of [
    { hostname: 'http://localhost:5173' },
    { enabled: false },
    {
      privacy: { doNotTrack: '1' },
    },
    {
      privacy: { globalPrivacyControl: true },
    },
    {
      privacy: { webdriver: true },
    },
  ]) {
    const { web, events } = setup(options)
    web.start()
    web.track('signup_completed', { method: 'email_password' })
    assert.deepEqual(events, [])
    web.stop()
  }
})

it('sends curated custom props and immediately respects a changed privacy signal', () => {
  const { web, events, browser } = setup()
  web.start()
  web.track('favorite_saved', { figureId: 'figure-1', favorite: true, notes: 'private' })
  assert.deepEqual(events[1].props, [
    'figureId',
    'figure-1',
    'favorite',
    'true',
  ])
  browser.navigator.globalPrivacyControl = true
  web.track('favorite_saved', { figureId: 'figure-2' })
  history.pushState(null, '', '/salsa')
  assert.equal(events.length, 2)
  web.stop()
})

it('reports transport failures without breaking the application action', async () => {
  const { web, analytics } = setup()
  const warn = mock.method(console, 'warn', () => {})
  mock.method(analytics, 'createEvent', () => Promise.reject(new Error('Unavailable')))
  web.start()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(warn.mock.callCount(), 1)
  assert.match(warn.mock.calls[0].arguments[0], /failed to send event/)
  web.stop()
})
