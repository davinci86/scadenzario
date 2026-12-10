// Recupero della password con il codice a 6 cifre.
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
process.env.CHIAVE_POSTA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "recupero-")), "chiave.key");

const test = require("node:test");
const assert = require("node:assert/strict");
const { avviaApp, accedi, apri, invia } = require("./aiuto");
const P = require("../src/servizi/posta");

const id = (db, nomeUtente) => db.prepare("SELECT id FROM utenti WHERE nome_utente = ?").get(nomeUtente).id;
const email = (db, nomeUtente) => db.prepare("SELECT email FROM utenti WHERE nome_utente = ?").get(nomeUtente).email;

// Posta "attiva" con un trasporto finto che conserva le email
function conPosta(t, db, modalita = "attiva") {
  const spedite = [];
  P.usaTrasportoFinto({ sendMail: async (m) => spedite.push(m) });
  t.after(() => P.usaTrasportoFinto(null));
  P.salvaPosta(db, { host: "smtp.esempio.it", porta: "587", sicurezza: "starttls", utente: "x@esempio.it", password: "x",
    mittente: "Scadenzario <x@esempio.it>", modalita, indirizzo_prova: "prova@esempio.it" }, id(db, "d.carlomusto"));
  return spedite;
}
const codiceDa = (m) => m.text.match(/\b(\d{6})\b/)[1];

test("codice per email, nuova password, si entra con quella nuova", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const spedite = conPosta(t, db);
  const vecchia = (await accedi(indirizzo, "l.migliaccio")).cookie;

  const r = await invia(indirizzo, "/password-dimenticata", null, { nome_utente: "l.migliaccio" });
  assert.match(await r.text(), /il codice sta arrivando/);
  assert.equal(spedite.length, 1);
  assert.equal(spedite[0].to, email(db, "l.migliaccio"));
  const codice = codiceDa(spedite[0]);

  // Nel database non c'è il codice in chiaro
  const tutto = JSON.stringify(db.prepare("SELECT * FROM recupero_password").all()) + JSON.stringify(db.prepare("SELECT * FROM email").all());
  assert.ok(!tutto.includes(codice));

  const fine = await invia(indirizzo, "/password-dimenticata/codice", null,
    { nome_utente: "l.migliaccio", codice, nuova: "NuovaPassword-2026", conferma: "NuovaPassword-2026" });
  assert.equal(fine.headers.get("location"), "/login?nuova=1");
  assert.equal((await accedi(indirizzo, "l.migliaccio")).risposta.status, 401);
  assert.equal((await accedi(indirizzo, "l.migliaccio", "NuovaPassword-2026")).risposta.status, 302);
  // La vecchia sessione è stata chiusa
  assert.notEqual((await apri(indirizzo, "/", vecchia)).status, 200);
  // Il codice vale una volta sola
  const ancora = await invia(indirizzo, "/password-dimenticata/codice", null,
    { nome_utente: "l.migliaccio", codice, nuova: "AltraPassword-2026", conferma: "AltraPassword-2026" });
  assert.equal(ancora.status, 400);
  // Arriva l'avviso di password cambiata (in coda)
  assert.ok(db.prepare("SELECT 1 FROM email WHERE oggetto LIKE '%password è stata cambiata%'").get());
});

test("nome utente inesistente: stessa risposta, nessuna email", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const spedite = conPosta(t, db);
  const r = await invia(indirizzo, "/password-dimenticata", null, { nome_utente: "nessuno.qui" });
  assert.match(await r.text(), /il codice sta arrivando/);
  assert.equal(spedite.length, 0);
});

test("5 codici sbagliati e il codice non vale più", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const spedite = conPosta(t, db);
  await invia(indirizzo, "/password-dimenticata", null, { nome_utente: "l.migliaccio" });
  const giusto = codiceDa(spedite[0]);
  const sbagliato = giusto === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) {
    const r = await invia(indirizzo, "/password-dimenticata/codice", null,
      { nome_utente: "l.migliaccio", codice: sbagliato, nuova: "NuovaPassword-2026", conferma: "NuovaPassword-2026" });
    assert.equal(r.status, 400);
  }
  const r = await invia(indirizzo, "/password-dimenticata/codice", null,
    { nome_utente: "l.migliaccio", codice: giusto, nuova: "NuovaPassword-2026", conferma: "NuovaPassword-2026" });
  assert.equal(r.status, 400);
});

test("il codice scade dopo 15 minuti", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const spedite = conPosta(t, db);
  await invia(indirizzo, "/password-dimenticata", null, { nome_utente: "l.migliaccio" });
  db.prepare("UPDATE recupero_password SET scade = ?").run(Date.now() - 1);
  const r = await invia(indirizzo, "/password-dimenticata/codice", null,
    { nome_utente: "l.migliaccio", codice: codiceDa(spedite[0]), nuova: "NuovaPassword-2026", conferma: "NuovaPassword-2026" });
  assert.equal(r.status, 400);
});

test("un nuovo codice annulla il precedente; al massimo 3 richieste all'ora", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const spedite = conPosta(t, db);
  for (let i = 0; i < 4; i++) await invia(indirizzo, "/password-dimenticata", null, { nome_utente: "l.migliaccio" });
  assert.equal(spedite.length, 3);
  const r = await invia(indirizzo, "/password-dimenticata/codice", null,
    { nome_utente: "l.migliaccio", codice: codiceDa(spedite[0]), nuova: "NuovaPassword-2026", conferma: "NuovaPassword-2026" });
  assert.equal(r.status, 400);
  const ok = await invia(indirizzo, "/password-dimenticata/codice", null,
    { nome_utente: "l.migliaccio", codice: codiceDa(spedite[2]), nuova: "NuovaPassword-2026", conferma: "NuovaPassword-2026" });
  assert.equal(ok.status, 302);
});

test("in modalità Prova il codice arriva all'indirizzo di prova", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const spedite = conPosta(t, db, "prova");
  await invia(indirizzo, "/password-dimenticata", null, { nome_utente: "l.migliaccio" });
  assert.equal(spedite[0].to, "prova@esempio.it");
  assert.match(spedite[0].subject, /^\[PROVA per /);
});

test("posta spenta: la pagina rimanda all'Admin e non crea codici", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const html = await (await apri(indirizzo, "/password-dimenticata")).text();
  assert.match(html, /password provvisoria/);
  await invia(indirizzo, "/password-dimenticata", null, { nome_utente: "l.migliaccio" });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM recupero_password").get().n, 0);
});

test("la pagina di accesso ha il collegamento «Password dimenticata?»", async (t) => {
  const { indirizzo } = await avviaApp(t);
  assert.match(await (await apri(indirizzo, "/login")).text(), /href="\/password-dimenticata"/);
});
