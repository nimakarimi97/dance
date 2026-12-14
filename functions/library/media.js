import { randomBytes } from 'node:crypto'

const MEDIA_TYPES = {
  video: new Map([
    ['video/mp4', 'mp4'],
    ['video/webm', 'webm'],
    ['video/quicktime', 'mov'],
  ]),
  image: new Map([
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
  ]),
}

function mediaType(kind) {
  return MEDIA_TYPES[kind] || null
}

export function createMediaHandler(createApi) {
  return async ({ req, res, error }) => {
    if (req.method !== 'POST')
      return res.json({ error: 'Metodo non consentito.' }, 405)
    const userId = req.headers?.['x-appwrite-user-id']
    if (!userId)
      return res.json({ error: 'Accedi per usare i file multimediali.' }, 401)
    const { action, fileId, kind, contentType, size } = req.bodyJson ?? {}
    if (![
      'upload',
      'complete-upload',
      'delete-upload',
      'video',
      'image',
    ].includes(action)
    || (action === 'upload' && (!mediaType(kind) || typeof contentType !== 'string'))
    || (action === 'complete-upload' && (!mediaType(kind) || typeof fileId !== 'string'
      || !/^[a-f0-9]{20}\.(?:mp4|webm|mov|jpg|jpeg|png|webp)$/i.test(fileId)
      || !Number.isInteger(size) || size < 1 || size > 50_000_000))
    || (action === 'delete-upload' && (typeof fileId !== 'string'
      || !/^[a-f0-9]{20}\.(?:mp4|webm|mov|jpg|jpeg|png|webp)$/i.test(fileId)))
    || (['video', 'image'].includes(action) && (typeof fileId !== 'string'
      || !/^(?:[a-f0-9]{20}\.(?:mp4|webm|mov|jpg|jpeg|png|webp)|[a-z0-9][\w-]{0,35})$/i.test(fileId)))
    || (action === 'upload' && (!Number.isInteger(size) || size < 1 || size > 50_000_000
      || !mediaType(kind).has(contentType)))) {
      return res.json({ error: 'File multimediale non valido.' }, 400)
    }
    try {
      const api = createApi(req.headers?.['x-appwrite-key'])
      const user = await api.getUser(userId)
      if (!user.status)
        return res.json({ error: 'Accesso non consentito.' }, 403)
      if (action === 'upload') {
        if (!await api.canUploadMedia(userId))
          return res.json({ error: 'Accesso non consentito.' }, 403)
        const key = `${randomBytes(10).toString('hex')}.${MEDIA_TYPES[kind].get(contentType)}`
        const upload = await api.createUpload({ fileId: key, contentType, size })
        return res.json({ ...upload, contentType, size })
      }
      if (action === 'complete-upload') {
        if (!await api.canUploadMedia(userId))
          return res.json({ error: 'Accesso non consentito.' }, 403)
        await api.verifyR2Upload(fileId, kind, size)
        return res.json({ verified: true })
      }
      if (action === 'delete-upload') {
        if (!await api.canUploadMedia(userId))
          return res.json({ error: 'Accesso non consentito.' }, 403)
        if (await api.isFigureMediaReferenced(fileId, 'video') || await api.isFigureMediaReferenced(fileId, 'image'))
          return res.json({ error: 'Il file è ancora collegato a una figura.' }, 409)
        await api.deleteR2Upload(fileId)
        return res.json({ deleted: fileId })
      }
      const { url, expiresAt } = await api.signMedia(fileId, action, userId)
      return res.json({ fileId, url, expiresAt })
    } catch (cause) {
      error(`R2 media request failed (${cause.code || cause.name || 'internal'}).`)
      return res.json({ error: 'File multimediale non disponibile.' }, 503)
    }
  }
}
