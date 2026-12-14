import { ID, Query } from 'appwrite'
import { EXCLUDED_ANALYTICS_USER_IDS } from '../../shared/analytics-exclusions.js'
import { isFeatureEnabled } from '../config/features.js'
import { saveAdminFigure } from './admin-api.js'
import { ANALYTICS_EVENTS } from './analytics.js'
import { appwriteConfig, functions, tablesDB, webAnalytics } from './appwrite.js'

function table() {
  return {
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.figuresTableId,
  }
}

export async function listFigures() {
  const rows = []
  let page
  do {
    page = await tablesDB.listRows({
      ...table(),
      queries: [
        Query.limit(100),
        Query.orderAsc('$id'),
        ...(rows.length
          ? [
              Query.cursorAfter(rows.at(-1).$id),
            ]
          : []),
      ],
    })
    rows.push(...page.rows)
  } while (page.rows.length === 100)
  return rows.map(row => ({ ...row, id: row.$id }))
}

export async function getFigureDetails(id) {
  const row = await tablesDB.getRow({
    ...table(),
    rowId: id,
  })
  return { ...row, id: row.$id }
}

export async function recordFigureView(figureId, userId) {
  return recordAnalyticsEvent({
    eventType: ANALYTICS_EVENTS.FIGURE_VIEW,
    figureId,
    userId,
  })
}

export async function recordAnalyticsEvent({ eventType, userId, figureId, eventTarget }) {
  if (!isFeatureEnabled('analytics'))
    return
  if (eventType !== ANALYTICS_EVENTS.PAGE_VIEW) {
    webAnalytics.track(eventType, {
      ...(figureId
        ? { figureId }
        : {}),
      ...(eventTarget && !eventType.startsWith('admin_role_')
        ? { target: eventTarget }
        : {}),
    })
  }
  if (!userId)
    return
  const data = { eventType, userId }
  if (figureId)
    data.figureId = figureId
  if (eventTarget)
    data.eventTarget = eventTarget
  try {
    await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: 'figure_views',
      rowId: ID.unique(),
      data,
      permissions: [],
    })
  } catch (error) {
    console.error(`Analytics event "${eventType}" could not be recorded.`, error)
  }
}

export async function listAnalyticsEvents() {
  const events = []
  let page
  do {
    page = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: 'figure_views',
      queries: [
        Query.limit(100),
        ...(events.length
          ? [
              Query.cursorAfter(events.at(-1).$id),
            ]
          : []),
      ],
    })
    events.push(...page.rows)
  } while (page.rows.length === 100)
  return events.filter(event => !EXCLUDED_ANALYTICS_USER_IDS.has(event.userId))
}

export const MAX_MEDIA_SIZE = 50_000_000
export const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov']
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp']
const VIDEO_MEDIA_TYPES = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}
const IMAGE_MEDIA_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

function validateFile(file, extensions) {
  if (!file)
    return
  if (!file.size || file.size > MAX_MEDIA_SIZE)
    throw new Error('Ogni file deve essere tra 1 byte e 50 MB.')
  if (!extensions.includes(file.name.split('.').pop().toLowerCase())) {
    throw new Error(`Formato non supportato. Usa: ${extensions.join(', ')}.`)
  }
}

export async function saveFigure({ id, data, video, image, expectedUpdatedAt }) {
  validateFile(video, VIDEO_EXTENSIONS)
  validateFile(image, IMAGE_EXTENSIONS)
  const uploaded = []
  try {
    for (const [file, key] of [
      [video, 'video'],
      [image, 'image'],
    ]) {
      if (!file)
        continue
      const fileId = await uploadR2Media({ kind: key, file })
      uploaded.push(fileId)
      const field = key === 'video'
        ? 'videoFileId'
        : 'imageFileId'
      data = { ...data, [field]: fileId }
    }
    return await saveAdminFigure({ id, data, expectedUpdatedAt })
  } catch (error) {
    if (error.outcome === 'unknown') {
      error.message += ' Esito incerto: verifica catalogo e cronologia prima di riprovare. I file R2 caricati sono conservati per evitare collegamenti interrotti.'
      throw error
    }
    const cleanup = await Promise.allSettled(uploaded.map(fileId => deleteR2Media(fileId)))
    const failures = cleanup.filter(result => result.status === 'rejected')
    if (failures.length) {
      console.error('R2 media rollback failed', failures)
      throw new Error(`${error.message} Alcuni file R2 caricati non sono stati rimossi.`, { cause: error })
    }
    throw error
  }
}

async function requestMedia(action, payload) {
  const execution = await functions.createExecution({
    functionId: appwriteConfig.libraryFunctionId,
    body: JSON.stringify({ service: 'media', action, ...payload }),
    async: false,
    headers: { 'Content-Type': 'application/json' },
  })
  if (execution.status !== 'completed' || execution.responseStatusCode !== 200)
    throw new Error('Il servizio file R2 non è disponibile.')
  let result
  try {
    result = JSON.parse(execution.responseBody)
  } catch {
    throw new Error('Risposta del servizio file R2 non valida.')
  }
  if (!result || typeof result !== 'object' || Array.isArray(result))
    throw new Error('Risposta del servizio file R2 non valida.')
  return result
}

export async function uploadR2Media({ kind, file }) {
  const extension = file.name.split('.').pop().toLowerCase()
  const contentType = kind === 'video'
    ? VIDEO_MEDIA_TYPES[extension]
    : IMAGE_MEDIA_TYPES[extension]
  const upload = await requestR2Upload({ kind, contentType, size: file.size })
  try {
    const response = await fetch(upload.url, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: file,
    })
    if (!response.ok)
      throw new Error(`Caricamento R2 non riuscito (HTTP ${response.status}).`)
    const verified = await requestMedia('complete-upload', {
      fileId: upload.fileId,
      kind,
      size: file.size,
    })
    if (verified.verified !== true)
      throw new Error('Verifica del caricamento R2 non riuscita.')
    return upload.fileId
  } catch (error) {
    try {
      await deleteR2Media(upload.fileId)
    } catch (cleanupError) {
      console.error('R2 upload cleanup failed', cleanupError)
    }
    throw error
  }
}

export async function deleteR2Media(fileId) {
  const result = await requestMedia('delete-upload', { fileId })
  if (result.deleted !== fileId)
    throw new Error('Eliminazione file R2 non confermata.')
}

export async function requestR2Upload({ kind, contentType, size }) {
  const result = await requestMedia('upload', { kind, contentType, size })
  let url
  try {
    url = new URL(result.url)
  } catch {
    throw new Error('Risposta del servizio upload R2 non valida.')
  }
  const allowedExtension = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'image/jpeg': '(jpg|jpeg)',
    'image/png': 'png',
    'image/webp': 'webp',
  }[contentType]
  if (!allowedExtension || typeof result.fileId !== 'string'
    || !new RegExp(`^[a-f0-9]{20}\\.${allowedExtension}$`, 'i').test(result.fileId)
    || !Number.isFinite(result.expiresAt) || result.expiresAt <= Date.now()
    || result.contentType !== contentType || result.size !== size
    || url.protocol !== 'https:' || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(url.hostname)
    || url.username || url.password || !url.searchParams.has('X-Amz-Signature')) {
    throw new Error('Risposta del servizio upload R2 non valida.')
  }
  return result
}

export async function requestR2Video(fileId) {
  const result = await requestMedia('video', { fileId })
  return validateR2MediaUrl(result, fileId)
}

export async function requestR2Image(fileId) {
  const result = await requestMedia('image', { fileId })
  return validateR2MediaUrl(result, fileId)
}

function validateR2MediaUrl(result, fileId) {
  let url
  try {
    url = new URL(result.url)
  } catch {
    throw new Error('Risposta del servizio file R2 non valida.')
  }
  const validId = typeof fileId === 'string'
    && /^(?:[a-f0-9]{20}\.(?:mp4|webm|mov|jpg|jpeg|png|webp)|[a-z0-9][\w-]{0,35})$/i.test(fileId)
  const bucket = appwriteConfig.r2BucketName
  const accountId = appwriteConfig.r2AccountId
  const accountHost = `${accountId}.r2.cloudflarestorage.com`
  const validR2 = /^[a-f0-9]{32}$/.test(accountId) && !!url.searchParams.get('X-Amz-Signature') && !url.port
    && ((url.hostname === `${bucket}.${accountHost}` && url.pathname === `/${fileId}`)
      || (url.hostname === accountHost && url.pathname === `/${bucket}/${fileId}`))
  const endpoint = new URL(appwriteConfig.endpoint)
  const validLegacy = /^[a-z0-9][\w-]{0,35}$/i.test(fileId)
    && url.origin === endpoint.origin
    && url.searchParams.get('project') === appwriteConfig.projectId
    && url.pathname === `${endpoint.pathname.replace(/\/$/, '')}/storage/buckets/${encodeURIComponent(appwriteConfig.mediaBucketId)}/files/${fileId}/view`
  if (result.fileId !== fileId || !Number.isFinite(result.expiresAt) || result.expiresAt <= Date.now()
    || !validId || url.protocol !== 'https:' || url.username || url.password || !(validR2 || validLegacy)) {
    throw new Error('Risposta del servizio file R2 non valida.')
  }
  return result.url
}
