# Centraline Vialattea

Visualizzatore delle centraline Meteo 3R della Vialattea: elenco delle stazioni a
sinistra, dati e grafici a destra, senza mappa.

La specifica completa è in [`IMPLEMENTAZIONE.md`](./IMPLEMENTAZIONE.md).

## Avvio in locale

```bash
npm install   # una sola volta
npm start     # poi apri http://127.0.0.1:8080/
```

- Porta configurabile: `PORT=9000 npm start` (di default ascolta solo su `127.0.0.1`).
- Il server scarica i JSON da ARPA lato server (proxy CORS, §3.2 del documento di
  implementazione), con cache di 30 minuti per centralina.
- Nessuna chiave API, nessun build step. Per fermare il server: `Ctrl+C`.
- Aggiornamento automatico della stazione selezionata ogni 30 minuti (cache inclusa);
  non ci sono pulsanti di ricarica manuale: cambiare stazione o ricaricare la pagina
  serve dalla cache finché è valida.

## Deploy su Vercel

Il progetto è predisposto per Vercel: la parte statica è servita dalla CDN e il proxy
Express gira come una funzione serverless (`api/index.js`).

1. Su Vercel, crea un progetto collegando questo repository GitHub.
2. Non serve impostare build command, output directory o variabili d'ambiente:
   le rileva da `vercel.json` (rewrite `/api/(.*)` → funzione, output statico
   `public/`, region `fra1`).
3. Ad ogni push su `main` Vercel crea un nuovo deploy. In particolare, modificare
   `public/data.json` e pushare aggiorna l'elenco delle centraline in produzione.

In produzione la cache di 30 minuti è garantita anche dal `Cache-Control` edge
(`s-maxage=1800`) sulla risposta API, perché la cache in memoria delle funzioni
serverless è effimera.

## Le centraline monitorate: `public/data.json`

`public/data.json` contiene **solo** l'elenco delle centraline da monitorare.
Attualmente le voci sono 12, in quest'ordine:

1. `PIE_262` — Sestriere
2. `PIE_S3237` — Sestriere Banchetta
3. `PIE_S2893` — Sestriere Alpette
4. `PIE_108` — Monte Fraiteve
5. `PIE_S2619` — Sansicario
6. `PIE_008` — Lago Pilone - Sauze d'Oulx
7. `PIE_261` — Clot Della Soma - Pragelato
8. `PIE_095` — Pragelato Trampolino
9. `PIE_158` — Sauze di Cesana
10. `PIE_242` — Cesana Thuras
11. `PIE_151` — Gad
12. `PIE_019` — Le Selle - Salbertrand

Formato di una voce: `{ "code": "PIE_261", "name": "Clot Della Soma" }`.

- `code` (obbligatorio): il codice della stazione, es. `PIE_261`. Si può scrivere
  anche solo `261` (viene aggiunto `PIE_`).
- `name` (opzionale): etichetta mostrata in colonna; se manca, si usa il nome
  presente nel file ARPA.
- L'ordine delle voci nell'array è l'ordine mostrato in colonna.

Per aggiungere una centralina: aggiungi un oggetto all'array in `public/data.json`,
salva (ed esegui il push se sei in produzione), poi ricarica la pagina. Non serve
sapere quali sensori ha: i grafici disponibili sono calcolati dai dati al momento del
click. Le serie assenti o tutte nulle non producono grafici vuoti: il grafico viene
nascosto e il corrispondente badge in testata (T, RH, P, V, N) risulta spento, con il
tooltip che indica il parametro e il motivo (es. "Vento e raffiche: nessun dato…").

## Grafici

Per ogni stazione sono mostrati, in quest'ordine, i grafici disponibili tra:

1. **Temperatura** (°C, con linea a 0 °C)
2. **Neve al suolo** (cm: serie non validata + validata giornaliera)
3. **Pioggia** (mm/h oraria + cumulata nel periodo, su asse destro)
4. **Umidità relativa** (%)
5. **Vento + raffiche** (km/h ↔ kts con switch persistente; frecce direzionali)

Ogni grafico ha i selettori **Tutto / 48h / 24h**, indipendenti l'uno dall'altro:

- **Tutto** parte dalla prima mezzanotte completa (i campioni delle 23:00/23:30 del
  primo giorno nel file vengono esclusi), con tick alle 00 e alle 12 (il file copre
  circa 3,5 giorni);
- **48h / 24h** rispetto all'ora attuale italiana.

L'ultimo periodo usato diventa il default per gli altri grafici e viene ricordato.
Ogni grafico ha il pulsante per espanderlo a tutto schermo e la tabella dati
sottostante. Sopra i grafici, il riepilogo mostra gli ultimi valori e i min/max
disponibili (con data e ora); il vento segue l'unità scelta (km/h o kts).

## Interfaccia

- La stazione selezionata è indicata nell'URL (`#CODICE`): un link condiviso apre
  direttamente quella stazione.
- Elenco navigabile da tastiera (↑/↓, Home/End, Invio); su mobile diventa un drawer.
- Pulsante **Tema** per chiaro/scuro/automatico; pulsante **Informazioni** con
  fonte dati e avvertenza sui dati non validati.
- Intestazione stazione con comune, quota, bacino, tipo, note ARPA e indicazione
  di freschezza dell'ultimo dato.

## Test

```bash
npm test
```

26 test: modello dati, periodi/tick, unità, validazione di `data.json`, disponibilità
sui file reali `PIE_261`/`PIE_262` e su fixture sintetiche, proxy Express con upstream
di prova (200/404/502/504, cache HIT, refresh, codice invalido, TTL 30 minuti).
Nessuna chiamata di rete reale nei test.

## Struttura

```
api/index.js            entrypoint Vercel (esporta l'app Express come funzione)
vercel.json             rewrite /api, output statico public/, region fra1
server/                 Express: static + proxy /api/station/:code (cache 30 min)
public/
  data.json             solo l'elenco delle centraline scelte
  index.html
  assets/styles.css
  assets/vendor/        Plotly basic locale (niente CDN)
  js/
    app.js              stato, hash routing, refresh automatico
    api.js stations.js model.js availability.js periods.js units.js config.js
    charts.js           base Plotly comune
    charts/             un modulo per grafico
    ui/                 list, detail (testata+riepilogo), states, a11y/tabelle
test/                   fixture reali + sintetiche, unit e integration test
```

Fonte dei dati: ARPA Piemonte – Meteo 3R. Dati automatici, non validati.
