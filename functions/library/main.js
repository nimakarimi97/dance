import process from 'node:process'
import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3'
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
  return {
    getUser: userId => users.get({ userId }),
    async isFigureVideo(fileId) {
      const result = await db.listRows({
        databaseId: env.APPWRITE_DATABASE_ID || 'dance',
        tableId: env.APPWRITE_FIGURES_TABLE_ID || 'figures',
        queries: [
          Query.equal('videoFileId', fileId),
          Query.limit(1),
          Query.select(['$id']),
        ],
      })
      return result.rows.length > 0
    },
    getFile: fileId => storage.getFile({
      bucketId: env.APPWRITE_MEDIA_BUCKET_ID || 'figure-media',
      fileId,
    }),
    async signVideo(fileId) {
      if (!/^[a-f0-9]{32}$/.test(env.R2_ACCOUNT_ID || '')
        || !env.R2_BUCKET_NAME || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
        throw new Error('Missing R2 configuration.')
      }
      const r2 = new S3Client({
        endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        region: 'auto',
        credentials: {
          accessKeyId: env.R2_ACCESS_KEY_ID,
          secretAccessKey: env.R2_SECRET_ACCESS_KEY,
        },
      })
      try {
        const input = { Bucket: env.R2_BUCKET_NAME, Key: fileId }
        await r2.send(new HeadObjectCommand(input), {
          abortSignal: AbortSignal.timeout(5000),
        })
        const expiresIn = 3600
        const url = await getSignedUrl(r2, new GetObjectCommand(input), { expiresIn })
        return { url, expiresAt: Date.now() + expiresIn * 1000 }
      } finally {
        r2.destroy()
      }
    },
  }
}

export default createLibraryHandler({
  figures,
  practice,
  media: createMediaHandler(createMediaApi),
})
