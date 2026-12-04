#!/usr/bin/env node
// One-time migration: copies every object from the Appwrite Storage S3-compatible
// endpoint into a Cloudflare R2 bucket, then verifies sizes on both sides.
//
// Usage:
//   node scripts/migrate-storage-to-r2.mjs            # copy and verify
//   node scripts/migrate-storage-to-r2.mjs --dry-run  # list only, no writes
//
// Required env: APPWRITE_REGION, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_BUCKET_ID,
//               R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME
// Optional env: MIGRATION_FAILURE_LOG (default: migration-failures.json)

import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

const dryRun = process.argv.includes('--dry-run')
const failureLogPath = process.env.MIGRATION_FAILURE_LOG || 'migration-failures.json'

function requireEnv(name) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

const source = {
  bucket: requireEnv('APPWRITE_BUCKET_ID'),
  client: new S3Client({
    endpoint: `https://${requireEnv('APPWRITE_REGION')}.cloud.appwrite.io/v1/storage/s3`,
    region: requireEnv('APPWRITE_REGION'),
    forcePathStyle: true,
    credentials: {
      accessKeyId: requireEnv('APPWRITE_PROJECT_ID'),
      secretAccessKey: requireEnv('APPWRITE_API_KEY'),
    },
  }),
}

const destination = {
  bucket: requireEnv('R2_BUCKET_NAME'),
  client: new S3Client({
    endpoint: `https://${requireEnv('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
    region: 'auto',
    forcePathStyle: true,
    credentials: {
      accessKeyId: requireEnv('R2_ACCESS_KEY_ID'),
      secretAccessKey: requireEnv('R2_SECRET_ACCESS_KEY'),
    },
  }),
}

async function listAllObjects({ client, bucket }) {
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

async function getDestinationSize(key) {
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

async function copyObject({ key, size }) {
  // Skip objects already copied with the same size so reruns resume cheaply.
  if (await getDestinationSize(key) === size) {
    return 'skipped'
  }

  const obj = await source.client.send(new GetObjectCommand({ Bucket: source.bucket, Key: key }))
  await destination.client.send(new PutObjectCommand({
    Bucket: destination.bucket,
    Key: key,
    Body: obj.Body,
    ContentLength: size,
    ContentType: obj.ContentType,
  }))

  const copiedSize = await getDestinationSize(key)
  if (copiedSize !== size) {
    throw new Error(`size mismatch after copy: source=${size} destination=${copiedSize}`)
  }
  return 'copied'
}

async function main() {
  console.log(`Listing source bucket "${source.bucket}"...`)
  const sourceObjects = await listAllObjects(source)
  console.log(`Found ${sourceObjects.length} objects in source.`)

  if (dryRun) {
    const totalBytes = sourceObjects.reduce((sum, o) => sum + o.size, 0)
    console.log(`Dry run: would copy ${sourceObjects.length} objects (${totalBytes} bytes) to "${destination.bucket}".`)
    return []
  }

  const failures = []
  const counts = { copied: 0, skipped: 0 }

  for (const [index, object] of sourceObjects.entries()) {
    try {
      const result = await copyObject(object)
      counts[result] += 1
      console.log(`[${index + 1}/${sourceObjects.length}] ${result}: ${object.key}`)
    } catch (error) {
      failures.push({ key: object.key, size: object.size, error: error.message })
      console.error(`[${index + 1}/${sourceObjects.length}] FAILED: ${object.key} (${error.message})`)
    }
  }

  console.log('Verifying destination object count...')
  const destinationObjects = await listAllObjects(destination)
  const destinationKeys = new Set(destinationObjects.map(o => o.key))
  const missing = sourceObjects.filter(o => !destinationKeys.has(o.key)).map(o => o.key)

  console.log(`Copied: ${counts.copied}, skipped (already present): ${counts.skipped}, failed: ${failures.length}`)
  console.log(`Source objects: ${sourceObjects.length}, destination objects: ${destinationObjects.length}, missing: ${missing.length}`)

  if (failures.length > 0 || missing.length > 0) {
    await writeFile(failureLogPath, JSON.stringify({ failures, missing }, null, 2))
    console.error(`Wrote failure details to ${failureLogPath}`)
  }

  return failures
}

main()
  .then((failures) => {
    if (failures.length > 0) {
      process.exitCode = 1
    }
  })
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
