// I quadratini delle fasi R · C · D e le etichette «… non assegnato»
const test = require("node:test");
const assert = require("node:assert/strict");
const { fasi, nonAssegnate } = require("../src/views/scadenze-comuni");
const { oggi, aggiungiGiorni } = require("../src/dominio/date");

const p = (nome) => ({ id: 1, nome, attivo: 1 });
const tutti = { redattore: p("Avv. A"), correttore: p("Avv. B"), deposito: p("Dott. C") };
const classi = (html) => [...html.matchAll(/class="fase ([a-z-]+)"/g)].map((m) => m[1]);
const sc = (stato, giorni, incarichi = tutti) => ({ tipo: "scadenza", stato, data: aggiungiGiorni(oggi(), giorni), incarichi });

test("fasi: completata, attuale, in attesa", () => {
  assert.deepEqual(classi(fasi(sc("In elaborazione", 5))), ["attuale", "attesa", "attesa"]);
  assert.deepEqual(classi(fasi(sc("Da correggere", 5))), ["completata", "attuale", "attesa"]);
  assert.deepEqual(classi(fasi(sc("Depositato", -5))), ["completata", "completata", "completata"]);
});

test("fasi: la fase attuale oltre il termine è rossa; senza incaricato è ambra; il rosso prevale", () => {
  assert.deepEqual(classi(fasi(sc("Da correggere", -3))), ["completata", "scaduta", "attesa"]);
  assert.deepEqual(classi(fasi(sc("Da correggere", 10, { ...tutti, deposito: null }))), ["completata", "attuale", "non-assegnata"]);
  assert.deepEqual(classi(fasi(sc("Da depositare", -3, { ...tutti, deposito: null }))), ["completata", "completata", "scaduta"]);
  assert.equal(fasi({ tipo: "udienza", stato: "Pronta", data: oggi(), incarichi: {} }), "");
});

test("etichette: chi manca, scritto per esteso", () => {
  assert.equal(nonAssegnate(sc("Da depositare", 3, { ...tutti, deposito: null })), "Deposito non assegnato");
  assert.equal(nonAssegnate(sc("In elaborazione", 3, { ...tutti, redattore: null })), "Redazione non assegnata");
  assert.equal(nonAssegnate(sc("In elaborazione", 3, { redattore: p("Avv. A"), correttore: null, deposito: null })), "Correzione e deposito non assegnati");
  assert.equal(nonAssegnate(sc("Da iniziare", 3, {})), "Non assegnata");
  assert.equal(nonAssegnate(sc("Depositato", 3, {})), "");
});
