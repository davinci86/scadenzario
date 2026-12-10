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
  assert.equal(st.chiuseMesi.at(-1).entro, 1);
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
  assert.equal(st.chiuseMesi.at(-1).dopo, 1);
  assert.equal(statistichePersona(db, 3, id(db, "d.carlomusto")).completati, 2);
  await invia(indirizzo, `/scadenze/${s}/stato`, admin, [["stato", "Da depositare"]]); // riaperta
  st = statisticheStudio(db, 3);
  assert.equal(st.chiuse, 0);
  assert.equal(st.riaperte, 1);
  // Il termine era 3 giorni fa e la pratica è di nuovo aperta: è nell'arretrato di oggi
  assert.equal(st.andamento.at(-1).arretrato, 1);
});

test("le udienze restano fuori da passaggi, tempi e puntualità: si contano a parte", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const u = creaScadenza(db, { tipo: "udienza", cliente: "Udienza statistiche", attivita: "Udienza", data: oggi(), ora: "10:00", stato: "Pronta" },
    { udienza: id(db, "g.esposito") }, id(db, "d.carlomusto"));
  db.prepare("UPDATE scadenze SET creata = ? WHERE id = ?").run(Date.now() - 60 * 86400000, u); // inserita due mesi fa
  const esposito = (await accedi(indirizzo, "g.esposito")).cookie;
  await invia(indirizzo, `/scadenze/${u}/stato`, esposito, [["stato", "Tenuta"]]);
  const p = statistichePersona(db, 3, id(db, "g.esposito"));
  assert.equal(p.completati, 0);
  assert.equal(p.tempo, null);
  assert.equal(p.udienze.tenute, 1);
  assert.equal(statisticheStudio(db, 3).udienze.tenute, 1);
});

test("tempi: per la persona dall'assegnazione, per lo studio dall'inserimento", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const s = creaScadenza(db, { tipo: "scadenza", cliente: "Senza redattore", attivita: "Ricorso", data: aggiungiGiorni(oggi(), 20), stato: "In elaborazione" },
    {}, id(db, "d.carlomusto"));
  db.prepare("UPDATE scadenze SET creata = ? WHERE id = ?").run(Date.now() - 10 * 86400000, s); // inserita 10 giorni fa, senza redattore
  const admin = (await accedi(indirizzo, "d.carlomusto")).cookie;
  await invia(indirizzo, `/scadenze/${s}/incarico`, admin, [["compito", "redattore"], ["utente", id(db, "g.esposito")]]); // assegnata oggi
  const esposito = (await accedi(indirizzo, "g.esposito")).cookie;
  await invia(indirizzo, `/scadenze/${s}/stato`, esposito, [["stato", "Da correggere"]]);
  const p = statistichePersona(db, 3, id(db, "g.esposito"));
  assert.equal(p.per.redattore.completati, 1);
  assert.ok(p.per.redattore.tempo < 1, `tempo ${p.per.redattore.tempo}: per la persona non contano i 10 giorni senza redattore`);
  const st = statisticheStudio(db, 3);
  assert.ok(st.tempi.redattore >= 9.9, `tempo ${st.tempi.redattore}: per lo studio si conta dall'inserimento`);
  assert.ok(st.senzaAssegnazione >= 9.9);
});

test("il periodo si conta in giorni, il confronto con gli stessi giorni prima", () => {
  const { intervallo } = require("../src/db/statistiche");
  assert.deepEqual(intervallo(3, false, "2026-12-10"), { da: "2026-09-12", a: "2026-12-10" });
  assert.deepEqual(intervallo(3, true, "2026-12-10"), { da: "2026-06-14", a: "2026-09-11" });
});

test("i mesi del grafico seguono il periodo: il primo può essere parziale, l'ultimo è in corso", () => {
  const { intervallo } = require("../src/db/statistiche");
  const m = mesiDelPeriodo(intervallo(6, false, "2026-12-10"), "2026-12-10");
  assert.deepEqual(m.map((x) => x.chiave), ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  assert.equal(m[0].parziale, true);
  assert.equal(m[0].dal, 14);
  assert.equal(m.at(-1).inCorso, true);
});

test("il totale del grafico coincide con quello delle schede", async (t) => {
  const { db, indirizzo } = await avviaApp(t);
  const admin = (await accedi(indirizzo, "d.carlomusto")).cookie;
  for (const giorni of [5, 40, 170]) {
    const s = ricorso(db, aggiungiGiorni(oggi(), 3));
    await invia(indirizzo, `/scadenze/${s}/stato`, admin, [["stato", "Depositato"]]);
    // la chiusura retrodatata di "giorni" giorni
    db.prepare("UPDATE storico SET quando = quando - ? WHERE scadenza_id = ? AND testo LIKE 'Stato:%'").run(giorni * 86400000, s);
  }
  const st = statisticheStudio(db, 6);
  assert.equal(st.chiuseMesi.reduce((a, m) => a + m.entro + m.dopo, 0), st.chiuse);
  assert.equal(st.andamento.reduce((a, m) => a + m.chiuse, 0), st.chiuse);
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
