import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { after, it } from 'node:test'
import { createRenderer, getCurrentInstance } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { capturePoster } from '../src/lib/video-poster.js'

const source = await readFile(new URL('../src/components/VideoPlayer.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const { content } = compileScript(descriptor, { id: 'video-player-test' })
const moduleSource = content
  .replace(/from ['"]vue['"]/g, `from "${import.meta.resolve('vue')}"`)
  .replace(/^import \{ registerI18n \}.*$/m, 'const registerI18n = () => {}')
  .replace(/^import ['"]@videojs\/.*$/gm, '')
  .replace(/^import \{ capturePoster \}.*$/m, 'const capturePoster = async () => ""')
  .replace(/^import StudioIcon.*$/m, 'const StudioIcon = {}')
  .replace(/^import StudioLoader.*$/m, 'const StudioLoader = {}')
const { default: VideoPlayer } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`)
const previousDocument = globalThis.document
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  createElement() { throw new Error('Unexpected DOM access') },
}
after(() => {
  if (previousDocument)
    globalThis.document = previousDocument
  else delete globalThis.document
})

const renderer = createRenderer({
  createElement: () => ({ children: [] }),
  createText: () => ({}),
  createComment: () => ({}),
  insert(node, parent) { parent.children.push(node) },
  remove() {},
  setText() {},
  setElementText() {},
  parentNode: () => null,
  nextSibling: () => null,
  patchProp() {},
})

function mountPlayer(props = {}) {
  const errors = []
  const video = {
    readyState: 0,
    paused: true,
    error: null,
    currentTime: 0,
    duration: 100,
    playbackRate: 1,
    muted: false,
    volume: 1,
    videoWidth: 1920,
    videoHeight: 1080,
    play: async () => {},
  }
  const component = {
    ...VideoPlayer,
    render() {
      const { setupState } = getCurrentInstance()
      setupState.media = video
      setupState.player = {
        store: {
          subscribe: () => () => {},
        },
      }
      return null
    },
  }
  const app = renderer.createApp(component, {
    source: 'https://example.com/video',
    title: 'Video',
    failoverTimeout: 12000,
    onError: value => errors.push(value),
    ...props,
  })
  const vm = app.mount({ children: [] })
  return {
    app,
    video,
    errors,
    setup: vm.$.setupState,
  }
}

it('R2 startup fails over at 12 seconds, emits once and cancels on unmount', (t) => {
  t.mock.timers.enable({
    apis: ['setTimeout'],
  })
  const { app, errors, setup } = mountPlayer()
  t.mock.timers.tick(11999)
  assert.equal(errors.length, 0)
  t.mock.timers.tick(1)
  assert.equal(errors.length, 1)
  setup.mediaError()
  assert.equal(errors.length, 1)
  app.unmount()

  const another = mountPlayer()
  another.app.unmount()
  t.mock.timers.tick(12000)
  assert.equal(another.errors.length, 0)
})

it('a paused loaded video does not fail over, but a later stalled playback does', (t) => {
  t.mock.timers.enable({
    apis: ['setTimeout'],
  })
  const { app, video, errors, setup } = mountPlayer()
  try {
    video.readyState = 1
    setup.mediaReady({ target: video })
    setup.waitForMedia()
    t.mock.timers.tick(12000)
    assert.equal(errors.length, 0)
    video.paused = false
    setup.waitForMedia()
    t.mock.timers.tick(12000)
    assert.equal(errors.length, 1)
  } finally {
    app.unmount()
  }
})

it('Appwrite recovery restores position, speed and sound; Appwrite has no R2 timeout', async (t) => {
  t.mock.timers.enable({
    apis: ['setTimeout'],
  })

  const { app, video, errors, setup } = mountPlayer({
    failoverTimeout: 0,
    resume: {
      currentTime: 12,
      paused: false,
      playbackRate: 1.5,
      volume: 0.6,
      muted: true,
    },
  })
  const play = t.mock.method(video, 'play', async () => {})
  try {
    setup.mediaReady({ target: video })
    assert.equal(video.currentTime, 12)
    assert.equal(video.playbackRate, 1.5)
    assert.equal(video.volume, 0.6)
    assert.equal(video.muted, true)
    assert.equal(play.mock.callCount(), 1)
    setup.waitForMedia()
    t.mock.timers.tick(12000)
    assert.equal(errors.length, 0)
  } finally {
    app.unmount()
  }
})

it('poster requests use anonymous R2 access and release media on timeout or cancellation', async (t) => {
  t.mock.timers.enable({
    apis: ['setTimeout'],
  })
  const video = Object.assign(new EventTarget(), {
    removeAttribute() {},
    load() {},
  })
  const release = t.mock.method(video, 'removeAttribute', () => {})
  t.mock.method(document, 'createElement', () => video)
  const timeout = capturePoster('r2-video', 'anonymous')
  assert.equal(video.crossOrigin, 'anonymous')
  t.mock.timers.tick(10000)
  await assert.rejects(timeout, /non disponibile/)
  assert.equal(release.mock.callCount(), 1)

  const controller = new AbortController()
  const cancelled = capturePoster('r2-video', 'anonymous', controller.signal)
  controller.abort()
  await assert.rejects(cancelled, /annullata/)
  assert.equal(release.mock.callCount(), 2)
})
