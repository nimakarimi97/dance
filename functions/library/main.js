import process from 'node:process'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { Client, Query, Storage, TablesDB, Users } from 'node-appwrite'
import figures from '../figure-management/main.js'
import practice from '../practice/main.js'
import { createLibraryHandler } from './dispatch.js'
import { createMediaHandler } from './media.js'

function createMediaApi(runtimeKey) {
  const env = process.env
  const endpoint = env.APPWRITE_FUNCTION_API_ENDPOINT
  const projectId = env.APPWRITE_FUNCTION_PROJECT_ID
  const key = runtimeKey || env.APPWRITE_FUNCTION_API_KEY
  if (!endpoint || !projectId || !key)
    throw new Error('Missing function configuration.')
  const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(key)
  const users = new Users(client)
  const db = new TablesDB(client)
  const storage = new Storage(client)
  const mediaBucket = env.APPWRITE_MEDIA_BUCKET_ID || 'figure-media'
  const r2Config = {
    accountId: env.R2_ACCOUNT_ID,
    bucket: env.R2_BUCKET_NAME,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  }
  function createR2Client() {
    if (!/^[a-f0-9]{32}$/.test(r2Config.accountId || '')
      || !r2Config.bucket || !r2Config.accessKeyId || !r2Config.secretAccessKey) {
      throw new Error('Missing R2 configuration.')
    }
    return new S3Client({
      endpoint: `https://${r2Config.accountId}.r2.cloudflarestorage.com`,
      region: 'auto',
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: r2Config.accessKeyId,
        secretAccessKey: r2Config.secretAccessKey,
      },
    })
  }
  return {
    async canUploadMedia(userId) {
      const user = await users.get({ userId })
      return user.labels?.some(label => ['admin', 'superadmin'].includes(label)) ?? false
    },
    async createUpload({ fileId, contentType, size }) {
      const client = createR2Client()
      try {
        const command = new PutObjectCommand({
          Bucket: r2Config.bucket,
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
    async signMedia(fileId, kind, userId) {
      const isR2Object = /^[a-f0-9]{20}\.(?:mp4|webm|mov|jpg|jpeg|png|webp)$/i.test(fileId)
      const r2 = isR2Object
        ? createR2Client()
        : null
      try {
        const input = { Bucket: r2Config.bucket, Key: fileId }
        const figureRows = await db.listRows({
          databaseId: env.APPWRITE_DATABASE_ID || 'dance',
          tableId: env.APPWRITE_FIGURES_TABLE_ID || 'figures',
          queries: [
            Query.equal(
              kind === 'video'
                ? 'videoFileId'
                : 'imageFileId',
              fileId,
            ),
            Query.limit(1),
            Query.select(['$id']),
          ],
        })
        if (!figureRows.rows.length) {
          throw new Error('Media is not attached to a figure.')
        }
        if (isR2Object) {
          const head = await r2.send(new HeadObjectCommand(input), {
            abortSignal: AbortSignal.timeout(5000),
          })
          const allowed = kind === 'video'
            ? new Set([
                'video/mp4',
                'video/webm',
                'video/quicktime',
              ])
            : new Set([
                'image/jpeg',
                'image/png',
                'image/webp',
              ])
          if (!allowed.has(head.ContentType))
            throw new Error('R2 object media type did not match the request.')
        } else {
          const user = await users.get({ userId })
          if (!user.status) {
            throw new Error('Account is disabled.')
          }
          const metadata = await storage.getFile({ bucketId: mediaBucket, fileId })
          if (kind === 'video'
            ? !metadata.mimeType.startsWith('video/')
            : !metadata.mimeType.startsWith('image/')) {
            throw new Error('Legacy media type did not match the request.')
          }
        }
        const expiresIn = 3600
        const url = isR2Object
          ? await getSignedUrl(r2, new GetObjectCommand(input), { expiresIn })
          : String(storage.getFileView({
              bucketId: mediaBucket,
              fileId,
            }))
        return { fileId, url, expiresAt: Date.now() + expiresIn * 1000 }
      } finally {
        r2?.destroy()
      }
    },
    async verifyR2Upload(fileId, kind, expectedSize) {
      const client = createR2Client()
      try {
        const result = await client.send(new HeadObjectCommand({
          Bucket: r2Config.bucket,
          Key: fileId,
        }))
        const allowed = kind === 'video'
          ? new Set([
              'video/mp4',
              'video/webm',
              'video/quicktime',
            ])
          : new Set([
              'image/jpeg',
              'image/png',
              'image/webp',
            ])
        if (result.ContentLength !== expectedSize || !allowed.has(result.ContentType))
          throw new Error('Uploaded media metadata did not match the request.')
      } finally {
        client.destroy()
      }
    },
    async deleteR2Upload(fileId) {
      const client = createR2Client()
      try {
        await client.send(new DeleteObjectCommand({ Bucket: r2Config.bucket, Key: fileId }))
      } finally {
        client.destroy()
      }
    },
  }
}

export default createLibraryHandler({
  figures,
  practice,
  media: createMediaHandler(createMediaApi),
})
