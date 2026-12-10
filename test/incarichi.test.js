// ─────────────────────────────────────────────────────────────
// TEST DEGLI INCARICHI: redattore, correttore, deposito (udienze: chi la segue)
//  • il catalogo decide le persone per ogni atto
//  • si assegnano da sole alle scadenze nuove (chi inserisce può cambiarle)
//  • lo stato dice di chi è il turno: «Tocca a te»
// ─────────────────────────────────────────────────────────────
const test = require("node:test");
const assert = require("node:assert/strict");
const { avviaApp, accedi, apri, invia } = require("./aiuto");
const { oggi, aggiungiGiorni } = require("../src/dominio/date");
const { generaPromemoria } = require("../src/servizi/promemoria");
const { migraIncarichi } = require("../src/db/database");

const id = (db, nomeUtente) => db.prepare("SELECT id FROM utenti WHERE nome_utente = ?").get(nomeUtente).id;
const atto = (db, nome) => db.prepare("SELECT * FROM atti WHERE nome = ?").get(nome);
const ultima = (db) => db.prepare("SELECT * FROM scadenze ORDER BY id DESC").get();
const incarichiDi = (db, sid) => Object.fromEntries(db.prepare("SELECT compito, utente_id FROM incarichi WHERE scadenza_id = ?").all(sid)
  .map((r) => [r.compito, r.utente_id]));
const notificheDi = (db, nomeUtente, sid) =>
  db.prepare("SELECT testo FROM notifiche WHERE utente_id = ? AND scadenza_id = ? ORDER BY id").all(id(db, nomeUtente), sid).map((n) => n.testo);
const RICORSO = "Ricorso avverso diniego di protezione internazionale";

// L'Admin indica nel catalogo chi si occupa del ricorso: Esposito redige, Migliaccio corregge, Carlomusto deposita
async function prepara(t) {
  const app = await avviaApp(t, { conDati: true });
  const admin = (await accedi(app.indirizzo, "d.carlomusto")).cookie;
  const a = atto(app.db, RICORSO);
  const r = await invia(app.indirizzo, `/admin/impostazioni/atti/${a.id}`, admin, {
    nome: a.nome, materia: a.materia, tipo: a.tipo, evento: a.evento, direzione: a.direzione, giorni: String(a.giorni),
    feriale: a.sospensione_feriale ? "1" : "", proroga: a.sposta_giorno_utile ? "1" : "", promemoria: a.promemoria, attivo: "1",
    incarico_redattore: id(app.db, "g.esposito"), incarico_correttore: id(app.db, "l.migliaccio"), incarico_deposito: id(app.db, "d.carlomusto"),
  });
  assert.equal(r.status, 302);
  return { ...app, admin };
}
const nuovoRicorso = (db, extra = []) => [
  ["tipo", "scadenza"], ["atto", atto(db, RICORSO).id], ["cliente", "Cliente di prova"], ["data_evento", aggiungiGiorni(oggi(), -2)], ...extra];

test("il catalogo decide chi se ne occupa: salvato nell'atto, nello storico dell'atto e nel registro", async (t) => {
  const { db } = await prepara(t);
  const a = atto(db, RICORSO);
  assert.deepEqual([a.redattore_id, a.correttore_id, a.deposito_id], [id(db, "g.esposito"), id(db, "l.migliaccio"), id(db, "d.carlomusto")]);
  assert.match(db.prepare("SELECT testo FROM atti_versioni WHERE atto_id = ? ORDER BY id DESC").get(a.id).testo, /^Chi se ne occupa · redattore: nessuno → Avv\. Giulia Esposito/);
  assert.ok(db.prepare("SELECT 1 FROM registro WHERE dettaglio LIKE ?").get(`Atto «${RICORSO}», chi se ne occupa:%`));
});

test("nuova scadenza: le persone del catalogo si assegnano da sole; chi è di turno lo sa subito", async (t) => {
  const { db, indirizzo } = await prepara(t);
  const editor = (await accedi(indirizzo, "l.migliaccio")).cookie;
  await invia(indirizzo, "/scadenze", editor, nuovoRicorso(db));
  const s = ultima(db);
  assert.deepEqual(incarichiDi(db, s.id), { redattore: id(db, "g.esposito"), correttore: id(db, "l.migliaccio"), deposito: id(db, "d.carlomusto") });
  assert.ok(db.prepare("SELECT 1 FROM storico WHERE scadenza_id = ? AND testo LIKE 'Incarichi dal catalogo · Redattore: Avv. Giulia Esposito%'").get(s.id));
  // «Da iniziare»: tocca al redattore
  assert.match(notificheDi(db, "g.esposito", s.id)[0], /sei redattore · tocca a te: preparare la bozza/);
  assert.match(notificheDi(db, "d.carlomusto", s.id)[0], /sei deposito$/);
  assert.equal(notificheDi(db, "l.migliaccio", s.id).length, 0); // l'ha inserita lui
});

test("senza JavaScript (nessun incarico inviato) valgono comunque le persone del catalogo", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  await invia(indirizzo, "/scadenze", admin, nuovoRicorso(db));
  assert.equal(incarichiDi(db, ultima(db).id).redattore, id(db, "g.esposito"));
});

test("chi inserisce può cambiarle: vale la sua scelta, anche lasciare un incarico vuoto", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  await invia(indirizzo, "/scadenze", admin, nuovoRicorso(db, [
    ["incarichi_toccati", "1"], ["incarico_redattore", id(db, "l.romano")], ["incarico_correttore", ""], ["incarico_deposito", id(db, "d.carlomusto")]]));
  const s = ultima(db);
  assert.deepEqual(incarichiDi(db, s.id), { redattore: id(db, "l.romano"), deposito: id(db, "d.carlomusto") });
  assert.ok(db.prepare("SELECT 1 FROM storico WHERE scadenza_id = ? AND testo LIKE 'Incarichi · %'").get(s.id));
});

test("chi è disattivato nel catalogo viene saltato: quell'incarico resta da assegnare", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  db.prepare("UPDATE utenti SET attivo = 0 WHERE nome_utente = 'g.esposito'").run();
  await invia(indirizzo, "/scadenze", admin, nuovoRicorso(db));
  const s = ultima(db);
  assert.equal(incarichiDi(db, s.id).redattore, undefined);
  assert.match(await (await apri(indirizzo, "/scadenzario?persona=nessuno", admin)).text(), /Cliente di prova/);
});

test("udienza: un solo incarico, chi la segue", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  await invia(indirizzo, "/scadenze", admin, [["tipo", "udienza"], ["cliente", "Udienza di prova"], ["attivita", "Udienza"],
    ["data", aggiungiGiorni(oggi(), 10)], ["ora", "09:00"], ["incarichi_toccati", "1"],
    ["incarico_udienza", id(db, "l.romano")], ["incarico_redattore", id(db, "g.esposito")]]);
  assert.deepEqual(incarichiDi(db, ultima(db).id), { udienza: id(db, "l.romano") });
});

test("cambio di stato: la persona di turno riceve «Tocca a te», gli altri l'avviso normale", async (t) => {
  const { db, indirizzo } = await prepara(t);
  const esposito = (await accedi(indirizzo, "g.esposito")).cookie;
  await invia(indirizzo, "/scadenze", (await accedi(indirizzo, "d.carlomusto")).cookie, nuovoRicorso(db));
  const s = ultima(db);
  // La redattrice ha finito la bozza: «Da correggere» → tocca al correttore
  await invia(indirizzo, `/scadenze/${s.id}/stato`, esposito, [["stato", "Da correggere"]]);
  assert.match(notificheDi(db, "l.migliaccio", s.id).at(-1), /^Tocca a te: correggere la bozza/);
  assert.match(notificheDi(db, "d.carlomusto", s.id).at(-1), /ha portato lo stato a «Da correggere»$/);
  // Corretta: «Da depositare» → tocca a chi deposita
  const migliaccio = (await accedi(indirizzo, "l.migliaccio")).cookie;
  await invia(indirizzo, `/scadenze/${s.id}/stato`, migliaccio, [["stato", "Da depositare"]]);
  assert.match(notificheDi(db, "d.carlomusto", s.id).at(-1), /^Tocca a te: depositare l'atto/);
  // La dashboard di Carlomusto (Admin) la mostra tra «Le mie attività»
  const dash = await (await apri(indirizzo, "/", (await accedi(indirizzo, "d.carlomusto")).cookie)).text();
  assert.match(dash.split('data-tour="mie"')[1].split("</details>")[0], /Cliente di prova/);
});

test("la scheda mostra i tre incarichi e chi è di turno; solo Admin ed Editor vedono «Cambia»", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  await invia(indirizzo, "/scadenze", admin, nuovoRicorso(db));
  const s = ultima(db);
  const perAdmin = await (await apri(indirizzo, `/scadenze/${s.id}`, admin)).text();
  assert.match(perAdmin, /Redattore · prepara la bozza/);
  assert.match(perAdmin, /Correttore · corregge la bozza/);
  assert.match(perAdmin, /Deposito · deposita l'atto/);
  assert.match(perAdmin, /Prossimo intervento/);
  assert.match(perAdmin, /action="\/scadenze\/\d+\/incarico"/);
  const perEsposito = await (await apri(indirizzo, `/scadenze/${s.id}`, (await accedi(indirizzo, "g.esposito")).cookie)).text();
  assert.match(perEsposito, /Tocca a te/);
  assert.doesNotMatch(perEsposito, /\/incarico"/);
});

test("scaduta: l'avviso va a chi è di turno, non a tutti", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  await invia(indirizzo, "/scadenze", admin, nuovoRicorso(db));
  const s = ultima(db);
  db.prepare("UPDATE scadenze SET data = ?, stato = 'Da correggere' WHERE id = ?").run(aggiungiGiorni(oggi(), -1), s.id);
  generaPromemoria(db);
  assert.ok(notificheDi(db, "l.migliaccio", s.id).some((n) => /^Scaduta da 1 giorno/.test(n)));
  assert.ok(!notificheDi(db, "g.esposito", s.id).some((n) => /^Scaduta/.test(n)));
});

test("le scadenze di prima (squadra con referente) diventano incarichi", async (t) => {
  const { db } = await avviaApp(t, { conDati: true });
  // Una scadenza "vecchio stile": squadra di due, referente il secondo
  const sid = Number(db.prepare(`INSERT INTO scadenze (tipo, cliente, attivita, data, stato, referente_id, creata)
    VALUES ('scadenza', 'Vecchia', 'Atto', '2027-01-10', 'Da iniziare', ?, 0)`).run(id(db, "m.deluca")).lastInsertRowid);
  db.prepare("INSERT INTO squadre (scadenza_id, utente_id) VALUES (?, ?), (?, ?)").run(sid, id(db, "d.carlomusto"), sid, id(db, "m.deluca"));
  assert.equal(migraIncarichi(db), 1);
  assert.deepEqual(incarichiDi(db, sid), { redattore: id(db, "m.deluca"), correttore: id(db, "d.carlomusto") });
  assert.equal(migraIncarichi(db), 0); // una volta sola
});

test("dashboard: «Assegna» solo per chi può cambiare gli incarichi; gli altri vedono «Apri»", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  // Una scadenza in «Da correggere» senza correttore: manca chi deve fare il prossimo passo.
  // Il redattore è g.esposito (collaboratrice), che la vede nella sua dashboard.
  await invia(indirizzo, "/scadenze", admin, [...nuovoRicorso(db), ["incarichi_toccati", "1"],
    ["incarico_redattore", id(db, "g.esposito")], ["incarico_correttore", ""], ["incarico_deposito", ""]]);
  const s = ultima(db);
  db.prepare("UPDATE scadenze SET stato = 'Da correggere' WHERE id = ?").run(s.id);
  const perAdmin = await (await apri(indirizzo, "/", admin)).text();
  assert.match(perAdmin, />Assegna</);
  const perEsposito = await (await apri(indirizzo, "/", (await accedi(indirizzo, "g.esposito")).cookie)).text();
  assert.match(perEsposito, /Cliente di prova/);
  assert.doesNotMatch(perEsposito, />Assegna</);
});

test("dashboard: un'udienza passata non è «scaduta» ma ha l'esito da registrare, con «Tenuta» a portata di mano", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  await invia(indirizzo, "/scadenze", admin, [["tipo", "udienza"], ["cliente", "Udienza passata"], ["attivita", "Udienza di prova"],
    ["data", aggiungiGiorni(oggi(), -5)], ["ora", "09:00"], ["incarichi_toccati", "1"], ["incarico_udienza", id(db, "l.romano")]]);
  const s = ultima(db);
  const pagina = await (await apri(indirizzo, "/", admin)).text();
  assert.match(pagina, /Esito da registrare/);
  assert.doesNotMatch(pagina.split('data-elenco="scadute"')[1].split('data-elenco=')[0], /Udienza passata/);
  assert.match(pagina, new RegExp(`action="/scadenze/${s.id}/stato" data-rapido><input type="hidden" name="stato" value="Tenuta">`));
  // Romano, che segue l'udienza, la segna come tenuta
  const romano = (await accedi(indirizzo, "l.romano")).cookie;
  await invia(indirizzo, `/scadenze/${s.id}/stato`, romano, [["stato", "Tenuta"]]);
  assert.equal(db.prepare("SELECT stato FROM scadenze WHERE id = ?").get(s.id).stato, "Tenuta");
});

test("dashboard personale: ogni attività compare una volta sola tra le priorità", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  // Un'udienza domani che segue Romano: «tocca a lui» ed è imminente, ma deve comparire una volta
  await invia(indirizzo, "/scadenze", admin, [["tipo", "udienza"], ["cliente", "Una volta sola"], ["attivita", "Udienza"],
    ["data", aggiungiGiorni(oggi(), 1)], ["ora", "10:15"], ["incarichi_toccati", "1"], ["incarico_udienza", id(db, "l.romano")]]);
  const romano = (await accedi(indirizzo, "l.romano")).cookie;
  const pagina = await (await apri(indirizzo, "/", romano)).text();
  const priorita = pagina.split('data-elenco="prio"')[1].split('data-elenco="tocca"')[0];
  assert.equal(priorita.match(/class="tit"[^>]*>Una volta sola/g).length, 1);
});

test("i promemoria automatici superati si segnano da soli come letti, i messaggi dei colleghi no", async (t) => {
  const { db, indirizzo, admin } = await prepara(t);
  await invia(indirizzo, "/scadenze", admin, [...nuovoRicorso(db), ["incarichi_toccati", "1"],
    ["incarico_redattore", ""], ["incarico_correttore", ""], ["incarico_deposito", ""]]);
  const s = ultima(db);
  const { notifica } = require("../src/db/notifiche");
  notifica(db, { utenti: [id(db, "d.carlomusto")], scadenzaId: s.id, tipo: "promemoria", testo: "Da assegnare · Promemoria di prova", chiave: "prova@1" });
  notifica(db, { utenti: [id(db, "d.carlomusto")], scadenzaId: s.id, testo: "Un messaggio di un collega" });
  const daLeggere = () => db.prepare("SELECT testo FROM notifiche WHERE scadenza_id = ? AND utente_id = ? AND letta IS NULL").all(s.id, id(db, "d.carlomusto")).map((r) => r.testo);
  assert.ok(daLeggere().includes("Da assegnare · Promemoria di prova"));
  // Si assegna il redattore: la pratica ha di nuovo chi deve fare il prossimo passo
  await invia(indirizzo, `/scadenze/${s.id}/incarico`, admin, [["compito", "redattore"], ["utente", id(db, "g.esposito")]]);
  assert.ok(!daLeggere().includes("Da assegnare · Promemoria di prova"));
  assert.ok(daLeggere().includes("Un messaggio di un collega"));
});
