// Regole delle password e cambio periodico.
const test = require("node:test");
const assert = require("node:assert/strict");
const { avviaApp, accedi, apri, invia } = require("./aiuto");
const { controllaPassword } = require("../src/auth/regole-password");

const id = (db, nomeUtente) => db.prepare("SELECT id FROM utenti WHERE nome_utente = ?").get(nomeUtente).id;
const persona = { nome: "Avv. Luigi Migliaccio", nomeUtente: "l.migliaccio", email: "" };

test("le regole: lunghezza, maiuscola, numero, carattere speciale", () => {
  assert.deepEqual(controllaPassword("Caffe-alle-8-Toledo"), []);
  assert.match(controllaPassword("Corta-1")[0], /da 12 a 64/);
  assert.match(controllaPassword("tutto-minuscolo-1")[0], /maiuscola/);
  assert.match(controllaPassword("Senza-Numeri-Qui")[0], /numero/);
  assert.match(controllaPassword("SenzaSpeciali123")[0], /speciale/);
  assert.match(controllaPassword("A1!" + "x".repeat(70))[0], /da 12 a 64/);
  // Lettere accentate e spazi vanno bene
  assert.deepEqual(controllaPassword("Caffè alle 8 in via Toledo!"), []);
});

test("niente nome della persona e niente password comuni", () => {
  assert.match(controllaPassword("Migliaccio-2026!", { persona })[0], /nome/);
  assert.match(controllaPassword("Password123!!")[0], /troppo facile/);
  assert.match(controllaPassword("Scadenzario-2026")[0], /troppo facile/);
});

test("dal profilo: regole applicate e niente riuso delle ultime password", async (t) => {
  const { indirizzo } = await avviaApp(t);
  let cookie = (await accedi(indirizzo, "l.migliaccio")).cookie;
  const cambia = (attuale, nuova) => invia(indirizzo, "/profilo/password", cookie, { attuale, nuova, conferma: nuova });
  assert.equal((await cambia("demo", "troppocorta")).status, 400);
  assert.equal((await cambia("demo", "Prima-Password-1")).status, 302);
  assert.equal((await cambia("Prima-Password-1", "Seconda-Password-2")).status, 302);
  // La precedente non si può riusare
  const r = await cambia("Seconda-Password-2", "Prima-Password-1");
  assert.equal(r.status, 400);
  assert.match(await r.text(), /riusare/);
  // Nemmeno quella attuale
  assert.equal((await cambia("Seconda-Password-2", "Seconda-Password-2")).status, 400);
});

test("la pagina mostra le regole da spuntare", async (t) => {
  const { indirizzo } = await avviaApp(t);
  const cookie = (await accedi(indirizzo, "l.migliaccio")).cookie;
  const html = await (await apri(indirizzo, "/profilo/password", cookie)).text();
  assert.match(html, /data-regola="maiuscola"/);
  assert.match(html, /\/js\/password\.js/);
});

test("cambio periodico: password scaduta = va cambiata prima di continuare", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const admin = (await accedi(indirizzo, "d.carlomusto")).cookie;
  assert.equal((await invia(indirizzo, "/admin/impostazioni/sicurezza", admin, { mesiCambioPassword: "3" })).status, 302);
  // La password di Luigi è stata scelta 4 mesi fa
  db.prepare("UPDATE utenti SET password_cambiata = ? WHERE id = ?").run(Date.now() - 124 * 86400_000, id(db, "l.migliaccio"));
  const cookie = (await accedi(indirizzo, "l.migliaccio")).cookie;
  assert.equal((await apri(indirizzo, "/", cookie)).headers.get("location"), "/profilo/password");
  assert.match(await (await apri(indirizzo, "/profilo/password", cookie)).text(), /password è scaduta/);
  // Cambiata, si riparte
  await invia(indirizzo, "/profilo/password", cookie, { attuale: "demo", nuova: "Nuova-Per-3-Mesi", conferma: "Nuova-Per-3-Mesi" });
  assert.equal((await apri(indirizzo, "/", cookie)).status, 200);
  // Con «Mai» non scade nulla
  await invia(indirizzo, "/admin/impostazioni/sicurezza", admin, { mesiCambioPassword: "0" });
  db.prepare("UPDATE utenti SET password_cambiata = 1").run();
  assert.equal((await apri(indirizzo, "/", cookie)).status, 200);
});

test("Impostazioni → Sicurezza: valori ammessi e solo Admin", async (t) => {
  const { indirizzo } = await avviaApp(t);
  const admin = (await accedi(indirizzo, "d.carlomusto")).cookie;
  assert.match((await invia(indirizzo, "/admin/impostazioni/sicurezza", admin, { mesiCambioPassword: "7" })).headers.get("location"), /errore=/);
  const editor = (await accedi(indirizzo, "l.migliaccio")).cookie;
  assert.notEqual((await invia(indirizzo, "/admin/impostazioni/sicurezza", editor, { mesiCambioPassword: "3" })).status, 302);
});
