# Changelog — Centraline Vialattea

Interventi principali, dal più recente. Lo stato di sviluppo interno è in
`PROGRESS.md` (non versionato); la specifica completa in `IMPLEMENTAZIONE.md`.

## 16 dicembre 2026

### Personalizzazione dell'elenco (branch `dev`)

- Centraline **trascinabili e riordinabili** (drag & drop), con alternativa da
  tastiera (`Alt+↑`/`Alt+↓`) e pulsanti ↑/↓ sempre visibili su mobile.
- **Aggiunta di centraline personali** dal modulo **in fondo alla colonna**, con
  codice (es. `PIE_200` o `200`) e nome opzionale. La stazione viene verificata
  contro ARPA prima del salvataggio; codice inesistente o già presente vengono
  rifiutati con messaggio.
- **Rimozione** delle sole centraline personali (✕); le voci di `data.json` non sono
  cancellabili dal browser.
- Etichetta “personale”, toast di conferma, messaggi d'errore inline.
- **Persistenza nel `localStorage`**: `meteo3r.stationOrder` (ordine) e
  `meteo3r.customStations` (centraline personali). Le preferenze sono per
  browser/dispositivo e non modificano `data.json`; cancellando le due chiavi si
  torna all'elenco condiviso.
- L'evidenziazione di focus resta solo da tastiera: dopo drag o pulsanti il mouse non
  lascia più una voce “attiva”.
- Modulo di aggiunta spostato in fondo all'elenco, con titolo dedicato.
- Pannello Informazioni: nota in linguaggio utente che centraline personali e ordine
  restano solo nel browser. Footer:
  icona GitHub con link al repository.

### Sicurezza

- Audit OWASP ASVS/Top 10: report in `SECURITY.md`.
- Header completati (HSTS, X-Frame-Options, COOP, Permissions-Policy, CSP estesa) sia
  nel middleware Express sia in `vercel.json` per gli statici della CDN.
- Risposte d'errore non più cachabili (`private, no-store`).

### Correzioni e rifiniture

- Grafici “Tutto”: partenza dalla prima mezzanotte completa (esclusi i campioni delle
  23:00/23:30 del primo giorno).
- Frecce del vento ridisegnate come segmenti allineati (asta + punta), tutte sulla
  stessa linea e con lunghezza adattiva (più corte su mobile).
- Cache per centralina portata a **30 minuti** (server, client ed edge).
- Rimossi i pulsanti “Ricarica elenco” e “Aggiorna”; aggiornamento solo automatico.
- Testo del dialog Informazioni aggiornato (“Centraline Vialattea”).
- Rimossi il link “JSON sorgente” e il banner della nota neve stagionale.
- Nel riepilogo giornaliero la neve segue subito la temperatura.
- Titolo dell'app: **Centraline Vialattea**.

### Deploy e manutenzione

- Predisposizione **Vercel** (`vercel.json`, `api/index.js`), `data.json` spostato in
  `public/`, cache edge 30 minuti.
- Codice e identificatori in inglese (route `/api/station`, campi `code`/`name`),
  commenti in inglese; testi UI in italiano.
- README allineato all'applicazione e all'elenco corrente.

## 15 dicembre 2026

- Prima implementazione completa da `IMPLEMENTAZIONE.md`: elenco a sinistra, proxy
  Express verso ARPA con cache, grafici temperatura/neve/pioggia/umidità/vento,
  periodi Tutto/48h/24h, switch km/h↔kts, tabelle dati, tema, stampa, accessibilità.
- `data.json` come elenco condiviso delle centraline; test con fixture reali
  `PIE_261`/`PIE_262` e sintetiche.
