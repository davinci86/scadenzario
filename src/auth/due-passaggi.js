// ─────────────────────────────────────────────────────────────
// VERIFICA IN DUE PASSAGGI: attivarla, usarla, toglierla
// Facoltativa: ognuno la attiva dal proprio profilo.
//   1. «Attiva»: l'app crea un segreto e mostra il QR code;
//   2. la persona lo inquadra con l'app del telefono e scrive il primo
//      codice: solo se è giusto la verifica diventa attiva;
//   3. riceve 10 codici di riserva (per quando non ha il telefono).
// Da quel momento, dopo la password, l'app chiede il codice del telefono.
// Con «ricorda questo PC per 30 giorni» su quel PC lo chiede una volta al mese.
// Se il telefono si perde: un codice di riserva, oppure l'Admin la toglie.
// Il segreto è salvato CIFRATO; dei codici di riserva solo le impronte.
// ─────────────────────────────────────────────────────────────
const crypto = require("node:crypto");
const T = require("./totp");
const { cifra, decifra } = require("../servizi/cifratura");
const { registra } = require("../db/registro");

const GIORNI_FIDATO = 30;
const COOKIE_FIDATO = "pc_fidato";

const riga = (db, id) => db.prepare(
  "SELECT id, nome_utente, totp_attivo, totp_segreto, totp_in_attesa, totp_ultimo, totp_riserva FROM utenti WHERE id = ?"
).get(Number(id));
const riserve = (r) => JSON.parse(r?.totp_riserva || "[]");

function stato(db, id) {
  const r = riga(db, id);
  return { attivo: !!r?.totp_attivo, riserveRimaste: riserve(r).length };
}

// 1. Un segreto nuovo, in attesa di conferma. Restituisce cosa mostrare.
function iniziaAttivazione(db, id) {
  const r = riga(db, id);
  const segreto = T.nuovoSegreto();
  db.prepare("UPDATE utenti SET totp_in_attesa = ? WHERE id = ?").run(cifra(segreto), r.id);
  return mostraAttivazione(db, id);
}
function mostraAttivazione(db, id) {
  const r = riga(db, id);
  const segreto = decifra(r?.totp_in_attesa);
  if (!segreto) return null;
  return { qr: T.qrSvg(T.indirizzoApp(segreto, r.nome_utente)), chiave: T.aGruppi(segreto) };
}

// 2. Il primo codice: se è giusto, la verifica è attiva. Restituisce { codici } o { errore }.
function confermaAttivazione(db, id, codiceScritto) {
  const r = riga(db, id);
  const segreto = decifra(r?.totp_in_attesa);
  if (!segreto) return { errore: "Attivazione scaduta: ricomincia da «Attiva»." };
  const passo = T.verifica(segreto, codiceScritto);
  if (passo === null) return { errore: "Il codice non è giusto. Controlla l'app sul telefono e scrivi il codice che vedi adesso." };
  const codici = T.nuoviCodiciRiserva();
  db.prepare(`UPDATE utenti SET totp_attivo = 1, totp_segreto = ?, totp_in_attesa = NULL, totp_ultimo = ?, totp_riserva = ?
              WHERE id = ?`).run(cifra(segreto), passo, JSON.stringify(codici.map(T.improntaRiserva)), r.id);
  registra(db, r.id, "Sicurezza", "Verifica in due passaggi attivata");
  return { codici };
}

// Il codice al login: del telefono, oppure di riserva. Restituisce { ok, riserva } .
function verificaCodice(db, id, scritto) {
  const r = riga(db, id);
  if (!r?.totp_attivo) return { ok: false };
  const segreto = decifra(r.totp_segreto);
  const passo = T.verifica(segreto, scritto, { ultimo: r.totp_ultimo });
  if (passo !== null) {
    db.prepare("UPDATE utenti SET totp_ultimo = ? WHERE id = ?").run(passo, r.id);
    return { ok: true, riserva: false };
  }
  // Un codice di riserva (es. «abcd-2345»): vale una volta sola
  const impronta = T.improntaRiserva(scritto);
  const elenco = riserve(r);
  const trovato = elenco.find((h) => crypto.timingSafeEqual(Buffer.from(h), Buffer.from(impronta)));
  if (trovato && String(scritto).replace(/[^a-z0-9]/gi, "").length === 8) {
    db.prepare("UPDATE utenti SET totp_riserva = ? WHERE id = ?").run(JSON.stringify(elenco.filter((h) => h !== trovato)), r.id);
    registra(db, r.id, "Sicurezza", `Accesso con un codice di riserva (ne restano ${elenco.length - 1})`);
    return { ok: true, riserva: true, rimasti: elenco.length - 1 };
  }
  return { ok: false };
}

// Nuovi codici di riserva (quelli vecchi non valgono più)
function rigeneraRiserva(db, id) {
  const codici = T.nuoviCodiciRiserva();
  db.prepare("UPDATE utenti SET totp_riserva = ? WHERE id = ?").run(JSON.stringify(codici.map(T.improntaRiserva)), Number(id));
  registra(db, Number(id), "Sicurezza", "Nuovi codici di riserva della verifica in due passaggi");
  return codici;
}

// Togliere la verifica (dalla persona, o dall'Admin se ha perso il telefono)
function disattiva(db, id, autoreId, motivo = "") {
  db.prepare(`UPDATE utenti SET totp_attivo = 0, totp_segreto = NULL, totp_in_attesa = NULL, totp_ultimo = 0, totp_riserva = NULL
              WHERE id = ?`).run(Number(id));
  db.prepare("DELETE FROM dispositivi_fidati WHERE utente_id = ?").run(Number(id));
  const chi = db.prepare("SELECT nome FROM utenti WHERE id = ?").get(Number(id))?.nome ?? "";
  registra(db, autoreId, "Sicurezza", `Verifica in due passaggi tolta${autoreId !== Number(id) ? ` a ${chi}` : ""}${motivo ? `: ${motivo}` : ""}`);
}

// ── «Ricorda questo PC per 30 giorni» ──
const improntaToken = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
function pcFidato(db, token, utenteId) {
  if (!token) return false;
  db.prepare("DELETE FROM dispositivi_fidati WHERE scade < ?").run(Date.now());
  return !!db.prepare("SELECT 1 FROM dispositivi_fidati WHERE token_hash = ? AND utente_id = ?").get(improntaToken(token), Number(utenteId));
}
function ricordaPc(db, res, utenteId) {
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO dispositivi_fidati (token_hash, utente_id, scade) VALUES (?, ?, ?)")
    .run(improntaToken(token), Number(utenteId), Date.now() + GIORNI_FIDATO * 86_400_000);
  res.append("Set-Cookie", `${COOKIE_FIDATO}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${GIORNI_FIDATO * 86_400}`);
}

module.exports = {
  stato, iniziaAttivazione, mostraAttivazione, confermaAttivazione, verificaCodice, rigeneraRiserva, disattiva,
  pcFidato, ricordaPc, COOKIE_FIDATO, GIORNI_FIDATO,
};
