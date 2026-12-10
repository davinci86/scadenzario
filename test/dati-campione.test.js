// I dati campione: si inseriscono distribuiti sulle persone e si tolgono senza toccare i dati veri.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
require("./aiuto");
const { apriDatabase } = require("../src/db/database");
const { inserisciUtentiDiProva, inserisciDatiDiProva } = require("../src/db/seed");
const { inserisci, togli } = require("../src/strumenti/dati-campione");
const { statisticheStudio } = require("../src/db/statistiche");

test("dati campione: dentro e fuori, i dati veri restano", (t) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "scad-camp-")), "prova.db");
  const db = apriDatabase(file);
  inserisciUtentiDiProva(db);
  inserisciDatiDiProva(db);
  const veri = db.prepare("SELECT COUNT(*) n FROM scadenze").get().n;
  db.close();
  t.mock.method(console, "log", () => {});
  inserisci(file);
  let d = apriDatabase(file);
  const campione = d.prepare("SELECT COUNT(*) n FROM scadenze WHERE fascicolo LIKE 'CAMP-%'").get().n;
  assert.ok(campione > 400);
  assert.ok(statisticheStudio(d, 12).chiuse > 250);
  assert.ok(d.prepare("SELECT COUNT(DISTINCT utente_id) n FROM incarichi").get().n >= 4);
  d.close();
  togli(file);
  d = apriDatabase(file);
  assert.equal(d.prepare("SELECT COUNT(*) n FROM scadenze").get().n, veri);
  assert.equal(d.prepare("SELECT COUNT(*) n FROM storico s LEFT JOIN scadenze x ON x.id = s.scadenza_id WHERE x.id IS NULL").get().n, 0);
  d.close();
});
