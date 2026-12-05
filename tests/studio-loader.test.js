import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { it } from 'node:test'
import { createSSRApp, h } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'

const source = await readFile(new URL('../src/components/StudioLoader.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const { content } = compileScript(descriptor, { id: 'studio-loader-test', inlineTemplate: true })
const moduleSource = content.replaceAll('from "vue"', `from "${import.meta.resolve('vue')}"`)
const { default: StudioLoader } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`)

it('each mount randomly selects exactly one of the four supplied loaders', async (t) => {
  const variants = ['rings', 'devices', 'coffee', 'balls']
  for (const [index, variant] of variants.entries()) {
    const random = t.mock.method(Math, 'random', () => index / variants.length)
    const html = await renderToString(createSSRApp({
      render: () => h(StudioLoader),
    }))
    assert.match(html, new RegExp(`class="${variant}"`))
    for (const other of variants.filter(name => name !== variant)) {
      assert.doesNotMatch(html, new RegExp(`class="${other}"`))
    }
    assert.equal(random.mock.calls.length, 1)
    random.mock.restore()
  }
})

it('loader retains accessible labels and compact/block call-site options', async (t) => {
  t.mock.method(Math, 'random', () => 0.999)
  const html = await renderToString(createSSRApp({
    render: () => h(StudioLoader, {
      label: 'Caricamento del catalogo…',
      compact: true,
      block: true,
      hideLabel: true,
    }),
  }))
  assert.match(html, /class="studio-loader compact block"/)
  assert.match(html, /role="status" aria-live="polite" aria-busy="true"/)
  assert.match(html, /class="studio-loader-graphic" aria-hidden="true"/)
  assert.match(html, /class="studio-loader-label visually-hidden">Caricamento del catalogo…/)
  assert.match(html, /class="balls"/)
})

it('a requested loader variant stays fixed instead of choosing randomly', async (t) => {
  const random = t.mock.method(Math, 'random', () => {
    throw new Error('random variant selection should not run')
  })
  const html = await renderToString(createSSRApp({
    render: () => h(StudioLoader, { variant: 'rings', hideLabel: true }),
  }))
  assert.match(html, /class="rings"/)
  assert.doesNotMatch(html, /class="(?:devices|coffee|balls)"/)
  assert.equal(random.mock.calls.length, 0)
})
