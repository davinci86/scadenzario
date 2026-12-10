// ─────────────────────────────────────────────────────────────
// POSTA IN USCITA (Impostazioni → Posta in uscita, solo Admin)
// I dati del server di posta (SMTP) si scelgono dall'app.
//
// Tre modalità:
//   spenta  → le email restano in coda, non parte niente
//   prova   → TUTTE le email vanno solo all'indirizzo di prova,
//             mai alle persone dello studio (utile per i test)
//   attiva  → invio normale
//
// La password della casella è salvata CIFRATA nel database. La chiave
// sta in un file a parte (chiave-posta.key, accanto al database e fuori
// da Git): chi ha solo il database o un backup non può leggerla.
// La password non viene mai mostrata di nuovo: si può solo sostituire.
//
// Se la pagina non è mai stata salvata, valgono le vecchie variabili
// d'ambiente SMTP_HOST, SMTP_PORT… (vedi src/config.js).
// ─────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const config = require("../config");
const { registra } = require("../db/registro");

const MODALITA = {
  spenta: "Spenta: le email restano in coda",
  prova: "Prova: tutte le email vanno solo all'indirizzo di prova",
  attiva: "Attiva: invio normale alle persone dello studio",
};
const SICUREZZA = { starttls: "STARTTLS (di solito porta 587)", ssl: "SSL/TLS (di solito porta 465)", nessuna: "Nessuna (sconsigliato)" };
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

// ── La chiave per cifrare la password ──
const fileChiave = () => process.env.CHIAVE_POSTA || path.join(path.dirname(config.percorsoDb), "chiave-posta.key");
function chiave() {
  const file = fileChiave();
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, crypto.randomBytes(32).toString("base64"), { mode: 0o600 });
  }
  return Buffer.from(fs.readFileSync(file, "utf8").trim(), "base64");
}
function cifra(testo) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", chiave(), iv);
  const dati = Buffer.concat([c.update(String(testo), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), dati.toString("base64")].join(":");
}
// Restituisce la password, oppure null se non si riesce a leggerla (chiave diversa o mancante)
function decifra(cifrato) {
  if (!cifrato) return "";
  try {
    const [, iv, tag, dati] = cifrato.split(":");
    const d = crypto.createDecipheriv("aes-256-gcm", chiave(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(dati, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ── Leggere e salvare ──
const riga = (db) => db.prepare("SELECT * FROM impostazioni_posta WHERE id = 1").get();

// Per la pagina: tutto tranne la password (solo se è impostata o no)
function leggiPosta(db) {
  const r = riga(db);
  if (!r) {
    return {
      salvata: false, host: config.email.host, porta: config.email.porta, sicurezza: config.email.porta === 465 ? "ssl" : "starttls",
      utente: config.email.utente, haPassword: !!config.email.password, mittente: config.email.mittente,
      modalita: config.email.host ? "attiva" : "spenta", indirizzoProva: "", ultimoOk: null, ultimoErrore: "",
    };
  }
  return {
    salvata: true, host: r.host, porta: r.porta, sicurezza: r.sicurezza, utente: r.utente, haPassword: !!r.password_cifrata,
    passwordIllegibile: !!r.password_cifrata && decifra(r.password_cifrata) === null,
    mittente: r.mittente, modalita: r.modalita, indirizzoProva: r.indirizzo_prova, ultimoOk: r.ultimo_ok, ultimoErrore: r.ultimo_errore ?? "",
  };
}

// Per spedire: con la password in chiaro (resta in memoria, mai mostrata)
function configEffettiva(db) {
  const r = riga(db);
  if (!r) {
    return { daPagina: false, host: config.email.host, porta: config.email.porta, sicurezza: config.email.porta === 465 ? "ssl" : "starttls",
      utente: config.email.utente, password: config.email.password, mittente: config.email.mittente,
      modalita: config.email.host ? "attiva" : "spenta", indirizzoProva: "" };
  }
  return { daPagina: true, host: r.host, porta: r.porta, sicurezza: r.sicurezza, utente: r.utente, password: decifra(r.password_cifrata) ?? "",
    mittente: r.mittente, modalita: r.modalita, indirizzoProva: r.indirizzo_prova };
}

// Controlla e salva il modulo. Restituisce un testo d'errore, o niente.
function salvaPosta(db, corpo, autore) {
  const testo = (k, max = 200) => String(corpo?.[k] ?? "").trim().slice(0, max);
  const dati = {
    host: testo("host"), porta: Number(testo("porta", 6)), sicurezza: testo("sicurezza", 20), utente: testo("utente"),
    mittente: testo("mittente", 300), modalita: testo("modalita", 20), indirizzoProva: testo("indirizzo_prova"),
  };
  if (!MODALITA[dati.modalita]) return "Scegli la modalità.";
  if (!SICUREZZA[dati.sicurezza]) return "Scegli il tipo di sicurezza.";
  if (!Number.isInteger(dati.porta) || dati.porta < 1 || dati.porta > 65535) return "La porta deve essere un numero, di solito 587 o 465.";
  if (dati.modalita !== "spenta" && !dati.host) return "Per spedire serve l'indirizzo del server di posta.";
  if (dati.host && !/^[a-z0-9.-]+$/i.test(dati.host)) return "L'indirizzo del server non sembra valido (es. smtp.esempio.it).";
  const indirizzoMittente = (dati.mittente.match(/<([^>]+)>/)?.[1] ?? dati.mittente).trim();
  if (!EMAIL.test(indirizzoMittente)) return "Il mittente deve contenere un indirizzo email, es. Scadenzario <scadenzario@studio.it>.";
  if (dati.modalita === "prova" && !EMAIL.test(dati.indirizzoProva)) return "In modalità prova serve l'indirizzo a cui mandare tutte le email.";
  if (dati.indirizzoProva && !EMAIL.test(dati.indirizzoProva)) return "L'indirizzo di prova non sembra valido.";

  const prima = riga(db);
  // La password: se il campo è vuoto resta quella di prima; "togli" la cancella
  const nuova = String(corpo?.password ?? "");
  let cifrata = prima?.password_cifrata ?? (config.email.password ? cifra(config.email.password) : null);
  let notaPassword = "";
  if (corpo?.togli_password === "1") { cifrata = null; notaPassword = ", password tolta"; }
  else if (nuova) { cifrata = cifra(nuova); notaPassword = ", password cambiata"; }

  db.prepare(`INSERT INTO impostazioni_posta (id, host, porta, sicurezza, utente, password_cifrata, mittente, modalita, indirizzo_prova)
              VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT (id) DO UPDATE SET host = excluded.host, porta = excluded.porta, sicurezza = excluded.sicurezza,
                utente = excluded.utente, password_cifrata = excluded.password_cifrata, mittente = excluded.mittente,
                modalita = excluded.modalita, indirizzo_prova = excluded.indirizzo_prova`)
    .run(dati.host, dati.porta, dati.sicurezza, dati.utente, cifrata, dati.mittente, dati.modalita, dati.indirizzoProva);
  registra(db, autore, "Posta in uscita",
    `Modalità: ${dati.modalita}${dati.host ? `, server ${dati.host}:${dati.porta}` : ""}${dati.modalita === "prova" ? `, prova verso ${dati.indirizzoProva}` : ""}${notaPassword}`);
  return "";
}

// ── Spedire ──
// Nei test si può sostituire il trasporto vero con uno finto.
let trasportoFinto = null;
const usaTrasportoFinto = (t) => { trasportoFinto = t; };

function creaTrasporto(cfg) {
  if (trasportoFinto) return trasportoFinto;
  const nodemailer = require("nodemailer");
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.porta,
    secure: cfg.sicurezza === "ssl",
    requireTLS: cfg.sicurezza === "starttls",
    ignoreTLS: cfg.sicurezza === "nessuna",
    auth: cfg.utente ? { user: cfg.utente, pass: cfg.password } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  });
}

function annotaEsito(db, ok, errore = "") {
  if (!riga(db)) return;
  if (ok) db.prepare("UPDATE impostazioni_posta SET ultimo_ok = ?, ultimo_errore = NULL WHERE id = 1").run(Date.now());
  else db.prepare("UPDATE impostazioni_posta SET ultimo_errore = ? WHERE id = 1").run(`${new Date().toLocaleString("it-IT")} · ${errore}`.slice(0, 300));
}

// Spiega in italiano gli errori più comuni
function spiegaErrore(e) {
  const m = String(e?.message ?? e);
  if (e?.code === "EAUTH" || /auth|credentials|535|534/i.test(m)) return "Nome utente o password della casella non accettati dal server.";
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS"].includes(e?.code) || /ENOTFOUND|ECONNREFUSED|timeout/i.test(m)) {
    return "Il server di posta non è raggiungibile: controlla indirizzo, porta e che la rete permetta l'uscita.";
  }
  return m.slice(0, 200);
}

// Il pulsante «Invia un'email di prova»: parte subito, a quell'indirizzo, qualunque sia la modalità
async function inviaEmailDiProva(db, indirizzo, autore, trasporto = null) {
  if (!EMAIL.test(String(indirizzo ?? "").trim())) return { ok: false, errore: "Scrivi un indirizzo email valido." };
  const cfg = configEffettiva(db);
  if (!trasporto && !cfg.host) return { ok: false, errore: "Prima salva i dati del server di posta." };
  try {
    await (trasporto ?? creaTrasporto(cfg)).sendMail({
      from: cfg.mittente, to: indirizzo.trim(), subject: "Scadenzario: email di prova",
      text: "Questa è un'email di prova dello Scadenzario.\n\nSe la stai leggendo, la posta in uscita funziona.\n\n— Messaggio automatico, non rispondere.",
    });
    annotaEsito(db, true);
    registra(db, autore, "Posta in uscita", `Email di prova inviata a ${indirizzo.trim()}`);
    return { ok: true };
  } catch (e) {
    const errore = spiegaErrore(e);
    annotaEsito(db, false, errore);
    registra(db, autore, "Posta in uscita", `Email di prova non riuscita: ${errore}`);
    return { ok: false, errore };
  }
}

// Spedisce SUBITO un'email (senza passare dalla coda), rispettando la modalità.
// Serve per i messaggi urgenti e riservati, come il codice di recupero:
// nel database resta solo una traccia, con il testo indicato in "traccia".
async function inviaSubito(db, { utenteId, a, oggetto, testo, traccia }) {
  const cfg = configEffettiva(db);
  if (cfg.modalita === "spenta" || (!cfg.host && !trasportoFinto)) return { ok: false, spenta: true };
  const prova = cfg.modalita === "prova";
  const riga = db.prepare("INSERT INTO email (utente_id, destinatario, oggetto, testo, creata) VALUES (?, ?, ?, ?, ?)")
    .run(utenteId, a, oggetto, traccia ?? testo, Date.now());
  try {
    await creaTrasporto(cfg).sendMail({
      from: cfg.mittente || config.email.mittente,
      to: prova ? cfg.indirizzoProva : a,
      subject: prova ? `[PROVA per ${a}] ${oggetto}` : oggetto,
      text: testo,
    });
    db.prepare("UPDATE email SET inviata = ? WHERE id = ?").run(Date.now(), riga.lastInsertRowid);
    annotaEsito(db, true);
    return { ok: true };
  } catch (e) {
    const errore = spiegaErrore(e);
    db.prepare("UPDATE email SET errore = ? WHERE id = ?").run(errore.slice(0, 300), riga.lastInsertRowid);
    annotaEsito(db, false, errore);
    return { ok: false, errore };
  }
}

// Le email in coda, inviate, con errore
function statoCoda(db) {
  const n = (dove) => db.prepare(`SELECT COUNT(*) AS n FROM email WHERE ${dove}`).get().n;
  return { inCoda: n("inviata IS NULL AND errore IS NULL"), inviate: n("inviata IS NOT NULL"), conErrore: n("errore IS NOT NULL") };
}

// Toglie dalla coda le email non ancora partite (restano segnate, non si cancellano)
function svuotaCoda(db, autore) {
  const r = db.prepare("UPDATE email SET errore = 'Tolta dalla coda dall''Admin' WHERE inviata IS NULL AND errore IS NULL").run();
  registra(db, autore, "Posta in uscita", `Coda svuotata: ${r.changes} email non spedite`);
  return Number(r.changes);
}

module.exports = {
  MODALITA, SICUREZZA, leggiPosta, salvaPosta, configEffettiva, creaTrasporto, annotaEsito, spiegaErrore,
  inviaEmailDiProva, inviaSubito, usaTrasportoFinto, statoCoda, svuotaCoda, cifra, decifra,
};
