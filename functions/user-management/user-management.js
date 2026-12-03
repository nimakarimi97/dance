const ROLE_LABELS = ['admin', 'superadmin']

function getRole(user) {
  if (user.labels?.includes('superadmin'))
    return 'superadmin'
  if (user.labels?.includes('admin'))
    return 'admin'
  return 'user'
}

function toPublicUser(user, providers = new Map()) {
  return {
    $id: user.$id,
    userId: user.$id,
    name: user.name ?? '',
    email: user.email ?? '',
    labels: user.labels ?? [],
    role: getRole(user),
    registration: user.registration ?? null,
    providers: [
      ...(providers.get(user.$id) ?? []),
    ],
  }
}

async function listUserProviders(api) {
  const providers = new Map()
  let cursor

  while (true) {
    const page = await api.listGoogleIdentitiesPage(cursor)
    if (!Array.isArray(page.identities))
      throw new TypeError('Appwrite returned an invalid identity page.')
    for (const identity of page.identities) {
      if (!identity.userId || identity.provider !== 'google')
        continue
      if (!providers.has(identity.userId))
        providers.set(identity.userId, new Set())
      providers.get(identity.userId).add('google')
    }
    if (page.identities.length < 100)
      return providers

    const nextCursor = page.identities.at(-1)?.$id
    if (!nextCursor || nextCursor === cursor)
      throw new Error('Appwrite identity pagination did not advance.')
    cursor = nextCursor
  }
}

async function listAllUsers(api) {
  const users = []
  let cursor

  while (true) {
    const page = await api.listUsersPage(cursor)
    if (!Array.isArray(page.users))
      throw new TypeError('Appwrite returned an invalid user page.')
    users.push(...page.users)
    if (page.users.length < 100)
      return users

    const nextCursor = page.users.at(-1)?.$id
    if (!nextCursor || nextCursor === cursor)
      throw new Error('Appwrite user pagination did not advance.')
    cursor = nextCursor
  }
}

export function createUserManagementHandler(api) {
  return async ({ req, res, log, error }) => {
    if (req.method !== 'POST')
      return res.json({ error: 'Method not allowed.' }, 405)

    const callerId = req.headers?.['x-appwrite-user-id']
    if (!callerId)
      return res.json({ error: 'Sign in as a super admin to continue.' }, 401)

    let actor
    try {
      actor = await api.getUser(callerId)
    } catch {
      error('Could not verify function caller.')
      return res.json({ error: 'Unable to verify your account.' }, 500)
    }
    if (!actor.labels?.includes('superadmin')) {
      return res.json({ error: 'Only a super admin can manage users.' }, 403)
    }

    const { action, userId, role, cursor, limit = 25 } = req.bodyJson ?? {}

    try {
      if (action === 'audit') {
        if ((cursor !== undefined && (typeof cursor !== 'string' || !/^[a-z0-9][\w.-]{0,35}$/i.test(cursor)))
          || !Number.isInteger(limit) || limit < 1 || limit > 50) {
          return res.json({ error: 'Invalid pagination.' }, 400)
        }
        const page = await api.listAudit({ cursor, limit })
        const userNames = new Map()
        const userIds = [
          ...new Set(page.entries.flatMap(entry => [entry.actorId, entry.targetId]).filter(Boolean)),
        ]
        await Promise.all(userIds.map(async (userId) => {
          try {
            const user = await api.getUser(userId)
            userNames.set(userId, user.name?.trim() || '')
          } catch (cause) {
            if (cause.code !== 404)
              throw cause
            userNames.set(userId, '')
          }
        }))
        return res.json({
          ...page,
          entries: page.entries.map(entry => ({
            ...entry,
            actorName: userNames.get(entry.actorId) || '',
            targetName: userNames.get(entry.targetId) || '',
          })),
        })
      }
      if (action === 'list') {
        const [users, providers] = await Promise.all([
          listAllUsers(api),
          listUserProviders(api),
        ])
        return res.json({
          users: users.map(user => toPublicUser(user, providers)),
          total: users.length,
        })
      }

      if (action !== 'set-role' || typeof userId !== 'string' || !/^[a-z0-9][\w.-]{0,35}$/i.test(userId) || !['user', 'admin', 'superadmin'].includes(role)) {
        return res.json({ error: 'Invalid user role request.' }, 400)
      }
      if (userId === callerId) {
        return res.json({ error: 'You cannot change your own role.' }, 409)
      }

      let target
      try {
        target = await api.getUser(userId)
      } catch (cause) {
        if (cause.code === 404)
          return res.json({ error: 'User not found.' }, 404)
        throw cause
      }

      const labels = (target.labels ?? []).filter(label => !ROLE_LABELS.includes(label))
      if (role !== 'user')
        labels.push(role)
      const pending = await api.createAudit({
        kind: 'role',
        actorId: callerId,
        targetId: userId,
        action: 'set-role',
        status: 'pending',
        operationId: api.unique(),
        before: JSON.stringify({
          role: getRole(target),
        }),
        after: JSON.stringify({ role }),
      })
      let updated
      try {
        updated = await api.updateLabels(userId, labels)
      } catch {
        try {
          await api.createAudit({
            kind: 'role',
            actorId: callerId,
            targetId: userId,
            action: 'set-role',
            status: 'error',
            operationId: pending.operationId,
            before: JSON.stringify({
              role: getRole(target),
            }),
            after: JSON.stringify({ requestedRole: role, outcome: 'unknown' }),
          })
        } catch { error('Role change outcome audit could not be recorded; pending entry requires reconciliation.') }
        return res.json({ error: 'Role change could not be confirmed. Reload users and reconcile the pending audit before retrying.' }, 500)
      }
      try {
        await api.createAudit({
          kind: 'role',
          actorId: callerId,
          targetId: userId,
          action: 'set-role',
          status: 'completed',
          operationId: pending.operationId,
          before: JSON.stringify({
            role: getRole(target),
          }),
          after: JSON.stringify({
            role: getRole(updated),
          }),
        })
      } catch {
        error('Role changed but completion audit failed; pending entry requires reconciliation.')
        return res.json({
          user: toPublicUser(updated),
          error: 'Role changed, but audit completion failed. Do not retry; reconcile pending audit.',
          auditPending: true,
        }, 500)
      }
      log(`Role changed by ${callerId} for ${userId}: ${role}`)
      return res.json({
        user: toPublicUser(updated),
      })
    } catch {
      error('User management request failed.')
      return res.json({ error: 'User management request failed. Please try again.' }, 500)
    }
  }
}
