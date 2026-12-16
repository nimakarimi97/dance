import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, afterEach, it, mock } from 'node:test'
import { runInNewContext } from 'node:vm'
import { Query } from 'appwrite'
import { createServer } from 'vite'
import { effectScope, shallowRef } from 'vue'

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-tests',
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  define: {
    'import.meta.env.VITE_R2_ACCOUNT_ID': JSON.stringify('a'.repeat(32)),
  },
})
const { account, appwriteConfig, functions, storage, tablesDB } = await server.ssrLoadModule('/src/lib/appwrite.js')
const auth = await server.ssrLoadModule('/src/lib/auth.js')
const {
  listAnalyticsEvents,
  listFigures,
  recordAnalyticsEvent,
  recordFigureView,
  saveFigure,
  MAX_MEDIA_SIZE,
  requestR2Video,
  requestR2Image,
} = await server.ssrLoadModule('/src/lib/figures.js')
const { useProtectedMedia } = await server.ssrLoadModule('/src/lib/protected-media.js')
const { ANALYTICS_EVENTS } = await server.ssrLoadModule('/src/lib/analytics.js')
const roles = await server.ssrLoadModule('/src/lib/roles.js')
const catalog = await server.ssrLoadModule('/src/data/danze.js')
const { practiceRequest } = await server.ssrLoadModule('/src/lib/practice-api.js')

afterEach(() => mock.restoreAll())
after(() => server.close())

const R2_KEY = `${'a'.repeat(20)}.mp4`
const LEGACY_ID = '6b0ef8450010038cea35'

function r2Execution(fileId = R2_KEY, overrides = {}, backend = 'r2') {
  return {
    status: 'completed',
    responseStatusCode: 200,
    responseBody: JSON.stringify({
      fileId,
      url: backend === 'appwrite'
        ? String(storage.getFileView({ bucketId: appwriteConfig.mediaBucketId, fileId }))
        : `https://${'a'.repeat(32)}.r2.cloudflarestorage.com/${appwriteConfig.r2BucketName}/${fileId}?X-Amz-Signature=test`,
      expiresAt: Date.now() + 3600000,
      ...overrides,
    }),
  }
}

async function settleMedia() {
  await new Promise(resolve => setImmediate(resolve))
}

it('removes recovery credentials before loading page scripts, including GitHub Pages redirects', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
  for (const path of [
    '/auth/recovery?userId=user&secret=token',
    '/?/auth/recovery?userId=user~and~secret=token',
  ]) {
    let location = new URL(path, 'https://example.com')
    const window = {
      get location() { return location },
      history: {
        replaceState(_state, _title, url) {
          location = new URL(url, location)
        },
      },
    }
    runInNewContext(script, { window, URLSearchParams })
    assert.equal(location.href, 'https://example.com/auth/recovery')
    assert.equal(window.passwordRecoveryToken.userId, 'user')
    assert.equal(window.passwordRecoveryToken.secret, 'token')
  }
})

it('requests a recovery link and does not reveal an unknown account', async () => {
  const create = mock.method(account, 'createRecovery', async () => {})
  await auth.requestPasswordRecovery('test@example.com', 'https://example.com/auth/recovery')
  assert.deepEqual(create.mock.calls[0].arguments[0], {
    email: 'test@example.com',
    url: 'https://example.com/auth/recovery',
  })
  create.mock.mockImplementation(async () => {
    throw Object.assign(new Error('not found'), { type: 'user_not_found' })
  })
  await assert.doesNotReject(auth.requestPasswordRecovery('missing@example.com', 'https://example.com/auth/recovery'))
  create.mock.mockImplementation(async () => {
    throw new Error('network failed')
  })
  await assert.rejects(auth.requestPasswordRecovery('test@example.com', 'https://example.com/auth/recovery'), /network failed/)
})

it('completes recovery with the token and propagates invalid-token errors', async () => {
  const update = mock.method(account, 'updateRecovery', async () => {})
  await auth.resetPassword('user-id', 'secret', 'new-password')
  assert.deepEqual(update.mock.calls[0].arguments[0], {
    userId: 'user-id',
    secret: 'secret',
    password: 'new-password',
  })
  update.mock.mockImplementation(async () => {
    throw new Error('invalid token')
  })
  await assert.rejects(auth.resetPassword('user-id', 'expired', 'new-password'), /invalid token/)
})

it('R2 media requests use the authenticated library and reject expired or foreign signed URLs', async () => {
  const execution = mock.method(functions, 'createExecution', async () => r2Execution())
  assert.match(await requestR2Video(R2_KEY), /r2\.cloudflarestorage\.com/)
  assert.deepEqual(JSON.parse(execution.mock.calls[0].arguments[0].body), {
    service: 'media',
    action: 'video',
    fileId: R2_KEY,
  })
  for (const invalid of [
    { expiresAt: Date.now() - 1 },
    { fileId: 'other' },
    { url: 'https://example.com/video?X-Amz-Signature=test' },
  ]) {
    execution.mock.mockImplementation(async () => r2Execution(R2_KEY, invalid))
    await assert.rejects(requestR2Video(R2_KEY), /non valida/)
  }
})

it('media accepts SDK Appwrite URLs and both R2 URL styles for migrated IDs and generated keys', async () => {
  const execute = mock.method(functions, 'createExecution', async () => r2Execution(LEGACY_ID, {}, 'appwrite'))
  assert.equal(await requestR2Video(LEGACY_ID), String(storage.getFileView({ bucketId: appwriteConfig.mediaBucketId, fileId: LEGACY_ID })))
  execute.mock.mockImplementation(async () => r2Execution(LEGACY_ID))
  assert.match(await requestR2Video(LEGACY_ID), /r2\.cloudflarestorage\.com/)
  const url = `https://${appwriteConfig.r2BucketName}.${'a'.repeat(32)}.r2.cloudflarestorage.com/${LEGACY_ID}?X-Amz-Signature=test`
  execute.mock.mockImplementation(async () => r2Execution(LEGACY_ID, { url }))
  assert.equal(await requestR2Video(LEGACY_ID), url)
  const imageId = `${'a'.repeat(20)}.webp`
  execute.mock.mockImplementation(async () => r2Execution(imageId))
  assert.match(await requestR2Image(imageId), /r2\.cloudflarestorage\.com/)
  const imageUrl = url.replace(`/${LEGACY_ID}?`, `/${imageId}?`)
  execute.mock.mockImplementation(async () => r2Execution(imageId, { url: imageUrl }))
  assert.equal(await requestR2Image(imageId), imageUrl)
})

it('rejects mismatched R2 buckets, paths, signatures and invalid Appwrite view URLs', async () => {
  const account = 'a'.repeat(32)
  const bucket = appwriteConfig.r2BucketName
  const valid = `https://${bucket}.${account}.r2.cloudflarestorage.com/${LEGACY_ID}?X-Amz-Signature=test`
  const appwriteUrl = String(storage.getFileView({ bucketId: appwriteConfig.mediaBucketId, fileId: LEGACY_ID }))
  const execute = mock.method(functions, 'createExecution', async () => r2Execution(LEGACY_ID))
  for (const url of [
    valid.replace(`${bucket}.`, 'other.'),
    valid.replace(account, 'b'.repeat(32)),
    valid.replace(`/${LEGACY_ID}?`, '/other?'),
    valid.replace(`/${LEGACY_ID}?`, `/prefix/${LEGACY_ID}?`),
    valid.replace('X-Amz-Signature=test', 'X-Amz-Signature='),
    valid.replace('https:', 'http:'),
    valid.replace('https://', 'https://user:password@'),
    valid.replace('.com/', '.com:444/'),
    `https://${account}.r2.cloudflarestorage.com/other/${LEGACY_ID}?X-Amz-Signature=test`,
    `https://${account}.r2.cloudflarestorage.com/${LEGACY_ID}?X-Amz-Signature=test`,
    appwriteUrl.replace('/v1/storage/', '/storage/'),
    appwriteUrl.replace(`/files/${LEGACY_ID}/`, '/files/other/'),
    appwriteUrl.replace('/storage/buckets/', '/storage/buckets/other/'),
    appwriteUrl.replace(`project=${appwriteConfig.projectId}`, 'project=other'),
  ]) {
    execute.mock.mockImplementation(async () => r2Execution(LEGACY_ID, { url }))
    await assert.rejects(requestR2Video(LEGACY_ID), /non valida/)
  }
  execute.mock.mockImplementation(async () => r2Execution(`${LEGACY_ID}.mp4`, {}, 'appwrite'))
  await assert.rejects(requestR2Video(`${LEGACY_ID}.mp4`), /non valida/)
  execute.mock.mockImplementation(async () => r2Execution(R2_KEY, {
    url: `https://${account}.r2.cloudflarestorage.com/${bucket}/other?X-Amz-Signature=test`,
  }))
  await assert.rejects(requestR2Video(R2_KEY), /non valida/)
  const previousAccount = appwriteConfig.r2AccountId
  try {
    appwriteConfig.r2AccountId = ''
    execute.mock.mockImplementation(async () => r2Execution(LEGACY_ID))
    await assert.rejects(requestR2Video(LEGACY_ID), /non valida/)
  } finally {
    appwriteConfig.r2AccountId = previousAccount
  }
})

it('protected video playback uses only R2 and retains playback position on errors', async () => {
  mock.method(console, 'warn', () => {})
  mock.method(functions, 'createExecution', async () => r2Execution())
  const scope = effectScope()
  const media = scope.run(() => useProtectedMedia(() => R2_KEY, () => 'video', () => 'member'))
  try {
    await settleMedia()
    assert.equal(media.backend.value, 'r2')
    const checkpoint = {
      source: media.source.value,
      currentTime: 12,
      paused: false,
      playbackRate: 1.5,
      volume: 0.6,
      muted: false,
    }
    media.onVideoError(checkpoint)
    assert.equal(media.backend.value, 'r2')
    assert.deepEqual(media.resume.value, checkpoint)
    assert.match(media.error.value, /Impossibile riprodurre/)
  } finally {
    scope.stop()
  }
})

it('R2 service outages show an error; logout discards a delayed signed media URL', async () => {
  const execution = mock.method(functions, 'createExecution', async () => ({ status: 'completed', responseStatusCode: 503 }))
  const user = shallowRef('member')
  const scope = effectScope()
  const media = scope.run(() => useProtectedMedia(() => R2_KEY, () => 'video', () => user.value))
  try {
    await settleMedia()
    assert.match(media.error.value, /R2/)
    user.value = ''
    assert.equal(media.source.value, '')

    let finish
    execution.mock.mockImplementation(() => new Promise((resolve) => {
      finish = resolve
    }))
    user.value = 'member'
    user.value = ''
    finish(r2Execution())
    await settleMedia()
    assert.equal(media.source.value, '')
    assert.equal(media.backend.value, '')
  } finally {
    scope.stop()
  }
})

it('signup rejects mismatched confirmation before creating an account', async () => {
  const create = mock.method(account, 'create', async () => {})
  await assert.rejects(auth.registerWithEmail({
    firstName: 'Test',
    lastName: 'Person',
    email: 'test@example.com',
    password: 'password-one',
    confirmPassword: 'password-two',
  }), /password non coincidono/)
  assert.equal(create.mock.callCount(), 0)
})

it('signup requires first and last names and saves a combined Appwrite display name', async () => {
  const create = mock.method(account, 'create', async () => {})
  await assert.rejects(auth.registerWithEmail({
    firstName: 'Test',
    lastName: ' ',
    email: 'test@example.com',
    password: 'matching-password',
    confirmPassword: 'matching-password',
  }), /nome e cognome/)
  assert.equal(create.mock.callCount(), 0)
  mock.method(account, 'createEmailPasswordSession', async () => {})
  mock.method(account, 'get', async () => ({ $id: 'member', labels: [] }))
  await auth.registerWithEmail({
    firstName: ' Ada ',
    lastName: ' Lovelace ',
    email: 'test@example.com',
    password: 'matching-password',
    confirmPassword: 'matching-password',
  })
  assert.equal(create.mock.calls[0].arguments[0].name, 'Ada Lovelace')
})

it('magic URL callback exchanges the Appwrite token for a session', async () => {
  const createSession = mock.method(account, 'createSession', async () => {})
  mock.method(account, 'get', async () => ({ $id: 'magic-user', labels: [] }))
  await auth.signInWithMagicUrlToken('magic-user', 'one-time-secret')
  assert.deepEqual(createSession.mock.calls[0].arguments[0], {
    userId: 'magic-user',
    secret: 'one-time-secret',
  })
  assert.equal(auth.currentUser.value.$id, 'magic-user')
})

it('signup creates a session and derives admin only from server labels', async () => {
  const create = mock.method(account, 'create', async () => {})
  const session = mock.method(account, 'createEmailPasswordSession', async () => {})
  const get = mock.method(account, 'get', async () => ({
    $id: 'member',
    labels: [],
    prefs: { role: 'admin' },
  }))
  await auth.registerWithEmail({
    firstName: 'Test',
    lastName: 'Person',
    email: 'test@example.com',
    password: 'matching-password',
    confirmPassword: 'matching-password',
  })
  assert.equal(create.mock.callCount(), 1)
  assert.equal(session.mock.callCount(), 1)
  assert.equal(auth.isLoggedIn.value, true)
  assert.equal(auth.isAdmin.value, false)
  get.mock.mockImplementation(async () => ({
    $id: 'admin',
    labels: ['admin'],
  }))
  await auth.refreshUser()
  assert.equal(auth.isAdmin.value, true)
})

it('unexpected auth failures are visible and never retain the previous user', async () => {
  mock.method(console, 'error', () => {})
  mock.method(account, 'get', async () => {
    throw new Error('Connection unavailable')
  })
  await auth.refreshUser()
  assert.equal(auth.isLoggedIn.value, false)
  assert.equal(auth.authError.value, 'Connection unavailable')
})

it('admin analytics events exclude the test account rows', async () => {
  mock.method(tablesDB, 'listRows', async () => ({
    rows: [
      { $id: 'a', userId: 'member', eventType: 'page_view' },
      { $id: 'b', userId: '6afee14e0030a436b677', eventType: 'page_view' },
      {
        $id: 'c',
        userId: '6afee14e0030a436b677',
        eventType: 'figure_view',
        figureId: 'bachata-cucaracha',
      },
    ],
  }))
  assert.deepEqual((await listAnalyticsEvents()).map(event => event.$id), ['a'])
})

it('logout clears figures and a stale account response cannot restore access', async () => {
  mock.method(account, 'get', async () => ({ $id: 'member', labels: [] }))
  await auth.refreshUser()
  mock.method(tablesDB, 'listRows', async () => ({
    rows: [
      { $id: 'figure', nome: 'Test' },
    ],
  }))
  await catalog.refreshFigures()
  assert.equal(catalog.figures.value.length, 1)
  let resolve
  account.get = () => new Promise((done) => {
    resolve = done
  })
  const pending = auth.refreshUser()
  mock.method(account, 'deleteSession', async () => {})
  await auth.signOut()
  resolve({
    $id: 'member',
    labels: ['admin'],
  })
  await pending
  assert.equal(auth.isLoggedIn.value, false)
  assert.equal(catalog.figures.value.length, 0)
})

it('switching directly between accounts clears the previous catalog and rejects its pending response', async () => {
  const get = mock.method(account, 'get', async () => ({ $id: 'first', labels: [] }))
  await auth.refreshUser()
  const list = mock.method(tablesDB, 'listRows', async () => ({
    rows: [
      { $id: 'old', nome: 'Old' },
    ],
  }))
  await catalog.refreshFigures()
  assert.equal(catalog.figures.value.length, 1)
  let resolve
  list.mock.mockImplementation(() => new Promise((done) => {
    resolve = done
  }))
  const pending = catalog.refreshFigures()
  get.mock.mockImplementation(async () => ({ $id: 'second', labels: [] }))
  await auth.refreshUser()
  resolve({
    rows: [
      { $id: 'first-only' },
    ],
  })
  await pending
  assert.equal(catalog.figures.value.length, 0)
})

it('full offline storage does not block sign-in after previous-account copies have been removed', async () => {
  const previousWindow = globalThis.window
  let stored = JSON.stringify({
    owner: 'previous',
    figures: [
      { id: 'private' },
    ],
  })
  globalThis.window = {
    localStorage: {
      getItem: () => stored,
      setItem: () => { throw new Error('Quota exceeded') },
      removeItem: () => { stored = null },
    },
  }
  mock.method(console, 'error', () => {})
  mock.method(account, 'get', async () => ({ $id: 'next', labels: [] }))
  try {
    await auth.refreshUser()
    assert.equal(auth.currentUser.value.$id, 'next')
    assert.equal(stored, null)
    assert.match(auth.authError.value, /archivio offline non disponibile/)
  } finally {
    if (previousWindow === undefined)
      delete globalThis.window
    else globalThis.window = previousWindow
  }
})

it('figure listing paginates beyond 100 rows', async () => {
  const first = Array.from({ length: 100 }, (_, i) => ({ $id: `figure-${i}` }))
  const pages = [
    first,
    [
      { $id: 'last' },
    ],
  ]
  const list = mock.method(tablesDB, 'listRows', async () => ({
    rows: pages.shift(),
  }))
  const result = await listFigures()
  assert.equal(result.length, 101)
  assert.equal(result.at(-1).id, 'last')
  assert.ok(list.mock.calls.every(call => call.arguments[0].queries.includes(Query.orderAsc('$id'))))
  assert.equal(list.mock.callCount(), 2)
  assert.ok(list.mock.calls[1].arguments[0].queries.some(query => query.includes('cursorAfter')))
})

it('user management delegates listing and role changes to the Appwrite Function', async () => {
  const calls = []
  mock.method(functions, 'createExecution', async (params) => {
    calls.push(params)
    return {
      status: 'completed',
      responseStatusCode: 200,
      responseBody: JSON.stringify(JSON.parse(params.body).action === 'set-role'
        ? {
            user: { $id: 'user-1', role: 'admin' },
          }
        : {
            users: [
              { $id: 'user-1', role: 'user' },
            ],
          }),
    }
  })

  const result = await roles.listUsers()
  await roles.setUserRole('user-1', 'admin')

  assert.deepEqual(result, [
    { $id: 'user-1', role: 'user' },
  ])
  assert.equal(calls.length, 2)
  assert.equal(calls[0].functionId, 'dance-user-management')
  assert.deepEqual(JSON.parse(calls[0].body), { action: 'list' })
  assert.deepEqual(JSON.parse(calls[1].body), { action: 'set-role', userId: 'user-1', role: 'admin' })
  assert.equal(calls[0].headers['Content-Type'], 'application/json')
  assert.equal(calls[0].async, false)
})

it('user management reports function errors to its caller', async () => {
  mock.method(functions, 'createExecution', async () => ({
    status: 'completed',
    responseStatusCode: 403,
    responseBody: JSON.stringify({ error: 'Super admin required.' }),
  }))

  await assert.rejects(roles.listUsers(), /Super admin required/)
})

it('role audit completion failure cannot be mistaken for a safely retryable rejected change', async () => {
  mock.method(functions, 'createExecution', async () => ({
    status: 'completed',
    responseStatusCode: 500,
    responseBody: JSON.stringify({
      error: 'Completion failed',
      auditPending: true,
      user: { $id: 'target', role: 'admin' },
    }),
  }))
  await assert.rejects(roles.setUserRole('target', 'admin'), error => error.auditPending && /Non ripetere/.test(error.message))
})

it('practice API never supplies an owner and rejects malformed success responses', async () => {
  const execute = mock.method(functions, 'createExecution', async () => ({
    status: 'completed',
    responseStatusCode: 200,
    responseBody: JSON.stringify({ records: [], lists: [] }),
  }))
  assert.deepEqual(await practiceRequest('list'), { records: [], lists: [] })
  assert.deepEqual(JSON.parse(execute.mock.calls[0].arguments[0].body), { action: 'list', service: 'practice' })
  execute.mock.mockImplementation(async () => ({
    status: 'completed',
    responseStatusCode: 200,
    responseBody: '{}',
  }))
  await assert.rejects(practiceRequest('save-figure', { figureId: '70' }), /non validi/)
  await assert.rejects(practiceRequest('list-favorites'), /non validi/)
  execute.mock.mockImplementation(async () => ({
    status: 'completed',
    responseStatusCode: 200,
    responseBody: JSON.stringify({ figureId: '70', favorite: false }),
  }))
  await assert.rejects(practiceRequest('save-favorite', { figureId: '70', favorite: true }), /non validi/)
  assert.deepEqual(await practiceRequest('save-favorite', { figureId: '70', favorite: false }), { figureId: '70', favorite: false })
})

it('analytics events write their type and omit empty figure targets', async () => {
  const create = mock.method(tablesDB, 'createRow', async params => params)
  await recordAnalyticsEvent({
    eventType: ANALYTICS_EVENTS.DASHBOARD_NAV_CLICK,
    eventTarget: 'catalogo',
    userId: 'user-1',
  })

  const params = create.mock.calls[0].arguments[0]
  assert.equal(params.tableId, 'figure_views')
  assert.equal(params.data.eventType, 'dashboard_nav_click')
  assert.equal(params.data.eventTarget, 'catalogo')
  assert.equal(params.data.userId, 'user-1')
  assert.equal('figureId' in params.data, false)

  await recordAnalyticsEvent({
    eventType: ANALYTICS_EVENTS.PAGE_VIEW,
    eventTarget: 'home',
    userId: 'user-1',
  })
  assert.equal(create.mock.calls[1].arguments[0].data.eventType, 'page_view')
  assert.equal(create.mock.calls[1].arguments[0].data.eventTarget, 'home')

  await recordFigureView('figure-1', 'user-1')
  assert.equal(create.mock.calls[2].arguments[0].data.eventType, 'figure_view')
  assert.equal(create.mock.calls[2].arguments[0].data.figureId, 'figure-1')
})

it('analytics events are not written for anonymous users', async () => {
  const create = mock.method(tablesDB, 'createRow', async params => params)
  await recordAnalyticsEvent({
    eventType: ANALYTICS_EVENTS.FIGURE_CARD_CLICK,
    figureId: 'figure-1',
  })
  assert.equal(create.mock.callCount(), 0)
})

it('new figures use the trusted audited backend, never browser-supplied creator identity', async () => {
  const create = mock.method(tablesDB, 'createRow', async () => {
    throw new Error('Direct figure writes forbidden')
  })
  const execute = mock.method(functions, 'createExecution', async () => ({
    status: 'completed',
    responseStatusCode: 200,
    responseBody: JSON.stringify({
      figure: { $id: 'new' },
    }),
  }))
  await saveFigure({
    data: { nome: 'Nuova' },
    userId: 'user-1',
  })
  assert.equal(create.mock.callCount(), 0)
  assert.deepEqual(JSON.parse(execute.mock.calls[0].arguments[0].body), {
    service: 'figures',
    action: 'save',
    data: { nome: 'Nuova' },
  })
})

it('media enforces the exact 50 MB limit and allowed extensions before upload', async () => {
  const upload = mock.method(functions, 'createExecution', async (params) => {
    const body = JSON.parse(params.body)
    if (body.action === 'upload') {
      return {
        status: 'completed',
        responseStatusCode: 200,
        responseBody: JSON.stringify({
          fileId: `${'a'.repeat(20)}.${body.kind === 'video'
            ? 'mp4'
            : 'png'}`,
          url: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com/videos/${'a'.repeat(20)}.${body.kind === 'video'
            ? 'mp4'
            : 'png'}?X-Amz-Signature=test`,
          expiresAt: Date.now() + 300_000,
          contentType: body.contentType,
          size: body.size,
        }),
      }
    }
    if (body.action === 'complete-upload') {
      return {
        status: 'completed',
        responseStatusCode: 200,
        responseBody: JSON.stringify({ verified: true }),
      }
    }
    return {
      status: 'completed',
      responseStatusCode: 200,
      responseBody: JSON.stringify({
        figure: { $id: 'new', data: body.data, permissions: [] },
      }),
    }
  })
  mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200 }))
  for (const file of [
    { name: 'video.webm', size: MAX_MEDIA_SIZE + 1 },
    { name: 'video.exe', size: 10 },
    { name: 'video.mp4', size: 0 },
  ]) {
    await assert.rejects(saveFigure({ data: {}, video: file }))
  }
  assert.equal(upload.mock.calls.filter(call => JSON.parse(call.arguments[0].body).action === 'upload').length, 0)
  const result = await saveFigure({
    data: { nome: 'Test' },
    video: { name: 'video.mp4', size: MAX_MEDIA_SIZE },
  })
  assert.equal(result.data.videoFileId, `${'a'.repeat(20)}.mp4`)
  assert.deepEqual(result.permissions, [])
})

it('definitively rejected audited writes remove uploaded files and preserve the original error', async () => {
  const fileId = `${'b'.repeat(20)}.png`
  const executions = mock.method(functions, 'createExecution', async (params) => {
    const body = JSON.parse(params.body)
    if (body.action === 'upload') {
      return {
        status: 'completed',
        responseStatusCode: 200,
        responseBody: JSON.stringify({
          fileId,
          url: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com/videos/${fileId}?X-Amz-Signature=test`,
          expiresAt: Date.now() + 300_000,
          contentType: body.contentType,
          size: body.size,
        }),
      }
    }
    if (body.action === 'complete-upload') {
      return {
        status: 'completed',
        responseStatusCode: 200,
        responseBody: JSON.stringify({ verified: true }),
      }
    }
    if (body.action === 'delete-upload') {
      return {
        status: 'completed',
        responseStatusCode: 200,
        responseBody: JSON.stringify({ deleted: fileId }),
      }
    }
    return {
      status: 'completed',
      responseStatusCode: 400,
      responseBody: JSON.stringify({ error: 'Row rejected', outcome: 'rejected' }),
    }
  })
  mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200 }))
  await assert.rejects(saveFigure({
    id: 'existing',
    data: {},
    image: { name: 'image.png', size: 10 },
  }), /Row rejected/)
  assert.ok(executions.mock.calls.some(call => JSON.parse(call.arguments[0].body).action === 'delete-upload'))
})

it('an uncertain function outcome never deletes media that a committed figure may reference', async () => {
  mock.method(functions, 'createExecution', async (params) => {
    const body = JSON.parse(params.body)
    if (body.action === 'upload') {
      return {
        status: 'completed',
        responseStatusCode: 200,
        responseBody: JSON.stringify({
          fileId: `${'c'.repeat(20)}.png`,
          url: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com/videos/${'c'.repeat(20)}.png?X-Amz-Signature=test`,
          expiresAt: Date.now() + 300_000,
          contentType: body.contentType,
          size: body.size,
        }),
      }
    }
    if (body.action === 'complete-upload') {
      return {
        status: 'completed',
        responseStatusCode: 200,
        responseBody: JSON.stringify({ verified: true }),
      }
    }
    throw new Error('Network lost')
  })
  mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200 }))
  await assert.rejects(saveFigure({
    id: 'existing',
    data: {},
    image: { name: 'image.png', size: 10 },
  }), /Esito incerto/)
})
