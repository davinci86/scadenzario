// ─────────────────────────────────────────────────────────────
// DATI CAMPIONE
// Riempie il database con scadenze, udienze e storico INVENTATI,
// per provare dashboard e statistiche con un carico «da studio vero».
// Usa le persone già presenti (le utenze vere): le scadenze campione
// vengono distribuite su tutte, come incarichi.
//
//   npm run campione          inserisce i dati campione
//   npm run togli-campione    li toglie tutti (e solo loro)
//
// Prima di lanciarlo, FERMA l'app (Ctrl+C nella finestra nera).
// Ogni scadenza campione ha il fascicolo «CAMP-…»: è così che si
// riconoscono e si tolgono senza toccare i dati veri.
//
// Cosa inserisce:
//   • circa 300 pratiche chiuse negli ultimi 12 mesi, con tutti i
//     passaggi (redazione, correzione, deposito) e le date: servono
//     alle statistiche;
//   • circa 80 udienze passate (tenute o rinviate);
//   • 50 attività aperte in stati diversi: qualche scaduta, qualche
//     udienza con l'esito da registrare, qualcuna da assegnare.
// I dati sono sempre gli stessi a ogni lancio (stesso «seme»).
// ─────────────────────────────────────────────────────────────
const config = require("../config");
const { apriDatabase } = require("../db/database");
const { oggi, aggiungiGiorni } = require("../dominio/date");

const MARCA = "CAMP-";
const GIORNO = 86400000;

// ── Numeri casuali ripetibili ──
let seme = 20261210;
const caso = () => ((seme = (seme * 1103515245 + 12345) % 2147483648) / 2147483648);
const tra = (a, b) => a + Math.floor(caso() * (b - a + 1));
const uno = (elenco) => elenco[Math.floor(caso() * elenco.length)];

// ── I dati inventati ──
const CLIENTI = ["Okafor Chidi", "Popescu Elena", "Diallo Fatou", "Bianchi Laura", "Kone Ibrahim", "Esposito Ciro", "Hossain Rahim",
  "Rossi Antonio", "Ferraro Giovanni", "Traoré Moussa", "Russo Maria", "De Rosa Vincenzo", "Mensah Kwame", "Islam Nusrat",
  "Coppola Anna", "Gallo Salvatore", "Sow Aminata", "Rahman Sohel", "Caruso Teresa", "Iovine Pasquale", "Bah Mamadou",
  "Santoro Lucia", "Ahmed Farida", "Marino Giuseppe", "Ndiaye Cheikh", "Greco Francesca", "Uddin Jamal", "Amato Raffaele",
  "Petrova Iryna", "Lombardi Carmela", "Camara Sekou", "Ricci Domenico", "Begum Shirin", "Vitale Rosa", "Adeyemi Tunde",
  "Cirillo Gennaro", "Kaur Harpreet", "D'Angelo Assunta", "Touré Awa", "Barbieri Luca", "Chowdhury Arif", "Fontana Giulia",
  "Ogunleye Bisi", "Palumbo Ciro", "Silva Ana", "Mancini Sergio", "Fofana Ibrahima", "Grasso Antonella", "Ali Hassan", "Napolitano Enzo"];
const UFFICI = ["Tribunale di Napoli", "Tribunale di Napoli, Sez. Immigrazione", "TAR Campania", "Corte d'Appello di Napoli",
  "Giudice di Pace di Napoli", "Tribunale di Napoli Nord", "Consiglio di Stato"];
const ATTIVITA = {
  Immigrazione: ["Ricorso avverso diniego di protezione internazionale", "Ricorso al TAR, diniego del permesso di soggiorno",
    "Ricorso per ricongiungimento familiare", "Reclamo avverso decreto del Tribunale", "Istanza di riesame alla Questura"],
  Civile: ["Atto di citazione", "Comparsa di costituzione e risposta", "Memoria integrativa", "Atto di precetto",
    "Appello avverso sentenza di primo grado"],
  Amministrativo: ["Ricorso al TAR", "Motivi aggiunti", "Appello al Consiglio di Stato", "Istanza di accesso agli atti"],
  "Infortunistica stradale": ["Atto di citazione, sinistro stradale", "Richiesta di risarcimento alla compagnia",
    "Invito a negoziazione assistita", "Ricorso per accertamento tecnico preventivo"],
  Penale: ["Memoria difensiva", "Atto di appello", "Opposizione alla richiesta di archiviazione", "Istanza al giudice"],
};
const ADEMPIMENTI = ["Sollecito alla compagnia assicurativa", "Invio documentazione integrativa al cliente", "Richiesta copia atti",
  "Pagamento contributo unificato", "Deposito istanza di liquidazione", "Comunicazione esito al cliente"];
const UDIENZE = ["Udienza di comparizione delle parti", "Udienza istruttoria", "Udienza di discussione",
  "Udienza di precisazione delle conclusioni", "Camera di consiglio", "Udienza di trattazione"];
const MATERIE = Object.keys(ATTIVITA);

// "AAAA-MM-GG" → istante (alle 9 + qualche ora) e ritorno
const istante = (giorno, ore = 9) => new Date(`${giorno}T00:00:00`).getTime() + ore * 3600000;
const lavorativo = (giorno) => { const g = new Date(giorno + "T12:00:00").getDay(); return g === 0 ? aggiungiGiorni(giorno, 1) : g === 6 ? aggiungiGiorni(giorno, 2) : giorno; };
const formatta = (t) => `${t.slice(8)}/${t.slice(5, 7)}/${t.slice(0, 4)}`;

function inserisci(percorso = config.percorsoDb) {
  const db = apriDatabase(percorso);
  if (db.prepare("SELECT COUNT(*) n FROM scadenze WHERE fascicolo LIKE ?").get(MARCA + "%").n) {
    console.log("I dati campione ci sono già. Per rifarli: prima «npm run togli-campione».");
    return;
  }
  const persone = db.prepare("SELECT id, nome, ruolo FROM utenti WHERE attivo = 1 ORDER BY id").all();
  const admin = persone.find((p) => p.ruolo === "admin") ?? persone[0];
  // Chi fa cosa, in modo verosimile: gli avvocati correggono e seguono le udienze,
  // tutti possono redigere, il deposito spesso lo fa chi non è avvocato.
  const avvocati = persone.filter((p) => /^(Avv\.|Abg\.)/.test(p.nome));
  const altri = persone.filter((p) => !avvocati.includes(p));
  const tutti = persone;
  const redattore = () => uno(tutti), correttore = () => uno(avvocati.length ? avvocati : tutti),
    deposito = () => uno(altri.length && caso() < 0.6 ? altri : tutti), udienza = () => uno(avvocati.length ? avvocati : tutti);

  const nuova = db.prepare(`INSERT INTO scadenze (tipo, cliente, attivita, ufficio, fascicolo, data, ora, stato, da_verificare, creata, creata_da, materia)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const incarico = db.prepare("INSERT INTO incarichi (scadenza_id, compito, utente_id) VALUES (?, ?, ?)");
  const squadra = db.prepare("INSERT OR IGNORE INTO squadre (scadenza_id, utente_id) VALUES (?, ?)");
  const storia = db.prepare("INSERT INTO storico (scadenza_id, quando, utente_id, testo) VALUES (?, ?, ?, ?)");
  let n = 0;
  const crea = (d, incarichi) => {
    n++;
    const id = Number(nuova.run(d.tipo, d.cliente, d.attivita, d.ufficio, `${MARCA}${String(n).padStart(4, "0")}`, d.data, d.ora ?? "",
      d.stato, d.daVerificare ? 1 : 0, d.creata, admin.id, d.materia ?? "").lastInsertRowid);
    for (const [compito, p] of Object.entries(incarichi)) if (p) { incarico.run(id, compito, p.id); squadra.run(id, p.id); }
    storia.run(id, d.creata, admin.id, "Inserita (dati campione)");
    return id;
  };
  const oggiT = oggi();

  db.exec("BEGIN");
  try {
    // ── 1. Pratiche chiuse negli ultimi 12 mesi (con i tre passaggi) ──
    for (let i = 0; i < 300; i++) {
      let chiusura = lavorativo(aggiungiGiorni(oggiT, -tra(1, 364)));
      if (chiusura.slice(5, 7) === "08" && caso() < 0.7) chiusura = lavorativo(aggiungiGiorni(chiusura, tra(20, 35))); // agosto: si lavora meno
      if (chiusura >= oggiT) chiusura = aggiungiGiorni(oggiT, -1);
      const inRitardo = caso() < 0.09;
      const termine = aggiungiGiorni(chiusura, inRitardo ? -tra(1, 5) : tra(0, 7));
      const materia = uno(MATERIE);
      const adempimento = caso() < 0.2;
      const r = redattore(), c = correttore(), dep = deposito();
      const fine = istante(chiusura, tra(1, 8));
      if (adempimento) {
        const inizio = fine - tra(1, 6) * GIORNO;
        const id = crea({ tipo: "adempimento", cliente: uno(CLIENTI), attivita: uno(ADEMPIMENTI), ufficio: "", data: termine, stato: "Completato",
          creata: inizio - tra(0, 3) * GIORNO, materia }, { redattore: r, correttore: c, deposito: dep });
        storia.run(id, inizio, r.id, "Stato: Da iniziare → In elaborazione");
        storia.run(id, fine, r.id, "Stato: In elaborazione → Completato");
        continue;
      }
      const tDep = fine, tCorr = tDep - Math.round((0.2 + caso() * 2) * GIORNO), tRed = tCorr - Math.round((0.5 + caso() * 3) * GIORNO);
      const inizio = tRed - Math.round((2 + caso() * 7) * GIORNO);
      const id = crea({ tipo: "scadenza", cliente: uno(CLIENTI), attivita: uno(ATTIVITA[materia]), ufficio: uno(UFFICI), data: termine,
        stato: "Depositato", creata: inizio - tra(0, 4) * GIORNO, materia }, { redattore: r, correttore: c, deposito: dep });
      storia.run(id, inizio, r.id, "Stato: Da iniziare → In elaborazione");
      storia.run(id, tRed, r.id, "Stato: In elaborazione → Da correggere");
      storia.run(id, tCorr, c.id, "Stato: Da correggere → Da depositare");
      storia.run(id, tDep, dep.id, "Stato: Da depositare → Depositato");
    }

    // ── 2. Udienze passate: tenute o rinviate ──
    for (let i = 0; i < 80; i++) {
      const giorno = lavorativo(aggiungiGiorni(oggiT, -tra(3, 364)));
      const p = udienza();
      const rinviata = caso() < 0.18;
      const id = crea({ tipo: "udienza", cliente: uno(CLIENTI), attivita: uno(UDIENZE), ufficio: uno(UFFICI), data: giorno,
        ora: `${String(tra(9, 12)).padStart(2, "0")}:${uno(["00", "15", "30", "45"])}`, stato: rinviata ? "Rinviata" : "Tenuta",
        creata: istante(giorno) - tra(20, 90) * GIORNO, materia: uno(MATERIE) }, { udienza: p });
      if (rinviata) storia.run(id, istante(giorno, 13), p.id, `Udienza rinviata al ${formatta(aggiungiGiorni(giorno, tra(30, 120)))} (dati campione)`);
      else storia.run(id, istante(giorno, 13), p.id, `Stato: ${uno(["Pronta", "In preparazione"])} → Tenuta`);
    }

    // ── 3. Le attività aperte (50) ──
    const STATI = [["Da iniziare", 0.2], ["In elaborazione", 0.35], ["Da correggere", 0.25], ["Da depositare", 0.2]];
    const statoACaso = () => { let x = caso(); for (const [s, p] of STATI) { if ((x -= p) < 0) return s; } return "In elaborazione"; };
    for (let i = 0; i < 34; i++) {
      const scaduta = i < 4;
      const termine = lavorativo(aggiungiGiorni(oggiT, scaduta ? -tra(2, 12) : tra(1, 60)));
      const materia = uno(MATERIE);
      const stato = statoACaso();
      const senzaIncarichi = i >= 4 && i < 7;     // tre da assegnare
      const r = redattore(), c = correttore(), dep = deposito();
      const inizio = Date.now() - tra(2, 20) * GIORNO;
      const id = crea({ tipo: "scadenza", cliente: uno(CLIENTI), attivita: uno(ATTIVITA[materia]), ufficio: uno(UFFICI), data: termine,
        stato, creata: inizio, materia, daVerificare: i === 8 || i === 9 },
        senzaIncarichi ? {} : { redattore: r, correttore: c, deposito: dep });
      // Lo storico fino allo stato attuale
      let t = inizio + GIORNO;
      const passi = [["Da iniziare", "In elaborazione", r], ["In elaborazione", "Da correggere", r], ["Da correggere", "Da depositare", c]];
      const fin = { "Da iniziare": 0, "In elaborazione": 1, "Da correggere": 2, "Da depositare": 3 }[stato];
      for (const [da, a, chi] of passi.slice(0, fin)) { storia.run(id, t, senzaIncarichi ? admin.id : chi.id, `Stato: ${da} → ${a}`); t += Math.round((0.5 + caso() * 3) * GIORNO); }
    }
    for (let i = 0; i < 6; i++) {
      const termine = lavorativo(aggiungiGiorni(oggiT, i === 0 ? -3 : tra(2, 30)));
      crea({ tipo: "adempimento", cliente: uno(CLIENTI), attivita: uno(ADEMPIMENTI), ufficio: "", data: termine,
        stato: uno(["Da iniziare", "In elaborazione"]), creata: Date.now() - tra(1, 10) * GIORNO, materia: uno(MATERIE) },
        { redattore: redattore(), correttore: correttore(), deposito: deposito() });
    }
    for (let i = 0; i < 10; i++) {
      const passata = i < 2;   // due con l'esito da registrare
      const giorno = lavorativo(aggiungiGiorni(oggiT, passata ? -tra(2, 6) : tra(1, 30)));
      crea({ tipo: "udienza", cliente: uno(CLIENTI), attivita: uno(UDIENZE), ufficio: uno(UFFICI), data: giorno,
        ora: `${String(tra(9, 12)).padStart(2, "0")}:${uno(["00", "15", "30", "45"])}`, stato: uno(["Da preparare", "In preparazione", "Pronta"]),
        creata: Date.now() - tra(10, 60) * GIORNO, materia: uno(MATERIE) }, { udienza: udienza() });
    }
    db.prepare("INSERT INTO registro (quando, utente_id, azione, dettaglio) VALUES (?, NULL, 'Dati campione', ?)")
      .run(Date.now(), `Inserite ${n} attività campione (fascicolo ${MARCA}…)`);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  console.log(`Fatto: ${n} attività campione inserite, distribuite su ${persone.length} persone.`);
}

function togli(percorso = config.percorsoDb) {
  const db = apriDatabase(percorso);
  const ids = db.prepare("SELECT id FROM scadenze WHERE fascicolo LIKE ?").all(MARCA + "%").map((r) => r.id);
  if (!ids.length) return console.log("Non ci sono dati campione da togliere.");
  const elenco = `(${ids.join(",")})`;
  db.exec("BEGIN");
  try {
    db.exec(`UPDATE scadenze SET rinviata_a = NULL WHERE rinviata_a IN ${elenco}`);
    for (const t of ["incarichi", "squadre", "storico", "notifiche"]) db.exec(`DELETE FROM ${t} WHERE scadenza_id IN ${elenco}`);
    db.exec(`DELETE FROM scadenze WHERE id IN ${elenco}`);
    db.prepare("INSERT INTO registro (quando, utente_id, azione, dettaglio) VALUES (?, NULL, 'Dati campione', ?)")
      .run(Date.now(), `Tolte ${ids.length} attività campione`);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  console.log(`Fatto: tolte ${ids.length} attività campione. I dati veri non sono stati toccati.`);
}

if (require.main === module) {
  const percorso = process.argv.find((a) => a.endsWith(".db"));
  if (process.argv.includes("--togli")) togli(percorso); else inserisci(percorso);
}

module.exports = { inserisci, togli, MARCA };
