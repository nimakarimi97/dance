<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { dances } from '../data/danze.js'
import { difficultyLabels } from '../lib/catalog.js'
import { saveFigure } from '../lib/figures.js'
import { parseYoutubeId } from '../lib/youtube.js'
import StudioIcon from './StudioIcon.vue'
import StudioLoader from './StudioLoader.vue'

const props = defineProps({
  figure: { type: Object, default: null },
})

const emit = defineEmits(['close', 'saved'])

const danceIcons = {
  salsa: 'url("/dance-icons/salsa-couple.svg")',
  bachata: 'url("/dance-icons/bachata-embrace.svg")',
}

const dialog = useTemplateRef('dialog')
const errorSummary = useTemplateRef('error-summary')
const nome = shallowRef(props.figure?.nome || '')
const danza = shallowRef(props.figure?.danza || 'salsa')
const stili = shallowRef([
  ...(props.figure?.stili || []),
])
const youtubeId = shallowRef(props.figure?.youtubeId || '')
const aliases = shallowRef((props.figure?.aliases || []).join('\n'))
const description = shallowRef(props.figure?.description || '')
const difficulty = shallowRef(props.figure?.difficulty || '')
const video = shallowRef(null)
const image = shallowRef(null)
const videoKey = shallowRef(0)
const imageKey = shallowRef(0)
const saving = shallowRef(false)
const error = shallowRef('')
const availableStyles = computed(() => dances[danza.value].stili)
const dirty = computed(
  () =>
    nome.value !== (props.figure?.nome || '')
    || danza.value !== (props.figure?.danza || 'salsa')
    || stili.value.join(',') !== (props.figure?.stili || []).join(',')
    || youtubeId.value !== (props.figure?.youtubeId || '')
    || aliases.value !== (props.figure?.aliases || []).join('\n')
    || description.value !== (props.figure?.description || '')
    || difficulty.value !== (props.figure?.difficulty || '')
    || Boolean(video.value || image.value),
)

watch(danza, () => {
  stili.value = stili.value.filter(id => availableStyles.value.some(style => style.id === id))
})
onMounted(() => dialog.value.showModal())
onBeforeUnmount(() => dialog.value?.close())

function canClose() {
  // eslint-disable-next-line no-alert
  return !saving.value && (!dirty.value || window.confirm('Vuoi chiudere senza salvare le modifiche?'))
}

function requestClose() {
  if (canClose())
    emit('close')
}

onBeforeRouteLeave(canClose)

async function showError(message) {
  error.value = message
  await nextTick()
  errorSummary.value?.focus()
}

async function submit() {
  error.value = ''
  if (!nome.value.trim()) {
    await showError('Inserisci il nome prima di salvare.')
    return
  }
  const parsedYoutubeId = parseYoutubeId(youtubeId.value)
  const parsedAliases = [
    ...new Set(aliases.value.split('\n').map(value => value.trim()).filter(Boolean)),
  ]
  if (parsedAliases.length > 20 || parsedAliases.some(value => value.length > 100)) {
    await showError('Inserisci al massimo 20 nomi alternativi, fino a 100 caratteri ciascuno.')
    return
  }
  if (youtubeId.value.trim() && !parsedYoutubeId) {
    await showError(
      'Il link o l’ID YouTube non è valido. Incolla un ID di 11 caratteri oppure un link youtube.com o youtu.be.',
    )
    return
  }
  saving.value = true
  try {
    const result = await saveFigure({
      id: props.figure?.id,
      data: {
        nome: nome.value.trim(),
        danza: danza.value,
        stili: [...stili.value],
        youtubeId: parsedYoutubeId,
        aliases: parsedAliases,
        description: description.value.trim(),
        difficulty: difficulty.value || null,
      },
      video: video.value,
      image: image.value,
      expectedUpdatedAt: props.figure?.$updatedAt,
    })
    emit('saved', result.$id)
  } catch (cause) {
    saving.value = false
    await showError(cause.message || 'Salvataggio non riuscito. I dati sono ancora qui: riprova.')
  } finally {
    saving.value = false
  }
}

function removeVideo() {
  video.value = null
  videoKey.value++
}

function removeImage() {
  image.value = null
  imageKey.value++
}

function fileSize(file) {
  return file.size < 1_000_000
    ? `${Math.max(1, Math.round(file.size / 1000))} KB`
    : `${(file.size / 1_000_000).toFixed(1)} MB`
}
</script>

<template>
  <dialog
    ref="dialog" class="figure-editor" :data-dance="danza" aria-labelledby="editor-title"
    aria-describedby="editor-description" @cancel.prevent="requestClose"
  >
    <form class="editor-form" @submit.prevent="submit">
      <header class="editor-header">
        <span class="editor-emblem" aria-hidden="true">
          <StudioIcon :name="figure ? 'edit' : 'plus'" />
        </span>
        <div class="editor-heading">
          <p>{{ figure ? 'Modifica il repertorio' : 'Amplia il repertorio' }}</p>
          <h2 id="editor-title">
            {{ figure ? 'Modifica figura' : 'Nuova figura' }}
          </h2>
        </div>
        <button type="button" class="editor-close" :disabled="saving" aria-label="Chiudi editor" @click="requestClose">
          <StudioIcon name="close" />
        </button>
      </header>
      <div class="editor-body">
        <p id="editor-description" class="editor-description">
          Definisci la figura, poi aggiungi un video o un’immagine. Puoi completarla anche in un secondo momento.
        </p>
        <fieldset :disabled="saving" class="editor-fields">
          <section class="details-section" aria-labelledby="details-title">
            <h3 id="details-title">
              <StudioIcon name="library" /> Dettagli della figura
            </h3>
            <label class="field">Nome della figura <span class="required-note">Obbligatorio</span>
              <input
                v-model="nome" name="figureName" placeholder="Ad esempio, Enchufla" maxlength="255"
                autocomplete="off" required autofocus
              >
            </label>
            <fieldset class="choice-group">
              <legend>Danza</legend>
              <div class="choice-grid">
                <label v-for="dance in dances" :key="dance.id" class="choice-card dance-option" :data-dance="dance.id">
                  <input v-model="danza" class="visually-hidden" type="radio" name="dance" :value="dance.id">
                  <span class="dance-icon" :style="{ '--dance-icon': danceIcons[dance.id] }" aria-hidden="true" />
                  <span>{{ dance.nome }}</span>
                  <StudioIcon name="check" class="choice-check" />
                </label>
              </div>
            </fieldset>
            <fieldset class="choice-group style-choices" aria-describedby="styles-hint">
              <legend>Stili <span>Facoltativi</span></legend>
              <p id="styles-hint" class="field-hint">
                Puoi scegliere uno o più stili di {{ dances[danza].nome }}.
              </p>
              <div class="style-options">
                <label v-for="style in availableStyles" :key="style.id" class="style-option">
                  <input v-model="stili" type="checkbox" :value="style.id"><span>{{ style.nome }}</span>
                </label>
              </div>
            </fieldset>
            <fieldset class="choice-group difficulty-choices">
              <legend>Difficoltà</legend>
              <div class="choice-grid">
                <label
                  v-for="(label, value) in difficultyLabels" :key="value" class="choice-card difficulty-option"
                  :data-level="value"
                >
                  <input v-model="difficulty" class="visually-hidden" type="radio" name="difficulty" :value="value">
                  <StudioIcon :name="`difficulty-${value}`" class="level-icon" />
                  <span>{{ label }}</span>
                  <StudioIcon name="check" class="choice-check" />
                </label>
                <label class="choice-card difficulty-option">
                  <input v-model="difficulty" class="visually-hidden" type="radio" name="difficulty" value="">
                  <span class="unset-icon" aria-hidden="true">—</span>
                  <span>Non indicata</span>
                  <StudioIcon name="check" class="choice-check" />
                </label>
              </div>
            </fieldset>
            <label class="field">Nomi alternativi
              <textarea
                v-model="aliases" name="aliases" rows="3"
                placeholder="Un nome per riga, ad esempio settanta per 70" aria-describedby="aliases-hint"
              />
              <span id="aliases-hint" class="field-hint">Un nome per riga. Massimo 20 nomi di 100 caratteri. Usati nella
                ricerca.</span>
            </label>
            <label class="field">Descrizione
              <textarea v-model="description" name="description" rows="4" maxlength="4000" />
            </label>
            <div class="editor-privacy">
              <StudioIcon name="shield" />
              <div>
                <strong>Solo per chi è in pista con noi</strong>
                <p>Figure, immagini e video R2 restano riservati agli utenti che hanno effettuato l’accesso.</p>
              </div>
            </div>
          </section>

          <section class="media-section" aria-labelledby="media-title">
            <h3 id="media-title">
              <StudioIcon name="video" /> Video e immagine <span>Facoltativi</span>
            </h3>
            <div class="upload-group">
              <label class="upload-tile" :class="{ chosen: video }">
                <StudioIcon :name="video ? 'check' : 'upload'" /><strong>{{
                  video ? video.name : figure?.videoFileId ? 'Sostituisci il video' : 'Carica un video'
                }}</strong>
                <span>{{ video ? fileSize(video) : 'MP4, WebM o MOV · Fino a 50 MB' }}</span>
                <input
                  :key="videoKey" type="file" name="video" accept=".mp4,.webm,.mov"
                  :aria-label="figure?.videoFileId ? 'Sostituisci video' : 'Carica video'"
                  @change="video = $event.target.files[0] || null"
                >
              </label>
              <button v-if="video" type="button" class="remove-file" @click="removeVideo">
                Rimuovi selezione video
              </button>
              <p v-else-if="figure?.videoFileId" class="existing-file">
                <StudioIcon name="check" /> Il video attuale resta collegato.
              </p>
            </div>
            <div class="upload-group">
              <label class="upload-tile image-tile" :class="{ chosen: image }">
                <StudioIcon :name="image ? 'check' : 'image'" /><strong>{{
                  image ? image.name : figure?.imageFileId ? 'Sostituisci l’immagine' : 'Aggiungi un’immagine'
                }}</strong>
                <span>{{ image ? fileSize(image) : 'JPG, PNG o WebP · Fino a 50 MB' }}</span>
                <input
                  :key="imageKey" type="file" name="image" accept=".jpg,.jpeg,.png,.webp"
                  :aria-label="figure?.imageFileId ? 'Sostituisci immagine' : 'Carica immagine'"
                  @change="image = $event.target.files[0] || null"
                >
              </label>
              <button v-if="image" type="button" class="remove-file" @click="removeImage">
                Rimuovi selezione immagine
              </button>
              <p v-else-if="figure?.imageFileId" class="existing-file">
                <StudioIcon name="check" /> L’immagine attuale resta collegata.
              </p>
            </div>
            <label class="field youtube-field">Oppure collega YouTube
              <input
                v-model="youtubeId" name="youtubeId"
                placeholder="ID o link YouTube, es. https://youtube.com/shorts/…" autocomplete="off"
                aria-describedby="youtube-hint"
              >
              <span id="youtube-hint" class="field-hint">Puoi incollare l’ID di 11 caratteri oppure il link (watch,
                shorts, youtu.be). Se carichi un video, sarà
                mostrato al posto di YouTube.</span>
            </label>
          </section>
        </fieldset>
        <div v-if="error" ref="error-summary" class="editor-error" role="alert" tabindex="-1">
          <strong>Controlla la figura</strong>
          <p>{{ error }}</p>
        </div>
      </div>
      <footer class="editor-footer">
        <span class="save-hint">
          <StudioIcon name="shield" /> Salvataggio protetto
        </span>
        <button type="button" class="editor-button cancel-button" :disabled="saving" @click="requestClose">
          Annulla
        </button>
        <button type="submit" class="editor-button save-button" :disabled="saving">
          <StudioIcon :name="saving ? 'upload' : 'check'" />{{ saving ? 'Salvataggio…' : 'Salva figura' }}
        </button>
      </footer>
    </form>
    <div v-if="saving" class="save-overlay">
      <StudioLoader label="Salvataggio figura…" />
    </div>
  </dialog>
</template>

<style scoped>
.save-overlay {
  position: fixed;
  inset: 0;
  z-index: 1;
  display: grid;
  place-items: center;
  background: var(--scrim);
}

.save-overlay :deep(.studio-loader) {
  width: min(16rem, calc(100% - 2rem));
  height: auto;
  border: 1px solid var(--studio-line);
  border-radius: 18px;
  background: var(--studio-panel);
  box-shadow: var(--shadow);
}

.figure-editor {
  --editor-tint: color-mix(in srgb, var(--accent-text) 9%, var(--studio-panel));
  --editor-line: color-mix(in srgb, var(--accent-text) 42%, var(--studio-line));

  width: min(920px, calc(100% - 3rem));
  max-width: none;
  max-height: calc(100dvh - 3rem);
  margin: auto;
  padding: 0;
  border: 1px solid var(--studio-line);
  border-radius: 18px;
  background: var(--studio-panel);
  color: var(--studio-text);
  box-shadow: var(--shadow);
}

.figure-editor::backdrop {
  background: var(--scrim);
  backdrop-filter: blur(5px);
}

.editor-form {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 3rem);
}

.editor-header {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1.5rem 1.75rem;
  border-bottom: 1px solid var(--studio-line);
  background: linear-gradient(115deg, var(--editor-tint), var(--studio-panel) 65%);
}

.editor-emblem {
  display: grid;
  place-items: center;
  flex: 0 0 3rem;
  height: 3rem;
  border: 1px solid var(--editor-line);
  border-radius: 14px;
  background: var(--editor-tint);
  color: var(--accent-text);
}

.editor-heading {
  flex: 1;
  min-width: 0;
}

.editor-header p {
  margin: 0 0 0.4rem;
  color: var(--studio-muted);
  font-size: 0.875rem;
}

.editor-header h2 {
  font-size: 1.5rem;
  letter-spacing: -0.02em;
  line-height: 1.3;
}

.editor-close {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  background: var(--studio-raised);
  color: var(--studio-muted);
  border: 1px solid var(--studio-line);
  border-radius: 9px;
  cursor: pointer;
}

.editor-close:hover {
  color: var(--studio-text);
}

.editor-body {
  overflow-y: auto;
  min-height: 0;
  padding: 1.5rem 1.75rem;
  overscroll-behavior: contain;
  scroll-padding-block: 1rem;
}

.editor-description {
  margin: 0 0 1.5rem;
  color: var(--studio-muted);
  font-size: 0.875rem;
  line-height: 1.6;
  max-width: 70ch;
}

.editor-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 2rem;
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0;
}

.editor-fields section {
  min-width: 0;
}

.editor-fields h3 {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  font-size: 0.9rem;
  line-height: 1.4;
  margin: 0 0 1.5rem;
}

.editor-fields h3 .studio-icon {
  color: var(--accent-text);
  width: 1.1rem;
  height: 1.1rem;
}

.editor-fields h3 > span {
  margin-left: auto;
  color: var(--studio-muted);
  font-size: 0.875rem;
  font-weight: 400;
}

.media-section {
  border-left: 1px solid var(--studio-line);
  padding-left: 2rem;
}

.field {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
  margin-bottom: 1.25rem;
  font-size: 0.875rem;
  font-weight: 600;
}

.field > input,
.field > textarea {
  width: 100%;
  min-width: 0;
  min-height: 3rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid var(--input-line);
  border-radius: 8px;
  background: var(--studio-bg);
  color: var(--studio-text);
  font: inherit;
  font-size: 1rem;
  font-weight: 400;
}

.field > textarea {
  resize: vertical;
}

.field :is(input, textarea)::placeholder {
  color: var(--studio-muted);
  font-size: 0.875rem;
}

.field :is(input, textarea):hover {
  border-color: var(--accent-text);
}

.required-note {
  margin-left: auto;
  color: var(--studio-muted);
  font-size: 0.875rem;
  font-weight: 400;
}

.choice-group {
  padding: 0;
  margin: 0 0 1.25rem;
  border: 0;
  min-width: 0;
}

.choice-group legend {
  padding: 0;
  margin-bottom: 0.5rem;
  font-size: 0.875rem;
  font-weight: 600;
}

.choice-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.choice-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--touch);
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--studio-line);
  border-radius: 10px;
  background: var(--studio-bg);
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.choice-card:hover,
.style-option:hover {
  border-color: var(--accent-text);
}

.choice-card:has(:focus-visible),
.style-option:has(:focus-visible) {
  outline: 3px solid var(--focus);
  outline-offset: 2px;
}

.choice-card:has(:checked) {
  border-color: var(--accent-text);
  background: color-mix(in srgb, var(--accent-text) 9%, var(--studio-panel));
  box-shadow: inset 0 0 0 1px var(--accent-text);
}

.dance-option {
  min-height: 3.35rem;
}

.dance-icon {
  width: 1.5rem;
  height: 1.5rem;
  flex: 0 0 auto;
  color: var(--accent-text);
  background: currentColor;
  mask: var(--dance-icon) center / contain no-repeat;
}

.choice-card .choice-check {
  width: 0.85rem;
  height: 0.85rem;
  margin-left: auto;
  color: var(--accent-text);
  visibility: hidden;
}

.choice-card:has(:checked) .choice-check {
  visibility: visible;
}

.difficulty-option[data-level='beginner'] {
  --level-color: var(--studio-success);
}
.difficulty-option[data-level='intermediate'] {
  --level-color: var(--studio-warning);
}
.difficulty-option[data-level='advanced'] {
  --level-color: var(--brand-text);
}

.difficulty-option .level-icon,
.unset-icon {
  width: 1rem;
  height: 1rem;
  flex: 0 0 auto;
  color: var(--level-color, var(--studio-muted));
}

.unset-icon {
  line-height: 1rem;
  text-align: center;
}

.style-choices legend span {
  margin-left: 0.35rem;
  color: var(--studio-muted);
  font-weight: 400;
}

.field-hint {
  display: block;
  color: var(--studio-muted);
  font-size: 0.875rem;
  line-height: 1.6;
  font-weight: 400;
}

.style-choices {
  padding: 0.65rem 0.8rem 0.8rem;
  border: 1px solid var(--editor-line);
  border-radius: 12px;
  background: var(--editor-tint);
}

.style-choices legend {
  padding-inline: 0.25rem;
  margin-bottom: 0;
  color: var(--accent-text);
}

.style-choices > .field-hint {
  margin: 0 0 0.65rem;
}

.style-options {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.style-option {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.85rem;
  padding: 0.5rem 0.7rem;
  border: 1px solid var(--studio-line);
  border-radius: 999px;
  font-size: 0.875rem;
  cursor: pointer;
  background: var(--studio-panel);
}

.style-option:has(:checked) {
  border-color: var(--accent-text);
  color: var(--accent-text);
}

.style-option input {
  width: 1rem;
  height: 1rem;
  margin: 0;
  accent-color: var(--accent);
}

.style-option input:focus-visible {
  outline: none;
}

.editor-privacy {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  padding: 1rem;
  border-radius: 9px;
  background: var(--studio-bg);
  margin-top: 2rem;
}

.editor-privacy > .studio-icon {
  color: var(--accent-text);
  width: 1.1rem;
  height: 1.1rem;
  margin-top: 0.1rem;
}

.editor-privacy strong {
  display: block;
  font-size: 0.875rem;
  line-height: 1.5;
  font-weight: 600;
}

.editor-privacy p {
  margin: 0.4rem 0 0;
  color: var(--studio-muted);
  font-size: 0.875rem;
  line-height: 1.7;
}

.upload-group {
  margin-bottom: 1rem;
}

.upload-tile {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 0.45rem;
  min-height: 9rem;
  border: 1px dashed var(--studio-muted);
  border-radius: 10px;
  padding: 1.1rem;
  text-align: center;
  cursor: pointer;
  background: var(--studio-bg);
}

.upload-tile:hover,
.upload-tile:focus-within {
  border-color: var(--accent-text);
  background: var(--editor-tint);
}

.upload-tile:focus-within {
  outline: 3px solid var(--focus);
  outline-offset: 3px;
}

.upload-tile > .studio-icon {
  color: var(--accent-text);
  margin-block: 0.1rem 0.3rem;
}

.upload-tile strong {
  font-size: 0.875rem;
  line-height: 1.5;
  max-width: 100%;
  overflow-wrap: anywhere;
  font-weight: 600;
}

.upload-tile > span {
  font-size: 0.875rem;
  color: var(--studio-muted);
}

.upload-tile input {
  position: absolute;
  inset: 0;
  opacity: 0;
  width: 100%;
  height: 100%;
  cursor: pointer;
}

.upload-tile.chosen {
  border-style: solid;
  border-color: var(--studio-success);
}

.upload-tile.chosen > .studio-icon {
  color: var(--studio-success);
}

.image-tile {
  min-height: 7rem;
}

.remove-file {
  min-height: 2.75rem;
  padding: 0.4rem 0;
  background: none;
  border: 0;
  color: var(--studio-muted);
  text-decoration: underline;
  text-underline-offset: 3px;
  font-size: 0.875rem;
  cursor: pointer;
}

.existing-file {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--studio-success);
  font-size: 0.875rem;
}

.existing-file .studio-icon {
  width: 0.8rem;
  height: 0.8rem;
}

.youtube-field {
  margin-top: 1.5rem;
  margin-bottom: 0;
}

.editor-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding: 1rem 1.75rem;
  border-top: 1px solid var(--studio-line);
  background: var(--studio-bg);
}

.save-hint {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-right: auto;
  color: var(--studio-muted);
  font-size: 0.875rem;
}

.save-hint .studio-icon {
  width: 0.9rem;
  height: 0.9rem;
}

.editor-button {
  min-height: 2.85rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.65rem 1rem;
  border: 1px solid var(--studio-line);
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.cancel-button {
  background: var(--studio-raised);
  color: var(--studio-text);
}

.save-button {
  background: var(--studio-accent);
  color: var(--on-accent);
  border-color: var(--studio-accent);
}

.editor-button:hover {
  filter: brightness(1.1);
}

button:disabled,
fieldset:disabled {
  opacity: 0.6;
}

button:disabled {
  cursor: wait;
}

.editor-error {
  margin-top: 1.5rem;
  padding: 1rem;
  border: 1px solid var(--studio-warning);
  border-radius: 9px;
  color: var(--studio-warning);
}

.editor-error strong {
  font-size: 0.875rem;
}

.editor-error p {
  margin: 0.4rem 0 0;
  font-size: 0.875rem;
}

:global(body:has(.figure-editor[open])) {
  overflow: hidden;
}

@media (max-width: 700px) {
  .figure-editor {
    width: 100%;
    height: 100dvh;
    max-height: 100dvh;
    margin: 0;
    border: 0;
    border-radius: 0;
  }

  .editor-form {
    height: 100dvh;
    max-height: 100dvh;
  }

  .editor-header {
    padding: calc(1rem + env(safe-area-inset-top)) 1.25rem 1rem;
  }

  .editor-header h2 {
    font-size: 1.35rem;
  }

  .editor-body {
    flex: 1;
    padding: 1.25rem;
  }

  .editor-fields {
    grid-template-columns: 1fr;
    gap: 1.75rem;
  }

  .media-section {
    border-left: 0;
    border-top: 1px solid var(--studio-line);
    padding: 1.5rem 0 0;
  }

  .editor-privacy {
    margin-top: 1.5rem;
  }

  .editor-footer {
    padding: 1rem 1.25rem calc(1rem + env(safe-area-inset-bottom));
    gap: 0.65rem;
  }

  .save-hint {
    display: none;
  }

  .editor-button {
    flex: 1;
  }
}
</style>
