// ─────────────────────────────────────────────────────────────
// ROTTE DELLE IMPOSTAZIONI (solo Admin)
//   GET  /admin/impostazioni                    catalogo (?scheda=festivita | valori | sicurezza | posta)
//   GET  /admin/impostazioni/atti/nuovo         modulo per un nuovo atto
//   POST /admin/impostazioni/atti               crea l'atto
//   GET  /admin/impostazioni/atti/:id           modulo di un atto
//   POST /admin/impostazioni/atti/:id           salva; se cambia la regola → "Modifica dei termini"
//   GET  /admin/impostazioni/atti/:id/cambio    la pagina con motivo, da quando, anteprima
//   POST /admin/impostazioni/atti/:id/cambio    applica (dopo un backup)
//   POST /admin/impostazioni/chiusure           aggiunge una chiusura
//   POST /admin/impostazioni/chiusure/togli     toglie una chiusura
//   POST /admin/impostazioni/valori             valori predefiniti
//   POST /admin/impostazioni/sicurezza          cambio periodico della password
//   POST /admin/impostazioni/posta              posta in uscita (server, modalità)
//   POST /admin/impostazioni/posta/prova        manda subito un'email di prova
//   POST /admin/impostazioni/posta/coda/svuota  toglie dalla coda le email in attesa
//   GET  /api/regola                            anteprima a parole mentre si compila un atto
// ─────────────────────────────────────────────────────────────
const express = require("express");
const C = require("../db/catalogo");
const { trovaAtto, aRegola, chiusure } = require("../db/atti");
const { regolaAParole, calcolaTermine, FESTE_FISSE, pasqua } = require("../dominio/termini");
const D = require("../dominio/date");
const { leggiImpostazioni, salvaImpostazioni, salvaSicurezza } = require("../servizi/impostazioni");
const { faiBackup } = require("../servizi/backup");
const P = require("../servizi/posta");
const { richiediRuolo } = require("../auth/permessi");
const V = require("../views/impostazioni");
const Cat = require("../db/categorie");
const { utentiAttivi } = require("../db/scadenze");

function rotteImpostazioni(db) {
  const router = express.Router();
  const soloAdmin = richiediRuolo("admin");
  const messaggi = (req) => ({ fatto: String(req.query.fatto ?? "").slice(0, 300), errore: String(req.query.errore ?? "").slice(0, 300) });
  const vai = (res, dove, chiave, testo) => res.redirect(`${dove}${dove.includes("?") ? "&" : "?"}${chiave}=${encodeURIComponent(testo)}`);

  // Un atto con il numero di scadenze aperte e lo storico (o null)
  const atto = (id) => C.elencoCatalogo(db).find((a) => a.id === Number(id)) ?? null;

  router.get("/admin/impostazioni", soloAdmin, (req, res) => {
    if (req.query.scheda === "festivita") {
      const anno = Number(D.oggi().slice(0, 4));
      const pasquetta = (a) => { const p = pasqua(a); p.setUTCDate(p.getUTCDate() + 1); return D.aTesto(p).split("-").reverse().join("/"); };
      const feste = [
        ...Object.entries(FESTE_FISSE).map(([mg, nome]) => [mg.split("-").reverse().join("/"), nome]),
        [pasquetta(anno), "Lunedì dell'Angelo"], [pasquetta(anno + 1), "Lunedì dell'Angelo"],
      ];
      return res.send(V.paginaFestivita(req.utente, { chiusure: C.elencoChiusure(db), inChiusura: C.scadenzeInChiusura(db), feste, ...messaggi(req) }));
    }
    if (req.query.scheda === "categorie") {
      return res.send(V.paginaCategorie(req.utente, { categorie: Cat.elencoCategorie(db), ...messaggi(req) }));
    }
    if (req.query.scheda === "sicurezza") return res.send(V.paginaSicurezza(req.utente, { imp: leggiImpostazioni(db), ...messaggi(req) }));
    if (req.query.scheda === "posta") return res.send(V.paginaPosta(req.utente, { posta: P.leggiPosta(db), coda: P.statoCoda(db), ...messaggi(req) }));
    if (req.query.scheda === "valori") return res.send(V.paginaValori(req.utente, { imp: leggiImpostazioni(db), ...messaggi(req) }));
    res.send(V.paginaCatalogo(req.utente, { atti: C.elencoCatalogo(db), ...messaggi(req) }));
  });

  // ── Atti ──
  router.get("/admin/impostazioni/atti/nuovo", soloAdmin, (req, res) => {
    res.send(V.paginaAtto(req.utente, null, { materie: Cat.categorie(db), persone: utentiAttivi(db) }));
  });
  router.post("/admin/impostazioni/atti", soloAdmin, (req, res) => {
    const { dati, errori } = C.controllaAtto(req.body);
    if (dati.materia && !Cat.trova(db, dati.materia)) errori.push("Scegli una categoria dell'elenco.");
    else if (dati.materia) dati.materia = Cat.trova(db, dati.materia);
    if (errori.length) return res.status(400).send(V.paginaAtto(req.utente, null, { valori: req.body, errori, materie: Cat.categorie(db), persone: utentiAttivi(db) }));
    const nuovoId = C.creaAtto(db, dati, req.utente.id);
    C.salvaIncarichiAtto(db, C.elencoCatalogo(db).find((x) => x.id === nuovoId), req.body, req.utente.id, { nuovo: true });
    vai(res, "/admin/impostazioni", "fatto", `Atto «${dati.nome}» creato: è già disponibile nell'inserimento delle scadenze.`);
  });

  router.get("/admin/impostazioni/atti/:id", soloAdmin, (req, res) => {
    const a = atto(req.params.id);
    if (!a) return vai(res, "/admin/impostazioni", "errore", "Atto non trovato.");
    res.send(V.paginaAtto(req.utente, a, { materie: Cat.categorie(db), persone: utentiAttivi(db) }));
  });
  router.post("/admin/impostazioni/atti/:id", soloAdmin, (req, res) => {
    const a = atto(req.params.id);
    if (!a) return vai(res, "/admin/impostazioni", "errore", "Atto non trovato.");
    const { dati, errori } = C.controllaAtto(req.body);
    if (dati.materia && !Cat.trova(db, dati.materia)) errori.push("Scegli una categoria dell'elenco.");
    else if (dati.materia) dati.materia = Cat.trova(db, dati.materia);
    if (errori.length) return res.status(400).send(V.paginaAtto(req.utente, a, { valori: req.body, errori, materie: Cat.categorie(db), persone: utentiAttivi(db) }));
    const cambi = C.aggiornaDatiAtto(db, a, dati, req.utente.id);
    cambi.push(...C.salvaIncarichiAtto(db, a, req.body, req.utente.id));
    if (C.regolaCambia(a, dati)) {
      // La regola cambia: prima di applicarla serve sapere perché e da quando
      const q = new URLSearchParams({ evento: dati.evento, direzione: dati.direzione, giorni: dati.giorni,
        sospensione_feriale: dati.sospensione_feriale, sposta_giorno_utile: dati.sposta_giorno_utile });
      return res.redirect(`/admin/impostazioni/atti/${a.id}/cambio?${q}`);
    }
    vai(res, "/admin/impostazioni", "fatto", cambi.length ? `Atto «${dati.nome}» aggiornato.` : "Nessuna modifica.");
  });

  // ── Modifica dei termini ──
  // La nuova regola arriva dai campi (nell'indirizzo o nel modulo): la controlliamo come un atto
  const nuovaRegola = (a, campi) => C.controllaAtto({
    nome: a.nome, materia: a.materia, tipo: a.tipo, promemoria: a.promemoria, attivo: "1",
    evento: campi.evento, direzione: campi.direzione, giorni: campi.giorni,
    feriale: String(campi.sospensione_feriale) === "1" ? "1" : "", proroga: String(campi.sposta_giorno_utile) === "1" ? "1" : "",
  });
  const paginaCambio = (req, a, nuovo, valori, errori) => V.paginaCambio(req.utente, a, nuovo, {
    prima: regolaAParole(aRegola(a)), dopo: regolaAParole(aRegola(nuovo)),
    interessate: C.scadenzeInteressate(db, a, aRegola(nuovo)), valori, errori,
  });

  router.get("/admin/impostazioni/atti/:id/cambio", soloAdmin, (req, res) => {
    const a = atto(req.params.id);
    if (!a) return vai(res, "/admin/impostazioni", "errore", "Atto non trovato.");
    const { dati, errori } = nuovaRegola(a, req.query);
    if (errori.length || !C.regolaCambia(a, dati)) return res.redirect(`/admin/impostazioni/atti/${a.id}`);
    res.send(paginaCambio(req, a, dati, {}, []));
  });

  router.post("/admin/impostazioni/atti/:id/cambio", soloAdmin, (req, res) => {
    const a = atto(req.params.id);
    if (!a) return vai(res, "/admin/impostazioni", "errore", "Atto non trovato.");
    const { dati, errori: erroriRegola } = nuovaRegola(a, req.body ?? {});
    if (erroriRegola.length) return vai(res, `/admin/impostazioni/atti/${a.id}`, "errore", erroriRegola.join(" "));
    if (!C.regolaCambia(a, dati)) return vai(res, "/admin/impostazioni", "fatto", "La regola è già questa: nessuna modifica.");
    const { scelta, errori } = C.controllaCambio(req.body);
    if (errori.length) return res.status(400).send(paginaCambio(req, a, dati, req.body, errori));
    // Prima di toccare le scadenze: un backup. Se non riesce, non si procede.
    try {
      faiBackup(db, { tipo: "prima-di-modifica", autore: req.utente.id });
    } catch (errore) {
      return res.status(500).send(paginaCambio(req, a, dati, req.body, [`Il backup di sicurezza non è riuscito (${errore.message}): la modifica non è stata applicata.`]));
    }
    const n = C.applicaCambio(db, a, dati, scelta, req.utente.id);
    vai(res, "/admin/impostazioni", "fatto", `Termini di «${a.nome}» aggiornati: ${n} ${n === 1 ? "scadenza ricalcolata" : "scadenze ricalcolate"}. Prima è stato fatto un backup.`);
  });

  // Anteprima a parole della regola mentre si compila il modulo di un atto
  router.get("/api/regola", soloAdmin, (req, res) => {
    const { dati, errori } = C.controllaAtto({ ...req.query, nome: "anteprima", materia: "x", tipo: "scadenza", attivo: "1", promemoria: "" });
    if (errori.length) return res.json({ testo: "", esempio: "Indica i giorni per vedere un esempio." });
    const regola = aRegola(dati);
    const evento = regola.direzione === "ritroso" ? D.aggiungiGiorni(D.oggi(), 40) : D.oggi();
    const r = calcolaTermine(evento, regola, chiusure(db));
    res.json({
      testo: regolaAParole(regola),
      esempio: `Esempio: con decorrenza ${D.formatta(evento)}, il termine cade ${D.formatta(r.data)}` +
        (r.spostamenti.length ? ` (spostato: il ${D.formatta(r.spostamenti[0].data)} era ${r.spostamenti[0].motivo})` : "") +
        (r.giorniAgostoSaltati ? `, esclusi ${r.giorniAgostoSaltati} giorni di agosto` : "") + ".",
    });
  });

  // ── Categorie ──
  router.post("/admin/impostazioni/categorie/nuova", soloAdmin, (req, res) => {
    const errore = Cat.creaCategoria(db, req.body?.nome, req.utente.id);
    vai(res, "/admin/impostazioni?scheda=categorie", errore ? "errore" : "fatto", errore || "Categoria creata: ora puoi usarla negli atti del catalogo.");
  });
  router.post("/admin/impostazioni/categorie/rinomina", soloAdmin, (req, res) => {
    const errore = Cat.rinominaCategoria(db, req.body?.nome, req.body?.nuovo, req.utente.id);
    vai(res, "/admin/impostazioni?scheda=categorie", errore ? "errore" : "fatto", errore || "Categoria rinominata in atti e scadenze.");
  });
  // Eliminare: prima la pagina di conferma, con la scelta della destinazione
  const paginaElimina = (req, nome, errori = []) => V.paginaEliminaCategoria(req.utente, nome, {
    contenuto: Cat.contenutoCategoria(db, nome), altre: Cat.categorie(db).filter((c) => c !== nome), errori });
  router.get("/admin/impostazioni/categorie/elimina", soloAdmin, (req, res) => {
    const nome = Cat.trova(db, req.query.nome);
    if (!nome) return vai(res, "/admin/impostazioni?scheda=categorie", "errore", "Categoria non trovata.");
    res.send(paginaElimina(req, nome));
  });
  router.post("/admin/impostazioni/categorie/elimina", soloAdmin, (req, res) => {
    const nome = Cat.trova(db, req.body?.nome);
    if (!nome) return vai(res, "/admin/impostazioni?scheda=categorie", "errore", "Categoria non trovata.");
    if (req.body?.conferma !== "1") return res.status(400).send(paginaElimina(req, nome, ["Spunta la conferma per eliminare."]));
    const errore = Cat.eliminaCategoria(db, nome, req.body?.destinazione, req.utente.id);
    if (errore) return res.status(400).send(paginaElimina(req, nome, [errore]));
    vai(res, "/admin/impostazioni?scheda=categorie", "fatto", `Categoria «${nome}» eliminata.`);
  });
  // ── Chiusure e valori predefiniti ──
  router.post("/admin/impostazioni/chiusure", soloAdmin, (req, res) => {
    const errore = C.aggiungiChiusura(db, String(req.body?.data ?? ""), req.body?.motivo, req.utente.id);
    vai(res, "/admin/impostazioni?scheda=festivita", errore ? "errore" : "fatto", errore || "Chiusura aggiunta.");
  });
  router.post("/admin/impostazioni/chiusure/togli", soloAdmin, (req, res) => {
    C.togliChiusura(db, req.body?.data, req.utente.id);
    vai(res, "/admin/impostazioni?scheda=festivita", "fatto", "Chiusura tolta.");
  });
  router.post("/admin/impostazioni/valori", soloAdmin, (req, res) => {
    const errore = salvaImpostazioni(db, req.body ?? {}, req.utente.id);
    vai(res, "/admin/impostazioni?scheda=valori", errore ? "errore" : "fatto", errore || "Valori salvati.");
  });

  router.post("/admin/impostazioni/sicurezza", soloAdmin, (req, res) => {
    const errore = salvaSicurezza(db, req.body ?? {}, req.utente.id);
    vai(res, "/admin/impostazioni?scheda=sicurezza", errore ? "errore" : "fatto", errore || "Impostazioni di sicurezza salvate.");
  });

  // ── Posta in uscita ──
  const POSTA = "/admin/impostazioni?scheda=posta";
  router.post("/admin/impostazioni/posta", soloAdmin, (req, res) => {
    const errore = P.salvaPosta(db, req.body ?? {}, req.utente.id);
    vai(res, POSTA, errore ? "errore" : "fatto", errore || "Posta in uscita salvata.");
  });
  router.post("/admin/impostazioni/posta/prova", soloAdmin, async (req, res) => {
    const indirizzo = String(req.body?.indirizzo ?? "").trim();
    const esito = await P.inviaEmailDiProva(db, indirizzo, req.utente.id);
    vai(res, POSTA, esito.ok ? "fatto" : "errore", esito.ok ? `Email di prova inviata a ${indirizzo}: controlla la casella (anche lo spam).` : esito.errore);
  });
  router.post("/admin/impostazioni/posta/coda/svuota", soloAdmin, (req, res) => {
    const n = P.svuotaCoda(db, req.utente.id);
    vai(res, POSTA, "fatto", `${n} ${n === 1 ? "email tolta" : "email tolte"} dalla coda.`);
  });

  return router;
}

module.exports = { rotteImpostazioni };
