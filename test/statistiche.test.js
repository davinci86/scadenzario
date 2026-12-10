// Le statistiche: i conti (dallo storico) e chi può vedere cosa.
const test = require("node:test");
const assert = require("node:assert/strict");
const { avviaApp, accedi, apri, invia } = require("./aiuto");
const { oggi, aggiungiGiorni } = require("../src/dominio/date");
const { creaScadenza } = require("../src/db/scadenze");
const { statisticheStudio, statistichePersona, mesiDelPeriodo } = require("../src/db/statistiche");

const id = (db, n) => db.prepare("SELECT id FROM utenti WHERE nome_utente = ?").get(n).id;

// Un ricorso con redattore Esposito, correttore Romano, deposito Carlomusto
function ricorso(db, data, cliente = "Cliente statistiche") {
  return creaScadenza(db, { tipo: "scadenza", cliente, attivita: "Ricorso", data, stato: "In elaborazione", materia: "Immigrazione" },
    { redattore: id(db, "g.esposito"), correttore: id(db, "l.romano"), deposito: id(db, "d.carlomusto") }, id(db, "d.carlomusto"));
}

test("i passaggi vanno a chi cambia lo stato; la pratica chiusa conta una volta, entro il termine", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const s = ricorso(db, aggiungiGiorni(oggi(), 10));
  const esposito = (await accedi(indirizzo, "g.esposito")).cookie;
  const romano = (await accedi(indirizzo, "l.romano")).cookie;
  const carlomusto = (await accedi(indirizzo, "d.carlomusto")).cookie;
  await invia(indirizzo, `/scadenze/${s}/stato`, esposito, [["stato", "Da correggere"]]);
  await invia(indirizzo, `/scadenze/${s}/stato`, romano, [["stato", "Da depositare"]]);
  await invia(indirizzo, `/scadenze/${s}/stato`, carlomusto, [["stato", "Depositato"]]);

  const st = statisticheStudio(db, 3);
  assert.equal(st.chiuse, 1);
  assert.equal(st.puntualita, 100);
  assert.equal(st.margine, 10);
  assert.equal(st.mesi.at(-1).entro, 1);
  const di = (n) => st.persone.find((p) => p.persona.id === id(db, n));
  assert.equal(di("g.esposito").per.redattore.completati, 1);
  assert.equal(di("l.romano").per.correttore.completati, 1);
  assert.equal(di("d.carlomusto").per.deposito.completati, 1);
  assert.equal(statistichePersona(db, 3, id(db, "g.esposito")).completati, 1);
});

test("chiusa dopo il termine; tornare indietro di stato non è un passaggio; riaperta non conta più", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const s = ricorso(db, aggiungiGiorni(oggi(), -3));
  const admin = (await accedi(indirizzo, "d.carlomusto")).cookie;
  await invia(indirizzo, `/scadenze/${s}/stato`, admin, [["stato", "Da correggere"]]);
  await invia(indirizzo, `/scadenze/${s}/stato`, admin, [["stato", "In elaborazione"]]); // indietro: non è un passaggio
  await invia(indirizzo, `/scadenze/${s}/stato`, admin, [["stato", "Depositato"]]);
  let st = statisticheStudio(db, 3);
  assert.equal(st.chiuse, 1);
  assert.equal(st.puntualita, 0);
  assert.equal(st.mesi.at(-1).dopo, 1);
  assert.equal(statistichePersona(db, 3, id(db, "d.carlomusto")).completati, 2);
  await invia(indirizzo, `/scadenze/${s}/stato`, admin, [["stato", "Da depositare"]]); // riaperta
  st = statisticheStudio(db, 3);
  assert.equal(st.chiuse, 0);
});

test("i periodi: gli ultimi n mesi, quello in corso compreso", () => {
  const m = mesiDelPeriodo(3, 0, "2026-01-15");
  assert.deepEqual(m.map((x) => x.chiave), ["2025-11", "2025-12", "2026-01"]);
  assert.deepEqual(mesiDelPeriodo(3, 3, "2026-01-15").map((x) => x.chiave), ["2025-08", "2025-09", "2025-10"]);
});

test("Admin e titolari vedono lo studio e chiunque; gli altri solo le proprie", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const admin = (await accedi(indirizzo, "d.carlomusto")).cookie;
  const perAdmin = await (await apri(indirizzo, "/statistiche", admin)).text();
  assert.match(perAdmin, /Tutto lo studio/);
  assert.match(perAdmin, /Pratiche chiuse/);
  const unaPersona = await (await apri(indirizzo, `/statistiche?persona=${id(db, "g.esposito")}&mesi=12`, admin)).text();
  assert.match(unaPersona, /Avv\. Giulia Esposito/);
  assert.match(unaPersona, /Passaggi completati/);

  const titolare = (await accedi(indirizzo, "l.migliaccio")).cookie;
  assert.match(await (await apri(indirizzo, "/statistiche", titolare)).text(), /Pratiche chiuse/);

  const romano = (await accedi(indirizzo, "l.romano")).cookie;
  const perRomano = await (await apri(indirizzo, `/statistiche?persona=${id(db, "g.esposito")}`, romano)).text();
  assert.match(perRomano, /Le mie statistiche/);
  assert.doesNotMatch(perRomano, /Giulia Esposito/);
  assert.doesNotMatch(perRomano, /Pratiche chiuse/);
  assert.equal((await apri(indirizzo, "/statistiche")).status, 302); // senza accesso: al login
});
