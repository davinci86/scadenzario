// ─────────────────────────────────────────────────────────────
// ROTTE DEI BACKUP (solo Admin)
//   GET  /admin/backup                   la pagina (?tipo=… per filtrare)
//   POST /admin/backup                   "Fai un backup adesso"
//   POST /admin/backup/durata            per quanto tenerli
//   GET  /admin/backup/ripristina?nome=  la conferma
//   POST /admin/backup/ripristina        il ripristino
//   POST /admin/backup/chiave            mostra la chiave di cifratura (con la password)
//   POST /admin/backup/chiave/imposta    usa la chiave di un server precedente
// ─────────────────────────────────────────────────────────────
const express = require("express");
const config = require("../config");
const B = require("../servizi/backup");
const { richiediRuolo } = require("../auth/permessi");
const { leggiCookie, impronta } = require("../auth/sessioni");
const { paginaBackup, paginaRipristino, paginaChiave } = require("../views/backup");
const K = require("../servizi/cifratura");
const { verificaPassword } = require("../auth/password");
const { registra } = require("../db/registro");

function rotteBackup(db) {
  const router = express.Router();
  const soloAdmin = richiediRuolo("admin");
  const torna = (res, chiave, testo) => res.redirect(`/admin/backup?${chiave}=${encodeURIComponent(testo)}`);

  router.get("/admin/backup", soloAdmin, (req, res) => {
    const filtro = ["giornaliero", "mensile", "auto", "altri"].includes(req.query.tipo) ? req.query.tipo : "";
    res.send(paginaBackup(req.utente, {
      elenco: B.elencoBackup(), stato: B.stato, durata: B.giorniDaTenere(db), spazio: B.spazioOccupato(),
      cartella: config.backup.cartella, cartellaNas: config.backup.cartellaNas, filtro, improntaChiave: K.improntaChiave(),
      fatto: String(req.query.fatto ?? "").slice(0, 300), errore: String(req.query.errore ?? "").slice(0, 300),
    }));
  });

  router.post("/admin/backup", soloAdmin, (req, res) => {
    try {
      const b = B.faiBackup(db, { tipo: "manuale", autore: req.utente.id });
      torna(res, "fatto", `Backup fatto e controllato: ${b.nome}`);
    } catch (errore) {
      torna(res, "errore", `Il backup non è riuscito: ${errore.message}`);
    }
  });

  router.post("/admin/backup/durata", soloAdmin, (req, res) => {
    const errore = B.salvaGiorniDaTenere(db, req.body ?? {}, req.utente.id);
    errore ? torna(res, "errore", errore) : torna(res, "fatto", "Durata dei backup salvata.");
  });

  router.get("/admin/backup/ripristina", soloAdmin, (req, res) => {
    const b = B.elencoBackup().find((x) => x.nome === req.query.nome);
    if (!b) return torna(res, "errore", "Backup non trovato.");
    let nelBackup = null;
    try { nelBackup = B.conteggiDelBackup(b.nome); } catch { /* lo si vedrà al ripristino */ }
    res.send(paginaRipristino(req.utente, b, B.conteggi(db), nelBackup));
  });

  router.post("/admin/backup/ripristina", soloAdmin, (req, res) => {
    if (req.body?.conferma !== "1") return torna(res, "errore", "Per ripristinare devi spuntare la conferma.");
    const esito = B.ripristina(db, req.body?.nome, { admin: req.utente, sessioneAdmin: impronta(leggiCookie(req)) });
    if (typeof esito === "string") return torna(res, "errore", esito);
    torna(res, "fatto", `Ripristino fatto. La copia di com'era prima è «${esito.prima.nome}»: se serve, puoi ripristinare quella.`);
  });

  // ── La chiave di cifratura ──
  const passwordGiusta = (req) => verificaPassword(String(req.body?.password ?? ""),
    db.prepare("SELECT password_hash FROM utenti WHERE id = ?").get(req.utente.id).password_hash);

  router.post("/admin/backup/chiave", soloAdmin, (req, res) => {
    if (!passwordGiusta(req)) {
      registra(db, req.utente.id, "Backup", "Richiesta di vedere la chiave di cifratura: password sbagliata");
      return torna(res, "errore", "Password non corretta: la chiave non è stata mostrata.");
    }
    registra(db, req.utente.id, "Backup", "Mostrata la chiave di cifratura (per conservarla)");
    res.setHeader("Cache-Control", "no-store");
    res.send(paginaChiave(req.utente, { chiave: K.chiaveInTesto(), impronta: K.improntaChiave() }));
  });

  router.post("/admin/backup/chiave/imposta", soloAdmin, (req, res) => {
    if (req.body?.conferma !== "1") return torna(res, "errore", "Per sostituire la chiave devi spuntare la conferma.");
    if (!passwordGiusta(req)) return torna(res, "errore", "Password non corretta: la chiave non è stata cambiata.");
    const prima = K.improntaChiave();
    const errore = K.impostaChiave(req.body?.chiave);
    if (errore) return torna(res, "errore", errore);
    registra(db, req.utente.id, "Backup", `Chiave di cifratura sostituita (impronta ${prima} → ${K.improntaChiave()})`);
    torna(res, "fatto", `Chiave sostituita: impronta ${K.improntaChiave()}. Ora i backup del server precedente si possono aprire.`);
  });

  return router;
}

module.exports = { rotteBackup };
