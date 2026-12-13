#!/usr/bin/env node
// One-time migration: copies files from the Appwrite Storage REST API to R2
// under their Appwrite file IDs, then verifies the destination sizes.
//
// Usage:
//   node scripts/migrate-storage-to-r2.mjs            # copy and verify
//   node scripts/migrate-storage-to-r2.mjs --dry-run  # list only, no writes
//   Add --videos-only to exclude non-video files.
//
// Required env: APPWRITE_REGION, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_BUCKET_ID,
//               R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME
// Optional env: MIGRATION_FAILURE_LOG (default: migration-failures.json)

import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import {
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { Query } from 'appwrite'

function requireEnv(env, name) {
  const value = env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

function createAppwriteRequest(env, bucket) {
  const region = requireEnv(env, 'APPWRITE_REGION')
  if (!/^[a-z0-9-]+$/.test(region)) {
    throw new Error('APPWRITE_REGION must be a Cloud region code, such as fra')
  }
  const base = `https://${region}.cloud.appwrite.io/v1/storage/buckets/${encodeURIComponent(bucket)}/files`
  const headers = {
    'X-Appwrite-Project': requireEnv(env, 'APPWRITE_PROJECT_ID'),
    'X-Appwrite-Key': requireEnv(env, 'APPWRITE_API_KEY'),
  }

  return async (path, action, queries = []) => {
    const url = new URL(`${base}${path}`)
    for (const query of queries) {
      url.searchParams.append('queries[]', query)
    }
    const response = await fetch(url, { headers, redirect: 'error' })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`Appwrite Storage ${action} failed (HTTP ${response.status})`)
    }
    return response
  }
}

async function listSourceObjects(request, videosOnly) {
  const objects = []
  const pageSize = 100
  let cursor
  for (;;) {
    const queries = [
      Query.limit(pageSize),
      Query.orderAsc('$id'),
    ]
    if (cursor) {
      queries.push(Query.cursorAfter(cursor))
    }
    const { files } = await (await request('', 'list', queries)).json()
    if (!Array.isArray(files)) {
      throw new TypeError('Appwrite Storage list response did not contain files')
    }
    for (const file of files) {
      if (videosOnly && !file.mimeType.startsWith('video/')) {
        continue
      }
      objects.push({ key: file.$id, size: file.sizeOriginal, contentType: file.mimeType })
    }
    if (files.length < pageSize) {
      return objects
    }
    const nextCursor = files.at(-1).$id
    if (!nextCursor || nextCursor === cursor) {
      throw new Error('Appwrite Storage list cursor did not advance')
    }
    cursor = nextCursor
  }
}

async function listDestinationObjects({ client, bucket }) {
  const objects = []
  let ContinuationToken
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken }))
    for (const item of page.Contents ?? []) {
      objects.push({ key: item.Key, size: item.Size })
    }
    ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (ContinuationToken)
  return objects
}

async function getDestinationSize(destination, key) {
  try {
    const head = await destination.client.send(new HeadObjectCommand({ Bucket: destination.bucket, Key: key }))
    return head.ContentLength
  } catch (error) {
    if (error.name === 'NotFound' || error.$metadata?.httpStatusCode === 404) {
      return undefined
    }
    throw error
  }
}

async function copyObject(request, destination, { key, size, contentType }) {
  // Skip objects already copied with the same size so reruns resume cheaply.
  if (await getDestinationSize(destination, key) === size) {
    return 'skipped'
  }

  const response = await request(`/${encodeURIComponent(key)}/download`, 'download')
  const body = Buffer.from(await response.arrayBuffer())
  if (body.length !== size) {
    throw new Error(`size mismatch after download: source=${size} downloaded=${body.length}`)
  }
  await destination.client.send(new PutObjectCommand({
    Bucket: destination.bucket,
    Key: key,
    Body: body,
    ContentLength: size,
    ContentType: contentType,
    ContentMD5: createHash('md5').update(body).digest('base64'),
  }))

  const copiedSize = await getDestinationSize(destination, key)
  if (copiedSize !== size) {
    throw new Error(`size mismatch after copy: source=${size} destination=${copiedSize}`)
  }
  return 'copied'
}

export async function migrateStorageToR2({ env = process.env, dryRun = false, videosOnly = false } = {}) {
  const sourceBucket = requireEnv(env, 'APPWRITE_BUCKET_ID')
  const request = createAppwriteRequest(env, sourceBucket)
  const bucket = requireEnv(env, 'R2_BUCKET_NAME')
  const accountId = requireEnv(env, 'R2_ACCOUNT_ID')
  if (!/^[a-f0-9]{32}$/.test(accountId)) {
    throw new Error('R2_ACCOUNT_ID must be a Cloudflare account ID, not an endpoint URL')
  }
  const credentials = {
    accessKeyId: requireEnv(env, 'R2_ACCESS_KEY_ID'),
    secretAccessKey: requireEnv(env, 'R2_SECRET_ACCESS_KEY'),
  }

  console.log(`Listing source bucket "${sourceBucket}"...`)
  const sourceObjects = await listSourceObjects(request, videosOnly)
  const count = sourceObjects.length
  const totalBytes = sourceObjects.reduce((sum, object) => sum + object.size, 0)
  const label = `${videosOnly ? 'video' : 'file'}${count === 1
    ? ''
    : 's'}`
  if (dryRun) {
    console.log(`Dry run: would copy ${count} ${label} (${totalBytes} bytes) to "${bucket}".`)
    return true
  }

  console.log(`Found ${count} ${label} (${totalBytes} bytes) in source.`)
  const client = new S3Client({
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    region: 'auto',
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    credentials,
  })
  try {
    const destination = { client, bucket }
    const failures = []
    const counts = { copied: 0, skipped: 0 }

    for (const [index, object] of sourceObjects.entries()) {
      try {
        const result = await copyObject(request, destination, object)
        counts[result] += 1
        console.log(`[${index + 1}/${count}] ${result}: ${object.key}`)
      } catch (error) {
        failures.push({ key: object.key, size: object.size, error: error.message })
        console.error(`[${index + 1}/${count}] FAILED: ${object.key} (${error.message})`)
      }
    }

    console.log('Verifying destination keys and sizes...')
    const destinationObjects = await listDestinationObjects(destination)
    const destinationSizes = new Map(destinationObjects.map(({ key, size }) => [key, size]))
    const missing = sourceObjects.filter(({ key }) => !destinationSizes.has(key)).map(({ key }) => key)
    const mismatched = sourceObjects
      .filter(({ key, size }) => destinationSizes.has(key) && destinationSizes.get(key) !== size)
      .map(({ key, size }) => ({
        key,
        size,
        destinationSize: destinationSizes.get(key),
      }))

    console.log(`Copied: ${counts.copied}, skipped (already present): ${counts.skipped}, failed: ${failures.length}`)
    console.log(`Source selected: ${count}, destination objects: ${destinationObjects.length}, missing: ${missing.length}, size mismatches: ${mismatched.length}`)

    if (failures.length || missing.length || mismatched.length) {
      const failureLogPath = env.MIGRATION_FAILURE_LOG || 'migration-failures.json'
      await writeFile(failureLogPath, JSON.stringify({ failures, missing, mismatched }, null, 2), { mode: 0o600 })
      console.error(`Wrote failure details to ${failureLogPath}`)
      return false
    }
    return true
  } finally {
    client.destroy()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const verified = await migrateStorageToR2({
      dryRun: process.argv.includes('--dry-run'),
      videosOnly: process.argv.includes('--videos-only'),
    })
    if (!verified) {
      process.exitCode = 1
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
