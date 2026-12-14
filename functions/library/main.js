import process from 'node:process'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { Client, Query, Storage, TablesDB, Users } from 'node-appwrite'
import figures from '../figure-management/main.js'
import practice from '../practice/main.js'
import { createLibraryHandler } from './dispatch.js'
import { createMediaApi } from './media-api.js'
import { createMediaHandler } from './media.js'

function createRuntimeMediaApi(runtimeKey) {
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
  return createMediaApi({
    users,
    db,
    storage,
    endpoint,
    projectId,
    mediaBucket,
    databaseId: env.APPWRITE_DATABASE_ID || 'dance',
    figuresTableId: env.APPWRITE_FIGURES_TABLE_ID || 'figures',
    r2Bucket: r2Config.bucket,
    createR2Client,
    Query,
    HeadObjectCommand,
    GetObjectCommand,
    PutObjectCommand,
    DeleteObjectCommand,
    getSignedUrl,
  })
}

export default createLibraryHandler({
  figures,
  practice,
  media: createMediaHandler(createRuntimeMediaApi),
})
