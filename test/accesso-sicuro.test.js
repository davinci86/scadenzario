// ─────────────────────────────────────────────────────────────
// TEST: una sola connessione per persona e verifica in due passaggi
// ─────────────────────────────────────────────────────────────
const test = require("node:test");
const assert = require("node:assert/strict");
const { avviaApp, accedi, apri, invia } = require("./aiuto");
const T = require("../src/auth/totp");
const DP = require("../src/auth/due-passaggi");

const id = (db, nomeUtente) => db.prepare("SELECT id FROM utenti WHERE nome_utente = ?").get(nomeUtente).id;
const attesaDa = async (r) => /name="attesa" value="([^"]+)"/.exec(await r.text())?.[1];
const cookieDa = (r, nome) => r.headers.getSetCookie().find((c) => c.startsWith(nome + "="))?.split(";")[0];
const login = (indirizzo, nomeUtente, password = "demo", cookie = "") => fetch(indirizzo + "/login", {
  method: "POST", redirect: "manual",
  headers: { "content-type": "application/x-www-form-urlencoded", ...(cookie ? { cookie } : {}) },
  body: new URLSearchParams({ nome_utente: nomeUtente, password }),
});

// ── Una sola connessione ──
test("già collegato altrove: l'app chiede conferma e non entra finché non confermi", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const primo = (await accedi(indirizzo, "m.deluca")).cookie;
  const r = await login(indirizzo, "m.deluca");
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Sei già collegato da un altro computer/);
  assert.equal(cookieDa(r, "sessione"), undefined); // non è ancora entrato
  assert.equal((await apri(indirizzo, "/", primo)).status, 200); // l'altro PC lavora ancora
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessioni WHERE utente_id = ?").get(id(db, "m.deluca")).n, 1);
});

test("confermando, l'altra connessione si chiude e là compare il perché", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const primo = (await accedi(indirizzo, "m.deluca")).cookie;
  const secondo = (await accedi(indirizzo, "m.deluca")).cookie; // conferma inclusa
  assert.equal((await apri(indirizzo, "/", secondo)).status, 200);
  const r = await apri(indirizzo, "/", primo);
  assert.equal(r.headers.get("location"), "/login?altrove=1");
  assert.match(await (await apri(indirizzo, "/login?altrove=1")).text(), /sei entrato da un altro computer/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessioni WHERE utente_id = ?").get(id(db, "m.deluca")).n, 1);
  assert.ok(db.prepare("SELECT 1 FROM registro WHERE dettaglio = 'Chiusa la connessione aperta su un altro computer'").get());
});

test("il biglietto d'attesa vale una volta sola e non si inventa", async (t) => {
  const { indirizzo } = await avviaApp(t);
  await accedi(indirizzo, "m.deluca");
  const attesa = await attesaDa(await login(indirizzo, "m.deluca"));
  assert.equal((await invia(indirizzo, "/login/conferma", "", { attesa: "inventato" })).status, 400);
  assert.equal((await invia(indirizzo, "/login/conferma", "", { attesa })).status, 302);
  assert.equal((await invia(indirizzo, "/login/conferma", "", { attesa })).status, 400);
});

test("persone diverse possono essere collegate insieme", async (t) => {
  const { indirizzo } = await avviaApp(t);
  const a = (await accedi(indirizzo, "m.deluca")).cookie;
  const b = (await accedi(indirizzo, "l.migliaccio")).cookie;
  assert.equal((await apri(indirizzo, "/", a)).status, 200);
  assert.equal((await apri(indirizzo, "/", b)).status, 200);
});

// ── Verifica in due passaggi ──
// Attiva la verifica come farebbe la persona: QR, primo codice, codici di riserva.
async function attiva(indirizzo, db, nomeUtente) {
  const cookie = (await accedi(indirizzo, nomeUtente)).cookie;
  const pagina = await (await invia(indirizzo, "/profilo/due-passaggi/inizia", cookie, {})).text();
  assert.match(pagina, /<svg/); // il QR code
  const segreto = /class="chiave-totp">([A-Z2-7 ]+)</.exec(pagina)[1].replace(/ /g, "");
  const fine = await (await invia(indirizzo, "/profilo/due-passaggi/conferma", cookie, { codice: T.codice(segreto, T.passoDi()) })).text();
  const codici = [...fine.matchAll(/<li><code>([a-z0-9-]+)<\/code><\/li>/g)].map((m) => m[1]);
  assert.equal(codici.length, 10);
  return { cookie, segreto, codici };
}

test("attivazione: serve un codice giusto; il segreto è salvato cifrato", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const cookie = (await accedi(indirizzo, "m.deluca")).cookie;
  await invia(indirizzo, "/profilo/due-passaggi/inizia", cookie, {});
  const no = await invia(indirizzo, "/profilo/due-passaggi/conferma", cookie, { codice: "000000" });
  assert.equal(no.status, 400);
  assert.equal(DP.stato(db, id(db, "m.deluca")).attivo, false);
  const { segreto } = await attiva(indirizzo, db, "m.deluca");
  const r = db.prepare("SELECT totp_segreto, totp_riserva FROM utenti WHERE nome_utente = 'm.deluca'").get();
  assert.ok(!r.totp_segreto.includes(segreto));
  assert.equal(JSON.parse(r.totp_riserva).length, 10);
  assert.ok(db.prepare("SELECT 1 FROM registro WHERE dettaglio = 'Verifica in due passaggi attivata'").get());
});

test("con la verifica attiva, dopo la password serve il codice del telefono", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const { segreto } = await attiva(indirizzo, db, "m.deluca");
  const r = await login(indirizzo, "m.deluca");
  assert.match(await r.clone().text(), /Codice dal telefono/);
  assert.equal(cookieDa(r, "sessione"), undefined);
  const attesa = await attesaDa(r);
  // Codice sbagliato: si resta fuori
  assert.equal((await invia(indirizzo, "/login/codice", "", { attesa, codice: "123456" })).status, 401);
  // Codice giusto: si entra (dopo aver chiuso l'altra connessione, quella dell'attivazione)
  db.prepare("UPDATE utenti SET totp_ultimo = 0 WHERE nome_utente = 'm.deluca'").run();
  const ok = await invia(indirizzo, "/login/codice", "", { attesa, codice: T.codice(segreto, T.passoDi()) });
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /Sei già collegato/);
});

test("lo stesso codice non vale due volte; 5 codici sbagliati e si ricomincia", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const { segreto } = await attiva(indirizzo, db, "m.deluca");
  const usato = T.codice(segreto, T.passoDi()); // già usato per attivare
  const attesa = await attesaDa(await login(indirizzo, "m.deluca"));
  assert.equal((await invia(indirizzo, "/login/codice", "", { attesa, codice: usato })).status, 401);
  for (let i = 0; i < 3; i++) await invia(indirizzo, "/login/codice", "", { attesa, codice: "000000" });
  const ultimo = await invia(indirizzo, "/login/codice", "", { attesa, codice: "000000" });
  assert.match(await ultimo.text(), /Troppi codici sbagliati/);
  assert.equal((await invia(indirizzo, "/login/codice", "", { attesa, codice: "000000" })).status, 400);
});

test("un codice di riserva fa entrare una volta sola", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const { codici, cookie } = await attiva(indirizzo, db, "m.deluca");
  await invia(indirizzo, "/logout", cookie, {});
  const r1 = await invia(indirizzo, "/login/codice", "", { attesa: await attesaDa(await login(indirizzo, "m.deluca")), codice: codici[0].toUpperCase() });
  assert.equal(r1.status, 302);
  assert.equal(DP.stato(db, id(db, "m.deluca")).riserveRimaste, 9);
  const r2 = await invia(indirizzo, "/login/codice", "", { attesa: await attesaDa(await login(indirizzo, "m.deluca")), codice: codici[0] });
  assert.equal(r2.status, 401);
});

test("«ricorda questo PC»: per 30 giorni su quel PC il codice non serve", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const { segreto, cookie } = await attiva(indirizzo, db, "m.deluca");
  await invia(indirizzo, "/logout", cookie, {});
  db.prepare("UPDATE utenti SET totp_ultimo = 0 WHERE nome_utente = 'm.deluca'").run();
  const r = await invia(indirizzo, "/login/codice", "", { attesa: await attesaDa(await login(indirizzo, "m.deluca")),
    codice: T.codice(segreto, T.passoDi()), ricorda: "1" });
  const fidato = cookieDa(r, DP.COOKIE_FIDATO);
  assert.ok(fidato);
  await invia(indirizzo, "/logout", cookieDa(r, "sessione"), {});
  // Stesso PC: dopo la password si entra subito
  assert.equal((await login(indirizzo, "m.deluca", "demo", fidato)).status, 302);
  // Un altro PC: il codice serve
  await invia(indirizzo, "/logout", cookieDa(r, "sessione"), {});
  db.exec("DELETE FROM sessioni");
  assert.match(await (await login(indirizzo, "m.deluca")).text(), /Codice dal telefono/);
});

test("toglierla: dal profilo con password e codice; l'Admin la toglie a chi ha perso il telefono", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const { codici, cookie } = await attiva(indirizzo, db, "m.deluca");
  await invia(indirizzo, "/profilo/due-passaggi/togli", cookie, { password: "sbagliata", codice: codici[0] });
  assert.equal(DP.stato(db, id(db, "m.deluca")).attivo, true);
  await invia(indirizzo, "/profilo/due-passaggi/togli", cookie, { password: "demo", codice: codici[0] });
  assert.equal(DP.stato(db, id(db, "m.deluca")).attivo, false);

  await attiva(indirizzo, db, "m.deluca");
  const admin = (await accedi(indirizzo, "d.carlomusto")).cookie;
  const scheda = await (await apri(indirizzo, `/admin/utenti/${id(db, "m.deluca")}`, admin)).text();
  assert.match(scheda, /Togli la verifica in due passaggi/);
  await invia(indirizzo, `/admin/utenti/${id(db, "m.deluca")}/due-passaggi/togli`, admin, { conferma: "1" });
  assert.equal(DP.stato(db, id(db, "m.deluca")).attivo, false);
  assert.ok(db.prepare("SELECT 1 FROM registro WHERE dettaglio LIKE 'Verifica in due passaggi tolta a Avv. Marco De Luca%'").get());
  // Un Editor non può
  const editor = (await accedi(indirizzo, "l.migliaccio")).cookie;
  assert.equal((await invia(indirizzo, `/admin/utenti/${id(db, "m.deluca")}/due-passaggi/togli`, editor, { conferma: "1" })).status, 403);
});

test("TOTP: i valori di prova ufficiali (RFC 6238)", () => {
  const s = T.base32(Buffer.from("12345678901234567890"));
  assert.equal(T.codice(s, Math.floor(59 / 30)), "287082");
  assert.equal(T.codice(s, Math.floor(1111111109 / 30)), "081804");
  assert.equal(T.verifica(s, "287082", { ora: 59_000 }), 1);
  assert.equal(T.verifica(s, "287082", { ora: 59_000, ultimo: 1 }), null); // già usato
});
