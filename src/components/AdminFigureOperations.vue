<script setup>
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import { DANCE_STYLES, DIFFICULTIES, validateFigureRows } from '../../shared/figure-schema.js'
import { applyFigureRows, listFigureAudit, listRoleAudit } from '../lib/admin-api.js'
import { currentUser } from '../lib/auth.js'
import StudioLoader from './StudioLoader.vue'

const props = defineProps({
  figures: {
    type: Array,
    default: () => [],
  },
})
const emit = defineEmits(['changed'])
const mode = shallowRef('import')
const json = shallowRef('')
const selected = shallowRef([])
const difficulty = shallowRef('beginner')
const draft = shallowRef(null)
const rowErrors = shallowRef([])
const confirmed = shallowRef(false)
const busy = shallowRef(false)
const message = shallowRef('')
const error = shallowRef('')
const errorSummary = useTemplateRef('error-summary')
const auditKind = shallowRef('figure')
const audit = shallowRef(null)
const nextCursor = shallowRef(null)
const auditBusy = shallowRef(false)
const auditError = shallowRef('')
const labels = { beginner: 'Principiante', intermediate: 'Intermedio', advanced: 'Avanzato' }
const auditDateFormatter = new Intl.DateTimeFormat('it', {
  dateStyle: 'medium',
  timeStyle: 'short',
})
const selectionRows = computed(() => props.figures.filter(figure => selected.value.includes(figure.id || figure.$id)).map(figure => ({
  id: figure.id || figure.$id,
  data: { difficulty: difficulty.value || null },
  ...(figure.$updatedAt
    ? { expectedUpdatedAt: figure.$updatedAt }
    : {}),
})))
const example = JSON.stringify([
  {
    data: {
      nome: 'Enchufla',
      danza: 'salsa',
      stili: DANCE_STYLES.salsa.slice(0, 1),
      difficulty: 'beginner',
      aliases: [],
      description: '',
    },
  },
], null, 2)

function invalidatePreview() {
  draft.value = null
  confirmed.value = false
}
function invalidate() {
  invalidatePreview()
  rowErrors.value = []
  message.value = ''
}
watch([json, mode, selected, difficulty], invalidate)
watch(() => props.figures, invalidatePreview)
watch(auditKind, () => {
  audit.value = null
  nextCursor.value = null
  auditError.value = ''
})

function formatAuditDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : auditDateFormatter.format(date)
}

function formatAuditValue(value) {
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2)
    } catch {
      return value
    }
  }
  return JSON.stringify(value, null, 2) ?? '—'
}

function auditSnapshot(value) {
  if (typeof value !== 'string') {
    return value && typeof value === 'object'
      ? value
      : { value }
  }
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object'
      ? parsed
      : { value: parsed }
  } catch {
    return { value }
  }
}

function auditTargetName(entry) {
  if (entry.targetName)
    return entry.targetName
  for (const snapshot of [entry.after, entry.before]) {
    const name = auditSnapshot(snapshot).nome
    if (typeof name === 'string' && name.trim())
      return name.trim()
  }
  return entry.kind === 'role'
    ? 'Utente non disponibile'
    : 'Figura senza nome'
}

function auditActorName(entry) {
  if (entry.actorId && entry.actorId === currentUser.value?.$id && currentUser.value.name?.trim()) {
    return currentUser.value.name.trim()
  }
  return entry.actorName || 'Utente non disponibile'
}

function auditDiff(entry) {
  const previous = entry.action === 'create'
    ? {}
    : auditSnapshot(entry.before)
  const current = entry.action === 'delete'
    ? {}
    : auditSnapshot(entry.after)
  const keys = [
    ...new Set([
      ...Object.keys(previous),
      ...Object.keys(current),
    ]),
  ]
  return keys.flatMap((key) => {
    const oldValue = previous[key]
    const newValue = current[key]
    if (JSON.stringify(oldValue) === JSON.stringify(newValue))
      return []
    return [
      {
        key,
        before: Object.hasOwn(previous, key)
          ? formatAuditValue(oldValue)
          : '—',
        after: Object.hasOwn(current, key)
          ? formatAuditValue(newValue)
          : '—',
        hadBefore: Object.hasOwn(previous, key),
        hasAfter: Object.hasOwn(current, key),
      },
    ]
  })
}

async function reportError(text) {
  error.value = text
  await nextTick()
  errorSummary.value?.focus()
}

async function readFile(event) {
  const file = event.target.files?.[0]
  if (!file)
    return
  invalidate()
  error.value = ''
  try {
    if (file.size > 1_000_000)
      throw new Error('Il file JSON deve essere inferiore a 1 MB.')
    json.value = await file.text()
    mode.value = 'import'
  } catch (cause) { await reportError(cause.message || 'Impossibile leggere il file.') }
  event.target.value = ''
}

async function preview() {
  invalidate()
  error.value = ''
  try {
    const input = mode.value === 'import'
      ? JSON.parse(json.value)
      : selectionRows.value
    const result = validateFigureRows(input)
    rowErrors.value = result.errors
    if (result.errors.length)
      return await reportError('Correggi gli errori prima di confermare.')
    draft.value = result.rows
  } catch (cause) {
    await reportError(cause instanceof SyntaxError
      ? 'JSON non valido: controlla parentesi, virgole e virgolette.'
      : cause.message)
  }
}

async function apply() {
  if (!draft.value || !confirmed.value || busy.value)
    return
  busy.value = true
  error.value = ''
  const rows = draft.value
  try {
    const result = await applyFigureRows(rows)
    const count = rows.length
    draft.value = null
    confirmed.value = false
    message.value = `${count} ${count === 1
      ? 'figura salvata'
      : 'figure salvate'} con audit.`
    emit('changed', result.figures)
    audit.value = null
    nextCursor.value = null
  } catch (cause) {
    rowErrors.value = cause.errors || []
    confirmed.value = false
    await reportError(cause.message || 'Salvataggio non confermato. Ricarica prima di riprovare.')
  } finally { busy.value = false }
}

async function loadAudit(more = false) {
  if (auditBusy.value)
    return
  const kind = auditKind.value
  auditBusy.value = true
  auditError.value = ''
  try {
    const page = await (kind === 'role'
      ? listRoleAudit
      : listFigureAudit)({
      cursor: more ? nextCursor.value : undefined,
    })
    if (kind !== auditKind.value)
      return
    audit.value = more
      ? [
          ...audit.value,
          ...page.entries,
        ]
      : page.entries
    nextCursor.value = page.nextCursor
  } catch (cause) {
    if (kind === auditKind.value)
      auditError.value = cause.message || 'Cronologia non disponibile.'
  } finally { auditBusy.value = false }
}
</script>

<template>
  <section class="figure-operations" aria-labelledby="operations-title" :aria-busy="busy">
    <header class="operations-header">
      <p class="eyebrow">
        Repertorio · Strumenti amministrativi
      </p>
      <h2 id="operations-title">
        Prepara, controlla, conferma
      </h2>
      <p>Importa o aggiorna fino a 50 figure alla volta. Nessuna modifica prima della conferma.</p>
    </header>
    <p v-if="error" ref="error-summary" class="operation-error" role="alert" tabindex="-1">
      {{ error }}
    </p>
    <p v-if="message" role="status" class="operation-status">
      {{ message }}
    </p>
    <fieldset class="operations-fields" :disabled="busy">
      <legend class="section-label">
        1. Prepara il lotto
      </legend>
      <label class="operation-field">Operazione
        <select v-model="mode">
          <option value="import">Importa JSON</option>
          <option value="edit">Modifica difficoltà in gruppo</option>
        </select>
      </label>
      <div v-if="mode === 'import'" class="import-form">
        <label class="operation-field">File JSON (massimo 1 MB)
          <input type="file" accept=".json,application/json" @change="readFile">
        </label>
        <label class="operation-field">Righe JSON
          <textarea v-model="json" rows="8" spellcheck="false" aria-describedby="import-help" />
        </label>
        <p id="import-help" class="help">
          Array di righe { id?, data, expectedUpdatedAt? }. Con un ID si aggiorna una figura esistente; senza ID si crea.
        </p>
        <details class="format-example">
          <summary>Esempio di formato</summary><pre>{{ example }}</pre>
        </details>
      </div>
      <div v-else class="bulk-edit">
        <label class="operation-field">Nuova difficoltà
          <select v-model="difficulty">
            <option value="">Non specificata</option>
            <option v-for="level in DIFFICULTIES" :key="level" :value="level">{{ labels[level] }}</option>
          </select>
        </label>
        <p class="help">
          {{ selected.length }} {{ selected.length === 1 ? 'selezionata' : 'selezionate' }} · massimo 50. Gli altri campi restano invariati.
        </p>
        <div class="figure-selection" aria-label="Figure da modificare">
          <label v-for="figure in figures" :key="figure.id || figure.$id" class="selection-row">
            <input v-model="selected" type="checkbox" :value="figure.id || figure.$id">
            <span><strong>{{ figure.nome }}</strong><small>{{ figure.danza }} · {{ labels[figure.difficulty] || 'Difficoltà non specificata' }}</small></span>
          </label>
          <p v-if="!figures.length" class="help">
            Nessuna figura disponibile.
          </p>
        </div>
      </div>
      <button class="operation-button" type="button" @click="preview">
        Controlla anteprima
      </button>
    </fieldset>
    <ul v-if="rowErrors.length" class="row-errors" aria-label="Errori nelle righe">
      <li v-for="(issue, index) in rowErrors" :key="index">
        <strong>{{ issue.index >= 0 ? `Riga ${issue.index + 1}` : 'Lotto' }} · {{ issue.field }}</strong>: {{ issue.message }}
      </li>
    </ul>
    <section v-if="draft" class="batch-preview" aria-labelledby="preview-title">
      <h3 id="preview-title">
        2. Controlla {{ draft.length }} {{ draft.length === 1 ? 'figura' : 'figure' }}
      </h3>
      <ol class="preview-list">
        <li v-for="(row, index) in draft" :key="index">
          <strong>{{ row.id ? 'Aggiorna' : 'Crea' }} · {{ row.data.nome || row.id }}</strong>
          <pre>{{ JSON.stringify(row.data, null, 2) }}</pre>
        </li>
      </ol>
      <label class="confirm-row"><input v-model="confirmed" type="checkbox" :disabled="busy">Ho verificato tutte le righe e confermo le modifiche.</label>
      <button class="operation-button primary" type="button" :disabled="busy || !confirmed" @click="apply">
        {{ busy ? 'Salvataggio…' : `Conferma ${draft.length} ${draft.length === 1 ? 'figura' : 'figure'}` }}
      </button>
    </section>
    <section class="audit-section" aria-labelledby="audit-title">
      <header class="audit-header">
        <div>
          <h3 id="audit-title">
            Cronologia verificabile
          </h3>
          <p class="help">
            Operazioni registrate dal server. I ruoli sono visibili solo ai super admin.
          </p>
        </div>
        <span v-if="audit?.length" class="audit-count">{{ audit.length }} {{ audit.length === 1 ? 'evento' : 'eventi' }}</span>
      </header>
      <div class="audit-controls">
        <label class="operation-field">Registro
          <select v-model="auditKind" :disabled="auditBusy">
            <option value="figure">Figure</option>
            <option value="role">Ruoli</option>
          </select>
        </label>
        <button class="operation-button" type="button" :disabled="auditBusy" @click="loadAudit()">
          {{ auditBusy ? 'Caricamento…' : 'Carica cronologia' }}
        </button>
      </div>
      <p v-if="auditError" class="operation-error" role="alert">
        {{ auditError }}
      </p>
      <StudioLoader v-if="auditBusy && !audit?.length" class="audit-empty" label="Caricamento della cronologia…" hide-label />
      <p v-else-if="audit && !audit.length" class="audit-empty">
        Nessuna operazione registrata.
      </p>
      <ol v-if="audit?.length" class="audit-list">
        <li v-for="entry in audit" :key="entry.$id">
          <article class="audit-entry">
            <div class="audit-entry-heading">
              <span class="audit-action">{{ entry.action }}</span>
              <span class="audit-target">{{ auditTargetName(entry) }}</span>
              <span class="audit-status" :data-status="entry.status">{{ entry.status }}</span>
            </div>
            <div class="audit-meta">
              <span><span class="audit-meta-label">Attore</span><strong class="audit-actor">{{ auditActorName(entry) }}</strong></span>
              <span><span class="audit-meta-label">Data</span><time :datetime="entry.$createdAt">{{ formatAuditDate(entry.$createdAt) }}</time></span>
            </div>
            <details class="audit-details">
              <summary>Confronta prima / dopo</summary>
              <div v-if="auditDiff(entry).length" class="audit-diff" :class="{ 'single-side': ['create', 'delete'].includes(entry.action) }">
                <p class="audit-diff-legend">
                  <span class="audit-diff-spacer" aria-hidden="true" />
                  <span v-if="entry.action !== 'create'" class="removed-label">− Prima</span>
                  <span v-if="entry.action !== 'delete'" class="added-label">+ Dopo</span>
                </p>
                <div
                  v-for="change in auditDiff(entry)" :key="change.key" class="audit-change"
                  :class="{ 'is-create': entry.action === 'create', 'is-delete': entry.action === 'delete' }"
                >
                  <strong class="audit-change-key">{{ change.key }}</strong>
                  <pre v-if="entry.action !== 'create'" class="audit-removed">{{ change.hadBefore ? change.before : '— Campo assente' }}</pre>
                  <pre v-if="entry.action !== 'delete'" class="audit-added">{{ change.hasAfter ? change.after : '— Campo rimosso' }}</pre>
                </div>
              </div>
              <p v-else class="audit-no-diff">
                Nessuna variazione nei dati.
              </p>
              <p class="audit-operation">
                <span>Operazione</span><code>{{ entry.operationId }}</code>
              </p>
            </details>
          </article>
        </li>
      </ol>
      <button v-if="nextCursor" class="operation-button audit-more" type="button" :disabled="auditBusy" @click="loadAudit(true)">
        {{ auditBusy ? 'Caricamento…' : 'Carica altre operazioni' }}
      </button>
    </section>
  </section>
</template>

<style scoped>
.figure-operations {
  min-width: 0;
  padding: 1.25rem;
  border: 1px solid var(--studio-line);
  border-radius: 1rem;
  background: var(--studio-panel);
  color: var(--studio-text);
}
.operations-header {
  margin-bottom: 1.5rem;
}
.operations-header h2 {
  margin: 0.25rem 0 0.75rem;
  font-size: 1.4rem;
  line-height: 1.25;
  text-wrap: balance;
}
.operations-header p,
.help {
  color: var(--studio-muted);
  line-height: 1.5;
}
.eyebrow,
.section-label {
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.03em;
}
.operations-fields {
  display: grid;
  gap: 1rem;
  min-width: 0;
  padding: 0;
  border: 0;
}
.section-label {
  margin-bottom: 1rem;
}
.operation-field {
  display: grid;
  gap: 0.5rem;
  font-size: 0.9rem;
}
.import-form,
.bulk-edit {
  display: grid;
  gap: 0.75rem;
}
.operation-field input,
.operation-field select,
.operation-field textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 0.75rem;
  border: 1px solid var(--input-line);
  border-radius: 0.5rem;
  background: var(--studio-panel-soft);
  color: inherit;
  font: inherit;
}
.operation-field textarea {
  resize: vertical;
  font-family: monospace;
}
.operation-button {
  min-height: 44px;
  padding: 0.75rem 1rem;
  border: 1px solid var(--studio-line);
  border-radius: 0.5rem;
  color: inherit;
  background: var(--studio-panel-soft);
  font: inherit;
  cursor: pointer;
  justify-self: start;
}
.operation-button:hover:not(:disabled) {
  border-color: var(--studio-accent);
}
.operation-button:active:not(:disabled) {
  transform: scale(0.98);
}
.operation-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.operation-button.primary {
  background: var(--studio-accent-soft);
  color: var(--studio-text);
  border-color: var(--studio-accent);
  font-weight: 600;
}
.figure-operations :focus-visible {
  outline: 2px solid var(--studio-accent);
  outline-offset: 3px;
}
.help {
  font-size: 0.85rem;
  margin: 0.25rem 0;
}
.figure-selection {
  max-height: 20rem;
  overflow: auto;
  border-block: 1px solid var(--studio-line);
}
.selection-row,
.confirm-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 44px;
  padding: 0.5rem 0;
  cursor: pointer;
}
.selection-row input,
.confirm-row input {
  flex-shrink: 0;
  width: 1.25rem;
  height: 1.25rem;
  accent-color: var(--studio-accent);
}
.selection-row span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.selection-row small,
.audit-list small {
  display: block;
  color: var(--studio-muted);
  margin-top: 0.25rem;
}
.batch-preview,
.audit-section {
  margin-top: 2rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--studio-line);
}
.batch-preview h3,
.audit-section h3 {
  margin: 0;
  font-size: 1.1rem;
}
.preview-list,
.audit-list {
  padding-left: 1.25rem;
  display: grid;
  gap: 1rem;
}
.preview-list {
  max-height: 24rem;
  overflow: auto;
}
.figure-operations pre {
  max-width: 100%;
  margin: 0.5rem 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 0.8rem;
  line-height: 1.5;
  color: var(--studio-muted);
}
.figure-operations summary {
  min-height: 44px;
  display: list-item;
  align-content: center;
  cursor: pointer;
}
.audit-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}
.audit-header .help {
  margin: 0.5rem 0 0;
}
.audit-count {
  flex: 0 0 auto;
  padding: 0.3rem 0.65rem;
  border: 1px solid var(--studio-line);
  border-radius: 999px;
  color: var(--studio-muted);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}
.audit-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.75rem;
  align-items: end;
}
.audit-controls .operation-field {
  min-width: 8rem;
}
.audit-list {
  padding: 0;
  list-style: none;
}
.audit-list li {
  min-width: 0;
}
.audit-entry {
  min-width: 0;
  padding: 1rem;
  border: 1px solid var(--studio-line);
  border-radius: 0.75rem;
  background: var(--studio-panel-soft);
}
.audit-entry-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  min-width: 0;
}
.audit-action {
  padding: 0.2rem 0.55rem;
  border-radius: 0.35rem;
  background: var(--studio-accent-soft);
  color: var(--studio-accent);
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: capitalize;
}
.audit-target {
  min-width: 0;
  overflow: hidden;
  color: var(--studio-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.9rem;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.audit-status {
  margin-left: auto;
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--studio-line);
  border-radius: 999px;
  color: var(--studio-muted);
  font-size: 0.75rem;
}
.audit-status[data-status='completed'] {
  border-color: color-mix(in srgb, var(--studio-success) 40%, var(--studio-line));
  color: var(--studio-success);
}
.audit-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem 1rem;
  margin-top: 0.75rem;
  color: var(--studio-muted);
  font-size: 0.8rem;
}
.audit-meta > span {
  display: grid;
  gap: 0.2rem;
  min-width: 0;
}
.audit-actor {
  overflow-wrap: anywhere;
  color: var(--studio-text);
  font-weight: 600;
}
.audit-meta-label,
.audit-operation > span {
  font-size: 0.72rem;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.audit-meta code,
.audit-operation code {
  overflow-wrap: anywhere;
  color: var(--studio-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
}
.audit-details {
  margin-top: 0.75rem;
  border-top: 1px solid var(--studio-line);
}
.audit-details summary {
  color: var(--studio-text);
  font-size: 0.9rem;
  font-weight: 600;
}
.audit-diff {
  display: grid;
  gap: 0.5rem;
  margin-top: 0.75rem;
}
.audit-diff-legend {
  display: grid;
  grid-template-columns: minmax(8rem, 0.7fr) repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0;
  color: var(--studio-muted);
  font-size: 0.75rem;
  font-weight: 650;
  text-align: center;
}
.audit-diff.single-side .audit-diff-legend {
  grid-template-columns: minmax(8rem, 0.7fr) minmax(0, 1fr);
}
.audit-diff-legend .removed-label {
  color: #e5534b;
}
.audit-diff-legend .added-label {
  color: #2da44e;
}
.audit-change {
  display: grid;
  grid-template-columns: minmax(8rem, 0.7fr) repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  align-items: stretch;
  min-width: 0;
}
.audit-change.is-create {
  grid-template-columns: minmax(8rem, 0.7fr) minmax(0, 1fr);
}
.audit-change.is-delete {
  grid-template-columns: minmax(8rem, 0.7fr) minmax(0, 1fr);
}
.audit-change-key {
  align-self: center;
  overflow-wrap: anywhere;
  color: var(--studio-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
}
.audit-change pre {
  min-width: 0;
  max-height: 16rem;
  overflow: auto;
  margin: 0;
  padding: 0.6rem;
  border-left: 3px solid transparent;
  border-radius: 0.25rem;
}
.audit-change .audit-removed {
  border-left-color: #e5534b;
  background: color-mix(in srgb, #e5534b 12%, var(--studio-panel));
  color: var(--studio-text);
}
.audit-change .audit-added {
  border-left-color: #2da44e;
  background: color-mix(in srgb, #2da44e 12%, var(--studio-panel));
  color: var(--studio-text);
}
.audit-change .audit-empty-value {
  color: var(--studio-muted);
  font-style: italic;
}
.audit-no-diff {
  margin: 0.75rem 0 0;
  color: var(--studio-muted);
  font-size: 0.85rem;
}
.audit-operation {
  display: grid;
  gap: 0.3rem;
  margin: 0.75rem 0 0;
  color: var(--studio-muted);
}
.audit-empty {
  margin: 1rem 0 0;
  padding: 1.25rem;
  border: 1px dashed var(--studio-line);
  border-radius: 0.75rem;
  color: var(--studio-muted);
  text-align: center;
}
.audit-more {
  margin-top: 1rem;
}
.operation-error,
.row-errors {
  color: var(--studio-warning);
  line-height: 1.5;
}
.operation-status {
  color: var(--brand-text);
}
.row-errors {
  padding-left: 1.25rem;
}
@media (max-width: 600px) {
  .figure-operations {
    padding: 1rem;
  }
  .operation-button {
    width: 100%;
  }
  .audit-controls {
    display: grid;
  }
  .audit-change {
    grid-template-columns: minmax(0, 1fr);
  }
  .audit-change.is-create,
  .audit-change.is-delete {
    grid-template-columns: minmax(0, 1fr);
  }
  .audit-diff-legend {
    grid-template-columns: minmax(0, 1fr);
  }
  .audit-diff.single-side .audit-diff-legend {
    grid-template-columns: minmax(0, 1fr);
  }
  .audit-diff-spacer {
    display: none;
  }
  .audit-diff-legend span {
    text-align: left;
  }
  .audit-change-key {
    padding-top: 0.35rem;
  }
  .audit-meta {
    grid-template-columns: minmax(0, 1fr);
  }
  .audit-controls {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
