import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdtemp, readFile, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { migrateStorageToR2 } from '../scripts/migrate-storage-to-r2.mjs'

const env = {
  APPWRITE_REGION: 'fra',
  APPWRITE_PROJECT_ID: 'test-project',
  APPWRITE_API_KEY: 'test-appwrite-key',
  APPWRITE_BUCKET_ID: 'media',
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_BUCKET_NAME: 'videos',
  R2_ACCESS_KEY_ID: 'test-r2-id',
  R2_SECRET_ACCESS_KEY: 'test-r2-secret',
}

it('dry-run paginates past a page of images without downloading or copying them', async ({ mock }) => {
  const log = mock.method(console, 'log', () => {})
  const request = mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'https://fra.cloud.appwrite.io')
    assert.equal(url.pathname, '/v1/storage/buckets/media/files')
    assert.equal(options.headers['X-Appwrite-Project'], 'test-project')
    assert.equal(options.headers['X-Appwrite-Key'], 'test-appwrite-key')
    const queries = url.searchParams.getAll('queries[]').map(value => JSON.parse(value))
    const [limit] = queries.find(query => query.method === 'limit').values
    const cursor = queries.find(query => query.method === 'cursorAfter')
    if (cursor) {
      assert.deepEqual(cursor.values, [`image-${limit - 1}`])
      return Response.json({
        files: [
          { $id: 'video', sizeOriginal: 123, mimeType: 'video/mp4' },
          { $id: 'poster', sizeOriginal: 7, mimeType: 'image/jpeg' },
        ],
      })
    }
    return Response.json({
      files: Array.from({ length: limit }, (_, i) => ({
        $id: `image-${i}`,
        sizeOriginal: 10,
        mimeType: 'image/webp',
      })),
    })
  })
  const send = mock.method(S3Client.prototype, 'send', async () => {
    throw new Error('Dry run must not call R2')
  })

  assert.equal(await migrateStorageToR2({ env, dryRun: true, videosOnly: true }), true)
  assert.equal(request.mock.callCount(), 2)
  assert.equal(send.mock.callCount(), 0)
  assert.deepEqual(log.mock.calls.at(-1).arguments, ['Dry run: would copy 1 video (123 bytes) to "videos".'])
})

it('rejects a denied source request without calling the destination', async ({ mock }) => {
  mock.method(console, 'log', () => {})
  mock.method(globalThis, 'fetch', async () => Response.json({ type: 'api_key_invalid' }, { status: 401 }))
  const send = mock.method(S3Client.prototype, 'send', async () => {
    throw new Error('Must not call R2 on source failure')
  })

  await assert.rejects(migrateStorageToR2({ env }), /Appwrite Storage list failed \(HTTP 401\)/)
  assert.equal(send.mock.callCount(), 0)
})

it('uploads the original bytes and flags a destination size regression on final verification', async ({ mock }) => {
  const dir = await mkdtemp(join(tmpdir(), 'dance-migration-'))
  const failureLog = join(dir, 'failures.json')
  mock.method(console, 'log', () => {})
  mock.method(console, 'error', () => {})
  mock.method(globalThis, 'fetch', async (url) => {
    if (url.pathname.endsWith('/files')) {
      return Response.json({
        files: [
          { $id: 'video', sizeOriginal: 3, mimeType: 'video/mp4' },
        ],
      })
    }
    assert.equal(url.pathname, '/v1/storage/buckets/media/files/video/download')
    return new Response('abc')
  })
  let uploaded = false
  mock.method(S3Client.prototype, 'send', async (command) => {
    if (command instanceof HeadObjectCommand) {
      if (!uploaded) {
        throw Object.assign(new Error('Not found'), { name: 'NotFound' })
      }
      return { ContentLength: 3 }
    }
    if (command instanceof PutObjectCommand) {
      assert.deepEqual(command.input, {
        Bucket: 'videos',
        Key: 'video',
        Body: Buffer.from('abc'),
        ContentLength: 3,
        ContentType: 'video/mp4',
        ContentMD5: 'kAFQmDzST7DWlj99KOF/cg==',
      })
      uploaded = true
      return {}
    }
    assert.ok(command instanceof ListObjectsV2Command)
    return {
      Contents: [
        { Key: 'video', Size: 2 },
      ],
    }
  })

  try {
    assert.equal(await migrateStorageToR2({
      env: { ...env, MIGRATION_FAILURE_LOG: failureLog },
    }), false)
    assert.equal(uploaded, true)
    assert.deepEqual(JSON.parse(await readFile(failureLog, 'utf8')), {
      failures: [],
      missing: [],
      mismatched: [
        { key: 'video', size: 3, destinationSize: 2 },
      ],
    })
  } finally {
    await unlink(failureLog).catch((error) => {
      if (error.code !== 'ENOENT') {
        throw error
      }
    })
    await rmdir(dir)
  }
})
