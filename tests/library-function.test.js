import assert from 'node:assert/strict'
import { it } from 'node:test'
import { createFigureManagementHandler } from '../functions/figure-management/figure-management.js'
import { createLibraryHandler } from '../functions/library/dispatch.js'
import { createMediaHandler } from '../functions/library/media.js'
import { createPracticeHandler } from '../functions/practice/practice.js'

function context(body, userId = 'member') {
  return {
    req: {
      method: 'POST',
      headers: userId
        ? { 'x-appwrite-user-id': userId }
        : {},
      bodyJson: body,
    },
    res: {
      json: (body, status = 200) => ({ body, status }),
    },
    error() {},
  }
}

it('media routes reject guests and invalid uploads before creating a privileged API', async () => {
  const media = createMediaHandler(() => {
    throw new Error('Must not create API')
  })
  const handler = createLibraryHandler({ media })
  assert.equal((await handler(context({ service: 'media', action: 'video', fileId: 'file' }, ''))).status, 401)
  assert.equal((await handler(context({ service: 'media', action: 'image', fileId: '../other' }))).status, 400)
  assert.equal((await handler(context({ service: 'media', action: 'upload', fileId: 'file' }))).status, 400)
})

it('R2 media access validates identity, the figure reference and object before signing', async () => {
  const calls = []
  const api = {
    getUser: async (id) => {
      calls.push(['user', id])
      return { status: true }
    },
    isFigureMediaReferenced: async (id, kind) => {
      calls.push(['figure', id, kind])
      return true
    },
    signMedia: async (id) => {
      calls.push([
        'sign',
        id,
      ])
      return {
        url: 'signed-url',
        expiresAt: 1234,
      }
    },
  }
  const result = await createMediaHandler(() => api)(context({
    action: 'video',
    fileId: 'a'.repeat(32),
  }))
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, {
    fileId: 'a'.repeat(32),
    url: 'signed-url',
    expiresAt: 1234,
  })
  assert.deepEqual(calls, [
    ['user', 'member'],
    [
      'sign',
      'a'.repeat(32),
    ],
  ])

  api.getUser = async () => ({ status: false })
  assert.equal((await createMediaHandler(() => api)(context({
    action: 'video',
    fileId: 'a'.repeat(32),
  }))).status, 403)
  api.getUser = async () => ({ status: true })
  api.signMedia = async () => {
    throw new Error('not available')
  }
  assert.equal((await createMediaHandler(() => api)(context({
    action: 'video',
    fileId: 'a'.repeat(32),
  }))).status, 503)
})

it('media outages return a failure response without Appwrite fallback messaging', async () => {
  const logs = []
  const request = context({
    action: 'video',
    fileId: 'a'.repeat(32),
  })
  request.error = value => logs.push(value)
  const handler = createMediaHandler(() => ({
    getUser: async () => ({ status: true }),
    isFigureMediaReferenced: async () => true,
    signMedia: async () => { throw new Error('secret-signed-url') },
  }))
  const result = await handler(request)
  assert.equal(result.status, 503)
  assert.ok(result.body.error)
  assert.deepEqual(logs, ['R2 media request failed (Error).'])
})

it('uploads are admin-only, type/size checked and use server-generated R2 keys', async () => {
  const calls = []
  const api = {
    getUser: async () => ({ status: true }),
    canUploadMedia: async () => true,
    createUpload: async (upload) => {
      calls.push(upload)
      return { fileId: upload.fileId, url: 'signed-put-url', expiresAt: 1234 }
    },
  }
  const handler = createMediaHandler(() => api)
  assert.equal((await handler(context({
    action: 'upload',
    kind: 'video',
    contentType: 'video/mp4',
    size: 10,
  }))).status, 200)
  assert.match(calls[0].fileId, /^[a-f0-9]{20}\.mp4$/)
  assert.equal((await handler(context({
    action: 'upload',
    kind: 'video',
    contentType: 'text/html',
    size: 10,
  }))).status, 400)
  api.canUploadMedia = async () => false
  assert.equal((await handler(context({
    action: 'upload',
    kind: 'image',
    contentType: 'image/png',
    size: 10,
  }))).status, 403)
})

it('shared function rejects missing or unknown service without constructing a privileged API', async () => {
  const unexpected = () => {
    throw new Error('Must not dispatch')
  }
  const handler = createLibraryHandler({ figures: unexpected, practice: unexpected })
  assert.equal((await handler(context({ action: 'list' }))).status, 400)
  assert.equal((await handler(context({ service: '__proto__', action: 'save' }))).status, 400)
})

it('users execution access does not confer figure-admin privileges or trust body labels', async () => {
  const handler = createLibraryHandler({
    figures: createFigureManagementHandler({
      getUser: async () => ({ labels: [] }),
      begin: () => { throw new Error('Must not write') },
    }),
    practice: createPracticeHandler({
      getUser: async () => ({ labels: [] }),
      list: async (_table, owner) => [
        { owner },
      ],
    }),
  })
  const denied = await handler(context({
    service: 'figures',
    action: 'save',
    actorId: 'admin',
    labels: ['superadmin'],
  }))
  assert.equal(denied.status, 403)
  const own = await handler(context({ service: 'practice', action: 'list', owner: 'other' }))
  assert.equal(own.status, 200)
  assert.deepEqual(own.body.records, [
    { owner: 'member' },
  ])
})

it('neither shared route accepts unauthenticated execution or role-management actions', async () => {
  const handler = createLibraryHandler({
    figures: createFigureManagementHandler({
      getUser: async () => ({
        labels: ['admin'],
      }),
    }),
    practice: createPracticeHandler({
      getUser: async () => ({
        labels: ['superadmin'],
      }),
    }),
  })
  for (const service of ['figures', 'practice']) {
    assert.equal((await handler(context({ service, action: 'list' }, ''))).status, 401)
    assert.equal((await handler(context({
      service,
      action: 'set-role',
      userId: 'target',
      role: 'superadmin',
    }))).status, 400)
  }
})
