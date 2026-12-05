import assert from 'node:assert/strict'
import { it } from 'node:test'
import { createFigureManagementHandler } from '../functions/figure-management/figure-management.js'
import { normalizeFigureData, validateFigureRows } from '../shared/figure-schema.js'

const data = {
  nome: ' Enchufla ',
  danza: 'salsa',
  stili: ['cubana'],
}
function fixture(overrides = {}) {
  const calls = []
  const api = {
    unique: () => 'new-figure',
    async getUser(id) {
      calls.push(['user', id])
      return {
        labels: ['admin'],
      }
    },
    async begin() {
      calls.push(['begin'])
      return { $id: 'tx-1' }
    },
    async getFigure(id, tx) {
      calls.push(['get', id, tx])
      return {
        $id: id,
        $updatedAt: '2026-01-01T00:00:00Z',
        ...data,
        difficulty: 'advanced',
        privateNote: 'secret',
      }
    },
    async writeFigure(id, row, update, tx) {
      calls.push(['write', id, row, update, tx])
      return { $id: id, ...row }
    },
    async deleteFigure(id, tx) { calls.push(['delete', id, tx]) },
    async createAudit(row, tx) { calls.push(['audit', row, tx]) },
    async commit(tx) { calls.push(['commit', tx]) },
    async rollback(tx) { calls.push(['rollback', tx]) },
    async listFavoriteFigureIds() {
      calls.push(['favorite-stats'])
      return []
    },
    async listUsageRows() {
      calls.push(['usage-rows'])
      return []
    },
    async listUsers() {
      calls.push(['users'])
      return []
    },
    async listAudit(options) {
      calls.push(['list', options])
      return { entries: [], nextCursor: null }
    },
    ...overrides,
  }
  const handler = createFigureManagementHandler(api)
  return {
    calls,
    async run(body, headers = { 'x-appwrite-user-id': 'trusted' }) {
      return handler({
        req: { method: 'POST', headers, bodyJson: body },
        res: {
          json: (payload, status = 200) => ({ payload, status }),
        },
      })
    },
  }
}

it('schema normalizes optional metadata and preserves absent patch fields', () => {
  assert.deepEqual(normalizeFigureData({ nome: ' New ' }, { partial: true }), { nome: 'New' })
  assert.deepEqual(normalizeFigureData({
    ...data,
    aliases: [' Other ', 'Other'],
    difficulty: null,
  }), {
    ...data,
    nome: 'Enchufla',
    aliases: ['Other'],
    difficulty: null,
  })
  assert.deepEqual(normalizeFigureData({ nome: 'No style', danza: 'bachata' }), { nome: 'No style', danza: 'bachata', stili: [] })
  assert.deepEqual(normalizeFigureData({ ...data, stili: [] }), { ...data, nome: 'Enchufla', stili: [] })
  for (const patch of [
    { stili: null },
    {
      aliases: Array.from({ length: 21 }).fill('a'),
    },
    {
      aliases: [
        'a'.repeat(101),
      ],
    },
    {
      aliases: [1],
    },
    {
      description: 'a'.repeat(4001),
    },
    { difficulty: 'expert' },
    { notes: 'private' },
    {
      danza: 'bachata',
      stili: ['cubana'],
    },
  ]) {
    assert.throws(() => normalizeFigureData(patch, { partial: true }))
  }
  assert.equal(validateFigureRows([
    {
      id: 'one',
      data: { nome: 'x' },
    },
    {
      id: 'one',
      data: { nome: 'y' },
    },
  ]).errors[0].index, 1)
  assert.ok(validateFigureRows(Array.from({ length: 51 }, () => ({ data }))).errors.length)
})

it('authorization uses only fresh server labels and rejects browser impersonation', async () => {
  const f = fixture({
    async getUser() { return { labels: [] } },
  })
  assert.equal((await f.run({
    action: 'save',
    data,
    userId: 'admin',
    labels: ['admin'],
  })).status, 403)
  assert.equal((await f.run({ action: 'save', data }, {})).status, 401)
  assert.equal(f.calls.length, 0)
})

it('all import rows are validated before any mutation', async () => {
  const f = fixture()
  const result = await f.run({
    action: 'apply',
    rows: [
      { data },
      {
        data: {
          ...data,
          stili: ['moderna'],
        },
      },
    ],
  })
  assert.equal(result.status, 400)
  assert.equal(result.payload.errors[0].index, 1)
  assert.deepEqual(f.calls, [
    ['user', 'trusted'],
  ])
})

it('save commits figure and allowlisted immutable audit in same transaction', async () => {
  const f = fixture()
  const result = await f.run({
    action: 'save',
    id: 'existing',
    data: { nome: 'Changed' },
  })
  assert.equal(result.status, 200)
  assert.equal(result.payload.figure.nome, 'Changed')
  const audit = f.calls.find(call => call[0] === 'audit')
  assert.equal(audit[2], 'tx-1')
  assert.equal(JSON.parse(audit[1].before).difficulty, 'advanced')
  assert.equal(JSON.parse(audit[1].after).difficulty, 'advanced')
  assert.doesNotMatch(JSON.stringify(audit), /secret|privateNote/)
  assert.deepEqual(f.calls.at(-1), ['commit', 'tx-1'])
  assert.equal(f.calls.find(call => call[0] === 'write')[4], 'tx-1')
})

it('delete requires a fresh version and commits the deletion with an audit snapshot', async () => {
  const f = fixture()
  const result = await f.run({ action: 'delete', id: 'existing', expectedUpdatedAt: '2026-01-01T00:00:00Z' })
  assert.equal(result.status, 200)
  assert.deepEqual(result.payload, { deleted: 'existing' })
  const audit = f.calls.find(call => call[0] === 'audit')
  assert.equal(audit[1].action, 'delete')
  assert.equal(JSON.parse(audit[1].before).difficulty, 'advanced')
  assert.equal(audit[1].after, 'null')
  assert.deepEqual(f.calls.find(call => call[0] === 'delete'), ['delete', 'existing', 'tx-1'])
  assert.deepEqual(f.calls.at(-1), ['commit', 'tx-1'])
})

it('stale or unauthorized deletion does not mutate figures', async () => {
  const stale = fixture()
  const result = await stale.run({ action: 'delete', id: 'existing', expectedUpdatedAt: '2025-01-01T00:00:00Z' })
  assert.equal(result.status, 409)
  assert.equal(stale.calls.some(call => call[0] === 'delete'), false)
  assert.deepEqual(stale.calls.at(-1), ['rollback', 'tx-1'])
  const unauthorized = fixture({
    async getUser() { return { labels: [] } },
  })
  assert.equal((await unauthorized.run({ action: 'delete', id: 'existing', expectedUpdatedAt: '2026-01-01T00:00:00Z' })).status, 403)
  assert.equal(unauthorized.calls.some(call => call[0] === 'begin'), false)
})

it('invalid deletion requests are rejected before starting a transaction', async () => {
  for (const request of [
    { id: 'existing' },
    { id: 'existing', expectedUpdatedAt: 'invalid' },
    { id: '../existing', expectedUpdatedAt: '2026-01-01T00:00:00Z' },
  ]) {
    const f = fixture()
    assert.equal((await f.run({ action: 'delete', ...request })).status, 400)
    assert.deepEqual(f.calls, [
      ['user', 'trusted'],
    ])
  }
})

it('delete rolls back on a concurrent edit or failed audit without committing', async () => {
  for (const overrides of [
    {
      async getFigure(id, tx) {
        return {
          $id: id,
          ...data,
          $updatedAt: tx ? '2026-01-01T00:00:00Z' : '2026-01-02T00:00:00Z',
        }
      },
    },
    {
      async createAudit() { throw new Error('Audit unavailable') },
    },
  ]) {
    const f = fixture(overrides)
    const result = await f.run({ action: 'delete', id: 'existing', expectedUpdatedAt: '2026-01-01T00:00:00Z' })
    assert.equal(result.status, overrides.getFigure ? 409 : 500)
    assert.equal(result.payload.outcome, 'rejected')
    assert.equal(f.calls.some(call => call[0] === 'delete'), true)
    assert.equal(f.calls.some(call => call[0] === 'commit'), false)
    assert.deepEqual(f.calls.at(-1), ['rollback', 'tx-1'])
  }
})

it('bulk cross-field validation and stale versions roll back before staging writes', async () => {
  for (const row of [
    {
      id: 'existing',
      data: { danza: 'bachata' },
    },
    {
      id: 'existing',
      data: { nome: 'New' },
      expectedUpdatedAt: '2025-01-01T00:00:00Z',
    },
  ]) {
    const f = fixture()
    const result = await f.run({
      action: 'apply',
      rows: [
        { data },
        row,
      ],
    })
    assert.ok([400, 409].includes(result.status))
    assert.equal(f.calls.some(call => call[0] === 'write'), false)
    assert.deepEqual(f.calls.at(-1), ['rollback', 'tx-1'])
  }
})

it('failed audit or unavailable transactions never falls back to direct writes', async () => {
  const f = fixture({
    async createAudit() { throw new Error('private detail') },
  })
  const result = await f.run({ action: 'save', data })
  assert.equal(result.status, 500)
  assert.equal(result.payload.outcome, 'rejected')
  assert.equal(f.calls.some(call => call[0] === 'commit'), false)
  assert.deepEqual(f.calls.at(-1), ['rollback', 'tx-1'])
  assert.doesNotMatch(JSON.stringify(result), /private detail/)
  const unavailable = fixture({
    async begin() { throw new Error('unsupported') },
  })
  assert.equal((await unavailable.run({ action: 'save', data })).status, 500)
  assert.equal(unavailable.calls.some(call => call[0] === 'write'), false)
})

it('admin audit listing resolves actor names and forwards validated cursor pagination', async () => {
  let listOptions
  const f = fixture({
    async getUser(id) {
      return id === 'trusted'
        ? {
            labels: ['admin'],
            name: 'Nima Karimi',
          }
        : { name: 'Nima Karimi' }
    },
    async listAudit(options) {
      listOptions = options
      return {
        entries: [
          { actorId: 'trusted' },
        ],
        nextCursor: null,
      }
    },
  })
  const response = await f.run({ action: 'audit', cursor: 'last-row', limit: 10 })
  assert.equal(response.status, 200)
  assert.equal(response.payload.entries[0].actorName, 'Nima Karimi')
  assert.deepEqual(listOptions, { cursor: 'last-row', limit: 10 })
  assert.equal((await f.run({ action: 'audit', limit: 51 })).status, 400)
})

it('admin usage statistics return named aggregates without emails or private fields', async () => {
  const f = fixture({
    async listUsageRows() {
      return [
        { userId: 'member', eventType: 'page_view', eventTarget: 'dashboard' },
        { userId: 'member', eventType: 'page_view', eventTarget: 'dashboard' },
        { userId: 'member', eventType: 'figure_view', figureId: 'bachata-cucaracha' },
        { userId: 'member', eventType: 'figure_card_click', eventTarget: 'bachata-cucaracha' },
        { userId: 'member', eventType: 'dashboard_nav_click', eventTarget: 'catalogo' },
        { userId: 'member', eventType: 'admin_figure_edit', figureId: 'bachata-cucaracha' },
      ]
    },
    async listUsers() {
      return [
        { userId: 'member', name: 'Ada Lovelace', email: 'private@example.com' },
      ]
    },
  })
  const result = await f.run({ action: 'usageStats' })
  assert.equal(result.status, 200)
  assert.deepEqual(result.payload.users, [
    {
      userId: 'member',
      name: 'Ada Lovelace',
      pageViews: 2,
      figureViews: 1,
      clicks: 2,
      totalActivity: 5,
      mostVisitedArea: 'dashboard',
      mostViewedFigureId: 'bachata-cucaracha',
      mostClickedTarget: 'bachata-cucaracha',
    },
  ])
  assert.doesNotMatch(JSON.stringify(result), /private@example.com|notes/)
})

it('admin usage statistics hide the excluded test account', async () => {
  const f = fixture({
    async listUsageRows() {
      return [
        { userId: 'member', eventType: 'page_view', eventTarget: 'dashboard' },
        { userId: '6afee14e0030a436b677', eventType: 'page_view', eventTarget: 'dashboard' },
        { userId: '6afee14e0030a436b677', eventType: 'figure_view', figureId: 'bachata-cucaracha' },
      ]
    },
    async listUsers() {
      return [
        { userId: 'member', name: 'Ada Lovelace' },
        { userId: '6afee14e0030a436b677', name: 'test account' },
      ]
    },
  })
  const result = await f.run({ action: 'usageStats' })
  assert.deepEqual(result.payload.users.map(user => user.userId), ['member'])
})

it('favorite statistics are aggregated and usage data is blocked without fresh admin labels', async () => {
  const favorites = fixture({
    async listFavoriteFigureIds() {
      return [
        { figureId: 'figure-1', count: 2 },
      ]
    },
  })
  assert.deepEqual((await favorites.run({ action: 'favoriteStats' })).payload, {
    favorites: [
      { figureId: 'figure-1', count: 2 },
    ],
  })

  const denied = fixture({
    async getUser() { return { labels: [] } },
    async listUsageRows() { throw new Error('Must not read analytics') },
    async listUsers() { throw new Error('Must not list users') },
  })
  assert.equal((await denied.run({ action: 'usageStats' })).status, 403)
  assert.equal(denied.calls.some(call => call[0] === 'usage-rows' || call[0] === 'users'), false)
})

it('a concurrent write between validation and staging cannot produce stale audit snapshots', async () => {
  const f = fixture({
    async getFigure(id, transactionId) {
      return {
        $id: id,
        ...data,
        $updatedAt: transactionId ? '2026-01-01T00:00:00Z' : '2026-01-02T00:00:00Z',
      }
    },
  })
  const result = await f.run({
    action: 'save',
    id: 'existing',
    data: { nome: 'Changed' },
  })
  assert.equal(result.status, 409)
  assert.equal(result.payload.errors[0].field, 'expectedUpdatedAt')
  assert.equal(result.payload.errors[0].index, 0)
  assert.equal(f.calls.some(call => call[0] === 'audit'), false)
  assert.deepEqual(f.calls.at(-1), ['rollback', 'tx-1'])
})

it('stale preview identifies the exact import row and commit timeout remains unknown', async () => {
  const f = fixture()
  const result = await f.run({
    action: 'apply',
    rows: [
      { data },
      {
        id: 'existing',
        data: { nome: 'Changed' },
        expectedUpdatedAt: '2025-01-01T00:00:00Z',
      },
    ],
  })
  assert.equal(result.status, 409)
  assert.equal(result.payload.outcome, 'rejected')
  assert.deepEqual(result.payload.errors.map(({ index, field }) => ({ index, field })), [
    { index: 1, field: 'expectedUpdatedAt' },
  ])
  const timeout = fixture({
    async commit() { throw new Error('Response lost after commit') },
  })
  const uncertain = await timeout.run({ action: 'save', data })
  assert.equal(uncertain.status, 500)
  assert.equal(uncertain.payload.outcome, 'unknown')
})

it('a commit conflict is reported without retrying any rows', async () => {
  const f = fixture({
    async commit() { throw Object.assign(new Error('conflict'), { code: 409 }) },
  })
  const result = await f.run({
    action: 'apply',
    rows: [
      { data },
      {
        id: 'existing',
        data: { nome: 'Changed' },
      },
    ],
  })
  assert.equal(result.status, 409)
  assert.equal(f.calls.filter(call => call[0] === 'write').length, 2)
  assert.deepEqual(f.calls.at(-1), ['rollback', 'tx-1'])
})
