// ─────────────────────────────────────────────────────────────
// PROMEMORIA
// Il server, ogni pochi minuti, passa in rassegna le scadenze aperte
// e crea i promemoria dovuti. Grazie alla "chiave" ogni promemoria
// nasce una volta sola, anche se il controllo gira cento volte.
//
// Le regole decise insieme:
//  • scadenze e adempimenti: i giorni del loro atto (es. 15, 7, 3, 1),
//    oppure quelli predefiniti; il giorno prima è SEMPRE attivo.
//    Si avvisa solo per la soglia più vicina (niente raffiche).
//  • i promemoria vanno a tutte le persone con un incarico.
//  • scadenza superata: avviso a chi è di turno (es. il correttore se è
//    «Da correggere»).
//  • udienze: a 48 e a 24 ore.
//  • se manca chi è di turno (da assegnare): i promemoria arrivano anche
//    ad Admin ed Editor, con «Da assegnare».
//  • fascicoli fuori dall'archivio da troppo tempo (Tappa 4): avviso a chi li ha.
// I promemoria arrivano anche via email, senza nomi di clienti.
// ─────────────────────────────────────────────────────────────
const config = require("../config");
const { elencoScadenze } = require("../db/scadenze");
const { notifica } = require("../db/notifiche");
const { accodaEmail } = require("./email");
const { giorniDaOggi, oggi, formatta } = require("../dominio/date");
const { fuoriArchivio, giorniFuori, link } = require("../db/fascicoli");
const { leggiImpostazioni } = require("./impostazioni");

function sogliePromemoria(db, s) {
  let giorni = leggiImpostazioni(db).promemoriaPredefiniti;
  if (s.atto_id) {
    const atto = db.prepare("SELECT promemoria FROM atti WHERE id = ?").get(s.atto_id);
    if (atto) giorni = atto.promemoria.split(",").map(Number).filter((n) => n > 0);
  }
  return [...new Set([...giorni, 1])].sort((a, b) => a - b); // il giorno prima sempre
}

const quando = (g) => (g === 0 ? "oggi" : g === 1 ? "domani" : `tra ${g} giorni`);

function generaPromemoria(db, giorno = oggi()) {
  const gestori = db.prepare("SELECT id FROM utenti WHERE attivo = 1 AND ruolo IN ('admin', 'editor')").all().map((u) => u.id);
  // Chi è disattivato non riceve promemoria: se era lui di turno,
  // l'attività è trattata come "da assegnare".
  const attivi = new Set(db.prepare("SELECT id FROM utenti WHERE attivo = 1").all().map((u) => u.id));
  let creati = 0;

  for (const s of elencoScadenze(db, {})) {
    const g = giorniDaOggi(s.data, giorno);
    const squadraAttiva = s.squadra.filter((p) => attivi.has(p.id)).map((p) => p.id);
    const daAssegnare = !!s.turno && !attivi.has(s.diTurno?.id);
    // Chi riceve: chi ha un incarico; se manca chi è di turno, anche Admin ed Editor
    const extra = daAssegnare ? gestori.filter((id) => !squadraAttiva.includes(id)) : [];
    const invia = (testo, chiave, perEmail) => {
      const ricevuta = [
        ...notifica(db, { utenti: squadraAttiva, scadenzaId: s.id, testo, tipo: "promemoria", chiave }),
        ...notifica(db, { utenti: extra, scadenzaId: s.id, testo: "Da assegnare · " + testo, tipo: "promemoria", chiave }),
      ];
      for (const id of ricevuta) accodaEmail(db, id, perEmail);
      creati += ricevuta.length;
    };

    if (s.tipo === "udienza") {
      for (const ore of leggiImpostazioni(db).promemoriaUdienzeOre) {
        if (g >= 0 && g <= Math.ceil(ore / 24)) {
          invia(`Promemoria ${ore} ore: udienza ${quando(g)}${s.ora ? " alle " + s.ora : ""}`,
            `udienza-${ore}@${s.id}@${s.data}`,
            `Hai un'udienza ${quando(g)} (${formatta(s.data)}${s.ora ? " ore " + s.ora : ""}).`);
        }
      }
      continue;
    }

    if (g < 0) {
      // Scaduta: avviso a chi è di turno; se manca, a chi ha un incarico e ad Admin ed Editor
      const a = daAssegnare ? [...new Set([...squadraAttiva, ...gestori])] : [s.diTurno.id];
      const ricevuta = notifica(db, { utenti: a, scadenzaId: s.id, tipo: "promemoria", chiave: `scaduta@${s.id}@${s.data}`,
        testo: `${daAssegnare ? "Da assegnare · " : ""}Scaduta da ${-g} ${-g === 1 ? "giorno" : "giorni"}, stato ancora «${s.stato}»` });
      for (const id of ricevuta) accodaEmail(db, id, `Hai una scadenza superata del ${formatta(s.data)} non ancora chiusa.`);
      creati += ricevuta.length;
      continue;
    }

    const soglia = sogliePromemoria(db, s).find((x) => x >= g);
    if (soglia === undefined) continue;
    invia(g === 0 ? "Scade oggi" : g === 1 ? "Scade domani" : `Scade tra ${g} giorni`,
      `soglia-${soglia}@${s.id}@${s.data}`,
      `Hai una scadenza ${quando(g)} (${formatta(s.data)}).`);
  }

  // Fascicoli fuori dall'archivio da troppo tempo: un avviso a chi li ha in mano.
  // La chiave contiene "dal": se il fascicolo torna e riesce, l'avviso potrà ripartire.
  for (const f of fuoriArchivio(db)) {
    if (f.stato !== "consultazione" || !attivi.has(f.chi_id)) continue;
    const g = giorniFuori(f);
    if (g < leggiImpostazioni(db).giorniFascicoloFuori) continue;
    const ricevuta = notifica(db, {
      utenti: [f.chi_id], tipo: "promemoria", link: link(f.numero), chiave: `fasc@${f.numero}@${f.dal}`,
      testo: `Hai il fascicolo ${f.numero} da ${g} giorni: se non ti serve, rimettilo in archivio`,
    });
    for (const id of ricevuta) accodaEmail(db, id, `Hai un fascicolo fuori dall'archivio da ${g} giorni.`);
    creati += ricevuta.length;
  }
  return creati;
}

module.exports = { generaPromemoria, sogliePromemoria };
