import assert from 'node:assert/strict'
import { it } from 'node:test'
import { createUserManagementHandler } from '../functions/user-management/user-management.js'

function makeContext(body, { actorId = 'admin-1', method = 'POST' } = {}) {
  let response
  const context = {
    req: {
      method,
      headers: actorId
        ? { 'x-appwrite-user-id': actorId }
        : {},
      bodyJson: body,
    },
    res: {
      json(payload, status = 200) {
        response = { payload, status }
        return response
      },
    },
    log() {},
    error() {},
  }
  return {
    context,
    get response() { return response },
  }
}

it('user listing requires a super admin and paginates every Appwrite user', async () => {
  const pages = [
    Array.from({ length: 100 }, (_, index) => ({ $id: `user-${index}`, name: `User ${index}`, labels: [] })),
    [
      {
        $id: 'last-user',
        name: 'Last user',
        email: 'last@example.com',
        labels: ['admin'],
      },
    ],
  ]
  const cursors = []
  const handler = createUserManagementHandler({
    async getUser(userId) {
      assert.equal(userId, 'admin-1')
      return {
        $id: userId,
        labels: ['superadmin'],
      }
    },
    async listUsersPage(cursor) {
      cursors.push(cursor)
      return {
        users: pages.shift(),
      }
    },
    async listGoogleIdentitiesPage() { return { identities: [] } },
  })
  const call = makeContext({ action: 'list' })

  await handler(call.context)

  assert.equal(call.response.status, 200)
  assert.equal(call.response.payload.users.length, 101)
  assert.equal(call.response.payload.users.at(-1).role, 'admin')
  assert.equal(call.response.payload.total, 101)
  assert.deepEqual(cursors, [undefined, 'user-99'])
})

it('user listing reports the sign-in providers each user has used', async () => {
  const identityPages = [
    Array.from({ length: 100 }, (_, index) => ({ $id: `identity-${index}`, userId: `user-${index}`, provider: 'google' })),
    [
      { $id: 'identity-100', userId: 'google-user', provider: 'google' },
      { $id: 'identity-101', userId: 'other-user', provider: 'email' },
    ],
  ]
  const identityCursors = []
  const handler = createUserManagementHandler({
    async getUser() {
      return {
        $id: 'admin-1',
        labels: ['superadmin'],
      }
    },
    async listUsersPage() {
      return {
        users: [
          {
            $id: 'google-user',
            name: 'G User',
            email: 'g@example.com',
            labels: [],
          },
          { $id: 'plain-user', labels: [] },
        ],
      }
    },
    async listGoogleIdentitiesPage(cursor) {
      identityCursors.push(cursor)
      return {
        identities: identityPages.shift(),
      }
    },
  })
  const call = makeContext({ action: 'list' })

  await handler(call.context)

  const [googleUser, plainUser] = call.response.payload.users
  assert.deepEqual(googleUser.providers, ['google'])
  assert.deepEqual(plainUser.providers, [])
  assert.deepEqual(identityCursors, [undefined, 'identity-99'])
})

it('non-super-admins cannot list users or change labels', async () => {
  let listCalled = false
  let updateCalled = false
  const handler = createUserManagementHandler({
    async getUser() {
      return {
        labels: ['admin'],
      }
    },
    async listUsersPage() {
      listCalled = true
      return { users: [] }
    },
    async updateLabels() { updateCalled = true },
  })
  const call = makeContext({ action: 'set-role', userId: 'target', role: 'admin' })

  await handler(call.context)

  assert.equal(call.response.status, 403)
  assert.equal(listCalled, false)
  assert.equal(updateCalled, false)
})

it('role audit resolves actor and target display names', async () => {
  const handler = createUserManagementHandler({
    async getUser(userId) {
      return {
        $id: userId,
        name: { 'admin-1': 'Ada Lovelace', 'member-1': 'Grace Hopper' }[userId],
        labels: userId === 'admin-1'
          ? ['superadmin']
          : [],
      }
    },
    async listAudit() {
      return {
        entries: [
          { actorId: 'admin-1', targetId: 'member-1' },
        ],
        nextCursor: null,
      }
    },
  })
  const call = makeContext({ action: 'audit' })

  await handler(call.context)

  assert.equal(call.response.status, 200)
  assert.equal(call.response.payload.entries[0].actorName, 'Ada Lovelace')
  assert.equal(call.response.payload.entries[0].targetName, 'Grace Hopper')
})

it('role updates preserve unrelated labels and cannot target the caller', async () => {
  let updatedLabels
  const handler = createUserManagementHandler({
    unique: () => 'operation-1',
    async createAudit(data) { return data },
    async getUser(userId) {
      return userId === 'admin-1'
        ? {
            $id: userId,
            labels: ['superadmin'],
          }
        : {
            $id: userId,
            name: 'Target',
            email: 'target@example.com',
            labels: ['subscriber'],
          }
    },
    async updateLabels(userId, labels) {
      assert.equal(userId, 'target')
      updatedLabels = labels
      return {
        $id: userId,
        name: 'Target',
        email: 'target@example.com',
        labels,
      }
    },
  })
  const call = makeContext({ action: 'set-role', userId: 'target', role: 'admin' })

  await handler(call.context)

  assert.equal(call.response.status, 200)
  assert.deepEqual(updatedLabels, ['subscriber', 'admin'])
  assert.equal(call.response.payload.user.role, 'admin')

  const selfCall = makeContext({ action: 'set-role', userId: 'admin-1', role: 'user' })
  await handler(selfCall.context)
  assert.equal(selfCall.response.status, 409)
})

it('role changes fail closed without a durable pending audit', async () => {
  let changed = false
  const handler = createUserManagementHandler({
    unique: () => 'operation-1',
    async getUser(id) {
      return {
        $id: id,
        labels: id === 'admin-1'
          ? ['superadmin']
          : [],
      }
    },
    async createAudit() { throw new Error('private upstream details') },
    async updateLabels() { changed = true },
  })
  const call = makeContext({ action: 'set-role', userId: 'target', role: 'admin' })
  await handler(call.context)
  assert.equal(call.response.status, 500)
  assert.equal(changed, false)
  assert.doesNotMatch(JSON.stringify(call.response), /private upstream/)
})

it('role audit appends pending then truthful completion, or unknown error', async () => {
  for (const failChange of [false, true]) {
    const records = []
    const order = []
    const handler = createUserManagementHandler({
      unique: () => 'operation-1',
      async getUser(id) {
        return {
          $id: id,
          labels: id === 'admin-1'
            ? ['superadmin']
            : ['subscriber'],
          prefs: { privateNote: 'secret' },
        }
      },
      async createAudit(data) {
        order.push(data.status)
        records.push(data)
        return data
      },
      async updateLabels(id, labels) {
        order.push('change')
        if (failChange)
          throw new Error('timeout')
        return { $id: id, labels }
      },
    })
    const call = makeContext({ action: 'set-role', userId: 'target', role: 'admin' })
    await handler(call.context)
    assert.deepEqual(order, [
      'pending',
      'change',
      failChange ? 'error' : 'completed',
    ])
    assert.equal(call.response.status, failChange ? 500 : 200)
    assert.equal(records[0].operationId, records[1].operationId)
    assert.doesNotMatch(JSON.stringify(records), /secret|subscriber|privateNote/)
    if (failChange)
      assert.equal(JSON.parse(records[1].after).outcome, 'unknown')
  }
})

it('completion audit failure reports an applied role without claiming rollback', async () => {
  let count = 0
  const handler = createUserManagementHandler({
    unique: () => 'operation-1',
    async getUser(id) {
      return {
        $id: id,
        labels: id === 'admin-1'
          ? ['superadmin']
          : [],
      }
    },
    async createAudit(data) {
      if (++count === 2)
        throw new Error('down')
      return data
    },
    async updateLabels(id, labels) { return { $id: id, labels } },
  })
  const call = makeContext({ action: 'set-role', userId: 'target', role: 'admin' })
  await handler(call.context)
  assert.equal(call.response.status, 500)
  assert.equal(call.response.payload.auditPending, true)
  assert.equal(call.response.payload.user.role, 'admin')
})
