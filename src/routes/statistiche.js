// ─────────────────────────────────────────────────────────────
// LA PAGINA DELLE STATISTICHE
// Chi vede cosa (come deciso con lo studio):
//   • Admin e titolari: le statistiche di tutto lo studio e, scegliendo
//     un nome, quelle di qualsiasi persona;
//   • tutti gli altri: solo le proprie. Un indirizzo con ?persona= di
//     un altro viene ignorato: si vedono comunque le proprie.
// ─────────────────────────────────────────────────────────────
const express = require("express");
const { richiediAccesso } = require("../auth/permessi");
const { PERIODI, statisticheStudio, statistichePersona } = require("../db/statistiche");
const { utentiAttivi } = require("../db/scadenze");
const { paginaStatistiche } = require("../views/statistiche");

const vedeTutto = (u) => u.ruolo === "admin" || !!u.titolare;

function rotteStatistiche(db) {
  const router = express.Router();
  router.get("/statistiche", richiediAccesso, (req, res) => {
    const u = req.utente;
    const mesi = PERIODI.includes(Number(req.query.mesi)) ? Number(req.query.mesi) : 6;
    const tutto = vedeTutto(u);
    const persone = tutto ? utentiAttivi(db) : [];
    let persona = null;
    if (!tutto) persona = { id: u.id, nome: u.nome };
    else if (req.query.persona) persona = persone.find((p) => p.id === Number(req.query.persona)) ?? null;
    // I filtri della tabella per persona (solo vista dello studio): fase e materia
    const filtri = {
      compito: ["redattore", "correttore", "deposito"].includes(req.query.fase) ? req.query.fase : null,
      materia: typeof req.query.materia === "string" && req.query.materia ? req.query.materia.slice(0, 80) : null,
    };
    const dati = persona ? { persona: statistichePersona(db, mesi, persona.id) } : { studio: statisticheStudio(db, mesi, filtri) };
    res.send(paginaStatistiche(u, { ...dati, mesi, tutto, persone, scelta: persona, filtri }));
  });
  return router;
}

module.exports = { rotteStatistiche, vedeTutto };
