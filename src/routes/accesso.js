// ─────────────────────────────────────────────────────────────
// ROTTE DI ACCESSO
// Una "rotta" collega un indirizzo a una funzione:
//   GET  /login   → mostra la pagina di accesso
//   POST /login   → controlla nome utente e password
//   POST /login/codice    → il codice del telefono (se c'è la verifica in due passaggi)
//   POST /login/conferma  → «sei già collegato altrove: chiudo l'altra connessione?»
//   POST /logout  → chiude la sessione
//   GET/POST /password-dimenticata         → chiede il codice per email
//   GET/POST /password-dimenticata/codice  → codice + nuova password
// GET = "dammi una pagina", POST = "ti mando dei dati".
// ─────────────────────────────────────────────────────────────
const express = require("express");
const config = require("../config");
const { verificaPassword, HASH_FINTO } = require("../auth/password");
const crypto = require("node:crypto");
const { creaSessione, chiudiSessione, leggiCookie, impostaCookie, cancellaCookie,
  bloccaSessione, sbloccaSessione, sbloccoFallito, sessioniAperte, chiudiAltreSessioni } = require("../auth/sessioni");
const DP = require("../auth/due-passaggi");
const { registraEntrata, registraUscita } = require("../db/presenze");
const { paginaBloccata } = require("../views/blocco");
const { registra } = require("../db/registro");
const { paginaLogin, paginaRichiestaCodice, paginaCodice, paginaCodiceTelefono, paginaAltraConnessione } = require("../views/login");
const R = require("../servizi/recupero");

// ── I passaggi dell'accesso ─────────────────────────────────
// Dopo la password giusta possono servire altri passaggi (il codice del
// telefono, la conferma per chiudere l'altra connessione). Nel frattempo
// la persona NON è ancora dentro: teniamo in memoria un "biglietto
// d'attesa" che vale 5 minuti e serve solo per il passaggio successivo.
const attese = new Map();
const MINUTI_ATTESA = 5;
function nuovaAttesa(utenteId, passo, extra = {}) {
  const ora = Date.now();
  for (const [k, a] of attese) if (a.scade < ora) attese.delete(k);
  const token = crypto.randomBytes(24).toString("hex");
  attese.set(token, { utenteId, passo, scade: ora + MINUTI_ATTESA * 60_000, tentativi: 0, ...extra });
  return token;
}
function prendiAttesa(token, passo) {
  const a = attese.get(String(token ?? ""));
  if (!a || a.passo !== passo || a.scade < Date.now()) return null;
  return a;
}

function rotteAccesso(db) {
  const router = express.Router();

  // Ultimo passaggio: una sola connessione per persona, poi si entra.
  // Se è già collegata altrove, prima chiediamo se chiudere l'altra connessione.
  function entra(req, res, utente, { conferma = false } = {}) {
    const aperte = sessioniAperte(db, utente.id);
    if (aperte.length && !conferma) {
      const attesa = nuovaAttesa(utente.id, "conferma");
      return res.send(paginaAltraConnessione({ attesa, dal: aperte[0].creata, ultima: aperte[0].ultima_attivita }));
    }
    const chiuse = chiudiAltreSessioni(db, utente.id);
    db.prepare("UPDATE utenti SET tentativi_falliti = 0, bloccato_fino = NULL WHERE id = ?").run(utente.id);
    impostaCookie(res, creaSessione(db, utente.id));
    registraEntrata(db, utente.id);
    registra(db, utente.id, "Accesso", chiuse ? "Chiusa la connessione aperta su un altro computer" : "");
    res.redirect("/");
  }

  router.get("/login", (req, res) => {
    if (req.utente) return res.redirect("/");
    res.send(paginaLogin({ scaduta: req.query.scaduta === "1", altrove: req.query.altrove === "1",
      fatto: req.query.nuova === "1" ? "Password cambiata. Accedi con quella nuova." : "" }));
  });

  router.post("/login", (req, res) => {
    const nomeUtente = String(req.body?.nome_utente || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const ora = Date.now();

    // Rimostra il login con un messaggio (e il codice di stato HTTP giusto).
    const rifiuta = (errore, stato = 401) =>
      res.status(stato).send(paginaLogin({ errore, nomeUtente }));

    if (!nomeUtente || !password) return rifiuta("Inserisci nome utente e password.", 400);

    const utente = db.prepare("SELECT * FROM utenti WHERE nome_utente = ?").get(nomeUtente);

    // 1. Utente bloccato per troppi tentativi?
    if (utente?.bloccato_fino > ora) {
      const minuti = Math.ceil((utente.bloccato_fino - ora) / 60_000);
      return rifiuta(`Troppi tentativi sbagliati. Riprova tra ${minuti} minuti.`, 429);
    }

    // 2. Password giusta? (Se l'utente non esiste facciamo comunque il calcolo.)
    const passwordOk = verificaPassword(password, utente ? utente.password_hash : HASH_FINTO);
    if (!utente || !passwordOk) {
      if (utente) {
        const tentativi = utente.tentativi_falliti + 1;
        const blocca = tentativi >= config.tentativiMassimi;
        db.prepare("UPDATE utenti SET tentativi_falliti = ?, bloccato_fino = ? WHERE id = ?").run(
          blocca ? 0 : tentativi,
          blocca ? ora + config.minutiBlocco * 60_000 : null,
          utente.id
        );
        registra(db, utente.id, "Accesso fallito",
          blocca ? `Utente bloccato per ${config.minutiBlocco} minuti` : "Password errata");
      }
      // Stesso messaggio in entrambi i casi: non diciamo se il nome utente esiste.
      return rifiuta("Nome utente o password non corretti.");
    }

    // 3. Utente disattivato?
    if (!utente.attivo) {
      return rifiuta("Questo utente è stato disattivato. Rivolgiti all'amministratore.", 403);
    }

    // Password giusta. Verifica in due passaggi attiva? Serve il codice del telefono
    // (tranne sui PC «ricordati»). Poi il controllo della connessione unica.
    if (utente.totp_attivo && !DP.pcFidato(db, leggiCookie(req, DP.COOKIE_FIDATO), utente.id)) {
      return res.send(paginaCodiceTelefono({ attesa: nuovaAttesa(utente.id, "codice") }));
    }
    entra(req, res, utente);
  });

  // Il codice del telefono (o un codice di riserva)
  router.post("/login/codice", (req, res) => {
    const token = String(req.body?.attesa ?? "");
    const attesa = prendiAttesa(token, "codice");
    if (!attesa) return res.status(400).send(paginaLogin({ errore: "Troppo tempo è passato: rifai l'accesso." }));
    const utente = db.prepare("SELECT * FROM utenti WHERE id = ? AND attivo = 1").get(attesa.utenteId);
    if (!utente) return res.status(400).send(paginaLogin({ errore: "Rifai l'accesso." }));
    const esito = DP.verificaCodice(db, utente.id, req.body?.codice);
    if (!esito.ok) {
      attesa.tentativi += 1;
      registra(db, utente.id, "Accesso fallito", "Codice della verifica in due passaggi sbagliato");
      if (attesa.tentativi >= config.tentativiMassimi) {
        attese.delete(token);
        return res.status(401).send(paginaLogin({ errore: "Troppi codici sbagliati: rifai l'accesso dall'inizio." }));
      }
      return res.status(401).send(paginaCodiceTelefono({ attesa: token, errore: "Codice non giusto. Scrivi quello che vedi adesso nell'app del telefono." }));
    }
    attese.delete(token);
    if (req.body?.ricorda === "1") DP.ricordaPc(db, res, utente.id);
    entra(req, res, utente);
  });

  // «Sei già collegato da un altro computer»: chiudere l'altra connessione?
  router.post("/login/conferma", (req, res) => {
    const token = String(req.body?.attesa ?? "");
    const attesa = prendiAttesa(token, "conferma");
    attese.delete(token);
    if (!attesa) return res.status(400).send(paginaLogin({ errore: "Troppo tempo è passato: rifai l'accesso." }));
    const utente = db.prepare("SELECT * FROM utenti WHERE id = ? AND attivo = 1").get(attesa.utenteId);
    if (!utente) return res.status(400).send(paginaLogin({ errore: "Rifai l'accesso." }));
    entra(req, res, utente, { conferma: true });
  });

  // ── Password dimenticata ──
  router.get("/password-dimenticata", (req, res) => {
    if (req.utente) return res.redirect("/profilo/password");
    res.send(paginaRichiestaCodice({ spenta: !R.postaAttiva(db) }));
  });
  router.post("/password-dimenticata", async (req, res) => {
    const nomeUtente = String(req.body?.nome_utente ?? "").trim().toLowerCase().slice(0, 100);
    if (!nomeUtente) return res.status(400).send(paginaRichiestaCodice({ errore: "Scrivi il tuo nome utente." }));
    const esito = await R.richiediCodice(db, nomeUtente);
    if (esito.spenta) return res.send(paginaRichiestaCodice({ spenta: true }));
    // Sempre la stessa risposta, che il nome utente esista o no
    res.send(paginaCodice({ nomeUtente, inviato: true, minuti: R.MINUTI_VALIDITA }));
  });
  router.get("/password-dimenticata/codice", (req, res) => {
    if (req.utente) return res.redirect("/profilo/password");
    res.send(paginaCodice());
  });
  router.post("/password-dimenticata/codice", (req, res) => {
    const campi = { nomeUtente: String(req.body?.nome_utente ?? "").trim().toLowerCase().slice(0, 100),
      codice: req.body?.codice, nuova: req.body?.nuova, conferma: req.body?.conferma };
    const errore = R.usaCodice(db, campi);
    if (errore) return res.status(400).send(paginaCodice({ nomeUtente: campi.nomeUtente, errore }));
    res.redirect("/login?nuova=1");
  });

  router.post("/logout", (req, res) => {
    if (req.utente) {
      registraUscita(db, req.utente.id);
      registra(db, req.utente.id, "Uscita");
    }
    chiudiSessione(db, leggiCookie(req));
    cancellaCookie(res);
    res.redirect("/login");
  });

  // ── Blocco dello schermo ──
  // "Blocca ora" (o il timer di inattività nel browser): la sessione resta,
  // ma finché non si reinserisce la password il server non risponde a nulla.
  router.post("/blocca", (req, res) => {
    if (!req.utente) return res.status(401).json({ uscito: true });
    bloccaSessione(db, leggiCookie(req));
    if (req.get("X-Parziale") === "1" || req.get("X-Automatico") === "1") return res.json({ bloccata: true });
    res.status(423).send(paginaBloccata(req.utente, "/"));
  });

  router.post("/sblocca", (req, res) => {
    if (!req.utente) return res.redirect("/login?scaduta=1");
    const json = req.get("X-Parziale") === "1";
    const torna = String(req.body?.torna || "/");
    const destinazione = torna.startsWith("/") && !torna.startsWith("//") ? torna : "/"; // solo pagine nostre
    const utente = db.prepare("SELECT password_hash FROM utenti WHERE id = ?").get(req.utente.id);

    if (verificaPassword(String(req.body?.password || ""), utente.password_hash)) {
      sbloccaSessione(db, leggiCookie(req));
      return json ? res.json({ ok: true }) : res.redirect(destinazione);
    }
    // Dopo 5 tentativi sbagliati la sessione si chiude: si deve rifare il login
    const tentativi = sbloccoFallito(db, leggiCookie(req));
    registra(db, req.utente.id, "Sblocco fallito", `Tentativo ${tentativi}`);
    if (tentativi >= config.tentativiMassimi) {
      chiudiSessione(db, leggiCookie(req));
      cancellaCookie(res);
      return json ? res.status(401).json({ uscito: true }) : res.redirect("/login");
    }
    const errore = "Password non corretta.";
    return json ? res.status(400).json({ errore }) : res.status(400).send(paginaBloccata(req.utente, destinazione, errore));
  });

  return router;
}

module.exports = { rotteAccesso };
