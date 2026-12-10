// ─────────────────────────────────────────────────────────────
// SCADENZE: lettura e scrittura nel database
// Tutte le operazioni sulle tabelle scadenze, incarichi, squadre e
// storico passano da qui. Le pagine non scrivono mai SQL direttamente.
//
// Incarichi e squadra: ogni scadenza ha i suoi incarichi (redattore,
// correttore, deposito; per le udienze chi la segue). La "squadra"
// è semplicemente l'elenco delle persone che hanno almeno un incarico:
// la tabella squadre si aggiorna da sola a ogni cambio di incarico.
// ─────────────────────────────────────────────────────────────
const { CHIUSI } = require("../dominio/stati");
const { compitiDi, turnoDi } = require("../dominio/incarichi");

// Esegue più scritture "tutte o nessuna": se una fallisce, si annulla tutto.
function inTransazione(db, fn) {
  db.exec("BEGIN");
  try {
    const risultato = fn();
    db.exec("COMMIT");
    return risultato;
  } catch (errore) {
    db.exec("ROLLBACK");
    throw errore;
  }
}

// Aggiunge a ogni scadenza:
//   incarichi  { redattore: persona | null, correttore: …, deposito: … } (udienza: { udienza })
//   squadra    le persone con almeno un incarico (senza doppioni)
//   turno      l'incarico di turno in base allo stato (es. "correttore"), o null
//   diTurno    la persona di turno, o null
function conSquadre(db, righe) {
  const incarichi = db.prepare(
    `SELECT i.compito, u.id, u.nome, u.titolo, u.attivo FROM incarichi i JOIN utenti u ON u.id = i.utente_id
      WHERE i.scadenza_id = ?`
  );
  return righe.map((r) => {
    const trovati = Object.fromEntries(incarichi.all(r.id).map(({ compito, ...p }) => [compito, p]));
    const mappa = Object.fromEntries(compitiDi(r.tipo).map((c) => [c, trovati[c] ?? null]));
    const squadra = [...new Map(Object.values(mappa).filter(Boolean).map((p) => [p.id, p])).values()];
    const turno = turnoDi(r.tipo, r.stato);
    return { ...r, incarichi: mappa, squadra, turno, diTurno: turno ? mappa[turno] : null };
  });
}

// L'elenco della tabella, con i filtri scelti dall'utente.
// Ogni filtro aggiunge una condizione; i valori vanno nei "?" (mai nel testo SQL).
function elencoScadenze(db, filtri = {}) {
  const condizioni = [];
  const valori = [];

  if (!filtri.chiuse) {
    condizioni.push(`s.stato NOT IN (${CHIUSI.map(() => "?").join(", ")})`);
    valori.push(...CHIUSI);
  }
  if (filtri.tipo) { condizioni.push("s.tipo = ?"); valori.push(filtri.tipo); }
  if (filtri.stato) { condizioni.push("s.stato = ?"); valori.push(filtri.stato); }
  if (filtri.persona === "nessuno") {
    // "Da assegnare": manca la persona di turno (vedi sotto, dopo aver letto gli incarichi)
  } else if (filtri.persona) {
    condizioni.push("EXISTS (SELECT 1 FROM squadre q WHERE q.scadenza_id = s.id AND q.utente_id = ?)");
    valori.push(Number(filtri.persona));
  }
  if (filtri.daVerificare) condizioni.push("s.da_verificare = 1");
  if (filtri.q) {
    const testo = `%${filtri.q}%`;
    condizioni.push("(s.cliente LIKE ? OR s.attivita LIKE ? OR s.ufficio LIKE ? OR s.fascicolo LIKE ? OR CAST(s.id AS TEXT) = ?)");
    valori.push(testo, testo, testo, testo, filtri.q);
  }

  const dove = condizioni.length ? "WHERE " + condizioni.join(" AND ") : "";
  const righe = conSquadre(db, db.prepare(`SELECT s.* FROM scadenze s ${dove} ORDER BY s.data, s.ora, s.id`).all(...valori));
  return filtri.persona === "nessuno" ? righe.filter(daAssegnare) : righe;
}

// Da assegnare: è aperta ma nessuno (di attivo) ha l'incarico di turno (es. «Da correggere» senza correttore)
const daAssegnare = (s) => !!s.turno && !s.diTurno?.attivo;

function trovaScadenza(db, id) {
  const riga = db.prepare("SELECT * FROM scadenze WHERE id = ?").get(id);
  return riga ? conSquadre(db, [riga])[0] : null;
}

function storicoScadenza(db, id) {
  return db.prepare(
    `SELECT st.quando, st.testo, u.nome FROM storico st LEFT JOIN utenti u ON u.id = st.utente_id
      WHERE st.scadenza_id = ? ORDER BY st.id DESC`
  ).all(id);
}

function aggiungiStorico(db, scadenzaId, utenteId, testo) {
  db.prepare("INSERT INTO storico (scadenza_id, quando, utente_id, testo) VALUES (?, ?, ?, ?)")
    .run(scadenzaId, Date.now(), utenteId ?? null, testo);
}

// Crea una scadenza con i suoi incarichi ({ redattore: id, … }). Restituisce il nuovo numero.
function creaScadenza(db, dati, incarichi, utenteId) {
  return inTransazione(db, () => {
    const esito = db.prepare(
      `INSERT INTO scadenze (tipo, cliente, attivita, ufficio, fascicolo, atto_id, data_evento, calcolo,
                             data, ora, stato, da_verificare, referente_id, creata, creata_da, materia)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(dati.tipo, dati.cliente, dati.attivita, dati.ufficio || "", dati.fascicolo || "",
      dati.atto_id ?? null, dati.data_evento || null, dati.calcolo || "", dati.data, dati.ora || "",
      dati.stato, dati.da_verificare ? 1 : 0, null, Date.now(), utenteId ?? null, dati.materia || "");
    const id = Number(esito.lastInsertRowid);
    for (const [compito, persona] of Object.entries(incarichi ?? {})) if (persona) impostaIncarico(db, id, compito, persona);
    return id;
  });
}

// Aggiorna solo i campi indicati (e solo quelli ammessi).
const CAMPI_MODIFICABILI = ["stato", "data", "ora", "data_evento", "calcolo", "da_verificare",
  "correzione_manuale", "rinviata_a"];
function aggiornaScadenza(db, id, campi) {
  const chiavi = Object.keys(campi).filter((k) => CAMPI_MODIFICABILI.includes(k));
  if (!chiavi.length) return;
  db.prepare(`UPDATE scadenze SET ${chiavi.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`)
    .run(...chiavi.map((k) => campi[k]), id);
}

// Affida (o toglie, con utenteId vuoto) un incarico, e aggiorna la squadra
function impostaIncarico(db, scadenzaId, compito, utenteId) {
  if (utenteId) {
    db.prepare(`INSERT INTO incarichi (scadenza_id, compito, utente_id) VALUES (?, ?, ?)
                ON CONFLICT (scadenza_id, compito) DO UPDATE SET utente_id = excluded.utente_id`).run(scadenzaId, compito, utenteId);
  } else {
    db.prepare("DELETE FROM incarichi WHERE scadenza_id = ? AND compito = ?").run(scadenzaId, compito);
  }
  aggiornaSquadra(db, scadenzaId);
}

// La squadra = chi ha almeno un incarico
function aggiornaSquadra(db, scadenzaId) {
  db.prepare("DELETE FROM squadre WHERE scadenza_id = ?").run(scadenzaId);
  db.prepare("INSERT INTO squadre (scadenza_id, utente_id) SELECT DISTINCT scadenza_id, utente_id FROM incarichi WHERE scadenza_id = ?")
    .run(scadenzaId);
}

// Toglie una persona da tutti gli incarichi di una scadenza. Restituisce i compiti tolti.
function togliDagliIncarichi(db, scadenzaId, utenteId) {
  const tolti = db.prepare("SELECT compito FROM incarichi WHERE scadenza_id = ? AND utente_id = ?").all(scadenzaId, utenteId).map((r) => r.compito);
  db.prepare("DELETE FROM incarichi WHERE scadenza_id = ? AND utente_id = ?").run(scadenzaId, utenteId);
  aggiornaSquadra(db, scadenzaId);
  return tolti;
}

const utentiAttivi = (db) =>
  db.prepare("SELECT id, nome, titolo, ruolo FROM utenti WHERE attivo = 1 ORDER BY id").all();

module.exports = { daAssegnare, inTransazione, elencoScadenze, trovaScadenza, storicoScadenza, aggiungiStorico,
  creaScadenza, aggiornaScadenza, impostaIncarico, togliDagliIncarichi, utentiAttivi };
