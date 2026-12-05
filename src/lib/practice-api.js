import { appwriteConfig, functions, webAnalytics } from './appwrite.js'

export async function practiceRequest(action, data = {}) {
  let execution
  try {
    execution = await functions.createExecution({
      functionId: appwriteConfig.libraryFunctionId,
      body: JSON.stringify({ ...data, action, service: 'practice' }),
      async: false,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (cause) {
    throw new Error('Risposta non ricevuta. Le modifiche restano qui: verifica la connessione e ricarica i dati prima di ripetere una creazione.', { cause })
  }
  let result
  try {
    result = JSON.parse(execution.responseBody)
  } catch (cause) {
    throw new Error('Risposta del servizio pratica non valida. Riprova.', { cause })
  }
  if (!result || typeof result !== 'object')
    throw new Error('Risposta del servizio pratica non valida. Riprova.')
  if (execution.status !== 'completed' || execution.responseStatusCode < 200 || execution.responseStatusCode >= 300 || result.error) {
    throw new Error(result.error || 'Servizio pratica non disponibile. Riprova.')
  }
  const valid = action === 'list-favorites'
    ? Array.isArray(result.favorites) && result.favorites.every(id => typeof id === 'string')
    : action === 'save-favorite'
      ? result.figureId === data.figureId && result.favorite === data.favorite
      : action === 'list'
        ? Array.isArray(result.records) && Array.isArray(result.lists)
        : action === 'save-figure' || action === 'save-practice'
          ? result.record?.figureId === data.figureId
          : action === 'save-list'
            ? typeof result.list?.$id === 'string'
            : action === 'delete-list' && result.deleted === data.id
  if (!valid)
    throw new Error('Dati del servizio pratica non validi. Verifica lo stato salvato prima di riprovare.')
  if (action === 'save-favorite') {
    webAnalytics.track('favorite_saved', { figureId: data.figureId, favorite: data.favorite })
  } else if (action === 'save-figure' || action === 'save-practice') {
    webAnalytics.track('practice_saved', { figureId: data.figureId })
  } else if (action === 'save-list') {
    webAnalytics.track('practice_list_saved')
  } else if (action === 'delete-list') {
    webAnalytics.track('practice_list_deleted')
  }
  return result
}
