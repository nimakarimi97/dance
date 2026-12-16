# Salsa & Bachata · Figure

PWA in Vue 3 + Vite per le figure di salsa e bachata, con accesso Appwrite e video riservati agli utenti autenticati.

## Sviluppo

```bash
pnpm install
pnpm dev
```

Verifica: `pnpm test` per i test di regressione con il runner nativo `node:test` (senza Vitest),
`pnpm build` per la build di produzione.

## Appwrite e accesso

La configurazione pubblica predefinita punta al progetto `dance-salsa-bachata` nella regione `fra`. Per usare un altro progetto, copia [.env.example](.env.example) in `.env.local` e configura database, tabella e bucket. Non inserire mai API key nelle variabili `VITE_*`.

- Registrazione con nome, email, password e conferma password; accesso automatico dopo la registrazione.
- Accesso email/password oppure Google, se il provider è configurato nel progetto.
- Da **Password dimenticata?** si richiede un link email valido un'ora per scegliere una nuova password. Il recupero non effettua l'accesso automaticamente. Configura l'invio email di Appwrite e registra il dominio del sito come piattaforma Web; ripubblica il frontend per attivare il flusso.
- Le pagine delle danze e delle figure richiedono una sessione valida. I dati non sono inclusi nel bundle pubblico né memorizzati nella cache del service worker. Solo i dettagli testuali salvati esplicitamente dall'utente sono disponibili nella vista locale offline.
- Il contenuto pubblico è disattivato per impostazione predefinita. Imposta `VITE_FEATURE_PUBLIC_CONTENT=true` solo se vuoi consentire l'accesso ospite e hai configurato di conseguenza i permessi Appwrite; il deploy GitHub Pages forza il valore sicuro `false`.
- Registra i domini del sito come piattaforme Web in Appwrite (`localhost` per lo sviluppo).
- Se l'autenticazione è disattivata tramite feature flag, le pagine protette restano inaccessibili.

### Risorse e ruoli

- Database TablesDB: `dance`; tabella: `figures`.
- Colonne: `nome` (varchar 255, obbligatorio), `danza` (enum salsa/bachata, obbligatorio), `stili` (array varchar 64, obbligatorio), `youtubeId` (varchar 32), `videoFileId` e `imageFileId` (varchar 36).
- Media: Cloudflare R2 privato, massimo **50.000.000 byte per file**. Video: MP4/WebM/MOV; immagini: JPG/PNG/WebP. Appwrite Storage resta solo come origine di file legacy da migrare.
- Catalogo `figures`: lettura `users`; **nessun permesso di scrittura client**, neppure alle label admin/superadmin. Le modifiche passano dalla Function `dance-library` (`service:"figures"`) con audit. Sicurezza per singola riga disattivata. I caricamenti R2 richiedono un URL PUT breve firmato dal backend dopo verifica del ruolo admin; credenziali R2 soltanto server-side.
- Gli utenti registrati hanno il ruolo base Appwrite `users`. Solo la Console o la Function `dance-user-management` (invocabile dai super admin) possono assegnare le label `admin` o `superadmin`; preferenze e form del browser non possono concedere privilegi. Un `superadmin` ha gli stessi diritti di modifica di un `admin`, più la gestione utenti.
- Gestione utenti tramite Appwrite Function `dance-user-management` (Node.js 22, entrypoint `main.js` in `functions/user-management`). Configura gli scope `users.read`, `users.write`, `rows.read`, `rows.write` per la chiave runtime della funzione e limita l'esecuzione alla label `superadmin`. La funzione elenca gli account e assegna/rimuove le label con audit durevole; vedi il setup admin per il deploy aggiornato. Non esporre chiavi API nel frontend o in variabili `VITE_*`.
- Il piano Free usa **solo due Function**: `dance-user-management` e `dance-library`. Quest'ultima gestisce pratica personale (`service:"practice"`) e figure/audit (`service:"figures"`), con autorizzazione server separata per ogni richiesta. Configurazione frontend: `VITE_APPWRITE_LIBRARY_FUNCTION_ID=dance-library`.
- L'autenticazione anonima è disattivata: serve registrarsi o accedere con un account.
- I JSON in [src/data/](src/data/) contengono solo i metadati pubblici delle danze e degli stili. Le 11 figure iniziali sono state migrate in Appwrite.

### Analytics

Appwrite Analytics usa la property Web `dance-web` nel progetto `dance-salsa-bachata`, abilitata
solo per `https://dance.nimakarimi.me`, con identificazione degli utenti autenticati. Il dominio
e `localhost` sono piattaforme Web registrate; il tracker esclude lo sviluppo locale dalla property
di produzione. Configurazione pubblica: `VITE_APPWRITE_ANALYTICS_PROPERTY_ID` e
`VITE_APPWRITE_ANALYTICS_ORIGIN`. `VITE_FEATURE_ANALYTICS=false` disattiva questo tracker
e la telemetria della tabella; non disattiva Simple Analytics, che rimane separato.

Il Web SDK installato registra pageview SPA, sorgenti/referrer, campagne UTM, località approssimative,
browser/dispositivo, scroll, engagement, link esterni e download. Le modifiche ai soli filtri/query
non aggiungono pageview duplicate. Gli eventi prodotto includono click anche ospiti, login email/Google/link,
registrazione, logout, preferiti, salvataggi/liste pratica, condivisioni, filtri catalogo, installazione
PWA e operazioni admin. Niente testo delle ricerche, note, credenziali o snapshot delle modifiche:
i props sono consentiti esplicitamente, i referrer/link perdono query e fragment e le URL pagina
mantengono solo i parametri UTM. DNT e GPC sono rispettati; niente aggiramento di blocchi o browser automatici.

La property è provisionata via MCP e l'ingestione dall'origin di produzione è stata verificata con
un evento tecnico non interattivo `analytics_setup_verified`, non una visita fittizia.
**Pubblicare il frontend aggiornato per iniziare la raccolta reale.** Non servono nuove Function,
chiavi API o redeploy backend. Console: **Analytics → Salsa & Bachata Web**.
Free: una property, 50.000 eventi/mese per organizzazione, 30 giorni leggibili nei report;
Appwrite elimina gli eventi dopo 180 giorni. Il limite include scroll ed engagement: al raggiungimento
la raccolta si ferma fino al ciclo successivo. Non sono stati modificati piano o budget.

La tabella `figure_views` registra eventi solo per utenti autenticati. Mantieni i permessi di creazione per `users` e di lettura per `label:admin` e `label:superadmin`; le righe non sono leggibili dagli utenti normali. Le colonne sono `figureId` (varchar 36, facoltativa), `userId` (varchar 36, obbligatoria), `eventType` (enum facoltativo, default `figure_view`) e `eventTarget` (varchar 255, facoltativa).

Gli eventi includono visite alle pagine dell'app, aperture delle pagine figura, click sulle schede di danza/figura e sulla navigazione, oltre alle azioni admin riuscite (creazione/modifica figure e cambio ruolo). I record storici senza `eventType` continuano a contare come aperture figura. I click anonimi non vengono salvati in questa tabella; gli avvii dei video YouTube esterni non vengono conteggiati.

Questi eventi browser sono telemetria, non una fonte attendibile per audit o autorizzazione. L'audit delle modifiche amministrative è scritto solo dal backend nella tabella dedicata.

### Aggiungere figure, immagini e video

Apri **Dashboard** per accedere alla pratica personale e al catalogo ricercabile. Gli amministratori trovano anche il riepilogo video e gli strumenti di gestione. Le sezioni sono nella navigazione laterale su desktop e nel menu **Sezioni dashboard** su mobile. L'account si apre dall'icona utente nella barra superiore, non dalla sidebar. Le sezioni sono collegabili direttamente con `?sezione=pratica`, `?sezione=catalogo` o `?sezione=account`.

Con un account con label `admin`, usa **Nuova figura** oppure il pulsante di modifica di una riga del catalogo. Nell'editor puoi scegliere Salsa o Bachata per vedere gli stili e i colori della danza selezionata. La difficoltà usa le stesse icone del catalogo e può restare non indicata. Puoi caricare video/immagine; in alternativa puoi inserire un ID YouTube di 11 caratteri. L'editor occupa lo schermo sui telefoni, chiede conferma prima di scartare modifiche non salvate e conserva i dati se il salvataggio fallisce. Gli altri utenti possono consultare il catalogo e aprire le figure, senza controlli di modifica.

I video R2 hanno la precedenza su YouTube. I caricamenti falliti prima del salvataggio della riga vengono rimossi; sostituire un file mantiene quello precedente nel bucket, senza eliminazioni distruttive automatiche.

Il player delle figure usa Video.js 10 (`@videojs/html`) per i video privati caricati su R2, con controlli personalizzati in italiano: riproduzione/pausa, salti di 5 secondi, posizione con indicatore del buffer, audio, selettore velocità da 0,25x a 2x e schermo intero. Le etichette e gli annunci per screen reader usano le traduzioni Video.js. Con il focus nel player: Spazio/K riproduce o mette in pausa, M cambia l'audio, frecce sinistra/destra o J/L saltano di 5 secondi, F cambia lo schermo intero. I video YouTube usano invece l'iframe incorporato e i controlli nativi di YouTube. Su mobile i video e i controlli restano visibili; i video verticali sono mostrati interamente, senza ritagli. Quando il browser non supporta lo schermo intero del contenitore, il player R2 usa tutta la finestra per mantenere i controlli personalizzati.

Video e immagini privati usano URL firmati temporanei forniti dalla funzione autenticata `dance-library`; il bucket resta privato e le credenziali rimangono sul server. Gli ID Appwrite migrati sono letti da R2; se un file legacy non è ancora presente su R2, è usato il relativo URL Appwrite con i permessi del browser. Completa il trasferimento di ogni file referenziato prima di disattivare/eliminare gli originali. Per attivare il nuovo flusso servono segreti server, CORS GET/HEAD/PUT e il redeploy di `dance-library`: vedi [setup R2](docs/APPWRITE_ADMIN.md#private-r2-media-upload-and-playback). Un video YouTube rimane soggetto alla visibilità impostata su YouTube. I file MOV dipendono dai codec supportati dal browser; MP4/WebM sono preferibili.

### Migrazione file da Appwrite Storage a Cloudflare R2

Copia una tantum dei file del bucket Appwrite in un bucket R2 privato (vedi issue #10). La sorgente usa l'API Storage di Appwrite con una chiave del progetto con il solo scope `files.read`; la destinazione usa l'API S3 di R2 con una chiave Object Read & Write limitata al bucket. Conserva le credenziali in un file locale ignorato da Git, ad esempio `.env.r2.local` (permessi `600`), mai in variabili `VITE_*`.

```bash
node --env-file=.env.r2.local scripts/migrate-storage-to-r2.mjs --videos-only --dry-run
```

Variabili richieste: `APPWRITE_REGION`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY`, `APPWRITE_BUCKET_ID`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` e `R2_BUCKET_NAME`. Lo script ricava l'endpoint S3 predefinito di R2 da `R2_ACCOUNT_ID`: inserisci l'ID, non l'URL.

Dopo aver controllato quantità e dimensione, riesegui il comando senza `--dry-run` per copiare e verificare i file. `--videos-only` seleziona i file con tipo MIME `video/*`; omettilo per includere anche le immagini. Le chiavi degli oggetti rimangono gli ID dei file Appwrite, compatibili con le figure già salvate. Lo script non elimina gli originali. Salta gli oggetti già presenti con la stessa dimensione; gli errori di copia o verifica vengono scritti in `migration-failures.json` (modificabile con `MIGRATION_FAILURE_LOG`).

## Deploy automatico (GitHub Actions)

Il workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml) builda e pubblica il sito a ogni push su `main`.

Configurazione una tantum:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. **Custom domain**: `dance.nimakarimi.me` (il file `CNAME` è già in `public/` e finisce in `dist/`).
3. Dopo il primo DNS corretto, abilita **Enforce HTTPS**.

DNS su Namecheap (Advanced DNS):

- Tipo `CNAME Record`, Host `dance`, Valore `<tuo-utente>.github.io.`, TTL Automatic.

Il routing usa URL puliti (ad esempio `/danza/salsa`). Il file `public/404.html` ripristina le rotte dirette su GitHub Pages; includilo nel deploy insieme al sito.

## Pratica, ricerca e amministrazione

- **Preferiti** (`VITE_FEATURE_FAVORITES=true`, predefinito): segnalibro indipendente dalla pratica, sulle schede e sopra il video accanto alla difficoltà. Il segnalibro pieno indica una figura salvata; il salvataggio remoto è immediato e non modifica note o progressi. La raccolta è disponibile in **Dashboard → Preferiti**, anche con la pratica disattivata.
- **Dashboard → La mia pratica** è nascosta con `VITE_FEATURE_PRACTICE=false` (predefinito). Abilitandola si trovano liste personali, note private e raccolte per progresso `learning`, `practicing`, `mastered`. **Salva la mia pratica** non modifica i preferiti.
- Ricerca per nome, **alias strutturati** e descrizione, senza distinzione di accenti/maiuscole. Per trovare `70` con `settanta`, inserire `settanta` tra i nomi alternativi nell'editor: non si deducono alias dai numeri.
- Danza/stile, video e difficoltà sono combinabili con **Solo preferiti** e **Preferiti prima**. **Già praticate** (stati `practicing`/`mastered`) appare solo con la pratica abilitata. Restano disponibili gli ordinamenti per nome naturale (2 prima di 10), difficoltà o aggiornamento. Le figure senza difficoltà restano filtrabili come “Non indicata”, ma non mostrano un badge vuoto sulle schede; **Video in arrivo** compare solo se manca il video.
- Aprendo una figura dal catalogo, **Precedente**, **Prossima** e il collegamento di ritorno mantengono filtri e ordine. Se togli un preferito mentre usi il relativo filtro, la figura aperta resta visibile e puoi continuare con gli altri risultati.
- **Condividi** usa il pannello nativo quando disponibile; **Copia link** copia il collegamento canonico della figura senza filtri personali.
- **Dettagli offline** nelle schede salva solo testo sul dispositivo; le copie sono accessibili da `/offline` anche senza rete. Nessun video o nota privata viene copiato. Browser storage non crittografato; logout/cambio account rimuovono le copie.
- Audit amministrativo separato dagli analytics e workflow JSON con anteprima/conferma per importazioni e modifiche massive.

**Setup obbligatorio prima del deploy frontend:** [pratica privata e offline](docs/APPWRITE_PRACTICE.md) e [audit, schema catalogo e Function admin](docs/APPWRITE_ADMIN.md). Le risorse Appwrite e le Function non vengono create o distribuite automaticamente dalla build del sito. Non mantenere i vecchi permessi di scrittura diretta del catalogo: le modifiche devono attraversare il backend di audit.

## Aspetto e navigazione

- Il selettore sole/luna nella barra superiore cambia tema con una transizione di 250 ms. Il tema iniziale segue il dispositivo; la scelta esplicita viene ricordata localmente (`dance-theme`) e sincronizzata tra le schede. Le animazioni rispettano `prefers-reduced-motion`.
- Colori di superfici, testi, controlli e stati sono definiti dai token in [src/style.css](src/style.css); anche i grafici amministrativi seguono il tema.
- Su mobile Home, Salsa, Bachata e Dashboard restano nella barra inferiore. Il pulsante **Nuova figura** appare solo nel catalogo degli amministratori.
- Il footer ha due colonne (impilate su mobile): identità e copyright a sinistra, LinkedIn/YouTube/GitHub e il contatto [dance@nimakarimi.me](mailto:dance@nimakarimi.me) a destra.
