# Visualizzatore centraline Meteo 3R

Consultazione delle centraline ARPA Piemonte (Meteo 3R) **da elenco**: colonna a
sinistra con le denominazioni, dati e grafici a destra. Nessuna mappa.

La specifica completa è in [`IMPLEMENTAZIONE.md`](./IMPLEMENTAZIONE.md).

## Avvio

```bash
npm install   # una sola volta
npm start     # poi apri http://127.0.0.1:8080/
```

- Porta configurabile: `PORT=9000 npm start`
- Il server ascolta solo su `127.0.0.1` e scarica i JSON da ARPA lato server
  (proxy CORS, §3.2 del documento di implementazione), con cache di 30 minuti per centralina.
- Nessuna chiave API, nessun build step.

## Le centraline monitorate: `data.json`

`data.json` contiene **solo** l'elenco delle centraline da monitorare:

```json
[
  { "codice": "PIE_261", "nome": "Clot Della Soma" },
  { "codice": "PIE_262", "nome": "Sestriere" }
]
```

- `codice` (obbligatorio): il codice della stazione, es. `PIE_261`. Si può scrivere
  anche solo `261` (viene aggiunto `PIE_`).
- `nome` (opzionale): etichetta mostrata in colonna; se manca, si usa il nome
  presente nel file ARPA.

Per aggiungere una centralina: aggiungi un oggetto all'array, salva, ricarica la
pagina. Non serve sapere quali sensori ha: i grafici
disponibili sono calcolati dai dati al momento del click (serie assenti o tutte
nulle → grafico nascosto e badge grigio in testata).

## Grafici

Per ogni stazione sono mostrati i grafici disponibili tra:

- **Temperatura** (°C, linea a 0 °C)
- **Pioggia** (mm/h oraria + cumulata nel periodo, asse destro)
- **Umidità relativa** (%)
- **Vento + raffiche** (km/h ↔ kts con switch persistente; frecce direzionali)
- **Neve al suolo** (non validata + validata giornaliera)

Ogni grafico ha i selettori **Tutto / 48h / 24h**, indipendenti. "Tutto" = tutti i
dati presenti nel file (~3,5 giorni). L'ultimo periodo usato diventa il default per
gli altri grafici. Ogni grafico ha il pulsante "espandi" e la tabella dati.

## Test

```bash
npm test
```

26 test: modello dati, periodi/tick, unità, validazione di `data.json`, disponibilità
sui file reali `PIE_261`/`PIE_262` e su fixture sintetiche, proxy Express con upstream
di prova (200/404/502/504, cache HIT, refresh, codice invalido). Nessuna chiamata di
rete reale nei test.

## Struttura

```
api/index.js            entrypoint Vercel (esporta l'app Express come funzione)
vercel.json             rewrite /api, output statico public/, region fra1
server/                 Express: static + proxy /api/stazione/:code + cache 30 min
public/
  data.json             solo l'elenco delle centraline scelte
  index.html
  assets/styles.css
  assets/vendor/        Plotly basic locale (niente CDN)
  js/
    app.js              stato, hash routing, refresh
    api.js stations.js model.js availability.js periods.js units.js config.js
    charts.js           base Plotly comune
    charts/             un modulo per grafico
    ui/                 lista, dettaglio (testata+riepilogo), stati, a11y/tabelle
test/                   fixture reali + sintetiche, unit e integration test
```

Fonte dei dati: ARPA Piemonte – Meteo 3R. Dati automatici, non validati.
