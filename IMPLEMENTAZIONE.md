# Visualizzatore centraline Meteo 3R — documento di implementazione

- **Stato:** definitivo, pronto per l'implementazione
- **Data:** 15 dicembre 2026
- **Ambito:** consultazione da elenco delle centraline, senza mappa, con i grafici della stazione selezionata.

> Questo documento è stato implementato integralmente: applicazione in `server/` e
> `public/`, elenco in `data.json` (§5), test in `test/`.

---

## 1. Sintesi

L'obiettivo è trasformare la consultazione delle misure da "mappa → zoom → click sulla
centralina" a "elenco a sinistra → dati e grafici a destra". La mappa viene eliminata
completamente: nessun Leaflet, nessun geojson, nessun tile server.

Risultato atteso:

- colonna sinistra con le denominazioni delle centraline scelte, nell'ordine impostato;
- pannello destro con i dati identificativi della stazione, i valori sintetici e **tutti** i grafici disponibili
  per la stazione selezionata, impilati verticalmente;
- per ogni grafico i selettori **Tutto / 48h / 24h**, indipendenti;
- per il vento, switch **km/h ↔ kts** (nodi) con persistenza della scelta;
- nessun errore o grafico vuoto quando una serie non è presente: i grafici non
  disponibili vengono nascosti e riepilogati con dei badge;
- elenco delle centraline governato da un unico file `data.json` modificabile a mano;
- aggiornamento automatico della stazione attiva e cache per non martellare il server ARPA.

Nota terminologica: i due URL indicati restituiscono **JSON**, non XML
(`Content-Type: application/json`). Il documento e l'implementazione trattano quindi
JSON.

---

## 2. Requisiti

### 2.1 Requisiti funzionali

| ID | Requisito |
|----|-----------|
| RF1 | L'elenco delle centraline è letto da `data.json`, senza dipendere da servizi esterni per essere mostrato. |
| RF2 | Clic su una voce → caricamento della stazione e visualizzazione nel pannello destro. |
| RF3 | La stazione selezionata è indicata nell'URL (deep link) e sopravvive al refresh. |
| RF4 | Il pannello destro mostra i dati identificativi: denominazione, comune, provincia, quota, tipo, bacino, note. |
| RF5 | Il pannello destro mostra i valori sintetici disponibili (ultimo dato, min/max, raffica, neve validata). |
| RF6 | Vengono mostrati i grafici disponibili, in quest'ordine: temperatura, neve al suolo, pioggia, umidità, vento + raffiche. |
| RF7 | Ogni grafico ha i periodi Tutto / 48h / 24h, indipendenti dagli altri. |
| RF8 | Il grafico vento ha lo switch km/h ↔ kts, applicato ad assi, tooltip e riepilogo. |
| RF9 | Le serie assenti o interamente nulle non producono grafici vuoti: il grafico viene nascosto e la disponibilità è riassunta da badge. |
| RF10 | L'elenco segue l'ordine salvato dall'utente (o quello di `data.json` se non c'è) ed è navigabile da tastiera. |
| RF11 | Aggiornamento automatico della sola stazione attiva, con indicazione dell'ora di aggiornamento. |
| RF12 | Cache di rete e indicatore di dati "freschi"/"non aggiornati". |
| RF13 | Messaggi espliciti per codice inesistente, servizio non raggiungibile, JSON non valido, stazione senza dati. |
| RF14 | Le centraline si riordinano trascinandole (mouse) o con pulsanti/parentesi da tastiera; l'ordine è salvato. |
| RF15 | Ogni utente può aggiungere e rimuovere centraline personali dal browser, validate contro ARPA. |
| RF16 | Ordine e centraline personali sono salvati nel `localStorage` e non modificano `data.json`. |

### 2.2 Requisiti non funzionali

- **Nessuna mappa** e nessuna dipendenza geografica.
- **Nessun build step** obbligatorio: frontend in moduli ES nativi, Plotly servito
  localmente (niente CDN, niente dipendenza da Internet oltre ai dati ARPA).
- **Robustezza**: ogni nodo JSON va verificato prima dell'uso; il file `data.json` non
  deve poter bloccare l'app.
- **Prestazioni**: cambio stazione percepito < 400 ms con cache, < 1,5 s da rete;
  rendering dei 5 grafici < 200 ms su un portatile recente.
- **Accessibilità**: navigazione da tastiera, contrasto adeguato, tabelle dati
  alternative ai grafici, rispetto di `prefers-reduced-motion`.
- **Responsive**: da 360 px a 2560 px; sotto i 768 px la colonna diventa un drawer.
- **Manutenibilità**: un file per grafico, un modulo per la disponibilità dati,
  fixture reali nei test.
- **Attribuzione**: footer e pannello "Informazioni" con "Fonte: ARPA Piemonte –
  Meteo 3R. Dati automatici, non validati.", link alla fonte e icona GitHub con link
  al repository del progetto.

### 2.3 Fuori ambito (v1)

- mappe, radar, previsioni, allerta;
- scrittura o modifica dei dati ARPA;
- autenticazione, multiutente, database;
- notifiche push;
- serie storiche oltre la finestra restituita dal servizio (~3,5 giorni).

---

## 3. Analisi dei dati (verificata il 15/12/2026)

### 3.1 Endpoint

| Uso | URL |
|-----|-----|
| Misure di una stazione | `https://staticm3r.arpa.piemonte.it/meteo3r_production/misure/misure_{IDRETE}_{CODSTAZ}.json` |
| Esempio completo | `.../misure_PIE_261.json` (Clot Della Soma) |
| Esempio senza vento | `.../misure_PIE_262.json` (Sestriere) |

Il codice va usato **così com'è**, inclusi gli eventuali zeri iniziali.
Il servizio pubblica anche un indice dell'intera rete (`misureAnagrafica.json`), ma
non viene usato: `data.json` contiene solo le centraline scelte.

### 3.2 Perché serve un proxy (e come risolve il CORS)

Il problema non è il server ARPA: è il browser. Il CORS è una regola applicata dal
browser, non da `curl` o da un programma server-side.

**Caso diretto (fallisce).** La pagina è servita da `http://localhost:8080`. Se il
JavaScript esegue:

```
fetch("https://staticm3r.arpa.piemonte.it/.../misure_PIE_261.json")
```

il browser invia la richiesta con `Origin: http://localhost:8080`. Il server ARPA
risponde `200` con il JSON, ma aggiunge `Access-Control-Allow-Origin` solo per
`https://www.meteo3r.it`. Il browser considera la risposta non autorizzata e **nasconde
il corpo al JavaScript**: la `fetch` fallisce con un errore CORS, anche se il JSON
esiste ed è valido. Da `curl` lo stesso URL funziona, perché `curl` non applica il
CORS. Questa differenza è la fonte del malinteso.

**Caso con proxy (funziona).**

1. La pagina chiama `GET /api/station/PIE_261` sullo **stesso origin** da cui è
   servita (`http://localhost:8080`). Essendo same-origin, il browser non applica il
   CORS.
2. Il processo Node riceve la richiesta. Node non è un browser: quando fa la richiesta
   HTTPS verso `staticm3r` non esegue controlli CORS e riceve il JSON.
3. Node restituisce lo stesso JSON alla pagina, come risposta same-origin. Il browser
   la accetta senza bisogno di `Access-Control-Allow-Origin`.
4. La pagina disegna i grafici.

```
Browser (origine http://localhost:8080)
   │  GET /api/station/PIE_261          ← same-origin, nessun CORS
   ▼
Proxy Node (127.0.0.1:8080)
   │  GET https://staticm3r.../misure_PIE_261.json   ← server-side, CORS non si applica
   ▼
ARPA → 200 JSON
   │
   └──► Proxy → 200 JSON → Browser
```

In pratica il browser non parla mai con ARPA: parla con `localhost`, che parla con
ARPA. Il proxy non è un servizio pubblico, non è un "CORS proxy" di terze parti, non
richiede autenticazione e non modifica i dati. È un processo locale di poche decine di
righe, legato a `127.0.0.1`, che serve anche i file statici e applica una cache di
5 minuti.

**Cosa non risolve.** Il proxy non rende ARPA più disponibile: se il servizio è giù,
l'errore resta. Non aggira eventuali limiti di rate (per questo la cache e il polling a
30 minuti sono parte del progetto). Non serve a leggere file locali: i dati sono sempre
quelli live di ARPA.

**Aggiornamento.** Ogni 30 minuti la pagina richiama `/api/station/PIE_261`; il proxy
rifà la richiesta ad ARPA, oppure restituisce la copia in cache se è stata scaricata da
meno di 30 minuti (cache per centralina: 30 minuti, ritenuta più che sufficiente). Non c'è alcun file locale da aggiornare.

### 3.3 Struttura di un file

```json
{
  "IDRETE_CODSTAZ": "PIE_261",
  "ANAGRAFICA": {
    "IDRETE": "PIE",
    "CODSTAZ": "261",
    "DENOMINAZIONE": "Clot Della Soma",
    "LAT": 44.98278,
    "LON": 6.94167,
    "TIPO": "HNPTV",
    "ISTAT": "001201",
    "COMUNE": "Pragelato",
    "PROVINCIA": "PROVINCIA DI TORINO",
    "SIGLA_PROVINCIA": "TO",
    "REGIONE": "PIEMONTE",
    "QUOTA": 2150.0,
    "CORSO_ACQUA": "-",
    "ZERO_IDROMETRICO": "",
    "SOGLIA_PRE": "",
    "SOGLIA_GUARDIA": "",
    "SOGLIA_PERICOLO": "",
    "BACINO_PLUV": "PELLICE",
    "NOTE_STAZ": "Dati neve annullati automaticamente nel periodo estivo",
    "IDRETE_CODSTAZ": "PIE_261"
  },
  "DATI": {
    "DATA_ORA": ["2026-12-11 23:00", "2026-12-11 23:30", "..."],
    "T": [-3.2, -3.3, "..."],
    "RH": [49, 51, "..."],
    "P_1H": [0, 0, "..."],
    "P_3H": [0, 0, "..."],
    "P_24H": [0, 0, "..."],
    "VV": [6.1, 2.5, "..."],
    "DD": [301, 271, "..."],
    "VVR": [34.2, null, "..."],
    "DDR": [203, null, "..."],
    "HS": [27, 28, "..."],
    "I": [null, null, "..."],
    "I_STATO": [null, null, "..."],
    "DATA_ORA_HS_V": ["2026-12-08 08:00", "..."],
    "HS_V": [27, 27, "..."]
  },
  "DATI_STAT": {
    "T_LAST": 7.6, "T_LAST_DATA": "2026-12-15 09:00",
    "T_MAX": 7.6, "T_MAX_DATA": "2026-12-15 07:00",
    "T_MIN": 5.9, "T_MIN_DATA": "2026-12-15 01:00",
    "RH_LAST": 47, "RH_LAST_DATA": "2026-12-15 09:00",
    "P_1H_LAST": 0, "P_1H_LAST_DATA": "2026-12-15 09:00",
    "VV_LAST": 4.7, "VV_LAST_DATA": "2026-12-15 09:00",
    "DD_LAST": 65,
    "VVR_LAST": 12.2, "VVR_LAST_DATA": "2026-12-15 09:00",
    "DDR_LAST": 350,
    "VVR_MAX": 14.4, "VVR_MAX_DATA": "2026-12-15 07:00",
    "HS_LAST": 27, "HS_LAST_DATA": "2026-12-15 09:00",
    "HS_V_LAST": 26, "HS_V_LAST_DATA": "2026-12-14 08:00"
  }
}
```

### 3.4 Campi delle serie (`DATI`)

Campionamento tipico: **30 minuti**, 162–166 punti (~3,5 giorni). L'ultimo valore è
spesso `null` (campione non ancora consolidato).

| Campo | Significato | Unità | Note |
|-------|-------------|-------|------|
| `DATA_ORA` | istante del campione | `YYYY-MM-DD HH:mm` | ora locale italiana, **senza fuso orario** |
| `T` | temperatura | °C | |
| `RH` | umidità relativa | % | |
| `P_1H` | pioggia ultima ora | mm/h | va letta sui campioni al minuto `00` |
| `P_3H` | pioggia ultime 3 ore | mm | cumulata, non usata nei grafici v1 |
| `P_24H` | pioggia ultime 24 ore | mm | cumulata, non usata nei grafici v1 |
| `VV` | velocità vento | km/h | |
| `DD` | direzione vento | gradi | 0–360, nord = 0 |
| `VVR` | raffica | km/h | spesso 1 valore/ora, con `null` alternati |
| `DDR` | direzione raffica | gradi | |
| `HS` | neve al suolo non validata | cm | stagionale |
| `HS_V` | neve al suolo validata | cm | serie giornaliera separata (ore 08:00) |
| `I` | livello idrometrico | m | |
| `I_STATO` | stato idrometrico | codice numerico | semantica non documentata |
| `DATA_ORA_HS_V` | istanti della neve validata | `YYYY-MM-DD HH:mm` | array separato, lunghezza diversa da `DATA_ORA` |

### 3.5 Campi di `ANAGRAFICA` (dentro il file della stazione)

`DENOMINAZIONE`, `COMUNE`, `PROVINCIA`, `SIGLA_PROVINCIA`, `REGIONE`, `QUOTA` (m s.l.m.),
`TIPO`, `BACINO_PLUV`, `CORSO_ACQUA`, `NOTE_STAZ`, `ZERO_IDROMETRICO`, `SOGLIA_PRE`,
`SOGLIA_GUARDIA`, `SOGLIA_PERICOLO`, `LAT`, `LON`, `ISTAT`, `IDRETE`, `CODSTAZ`.
Molti campi possono essere stringa vuota: vanno omessi in UI, non mostrati come "—" se
non hanno senso.

Il campo `TIPO` contiene lettere di sensore (`T` temperatura, `H` umidità, `P` pioggia,
`V` vento, `N` neve, `I` idrometro) più altre lettere non documentate. **Non è
affidabile** per decidere cosa mostrare: va usato solo come metadato descrittivo.

### 3.6 Variabilità osservata (campione reale)

| Stazione | TIPO | Cosa manca / anomalia |
|----------|------|-----------------------|
| `PIE_261` Clot Della Soma | HNPTV | tutte le serie meteo; `I` nullo |
| `PIE_262` Sestriere | BHNPRT | `VV`, `DD`, `VVR`, `DDR` tutti `null` e chiavi vento assenti da `DATI_STAT` |

I due file hanno la stessa struttura; le differenze sono **nei valori e in
`DATI_STAT`**, non nelle chiavi. Restano comunque da gestire casi che la rete può
presentare: serie interamente nulle, `HS` nulla con `HS_V` presente, `VVR`/`DDR`
presenti solo su una parte dei campioni, `DATI_STAT` mancante. Un codice inesistente
risponde `404` con una pagina HTML, non con JSON.

### 3.7 Implicazioni di progetto

1. La disponibilità va decisa **sui dati** (`serie` con almeno 2 valori finiti), non su
   `TIPO` né sulla presenza della chiave.
2. `DATI_STAT` è opzionale e le sue chiavi variano: ogni valore va verificato
   singolarmente; le date possono mancare (`DD_LAST`, `DDR_MAX`).
3. `HS` può essere tutto nullo mentre `HS_V` esiste: va gestito il caso "solo validata".
4. `DATA_ORA_HS_V` ha lunghezza diversa da `DATA_ORA`: mai zippare per indice.
5. L'ultimo campione è spesso nullo: non usarlo per giudicare la freschezza.
6. `DATA_ORA` è ora di parete senza fuso: il parsing deve essere esplicito (§6.4).

---

## 4. Architettura

### 4.1 Stack (confermato: Node.js + Express)

| Livello | Scelta | Motivo |
|---------|--------|--------|
| Frontend | HTML + CSS + JavaScript ES modules nativi | nessun bundler, facile da ispezionare e mantenere |
| Grafici | Plotly `basic` distribuito localmente | stessa resa dell'app ufficiale (shape, annotazioni, assi secondari), nessuna CDN |
| Backend | Node.js + Express minimale | static hosting + proxy CORS + cache, un solo comando |
| Test | runner nativo Node + fixture JSON reali | nessuna dipendenza pesante |
| Config | `data.json` (solo elenco) + `public/js/config.js` (impostazioni) | l'elenco resta semplice; le impostazioni non si toccano per aggiungere una stazione |

Lo stack è confermato: **Node.js + Express** per il backend, JavaScript nativo e Plotly
locale per il frontend. Non si prevedono alternative Python o framework con build.
Da evitare: pagina singola aperta con `file://` (CORS e `fetch` bloccati), CDN per
Plotly (fragilità e privacy), framework con build (non necessari per 5 grafici).

### 4.2 Flusso

```
┌──────────────┐   /data.json    ┌─────────────────────────────┐
│  Browser     │◄────────────────│  Express (localhost:8080)   │
│              │                 │                             │
│  index.html  │  /api/station  │  cache in memoria (30 min)   │
│  app.js      │────────────────►│  timeout 15 s, no retry     │
│  charts.js   │◄────────────────│  ETag/Last-Modified         │
└──────────────┘   JSON pulito   └──────────────┬──────────────┘
       │                                        │ fetch server-side
       │ Plotly locale                          ▼
       │                          staticm3r.arpa.piemonte.it
       ▼                          /meteo3r_production/misure/
  grafici nel DOM                 misure_PIE_261.json
```

Il browser parla **solo** con `localhost`: niente CORS, niente dati ARPA esposti a
problemi di policy. La cache è solo un'accelerazione, non una modalità offline.

### 4.3 Struttura dei file

```
progetto/
├─ IMPLEMENTAZIONE.md           ← questo documento
├─ vercel.json                    ← deploy Vercel (rewrite /api, outputDirectory)
├─ api/
│  └─ index.js                   ← entrypoint serverless: esporta l'app Express
├─ package.json
├─ server/
│  ├─ server.js                 ← static + API + cache + config
│  ├─ upstream.js               ← fetch, validazione codice, timeout
│  └─ cache.js                  ← TTL, ETag, Last-Modified
├─ public/
│  ├─ data.json                  ← solo l'elenco delle centraline scelte
│  ├─ index.html
│  ├─ assets/
│  │  ├─ styles.css
│  │  └─ vendor/plotly-basic.min.js
│  └─ js/
│     ├─ app.js                 ← stato, routing hash, eventi
│     ├─ api.js                 ← client /api
│     ├─ config.js              ← impostazioni (refresh, periodo, unità, tema)
│     ├─ stations.js            ← lettura e validazione di data.json
│     ├─ userStations.js        ← centraline personali + ordine in localStorage
│     ├─ model.js               ← normalizzazione stazione e serie
│     ├─ availability.js        ← check serie e badge
│     ├─ periods.js             ← Tutto/48h/24h, tick, etichette
│     ├─ units.js               ← km/h ↔ kts, cardinali
│     ├─ charts.js              ← orchestrazione Plotly
│     ├─ charts/
│     │  ├─ temperature.js
│     │  ├─ rain.js
│     │  ├─ humidity.js
│     │  ├─ wind.js
│     │  └─ snow.js
│     └─ ui/
│        ├─ list.js             ← drag&drop, ↑/↓, modulo aggiunta, rimozione
│        ├─ detail.js
│        ├─ states.js            ← skeleton, vuoto, errore
│        └─ a11y.js             ← tabelle alternative, focus
└─ test/
   ├─ fixtures/                 ← JSON reali ridotti (vedi §10)
   └─ *.test.js
```

`data.json` sta in `public/` perché è il file che l'utente modifica ed è servito
staticamente su `/data.json` (in locale da Express, su Vercel dalla CDN); il server
locale lo rilegge a ogni richiesta, così le modifiche si vedono subito.

### 4.4 Avvio e configurazione

- `npm install` una volta, poi `npm start`.
- Porta configurabile con variabile d'ambiente, default `8080`, bind su `127.0.0.1`.
- Nessuna chiave API.
- Base URL upstream centralizzata in `server/config.js` (non in `data.json`: il file
  dell'elenco non deve poter cambiare l'host da contattare).

### 4.5 Perché non una pagina statica pura

Non esiste una variante solo statica: senza il proxy Node la pagina non può leggere i
JSON di ARPA (CORS, §3.2). Non è previsto nemmeno l'uso di file scaricati in anticipo:
i dati sarebbero subito vecchi. Node/Express è quindi parte dell'app, non un'opzione.

---

## 5. `data.json` — specifica

### 5.1 Che cos'è

`data.json` è l'elenco **condiviso** delle centraline monitorate (attualmente 12
voci). Non è la rete ARPA, non contiene impostazioni, non contiene URL e non contiene
file locali. Ogni browser può sovrapporre a questo elenco le proprie centraline e il
proprio ordine, salvati in `localStorage` (§5.7): `data.json` resta la base comune,
le preferenze personali non vengono condivise né riscritte sul file.

### 5.2 Formato

```json
[
  { "code": "PIE_261", "name": "Clot Della Soma" },
  { "code": "PIE_262", "name": "Sestriere" }
]
```

- è un array JSON;
- ogni elemento rappresenta una centralina;
- l'ordine dell'array è l'ordine in colonna;
- si aggiungono o si tolgono voci modificando l'array (elenco condiviso);
- per aggiunte personali senza toccare il repository si usa il modulo nell'app
  (§5.7), che salva tutto nel `localStorage` del browser.

### 5.3 Campi

| Campo | Obbligatorio | Tipo | Significato |
|-------|--------------|------|-------------|
| `code` | sì | stringa | codice della stazione, es. `PIE_261` (si può scrivere anche `261`) |
| `name` | no | stringa | etichetta in colonna; se assente si mostra il codice finché non arriva il nome ARPA |

Non ci sono altri campi: niente gruppi, provincia, stato attivo, ordinamento, URL,
percorsi di file o impostazioni. Solo `code` e `name`.

Regole:

1. spazi esterni rimossi, maiuscole normalizzate;
2. se il codice non contiene `_`, si antepone `PIE_` (`261` → `PIE_261`);
3. gli zeri iniziali si preservano;
4. i duplicati si scartano (vince la prima occorrenza) con un avviso discreto;
5. le voci senza `code` valido si scartano senza bloccare le altre.

### 5.4 Impostazioni (fuori da data.json)

Le poche impostazioni non stanno in `data.json`: aggiornamento (default 1800 s),
periodo iniziale (`tutto`), unità vento (`km/h`), tema. Stanno in
`public/js/config.js`, così il file dell'elenco resta un semplice elenco. Non serve
modificarle per aggiungere una stazione.

### 5.5 Aggiungere una centralina

1. Prendi il codice dall'URL del file: `misure_PIE_261.json` → `PIE_261`
   (oppure `261`).
2. Aggiungi `{ "code": "PIE_261", "name": "Clot Della Soma" }` all'array.
3. Salva e ricarica la pagina.

Non serve sapere in anticipo quali sensori abbia la stazione: la disponibilità si
calcola al click.

### 5.6 Validazione e messaggi

- se il file non è un array: messaggio "data.json deve essere un elenco" e colonna
  vuota;
- JSON non parsabile: errore con riga/colonna; l'app resta in piedi;
- voce non valida: scartata e conteggiata in un banner ("1 voce ignorata");
- duplicato: prima vince, avviso;
- array vuoto: "Nessuna centralina in data.json. Aggiungine una."

### 5.7 Centraline e ordine personali (`localStorage`)

La colonna sinistra fonde l'elenco condiviso con le preferenze del browser
(`public/js/userStations.js`):

- **Aggiunta**: modulo in fondo alla colonna, dopo l'elenco (codice obbligatorio,
  nome opzionale).
  Il codice viene normalizzato (`261` → `PIE_261`), verificato contro il proxy ARPA
  (una stazione inesistente viene rifiutata con messaggio) e salvato in
  `meteo3r.customStations`. Se il nome non è indicato si usa `DENOMINAZIONE` di ARPA.
  Non è possibile aggiungere una centralina già presente nell'elenco.
- **Rimozione**: solo per le centraline personali (pulsante ✕); le voci di
  `data.json` non sono rimovibili dal browser.
- **Riordino**: drag & drop con la maniglia ⋮⋮, pulsanti ↑/↓ (sempre visibili su
  mobile) o `Alt+↑`/`Alt+↓` da tastiera. L'ordine completo viene salvato in
  `meteo3r.stationOrder`.
- **Fusione**: prima i codici nell'ordine salvato, poi le eventuali novità di
  `data.json` o personali non ancora ordinate, nell'ordine di arrivo. Un codice
  personale che esiste già in `data.json` viene ignorato (vince la voce condivisa).
- **Limiti e robustezza**: massimo 200 centraline personali; storage non disponibile
  o corrotto → si ricade sull'elenco di `data.json` senza errori bloccanti.
- **Reset**: cancellando `meteo3r.stationOrder` e `meteo3r.customStations` dal
  browser si torna all'elenco condiviso.

Queste preferenze sono **per browser/dispositivo**: non viaggiano con l'account e non
modificano il repository. Per aggiungere centraline in modo permanente per tutti si
modifica `data.json` e si deploya.

---

## 6. Livello dati

### 6.1 Sequenza al click su una stazione

1. Aggiorna l'hash (`#PIE_261`), lo stato "selezionata" e il focus.
2. Annulla la richiesta precedente se ancora in volo.
3. Cerca in cache (memoria → `sessionStorage`, TTL 1800 s, valore in `config.js`).
4. Se non c'è, `GET /api/station/PIE_261`; mostra skeleton (header + 3 card).
5. Valida e normalizza la risposta (§6.3).
6. Disegna header, badge, riepilogo e i grafici disponibili.
7. Programma il refresh della sola stazione attiva.
8. In caso di errore, lascia l'elenco utilizzabile e mostra un pannello con "Riprova".

Richieste rapide consecutive (frecce su/giù nell'elenco) non devono produrre risposte
fuori ordine: ogni richiesta ha un token di generazione e le risposte vecchie vengono
scartate.

### 6.2 Contratto dell'API interna

`GET /api/station/{code}`

- 200: JSON della stazione, inalterato nella sostanza, con header diagnostici
  `X-Fetch-Time`, `X-Cache` (`HIT`/`MISS`), `X-Upstream-Url`.
- 400: codice non valido.
- 404: stazione inesistente upstream.
- 502: upstream non raggiungibile o risposta non JSON.
- 504: timeout upstream.
- 500: errore interno.

Il corpo degli errori è uniforme: `{ "error": "...", "detail": "...", "code": "..." }`.
Il dettaglio tecnico non viene mai mostrato all'utente, solo nel pannello debug.

`GET /data.json` serve l'elenco con `Cache-Control: no-cache` per vedere subito le modifiche.

### 6.3 Pipeline di validazione (ordine obbligatorio)

1. **HTTP**: status 200 e `Content-Type` JSON (o parse riuscito).
2. **Radice**: oggetto, `ANAGRAFICA` oggetto, `DATI` oggetto non vuoto.
3. **Tempi**: `DATA_ORA` array, almeno 2 stringhe valide.
4. **Serie**: per ogni chiave attesa, l'array esiste ed è allineabile; i valori non
   numerici diventano `null`; `NaN`/`Infinity` diventano `null`.
5. **Allineamento**: si usa `min(len(DATA_ORA), len(serie))`; gli elementi in eccesso
   vengono ignorati con un avviso in debug.
6. **Tempi**: parsing (§6.4), ordinamento crescente, deduplica (a parità di istante
   vince l'ultimo), scarto dei timestamp non validi.
7. **Disponibilità**: almeno 2 valori finiti per serie; per la pioggia almeno 2
   campioni orari.
8. **Statistiche**: se `DATI_STAT` manca o un campo è nullo, si omette la relativa
   card; se manca del tutto, si deriva solo l'ultimo valore dalle serie.
9. **Freschezza**: ultimo istante valido vs ora italiana; oltre 2 ore → badge "non
   aggiornato" (non è un errore).
10. **Esito**: se nessun grafico è disponibile, stato "nessuna misura" con elenco dei
    campi presenti (utile per capire se è un problema di dati o di codice).

Ogni scarto produce un warning collezionato, mai un `throw` che blocca l'intera
stazione. Il pannello debug (`?debug=1`) mostra: URL, status, tempi, conteggi per
serie, lunghezze, primi/ultimi timestamp, warning.

### 6.4 Date e fusi orari (decisione importante)

I timestamp sorgente sono **ora di parete italiana senza offset**: `2026-12-15 09:30`.
Non vanno passati a `Date.parse` né a `new Date(stringa)`: il comportamento varia fra
browser e interpreta il testo come UTC o come ora locale a seconda del formato.

Regola:

- parsing manuale con espressione `YYYY-MM-DD HH:mm`, componenti numeriche;
- rappresentazione interna come istante "wall clock" codificato in UTC
  (`Date.UTC(anno, mese-1, giorno, ora, minuto)`);
- formattazione sempre con getter UTC, così l'etichetta mostrata coincide con quella
  ARPA indipendentemente dal fuso del computer;
- "adesso" viene ottenuto in `Europe/Rome` e convertito nello stesso spazio, per
  confronti di freschezza e per i preset 24h/48h;
- le linee verticali di mezzanotte sono a `00:00` wall clock.

L'ora legale non introduce scatti: si lavora su ora di parete. In ottobre, l'ora
ripetuta è ambigua; la deduplica tiene l'ultimo campione e il grafico resta corretto.

### 6.5 Modello normalizzato

Per ogni stazione si produce un oggetto con:

- `code`, `name`, `registry` (blocco `ANAGRAFICA` del file, campi già ripuliti,
  stringhe vuote → assenti);
- `serie`: mappa `T`, `RH`, `P_1H`, `VV`, `VVR`, `DD`, `DDR`, `HS`, `HS_V`, `I`;
  ogni serie ha `punti` (coppie istante/valore), `validi`, `primo`, `ultimo`, `min`, `max`;
- `stats`: campi presenti in `DATI_STAT`, con data parsata e etichetta smart;
- `availability`: mappa `temperature`, `rain`, `humidity`, `wind`, `snow`
  → booleano + motivo dell'eventuale assenza;
- `freshness`: `lastData`, `updated`, `stale`;
- `warnings`: note di stazione, dati stagionali, serie parziali.

Le serie restano con i `null` interni: servono a interrompere la linea nei buchi
(nessuna interpolazione ingannevole). Per i calcoli (min/max, cumulate) si considerano
solo i valori finiti.

### 6.6 Cache e aggiornamento

| Livello | Politica |
|---------|----------|
| Server, memoria | 1800 s (30 min) per codice; mappa limitata alle ultime 50 stazioni |
| Server, validazione | inoltro `If-None-Match` / `If-Modified-Since`; su 304 riusa il corpo |
| Client, `sessionStorage` | 1800 s (30 min), solo le stazioni dell'elenco, chiave `meteo3r.cache.{code}` |
| Client, memoria | stessa durata, sopravvive ai cambi stazione nella stessa sessione |
| Refresh | solo stazione attiva, ogni 1800 s (`config.js`), sospeso con tab nascosta |
| Manuale | nessun pulsante dedicato: i dati vengono dalla cache (30 min); il bypass resta possibile solo via `?refresh=1` lato API/debug |

L'upstream si aggiorna circa ogni 5 minuti (l'header `Last-Modified` di un dato delle
09:30 era 09:35). Un polling di 1800 s è adeguato: i dati mostrati possono avere fino a 30 minuti; polling più aggressivo è inutile e
scortese. Le richieste sono sequenziali, mai in parallelo su molte stazioni.

### 6.7 Tassonomia errori UI

| Situazione | Messaggio | Azione |
|------------|-----------|--------|
| Codice non valido | "Codice centralina non valido." | Correggi `data.json` |
| 404 | "Centralina non trovata. Verifica il codice in data.json." | Mostra codice, link alla voce |
| 502/504 | "Servizio ARPA non raggiungibile. Riprova fra poco." | Riprova, usa cache se presente |
| Rete assente | "Nessuna connessione." | Riprova quando torna online; nessuna consultazione offline |
| HTML al posto di JSON | "Risposta non valida dal servizio." | Dettaglio in debug |
| JSON malformato | "Dati non leggibili." | Dettaglio in debug |
| `DATI` vuoto | "Nessuna misura disponibile per questa centralina." | Mostra solo la testata |
| Serie tutte nulle | "La centralina non espone le misure richieste." | Badge + elenco campi |
| Dato vecchio | "Ultimo dato delle HH:mm del gg/mm." | Nessun blocco |

### 6.8 Sicurezza e robustezza

- Codice validato con `^[A-Za-z]{2,4}_[A-Za-z0-9]{1,10}$` lato server; nessuna
  concatenazione di path non filtrata.
- Host upstream unico e cablato in `server/config.js`; `data.json` non può cambiarlo.
- Il server ascolta su `127.0.0.1` per default, non su `0.0.0.0`: non diventa un proxy
  aperto sulla rete locale.
- Timeout upstream 15 s, dimensione massima 5 MB, una sola richiesta per codice in volo.
- `Content-Type` verificato; se HTML → errore, non tentativo di parse.
- Nessun `eval`, nessun HTML di terze parti iniettato; le note di stazione sono
  inserite come testo.
- CSP `default-src 'self'`; Plotly locale, nessuna CDN.
- User-Agent identificabile e link alla fonte nel footer.

---

## 7. Interfaccia e interazione

### 7.1 Layout desktop (≥ 1024 px)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ Centraline Vialattea                     [tema] [info]          │
├──────────────────────┬─────────────────────────────────────────────────────┤
│ 12 centraline        │  CLOT DELLA SOMA                     PIE_261  [↗]   │
│                      │  Pragelato (TO) · 2150 m · bacino PELLICE            │
│ • Clot Della Soma    │  TIPO HNPTV · Note: dati neve annullati in estate   │
│   PIE_261            │  [T] [RH] [P] [V] [N]     ultimo dato 09:30         │
│                      │  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐  │
│ • Sestriere          │  │ Ultima -3,2° │ │ Raffica 12kt │ │ Neve 27 cm   │  │
│   PIE_262            │  └──────────────┘ └──────────────┘ └──────────────┘  │
│                      │  Temperatura (°C)              [Tutto│48h│24h] [⤢]  │
│ • ...                │  ┌───────────────────────────────────────────────┐  │
│                      │  │                  grafico                      │  │
│                      │  └───────────────────────────────────────────────┘  │
│                      │  Pioggia (mm/h)                [Tutto│48h│24h] [⤢]  │
│                      │  ┌───────────────────────────────────────────────┐  │
│                      │  │                  grafico                      │  │
│                      │  └───────────────────────────────────────────────┘  │
│                      │  ...                                                │
└──────────────────────┴─────────────────────────────────────────────────────┘
```

- Sidebar fissa, larghezza 320 px, scroll indipendente, bordo destro sottile.
- Contenuto destro con larghezza massima 1100–1200 px, scroll proprio.
- I grafici sono impilati a **una colonna**: su serie temporali di 3 giorni la
  larghezza piena è più leggibile di due colonne strette.
- Altezza grafico 260–300 px (rapporto ~3:1), ridotta a 220 px su mobile; ogni card
  ha "espandi" per il fullscreen.

### 7.2 Sidebar

- Intestazione: conteggio delle centraline.
- Modulo di aggiunta **in fondo all'elenco** (dopo le centraline): titolo, codice
  (obbligatorio) e nome (opzionale), con messaggio di esito; la centralina viene
  verificata su ARPA prima di essere salvata.
- Nessuna ricerca e nessun raggruppamento: l'elenco è quello condiviso più le
  centraline personali, nell'ordine scelto dall'utente.
- Voce: maniglia ⋮⋮ per il trascinamento, nome in grassetto, codice sotto in piccolo,
  etichetta "personale" per le centraline aggiunte; pulsanti ↑/↓ e ✕ (solo personali).
- Tastiera: `↑`/`↓` spostano la selezione, `Home`/`End`, `Enter` apre, `Tab` esce,
  `Alt+↑`/`Alt+↓` riordinano. La lista usa `role="listbox"` e `aria-activedescendant`.
- Feedback: toast di conferma per aggiunta/rimozione; messaggi d'errore inline.
- Stato vuoto: "Nessuna centralina. Aggiungine una con il modulo qui sotto."
- Mobile: la sidebar diventa un drawer a tutta altezza, aperto da un pulsante
  "Centraline"; i pulsanti di riordino sono sempre visibili (il drag&drop HTML5 non
  è affidabile su touch).

### 7.3 Intestazione della stazione

- Denominazione con iniziali maiuscole (come fa l'app ufficiale), codice in mono.
- Riga metadati: comune, sigla provincia, quota, regione, bacino.
- `TIPO` come chip neutro.
- Badge di disponibilità: `T`, `RH`, `P`, `V`, `N`, verdi se la serie ha dati,
  grigi con tooltip "non disponibile" altrimenti. Ricavati dai dati, non da `TIPO`.
- Indicatore freschezza: "Aggiornato alle 09:35" oppure "Ultimo dato: 08:00 del 14/12"
  in ambra se in ritardo.

### 7.4 Riepilogo numerico

Griglia di card compatte, costruita solo sui campi presenti:

| Card | Contenuto | Fonte |
|------|-----------|-------|
| Temperatura | ultima, min/max con etichetta giorno | `T_LAST`, `T_MIN`, `T_MAX` |
| Neve | ultimo non validato, ultimo validato con data | `HS_LAST`, `HS_V_LAST` |
| Umidità | ultima, min/max | `RH_*` |
| Pioggia | ultima ora, 3h, 24h | `P_1H_LAST`, `P_3H_LAST`, `P_24H_LAST` |
| Vento | ultimo + direzione, raffica + direzione, raffica max | `VV_LAST`, `DD_LAST`, `VVR_LAST`, `DDR_LAST`, `VVR_MAX` |

Regole:

- niente card per campi assenti; niente "0" al posto di "non disponibile";
- unità sempre visibile (`°C`, `%`, `mm`, `km/h`/`kts`, `cm`);
- min/max sempre visibili, con etichetta esplicita "oggi", "ieri" o `dd/MM`;
- direzione convertita in cardinale a 16 settori (`N`, `NNE`, …);
- neve: distinguere chiaramente "non validata" (serie oraria) da "validata" (giornaliera
  alle 08:00).

### 7.5 Card grafico

Struttura uniforme:

```
┌──────────────────────────────────────────────────────────────┐
│ Temperatura            °C        [Tutto] [48h] [24h]   [⤢]  │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │                                                          │ │
│ │                       Plotly                             │ │
│ │                                                          │ │
│ └──────────────────────────────────────────────────────────┘ │
│ Legenda: — non validata   — validata   ■ raffica             │
└──────────────────────────────────────────────────────────────┘
```

- Titolo + unità + selettore periodo + espandi.
- Il selettore è un `ion-segment`-like accessibile (radio group), non bottoni senza
  stato.
- La legenda è testuale e sempre presente quando ci sono più serie (neve, pioggia,
  vento); Plotly non disegna legenda interna (`showlegend: false`) per risparmiare
  spazio.
- "Espandi" apre un dialog fullscreen con lo stesso grafico più alto e la tabella dati.
- Se una serie non ha dati, la card **non esiste**. La disponibilità è già riassunta
  dai badge in testata; non si mostrano riquadri vuoti.

### 7.6 Controlli globali

- Tema chiaro/scuro (default: preferenza di sistema), persistito.
- "Informazioni": fonte, disclaimer, aggiornamento automatico e nota in linguaggio
  utente: le centraline personali e l'ordine restano **solo nel browser** e non sono
  visibili agli altri utenti.
- Footer: fonte dati, link all'app ufficiale Meteo 3R e icona **GitHub** con link al
  repository del progetto.

### 7.7 Responsive

| Larghezza | Comportamento |
|-----------|---------------|
| ≥ 1280 px | sidebar 320 px, contenuto max 1200 px |
| 1024–1279 px | sidebar 280 px, contenuto fluido |
| 768–1023 px | sidebar 240 px, card 1 colonna, font ridotti |
| < 768 px | sidebar a drawer, header compatto, grafici 220 px, selettori a piena larghezza |

Evitare lo scroll orizzontale a 360 px: i grafici hanno `min-width: 0` e si adattano
al container tramite `ResizeObserver`.

### 7.8 Stati dell'interfaccia

- **Caricamento elenco**: skeleton di 8 righe.
- **Caricamento stazione**: skeleton header + 3 card; nessun layout shift.
- **Parziale**: header e riepilogo subito, grafici in ordine di disponibilità.
- **Vuoto**: nessuna misura.
- **Errore**: pannello con icona, messaggio, codice, "Riprova" e "Apri data.json".
- **Ritardo**: banner ambra non bloccante.
- **Rete assente**: banner e pulsante "Riprova"; nessuna modalità offline.
- **Debug**: pannello laterale con URL, tempi, conteggi, warning (solo `?debug=1`).

### 7.9 Accessibilità

- Contrasto: non usare il ciano puro su bianco per l'umidità; usare `#007C91` o
  equivalente con contrasto ≥ 3:1 per elementi grafici e ≥ 4.5:1 per il testo.
- Non affidarsi solo al colore: pattern diversi per le serie (linea continua,
  tratteggio, marker quadrato) e legenda testuale.
- Ogni grafico ha una tabella dati nascosta visivamente ma disponibile agli screen
  reader, con colonne istante/valore/unità; pulsante "Mostra tabella" per tutti.
- Focus visibile (outline 2 px), skip link "Vai all'elenco", ordine di tabulazione
  naturale.
- `prefers-reduced-motion`: nessuna transizione/animation dei grafici.
- Tooltip di Plotly raggiungibili da tastiera dove possibile; in alternativa la tabella
  copre l'esigenza.
- Testi in italiano, date nel formato `dd/MM HH:mm`, unità dopo il numero.

### 7.10 Persistenza locale

| Chiave | Contenuto |
|--------|-----------|
| `meteo3r.lastStation` | codice selezionato |
| `meteo3r.windUnit` | `km/h` o `kts` |
| `meteo3r.period` | ultimo periodo scelto (default per i nuovi grafici) |
| `meteo3r.theme` | `chiaro`/`scuro`/`auto` |
| `meteo3r.stationOrder` | array di codici nell'ordine scelto (drag/pulsanti/tastiera) |
| `meteo3r.customStations` | array `{ code, name }` delle centraline personali |
| `meteo3r.cache.{code}` | payload con timestamp (sessionStorage) |

L'hash `#PIE_261` ha precedenza sulla preferenza salvata: un link condiviso apre
sempre la stazione indicata. Le preferenze sono per browser: cancellare le chiavi
`stationOrder` e `customStations` ripristina l'elenco di `data.json`.

---

## 8. Specifica dei grafici

### 8.0 Base comune (parità con l'app ufficiale)

L'app Meteo 3R usa Plotly. Le specifiche seguenti ricostruiscono il comportamento
osservato al 15/12/2026, con alcune correzioni consapevoli indicate.

Ordine di presentazione dei grafici nel pannello: **temperatura, neve al suolo,
pioggia, umidità, vento + raffiche** (i grafici senza dati vengono omessi senza
lasciare spazi vuoti).

- Tipo traccia: `scatter`.
- Sfondo trasparente, nessuna legenda interna, `displayModeBar: false`,
  `responsive: true`, `dragmode: false`.
- Margini: sinistra 50, destra 65, basso 50, alto 20.
- Asse X: fisso, linea e zero visibili, tick esterni, griglia leggera
  (`#E2E2E2` chiaro / `#474747` scuro), etichette con giorno a mezzanotte.
- Asse Y: fisso, intervallo calcolato dai dati, tick "tondi", suffisso unità,
  griglia orizzontale.
- Linee verticali tratteggiate a mezzanotte per i giorni visibili.
- Tooltip con testo esplicito (`hoverinfo: "text"`), non il formato automatico di
  Plotly: "T: -3.2 °C" + "Ore 09:30 di oggi" / "di ieri" / "del 12/12".
- Altezza 260–300 px desktop, 220 px mobile; larghezza dal container.
- `ResizeObserver` sul container → `Plotly.Plots.resize` (il `responsive` di Plotly
  reagisce alla finestra, non al pannello).
- Al cambio stazione si distrugge l'istanza (`Plotly.purge`) per evitare leak.

### 8.1 Temperatura

| Voce | Valore |
|------|--------|
| Disponibilità | `T` con ≥ 2 valori finiti |
| Serie | `T` |
| Unità | °C |
| Forma linea | lineare |
| Stile | linea arancione `#FFA500`, spessore 2, marker tondi da 2 px |
| Y | min/max dai dati, arrotondati a tick tondi; fallback `[-50, 50]` |
| Extra | linea orizzontale blu `#1B68CD` a 0 °C |

Tooltip: `Temperatura: -3.2 °C` + data smart. Nei buchi la linea si interrompe.

### 8.2 Pioggia

| Voce | Valore |
|------|--------|
| Disponibilità | `P_1H` con ≥ 2 campioni orari validi |
| Serie sinistra | `P_1H`, solo campioni al minuto `00` |
| Unità | mm/h |
| Forma | `hvh` (gradino), riempimento fino a zero |
| Colore | blu `#1B68CD` |
| Y sinistra | da 0 al massimo visibile, minimo tondo 10 |
| Serie destra | cumulata delle ore visibili, da 0 |
| Stile cumulata | linea rossa `#E60000`, spessore 1, forma `hvh` |
| Asse destro | "Pioggia cumulata" (mm), sovrapposto a destra |
| Titoli assi | "Pioggia oraria" / "Pioggia cumulata" |

Dettagli:

- La cumulata riparte da zero all'inizio della finestra visibile (24h/48h/Tutto), come
  nell'app ufficiale; è quindi "cumulata nel periodo", non "cumulata da sempre".
- Nel preset Tutto la cumulata parte dal primo campione visualizzato.
- Se non esiste alcun campione al minuto `00` (file anomalo), si usano tutti i campioni
  con un avviso in debug, invece di mostrare un grafico vuoto.
- I valori `P_3H` e `P_24H` restano solo nel riepilogo numerico: il grafico usa
  `P_1H` + cumulata, come richiesto.

### 8.3 Umidità

| Voce | Valore |
|------|--------|
| Disponibilità | `RH` con ≥ 2 valori finiti |
| Unità | % |
| Forma | spline |
| Colore | ciano (`#00C8D7` parità; `#007C91` per contrasto) |
| Y | range calcolato dai dati (es. 43–56 %), fallback 0–100; opzione "scala fissa 0–100" |

Tooltip: `Umidità relativa: 47 %` + data smart.

### 8.4 Vento + raffiche

| Voce | Valore |
|------|--------|
| Disponibilità | `VV` **oppure** `VVR` con ≥ 2 valori finiti |
| Serie principale | `VV` (vento medio) |
| Unità | km/h oppure kts |
| Forma | lineare |
| Colore | arancione `#FF8400`, spessore 2 |
| Raffiche | `VVR`, marker quadrati `square-dot`, 4 px, rosso `#E60000` |
| Y | 0 → max(VV, VVR) arrotondato; fallback `[0, 300]` |
| Direzioni | frecce in cima al grafico, da `DD` |
| Densità frecce | Tutto: ogni 4 h; 48h: ogni 2 h; 24h: ogni 1 h |
| Tooltip vento | `Vento: 4.7 km/h da NNE` |
| Tooltip raffica | `Raffica: 12.2 km/h da N` |

Frecce direzionali:

- solo per i campioni al minuto `00` con `DD` valido;
- la freccia indica la direzione **verso cui** soffia il vento (opposta a `DD`, la
  provenienza), come la rosa dei venti;
- sono frecce disegnate per intero come segmenti (asta + due alette di punta
  allineate al vettore esatto), tutte centrate sulla stessa linea orizzontale in una
  fascia riservata sopra i dati (asse Y esteso del 24%): niente annotazioni con offset
  in pixel (altezze diverse a seconda della direzione, come nell'app ufficiale),
  niente marker triangolari quantizzati a 90° (punta disallineata dal vettore) e
  niente taglio al bordo superiore; la lunghezza è adattiva alla larghezza del
  grafico (su mobile ~8 px totali, su desktop ~14 px) e la conversione pixel→dati
  usa le dimensioni del contenitore passate al builder del grafico vento;
- colore arancione per il vento; le raffiche restano solo nei tooltip;
- se `DD` è assente ma `VV` c'è, il grafico resta, senza frecce.

Switch unità:

- etichetta UI: **km/h** ↔ **kts** (nodi), non "kt/s";
- conversione: `kts = km/h × 0.54`, arrotondata a 1 decimale (parità con l'app);
- 0 km/h → 0 kts (l'app ufficiale ha un bug che trasforma 0 in null: non va replicato);
- lo switch aggiorna asse, tooltip, riepilogo e card, e viene salvato in
  `localStorage`; la preferenza vale anche per le stazioni successive.

### 8.5 Neve al suolo

| Voce | Valore |
|------|--------|
| Disponibilità | `HS` e/o `HS_V` con ≥ 2 valori finiti |
| Serie non validata | `HS`, spline, `#99CCFF`, spessore 1 |
| Serie validata | `HS_V`, linea `#1B68CD`, spessore 2, senza marker |
| Unità | cm |
| Y | da 0 al massimo, minimo tondo 20 |
| Etichette | "Non validata" / "Validata" |

Casi speciali:

- `HS` tutta nulla ma `HS_V` presente: si mostra **solo** la serie validata, con
  titolo "Neve al suolo (validata)" e nessuna linea piatta a zero.
- `HS` presente ma `HS_V` assente (o `DATA_ORA_HS_V` assente): si mostra solo la non
  validata.
- `HS` = 0 è un dato valido (suolo senza neve), non un'assenza.
- La neve è stagionale: in estate la serie può essere interamente nulla; il grafico
  sparisce e il badge `N` diventa grigio.

Tooltip: `Neve: 27 cm` / `Validata: 26 cm` + data smart.

### 8.6 Periodi e asse temporale

| Preset | Inizio | Fine | Passo tick | Formato etichette |
|--------|--------|------|------------|-------------------|
| Tutto | prima mezzanotte completa dal primo dato del file (primo giorno parziale escluso) | domani 00:00 | 12 h | `00`/`12`, a mezzanotte `0` + Oggi/Ieri/gg/mm |
| 48h | adesso − 48 h (minuti azzerati) | domani 00:00 | 6 h | ore `HH`, prima `HH` + gg/mm |
| 24h | adesso − 24 h (minuti azzerati) | domani 00:00 | 4 h | ore `HH`, prima `HH` + Ieri |

- Intervallo X: dal primo all'ultimo tick generato, non dagli istanti "adesso".
- A mezzanotte l'etichetta è `0` su due righe con Oggi / Ieri / `gg/mm`.
- Le linee verticali tratteggiate sono a mezzanotte dei giorni visibili.
- **"Tutto" parte da mezzanotte completa:** l'intervallo X inizia alla prima 00:00
  successiva al primo campione del file e i tick sono alle 00 e alle 12. I campioni
  del primo giorno parziale (tipicamente le 23:00 e le 23:30 del giorno iniziale)
  vengono esclusi dai grafici in "Tutto" (filtro `inWindow` in `periods.js`), così
  non compaiono né vuoti iniziali né l'ora 23 isolata in testa al grafico.
- Cambiare periodo non ricarica la stazione: aggiorna solo tick, range X e (per la
  pioggia) la cumulata. L'asse Y resta stabile per confrontare i periodi; fa eccezione
  l'asse destro della cumulata, che si ricalcola.
- Il periodo scelto è per-grafico; l'ultimo usato diventa il default per i grafici
  creati dopo (cambio stazione).

### 8.7 Tick Y "tondi"

Intervallo `span = max - min`:

| span | passo | decimali |
|------|-------|----------|
| < 0.3 | 0.05 | 2 |
| 0.3 – 1 | 0.1 | 2 |
| 1 – 3 | 0.5 | 2 |
| 3 – 10 | 1 | 0 |
| 10 – 20 | 2 | 0 |
| 20 – 40 | 5 | 0 |
| 40 – 100 | 10 | 0 |
| 100 – 200 | 20 | 0 |
| ≥ 200 | 50 | 0 |

Il range Y è `[primo tick utile, ultimo tick]`. L'unità va nel titolo/suffisso dell'asse,
non sostituendo l'ultima etichetta (l'app ufficiale la sostituisce con l'unità: qui si
evita per non perdere il valore del tick).

### 8.8 Colori e unità

| Grandezza | Colore | Unità |
|-----------|--------|-------|
| Temperatura | `#FFA500` | °C |
| Zero termico | `#1B68CD` | — |
| Pioggia | `#1B68CD` | mm/h |
| Cumulata | `#E60000` | mm |
| Umidità | `#00C8D7` (parità) / `#007C91` (accessibile) | % |
| Vento | `#FF8400` | km/h / kts |
| Raffiche | `#E60000` | km/h / kts |
| Neve non validata | `#99CCFF` | cm |
| Neve validata | `#1B68CD` | cm |
| Griglia chiara | `#E2E2E2` | — |
| Assi chiari | `#4A4A4A` | — |
| Griglia scura | `#474747` | — |
| Assi scuri | `#C5C5C5` | — |

### 8.9 Cosa non replicare dell'app ufficiale

- conversione vento che azzera i valori a 0 km/h;
- sostituzione dell'ultima etichetta Y con l'unità;
- larghezza grafico calcolata da `window.innerWidth` (rompe il layout a due pannelli);
- grafico neve "vuoto" quando esiste solo `HS_V`;
- min/max nascosti se non sono di oggi (meglio etichettare il giorno);
- "Tutto" limitato a 3 giorni (meglio tutto il file).

---

## 9. Matrice dei casi limite

| Condizione | Comportamento atteso |
|------------|----------------------|
| `DATA_ORA` assente o < 2 valori | errore "dati non validi", nessun grafico |
| `DATI` assente o `{}` | stato "nessuna misura", testata visibile |
| `ANAGRAFICA` assente | header con solo codice, warning in debug |
| serie con tutti `null` | grafico nascosto, badge grigio, motivo nel tooltip |
| serie con 1 solo valore | grafico nascosto (non è una serie) |
| serie con tutti i valori uguali | grafico piatto, range Y espanso di ±1 per leggibilità |
| file più corto del periodo richiesto | grafico con i soli dati disponibili, asse dal primo dato |
| buco centrale di più campioni | linea interrotta, nessuna interpolazione |
| ultimo campione `null` | ignorato per freschezza e riepilogo |
| `T` con valori estremi | asse calcolato dai dati, nessun clamp |
| `RH` fuori 0–100 per errore | asse esteso, valore mostrato, warning |
| `P_1H` senza campioni al minuto 0 | fallback a tutti i campioni + warning |
| `P_1H` tutta 0 | grafico piatto a 0 (valido), cumulata 0 |
| `VV` nullo ma `VVR` presente | grafico vento con sole raffiche, niente frecce |
| `DD` nullo ma `VV` presente | grafico senza frecce |
| `VVR`/`DDR` più corti di `DATA_ORA` | allineamento per indice fino al minimo |
| `HS` nulla, `HS_V` presente | grafico neve solo validata |
| `HS_V` presente senza `DATA_ORA_HS_V` | serie validata ignorata, warning |
| `HS` = 0 | punto valido, non assenza |
| `DATI_STAT` assente | ultimo valore derivato dalle serie; niente min/max |
| `*_LAST_DATA` assente | card senza data, tooltip "data non disponibile" |
| data non di oggi | etichetta "ieri"/`dd/MM`, non nascosta |
| timestamp duplicati (DST) | tiene l'ultimo, grafico ordinato |
| timestamp non crescente | ordinamento crescente |
| valori come stringhe numeriche | conversione, warning in debug |
| valori `NaN`/`Infinity` | trattati come `null` |
| lunghezze serie diverse | allineamento al minimo, warning |
| file 404 (HTML) | "centralina non trovata" |
| JSON troncato | "dati non leggibili" + dettaglio debug |
| upstream lento/timeout | messaggio + cache se disponibile |
| `data.json` malformato | banner con riga/colonna, elenco vuoto |
| voce `data.json` senza `codice` | scartata, conteggio nel banner |
| codice duplicato | prima vince, warning |
| cambio rapido di stazione | risposta vecchia scartata |
| tab in background | refresh sospeso, ripresa al ritorno |
| rete assente | errore di rete + "Riprova"; nessuna modalità offline |

---

## 10. Test

### 10.1 Fixture reali (scaricate una volta e ridotte se serve)

| Fixture | Perché |
|---------|--------|
| `PIE_261` | caso completo: T, RH, P, V, VVR, HS, HS_V |
| `PIE_262` | vento interamente nullo, chiavi vento assenti in `DATI_STAT` |
| fixture sintetiche | `DATI` vuoto, tutte le serie nulle, `HS` nulla con `HS_V`, `VVR` parziale, `DATI_STAT` assente, JSON troncato, lunghezze diverse, timestamp duplicati, valori stringa, 404 HTML |

Le fixture vanno salvate in `test/fixtures/` con nome `{codice}.json`; i test non
chiamano la rete.

### 10.2 Test unitari

- parsing data/ora wall clock, indipendenza dal fuso del runner;
- normalizzazione codici (`261` → `PIE_261`, `pie_261` → `PIE_261`, zeri iniziali);
- validazione `data.json`: duplicati, voci invalide, array vuoto, ordine preservato;
- disponibilità per ogni grafico sui casi 261/262 e sulle fixture sintetiche;
- conversione km/h ↔ kts, incluso 0 e `null`;
- cardinali a 16 settori (0°, 11.25°, 348.75°, 360°);
- generazione tick per Tutto/48h/24h e relative etichette;
- tick Y tondi per span piccoli e grandi;
- cumulata pioggia: ripartenza a inizio finestra, ore mancanti;
- freschezza: ultimo dato valido, soglia 2 ore, fuso Europe/Rome;
- serializzazione hash e precedenza sull'ultima stazione;
- preferenze utente: ordine salvato, fusione con `data.json`, centraline personali
  (aggiunta, duplicati, rimozione, storage corrotto).

### 10.3 Test di integrazione (senza browser)

- proxy: 200, 404, timeout, HTML, JSON malformato, header di cache, codice invalido;
- cache: seconda chiamata `HIT`, scadenza TTL, 304;
- protezione path traversal sul serving statico;
- dimensione massima e content-type.

### 10.4 Checklist manuale di accettazione

1. Con l'elenco di `data.json`, la colonna appare subito, anche con rete lenta.
2. `PIE_261` mostra tutti i grafici disponibili; nessun errore in console.
3. `PIE_262` mostra temperatura, umidità, pioggia, neve; **nessuna** card vento.
4. `PIE_262` mostra la neve non validata e quella validata, senza linee inventate.
5. Tutto/48h/24h cambiano tick e intervallo senza ricaricare la pagina.
6. Lo switch vento aggiorna asse, tooltip e card; dopo refresh resta impostato.
7. La cumulata pioggia riparte da zero passando a 24h.
8. L'ordine della colonna è quello salvato; `↑`/`↓`/`Enter` funzionano.
9. Refresh automatico e freschezza dell'ultimo dato sono corretti.
10. Un codice errato in `data.json` produce un messaggio chiaro, non un crash.
11. Con `data.json` malformato l'app mostra l'errore e resta navigabile.
12. Trascinando una voce l'ordine cambia e resta dopo il reload.
13. `Alt+↑`/`Alt+↓` e i pulsanti ↑/↓ riordinano e salvano.
14. Aggiunta di una centralina personale valida: compare in elenco con etichetta
    "personale", viene selezionata e resta dopo il reload; rimozione con ✕.
15. Aggiunta di un codice inesistente o già presente: messaggio d'errore, nessuna voce.
16. Layout a 360 px senza scroll orizzontale; drawer usabile, pulsanti di riordino visibili.
17. Solo tastiera: si raggiungono elenco, modulo di aggiunta, stazione, selettori e "espandi".
18. Stampa: elenco + stazione selezionata con i grafici, senza sidebar.
19. Tema scuro leggibile; contrasto verificato.
20. `?debug=1` mostra URL, tempi e conteggi delle serie.

### 10.5 Prestazioni

- elenco con 12 voci + personali: rendering < 30 ms.
- Cambio stazione in cache < 400 ms; da rete < 1,5 s su 4G.
- Memoria: < 80 MB con 5 grafici e le stazioni in cache.
- Nessun `requestAnimationFrame` perpetuo, nessun timer oltre al refresh.

---

## 11. Piano di implementazione

| Milestone | Contenuto | Criterio di accettazione |
|-----------|-----------|--------------------------|
| **M0** Scheletro | server Express, static, `/api/station`, `/data.json`, log | `npm start` apre la pagina e restituisce il JSON di 261 |
| **M1** `data.json` + elenco | array, validazione, ordine, hash, tastiera, drag&drop, centraline personali | elenco navigabile, deep link, ordine e personali persistenti |
| **M2** Caricamento + testata | fetch/cache/abort, normalizzazione, dati identificativi, badge, riepilogo | 261 e 262 mostrano header e card corrette |
| **M3** Grafici base | Plotly, temperatura, umidità, stato vuoto | 2 grafici corretti e responsive |
| **M4** Grafici complessi | pioggia + cumulata, vento + raffiche + frecce, neve + validata | parità visiva sui casi 261/262 |
| **M5** Interazioni | periodi, tick, switch unità, refresh, persistenza | checklist §10.4 punti 6–8 |
| **M6** Robustezza + a11y | errori, rete assente, tabelle, tema, stampa, mobile | checklist completa |
| **M7** Test + documentazione | fixture, unit/integration, README, `data.json` con 261/262 | test verdi, nessuna chiamata reale nei test |

Stima indicativa: 6–8 giornate di lavoro, con M4 la parte più delicata.

---

## 12. Rischi e mitigazioni

| Rischio | Impatto | Mitigazione |
|---------|---------|-------------|
| CORS / cambio policy ARPA | app non carica | proxy server-side; nessuna chiamata diretta dal browser |
| Cambio schema upstream | grafici vuoti | validazione difensiva, adapter, fixture, pannello debug |
| Dati stagionali (neve) | grafico assente in estate | disponibilità dai dati + messaggio, non errore |
| Fuso orario/ora legale | etichette sbagliate di 1 h | modello wall clock in UTC, test dedicati |
| File pesante / Plotly | lentezza | bundle `basic`, 166 punti, `Plotly.react`, purge |
| Polling eccessivo | sovraccarico/scortesia | cache 30 min, solo stazione attiva, tab nascosta |
| `data.json` scritto male | elenco vuoto | validazione, messaggi, esempio |
| Perdita del servizio | consultazione bloccata | cache di sessione e messaggio chiaro; nessun dato finto |
| Uso non ufficiale dei dati | ambiguità | attribuzione esplicita, disclaimer "non validato", nessun logo ARPA |

---

## Appendice A — Verifiche eseguite

- `misure_PIE_261.json`: 166 campioni, 15 chiavi in `DATI`, 37 campi in `DATI_STAT`,
  neve non validata + validata, vento completo, idrometro nullo.
- `misure_PIE_262.json`: 166 campioni, vento interamente nullo, `DATI_STAT` senza
  chiavi `VV_*`/`VVR_*`/`DDR_*`.
- Un codice inesistente risponde `404` con una pagina `text/html`, non con JSON.
- CORS: `Access-Control-Allow-Origin` presente solo con Origin
  `https://www.meteo3r.it`; assente per `http://localhost:8000`.
- Aggiornamento: `Last-Modified` circa 5 minuti dopo l'ultimo campione.

## Appendice B — Glossario

- **Wall clock**: ora di parete senza fuso, quella scritta nel file.
- **Serie valida**: almeno 2 valori numerici finiti.
- **Freschezza**: distanza tra ultimo campione valido e adesso (Europe/Rome).
- **Cumulata di periodo**: somma delle piogge orarie dall'inizio della finestra
  visibile, non dall'inizio assoluto.
- **kts**: nodi (1 nodo = 1,852 km/h).
- **Badge**: piccolo indicatore di disponibilità del sensore.
- **Fixture**: file JSON reale usato come caso di test.
