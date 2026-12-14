export function createMediaApi({
  users,
  db,
  storage,
  endpoint,
  projectId,
  mediaBucket,
  databaseId,
  figuresTableId,
  r2Bucket,
  createR2Client,
  Query,
  HeadObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  getSignedUrl,
}) {
  async function isFigureMediaReferenced(fileId, kind) {
    const result = await db.listRows({
      databaseId,
      tableId: figuresTableId,
      queries: [
        Query.equal(kind === 'video'
          ? 'videoFileId'
          : 'imageFileId', fileId),
        Query.limit(1),
        Query.select(['$id']),
      ],
    })
    return result.rows.length > 0
  }

  function validMediaType(contentType, kind) {
    return (kind === 'video'
      ? ['video/mp4', 'video/webm', 'video/quicktime']
      : ['image/jpeg', 'image/png', 'image/webp']).includes(contentType)
  }

  return {
    getUser: userId => users.get({ userId }),
    isFigureMediaReferenced,
    async canUploadMedia(userId) {
      const user = await users.get({ userId })
      return user.labels?.some(label => ['admin', 'superadmin'].includes(label)) ?? false
    },
    async createUpload({ fileId, contentType, size }) {
      const client = createR2Client()
      try {
        const command = new PutObjectCommand({
          Bucket: r2Bucket,
          Key: fileId,
          ContentType: contentType,
          ContentLength: size,
        })
        const url = await getSignedUrl(client, command, { expiresIn: 300 })
        return { fileId, url, expiresAt: Date.now() + 300_000 }
      } finally {
        client.destroy()
      }
    },
    async signMedia(fileId, kind) {
      if (!await isFigureMediaReferenced(fileId, kind))
        throw new Error('Media is not attached to a figure.')

      const client = createR2Client()
      try {
        const input = { Bucket: r2Bucket, Key: fileId }
        let head
        try {
          head = await client.send(new HeadObjectCommand(input), {
            abortSignal: AbortSignal.timeout(5000),
          })
        } catch (error) {
          const generatedKey = /^[a-f0-9]{20}\.(?:mp4|webm|mov|jpg|jpeg|png|webp)$/i.test(fileId)
          if (generatedKey || (error.name !== 'NotFound' && error.$metadata?.httpStatusCode !== 404))
            throw error
          const metadata = await storage.getFile({ bucketId: mediaBucket, fileId })
          if (kind === 'video'
            ? !metadata.mimeType.startsWith('video/')
            : !metadata.mimeType.startsWith('image/')) {
            throw new Error('Legacy media type did not match the request.')
          }
          const url = new URL(`${endpoint.replace(/\/$/, '')}/storage/buckets/${encodeURIComponent(mediaBucket)}/files/${encodeURIComponent(fileId)}/view`)
          url.searchParams.set('project', projectId)
          return {
            fileId,
            url: String(url),
            expiresAt: Date.now() + 3600_000,
          }
        }
        if (!validMediaType(head.ContentType, kind))
          throw new Error('R2 object media type did not match the request.')
        const expiresIn = 3600
        const url = await getSignedUrl(client, new GetObjectCommand(input), { expiresIn })
        return { fileId, url, expiresAt: Date.now() + expiresIn * 1000 }
      } finally {
        client.destroy()
      }
    },
    async verifyR2Upload(fileId, kind, expectedSize) {
      const client = createR2Client()
      try {
        const result = await client.send(new HeadObjectCommand({ Bucket: r2Bucket, Key: fileId }))
        if (result.ContentLength !== expectedSize || !validMediaType(result.ContentType, kind))
          throw new Error('Uploaded media metadata did not match the request.')
      } finally {
        client.destroy()
      }
    },
    async deleteR2Upload(fileId) {
      const client = createR2Client()
      try {
        await client.send(new DeleteObjectCommand({ Bucket: r2Bucket, Key: fileId }))
      } finally {
        client.destroy()
      }
    },
  }
}
