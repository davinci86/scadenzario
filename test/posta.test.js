// Posta in uscita: password cifrata, modalità spenta / prova / attiva, solo Admin.
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
process.env.CHIAVE_POSTA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "posta-")), "chiave.key");

const test = require("node:test");
const assert = require("node:assert/strict");
const { avviaApp, accedi, apri, invia } = require("./aiuto");
const P = require("../src/servizi/posta");
const { accodaEmail, inviaEmailInCoda } = require("../src/servizi/email");

const id = (db, nomeUtente) => db.prepare("SELECT id FROM utenti WHERE nome_utente = ?").get(nomeUtente).id;
const DATI = { host: "smtp.esempio.it", porta: "587", sicurezza: "starttls", utente: "prova@esempio.it",
  password: "Segreta-123", mittente: "Scadenzario <prova@esempio.it>", modalita: "prova", indirizzo_prova: "io@esempio.it" };
const finto = () => { const spedite = []; return { spedite, sendMail: async (m) => spedite.push(m) }; };

test("la password della casella è cifrata e non torna mai alla pagina", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const { cookie } = await accedi(indirizzo, "d.carlomusto");
  const r = await invia(indirizzo, "/admin/impostazioni/posta", cookie, DATI);
  assert.match(r.headers.get("location"), /fatto=/);
  const riga = db.prepare("SELECT password_cifrata FROM impostazioni_posta").get();
  assert.ok(!riga.password_cifrata.includes("Segreta-123"));
  assert.equal(P.decifra(riga.password_cifrata), "Segreta-123");
  const html = await (await apri(indirizzo, "/admin/impostazioni?scheda=posta", cookie)).text();
  assert.ok(!html.includes("Segreta-123"));
  assert.match(html, /Password impostata/);
  // Nel Registro c'è il salvataggio, mai la password
  const registro = db.prepare("SELECT dettaglio FROM registro WHERE azione = 'Posta in uscita'").all().map((x) => x.dettaglio).join(" ");
  assert.match(registro, /prova/);
  assert.ok(!registro.includes("Segreta-123"));
});

test("salvando con la password vuota resta quella di prima", async (t) => {
  const { db } = await avviaApp(t);
  const admin = id(db, "d.carlomusto");
  assert.equal(P.salvaPosta(db, DATI, admin), "");
  assert.equal(P.salvaPosta(db, { ...DATI, password: "", porta: "465", sicurezza: "ssl" }, admin), "");
  assert.equal(P.configEffettiva(db).password, "Segreta-123");
  assert.equal(P.salvaPosta(db, { ...DATI, password: "", togli_password: "1" }, admin), "");
  assert.equal(P.configEffettiva(db).password, "");
});

test("in modalità Prova tutte le email vanno solo all'indirizzo di prova", async (t) => {
  const { db } = await avviaApp(t);
  P.salvaPosta(db, DATI, id(db, "d.carlomusto"));
  accodaEmail(db, id(db, "l.migliaccio"), "Hai una scadenza domani.");
  const tr = finto();
  assert.equal(await inviaEmailInCoda(db, tr), tr.spedite.length);
  assert.ok(tr.spedite.length >= 1);
  for (const m of tr.spedite) {
    assert.equal(m.to, "io@esempio.it");
    assert.match(m.subject, /^\[PROVA per .+@.+\]/);
  }
});

test("in modalità Spenta non parte niente e le email restano in coda", async (t) => {
  const { db } = await avviaApp(t);
  P.salvaPosta(db, { ...DATI, modalita: "spenta" }, id(db, "d.carlomusto"));
  accodaEmail(db, id(db, "l.migliaccio"), "Hai una scadenza domani.");
  const tr = finto();
  assert.equal(await inviaEmailInCoda(db, tr), 0);
  assert.equal(tr.spedite.length, 0);
  assert.equal(P.statoCoda(db).inCoda >= 1, true);
  assert.equal(P.svuotaCoda(db, id(db, "d.carlomusto")) >= 1, true);
  assert.equal(P.statoCoda(db).inCoda, 0);
});

test("se il server non risponde le email non si perdono: restano in coda", async (t) => {
  const { db } = await avviaApp(t);
  P.salvaPosta(db, { ...DATI, modalita: "attiva" }, id(db, "d.carlomusto"));
  accodaEmail(db, id(db, "l.migliaccio"), "Hai una scadenza domani.");
  const rotto = { sendMail: async () => { const e = new Error("connect ECONNREFUSED"); e.code = "ECONNECTION"; throw e; } };
  assert.equal(await inviaEmailInCoda(db, rotto), 0);
  assert.ok(P.statoCoda(db).inCoda >= 1);
  assert.match(P.leggiPosta(db).ultimoErrore, /non è raggiungibile/);
});

test("l'email di prova parte all'indirizzo scelto", async (t) => {
  const { db } = await avviaApp(t);
  P.salvaPosta(db, DATI, id(db, "d.carlomusto"));
  const tr = finto();
  const esito = await P.inviaEmailDiProva(db, "luigi@esempio.it", id(db, "d.carlomusto"), tr);
  assert.deepEqual(esito, { ok: true });
  assert.equal(tr.spedite[0].to, "luigi@esempio.it");
  assert.equal((await P.inviaEmailDiProva(db, "non-valido", id(db, "d.carlomusto"), tr)).ok, false);
});

test("controlli sul modulo: modalità Prova senza indirizzo, mittente senza email", async (t) => {
  const { db } = await avviaApp(t);
  const admin = id(db, "d.carlomusto");
  assert.match(P.salvaPosta(db, { ...DATI, indirizzo_prova: "" }, admin), /indirizzo/);
  assert.match(P.salvaPosta(db, { ...DATI, mittente: "Scadenzario" }, admin), /mittente/i);
  assert.match(P.salvaPosta(db, { ...DATI, modalita: "attiva", host: "" }, admin), /server/);
});

test("la pagina Posta in uscita è solo dell'Admin", async (t) => {
  const { indirizzo } = await avviaApp(t);
  const editor = (await accedi(indirizzo, "l.migliaccio")).cookie;
  assert.notEqual((await apri(indirizzo, "/admin/impostazioni?scheda=posta", editor)).status, 200);
  assert.notEqual((await invia(indirizzo, "/admin/impostazioni/posta", editor, DATI)).status, 302);
});
