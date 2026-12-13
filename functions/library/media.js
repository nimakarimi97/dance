export function createMediaHandler(createApi) {
  return async ({ req, res, error }) => {
    if (req.method !== 'POST')
      return res.json({ error: 'Metodo non consentito.' }, 405)
    const userId = req.headers?.['x-appwrite-user-id']
    if (!userId)
      return res.json({ error: 'Accedi per guardare il video.' }, 401)
    const { action, fileId } = req.bodyJson ?? {}
    if (action !== 'video' || typeof fileId !== 'string' || !/^[a-z0-9][\w.-]{0,35}$/i.test(fileId))
      return res.json({ error: 'Video non valido.' }, 400)
    try {
      const api = createApi(req.headers?.['x-appwrite-key'])
      const user = await api.getUser(userId)
      if (!user.status)
        return res.json({ error: 'Accesso non consentito.' }, 403)
      if (!await api.isFigureVideo(fileId))
        return res.json({ error: 'Video non disponibile.' }, 404)
      const file = await api.getFile(fileId)
      if (!file.mimeType.startsWith('video/'))
        return res.json({ error: 'Video non disponibile.' }, 404)
      const { url, expiresAt } = await api.signVideo(fileId)
      return res.json({ fileId, url, expiresAt })
    } catch (cause) {
      error(`R2 video request failed (${cause.code || cause.name || 'internal'}).`)
      return res.json({ error: 'Video R2 non disponibile. Uso del backup Appwrite.' }, 503)
    }
  }
}
