# Audit di sicurezza — Centraline Vialattea

Audit del 16 dicembre 2026, condotto secondo **OWASP Application Security
Verification Standard (ASVS) 4.0** e i riferimenti OWASP Top 10 (2021) / OWASP Cheat
Sheet Series applicabili. Superficie: proxy Express (`server/`), funzione serverless
(`api/`), frontend statico (`public/`), dati esterni ARPA.

Verifica finale: `npm test` **36/36 verdi** (3 test di sicurezza aggiunti), header
controllati a runtime con `curl`.

---

## Contesto e superficie d'attacco

Non ci sono database, autenticazione né input utente inviato al server. Esiste un
modulo di aggiunta centraline, ma i dati restano nel `localStorage` del browser. Le
superfici utili di un attaccante sono:

1. il **codice stazione** nell'URL (`/api/station/:code`) e nell'hash (`#CODICE`);
2. il **JSON di ARPA** (dati di terze parti non fidati, resi nell'interfaccia);
3. il file **`public/data.json`** (editabile dall'utente, servito al client);
4. i dati **personali nel `localStorage`** (codice e nome delle centraline aggiunte
   dal browser): input utente persistito solo lato client, mai inviato al server;
5. il **proxy** come risorsa esposta (SSRF/abuso verso ARPA);
6. il **frontend** (XSS, dipendenze).

---

## Esiti per area

### A01 Broken Access Control — ✅
- Nessuna risorsa protetta: tutti gli endpoint sono pubblici per progetto.
- `express.static` con `dotfiles: 'deny'`: file nascosti non serviti.
- Path traversal: il parametro `:code` non entra mai in percorsi filesystem;
  `data.json` è letto da un percorso fisso calcolato alla startup.
- Verificato con test (`%2E%2E%2Fetc` → 400).

### A02 Cryptographic Failures — ✅
- Nessun segreto, credenziale o dato personale in gioco; solo dati meteo pubblici.
- Gli unici dati personali potenziali sono gli IP nei log, che non vengono né
  salvati né loggati. TLS garantita dal fronte (Vercel/locale).

### A03 Injection — ✅
- **XSS**: zero usi di `innerHTML`/`outerHTML`/`insertAdjacentHTML`/
  `document.write`/`eval`/`new Function` nel codice (verificato con grep; Plotly
  è escluso dall'analisi essendo la libreria grafica, servita localmente e non
  modificata). Ogni testo — inclusi i dati ARPA non fidati (denominazioni stazioni,
  note, valori) — passa da `h()` in `ui/a11y.js`, che usa **solo** `textContent`
  e `createTextNode`, mai parsing HTML.
- **SQL/NoSQL/OS**: nessun database, nessuna shell, nessun `exec`.
- L'unico input esterno che arriva al DOM come markup sono le etichette tick di
  Plotly (`0<br>Oggi`), generate internamente da `periods.js` con stringhe
  costanti — non conteniamo mai input dell'utente o di ARPA.

### A04 Insecure Design — ✅
- Design difensivo documentato (`IMPLEMENTAZIONE.md` §6.3/§6.8): validazione
  rigida, warning accumulati invece di crash, tassonomia errori.
- Il proxy non accetta URL arbitrari: costruisce solo
  `upstreamBase + misure_{code}.json` con `code` validato da regex
  `^[A-Za-z]{2,4}_[A-Za-z0-9]{1,10}$` — niente open proxy.
- Centraline personali (`userStations.js`): codice normalizzato con la stessa regex,
  esistenza verificata su ARPA prima del salvataggio, nome renderizzato solo come
  testo, limite di 200 voci. Il `localStorage` è modificabile dall'utente per
  definizione: un valore manomesso produce al massimo una voce non valida (scartata
  o con errore di caricamento), mai esecuzione di codice.

### A05 Security Misconfiguration — ✅ (dopo fix)
- Applicate in questo audit (prima assenti o parziali):
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`;
  - `X-Frame-Options: DENY` + `frame-ancestors 'none'` in CSP (clickjacking);
  - `Cross-Origin-Opener-Policy: same-origin`;
  - `Permissions-Policy` con tutti i sensi negati;
  - CSP estesa con `object-src 'none'; base-uri 'self'; form-action 'self'`.
- Header replicati in **`vercel.json` → `headers`**: sul deploy statico
  l'Express middleware non gira per i file serviti dalla CDN.
- `x-powered-by` rimosso.
- Fix cache: le **risposte d'errore ora sono `Cache-Control: private, no-store`**
  (prima potevano essere cachate dall'edge di Vercel per 30 minuti: un 404/502
  transitorio sarebbe rimasto appiccicato).
- Nessun segreto nel codice; `.vercel/` ignorato.

### A06 Vulnerable Components — ✅
- `npm audit`: **0 vulnerabilità**. Unica dipendenza runtime: Express 4.22.3.
- Plotly basic servito **localmente** (niente CDN: la catena di fornitura non
  dipende da terzi a runtime).
- Nessuna CI/CD che esegua pull da fork non verificati.

### A07 Identification/Authentication Failures — ✅ (non applicabile)
- Nessuna autenticazione né sessione: la cache client contiene solo dati meteo
  pubblici in `sessionStorage`; le preferenze in `localStorage` non sono sensibili.

### A08 Software and Data Integrity — ✅
- Nessuna dipendenza caricata a runtime (no CDN, no import dinamici da remoto).
- Il JSON di ARPA è trattato come non fidato: validazione completa in
  `normalizeStation` (valori non numerici → null, timestamp validati, allineamenti
  controllati); risposte non-JSON (es. 404 HTML) rifiutate, non parsate.
- I valori numerici non entrano mai in stringhe eseguite: solo `textContent` e
  numeri per Plotly.

### A09 Logging and Monitoring — ✅ (adeguato al contesto)
- Nessun log di dati sensibili; `?debug=1` mostra solo URL, tempi e conteggi.
- Esito: accettabile per un'app dati-pubblici; non c'è PII da tutelare nei log.

### A10 SSRF — ✅
- L'unico host contattabile dal server è cablato in `server/config.js`; il codice
  stazione non può influenzare l'URL oltre al segmento validato dalla regex.
- `UPSTREAM_BASE_URL` è una variabile d'ambiente controllata dall'operatore,
  non dall'utente.

### Misure DoS/abuso (best effort, senza autenticazione) — ✅
- Timeout upstream 15 s (abort), limite risposta 5 MB, **una sola richiesta in
  volo per codice** (dedup), cache 30 min server+edge+client: un client non può
  moltiplicare le chiamate verso ARPA (rate amplificazione ~0).
- `maxDuration: 30` in funzione > timeout upstream.

### Vercel-specifiche — ✅ (dopo fix)
- Header di sicurezza ora garantiti sia dalla funzione Express sia da
  `vercel.json` per i contenuti statici (prima gli statici non avevano header).
- `regions: fra1` e nessun segreto richiesto.

---

## Punti notati e accettati (rischio residuo)

1. **`style-src 'unsafe-inline'` in CSP**: necessario per gli stili inline del
   layout e delle legende Plotly. Rischio basso (non abilita script); rimuoverlo
   richiederebbe il restructuring di tutti gli stili inline non criticali.
   Alternativa futura: nonce/hash per i pochi stili coinvolti.
2. **API pubblica senza rate limit**: il proxy è per design aperto; la cache edge
   e la dedup limitano l'amplificazione verso ARPA. Se un domani si vedessero
   picchi anomali, un rate limit per IP è la prima contromisura da aggiungere
   (Vercel WAF o middleware tipo `express-rate-limit`).
3. **Dati ARPA non validati a monte**: accettato per design; l'app li mostra come
   "automatici, non validati" e la pipeline difensiva evita crash e XSS.
4. **`X-Frame-Options` + `frame-ancestors`**: ridondanti volutamente per
   compatibilità browser legacy (consigliato da OWASP).

## Conclusioni

Nessuna vulnerabilità critica o alta. Le due problematiche reali trovate
(header mancanti sugli statici in deploy; errori cachabili dall'edge) sono state
corrette in questo audit e coperte da test automatici.
