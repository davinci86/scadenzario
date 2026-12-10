// ─────────────────────────────────────────────────────────────
// LE STATISTICHE
// Tutti i numeri si calcolano dallo STORICO delle scadenze, cioè dai
// cambi di stato già registrati (chi, quando, da quale stato a quale).
// Nessuno deve inserire niente in più.
//
// Le definizioni (le stesse scritte nella pagina e nella Guida):
//   • PRATICA CHIUSA: una scadenza portata a «Depositato» o un
//     adempimento portato a «Completato». Conta una volta sola, anche
//     se ci hanno lavorato più persone. La data è quella del cambio di stato.
//   • ENTRO IL TERMINE: chiusa nel giorno del termine o prima.
//   • MARGINE: quanti giorni prima del termine è stata chiusa
//     (media delle sole pratiche chiuse entro il termine).
//   • PASSAGGIO: una persona completa il suo turno e manda avanti la
//     pratica (es. «In elaborazione» → «Da correggere» completa la
//     redazione). Va a chi ha cambiato lo stato.
//   • TEMPO DEL PASSAGGIO: dai giorni in cui quel turno è iniziato
//     (creazione o cambio di stato precedente) al completamento.
//   • UDIENZE: «tenute» quando lo stato diventa «Tenuta», «rinviate»
//     quando si usa il rinvio; «esito da registrare» se la data è
//     passata e l'udienza è ancora aperta.
// ─────────────────────────────────────────────────────────────
const { eChiuso } = require("../dominio/stati");
const { turnoDi } = require("../dominio/incarichi");
const { oggi, giorniDaOggi } = require("../dominio/date");
const { elencoScadenze, utentiAttivi } = require("./scadenze");

const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const MESI_LUNGHI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const PERIODI = [3, 6, 12];

// A che punto del lavoro è uno stato: un passaggio "in avanti" completa il turno precedente
const FASE = {
  scadenza: { "Da iniziare": 0, "In elaborazione": 0, "Da correggere": 1, "Da depositare": 2, Depositato: 3 },
  adempimento: { "Da iniziare": 0, "In elaborazione": 0, Completato: 3 },
  udienza: { "Da preparare": 0, "In preparazione": 0, Pronta: 0, Tenuta: 3 },
};
const CHIUSURA = { scadenza: "Depositato", adempimento: "Completato" };

// Un istante (millisecondi) → "AAAA-MM-GG" secondo l'orologio del computer
const giornoDi = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// Giorni tra due date "AAAA-MM-GG" (b − a)
const giorniTra = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);

// I mesi del periodo: gli ultimi "n" mesi, quello in corso compreso. "indietro" sposta di n mesi (periodo precedente).
function mesiDelPeriodo(n, indietro = 0, oggiT = oggi()) {
  const [a, m] = oggiT.split("-").map(Number);
  const elenco = [];
  for (let i = n - 1 + indietro; i >= indietro; i--) {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    const chiave = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    elenco.push({ chiave, breve: MESI[d.getUTCMonth()], lungo: `${MESI_LUNGHI[d.getUTCMonth()]} ${d.getUTCFullYear()}` });
  }
  return elenco;
}

// Legge una volta sola tutti gli eventi utili dello storico, scadenza per scadenza:
// restituisce le chiusure, i passaggi e i rinvii, ognuno con la sua data.
function eventi(db) {
  const scadenze = new Map(db.prepare("SELECT id, tipo, data, materia, creata FROM scadenze").all().map((s) => [s.id, s]));
  const righe = db.prepare("SELECT scadenza_id, quando, utente_id, testo FROM storico ORDER BY scadenza_id, quando, id").all();
  const chiusure = new Map(); // id → ultima chiusura { giorno, entro, margine }
  const passaggi = [];        // { utente, compito, giorno, entro, giorni }
  const tenute = [], rinvii = [];
  const inizioTurno = new Map(); // id → quando è iniziato il turno attuale
  for (const r of righe) {
    const s = scadenze.get(r.scadenza_id);
    if (!s) continue;
    if (!inizioTurno.has(s.id)) inizioTurno.set(s.id, s.creata);
    const giorno = giornoDi(r.quando);
    if (r.testo.startsWith("Udienza rinviata al")) { rinvii.push({ giorno, utente: r.utente_id }); continue; }
    const m = /^Stato: (.+) → (.+)$/.exec(r.testo);
    if (!m) continue;
    const [, prima, dopo] = m;
    const fase = FASE[s.tipo] ?? {};
    // Un passo avanti: il turno di prima è completato da chi ha cambiato lo stato
    if ((fase[dopo] ?? -1) > (fase[prima] ?? 99)) {
      const compito = turnoDi(s.tipo, prima);
      if (compito && r.utente_id) {
        passaggi.push({ utente: r.utente_id, compito, giorno, entro: giorno <= s.data,
          giorni: Math.max(0, (r.quando - inizioTurno.get(s.id)) / 86400000) });
      }
    }
    if (dopo === CHIUSURA[s.tipo]) chiusure.set(s.id, { giorno, entro: giorno <= s.data, margine: giorniTra(giorno, s.data), materia: s.materia || "Senza categoria" });
    else if (!eChiuso(dopo) && chiusure.has(s.id)) chiusure.delete(s.id); // riaperta: la chiusura non vale più
    if (dopo === "Tenuta") tenute.push({ giorno, utente: r.utente_id });
    if (turnoDi(s.tipo, dopo) !== turnoDi(s.tipo, prima)) inizioTurno.set(s.id, r.quando);
  }
  return { chiusure: [...chiusure.values()], passaggi, tenute, rinvii };
}

const media = (valori) => (valori.length ? Math.round((valori.reduce((a, b) => a + b, 0) / valori.length) * 10) / 10 : null);
const percentuale = (parte, tutto) => (tutto ? Math.round((parte / tutto) * 100) : null);
const nelPeriodo = (giorno, mesi) => mesi.some((m) => giorno.startsWith(m.chiave));

// I numeri dei passaggi di una persona (o di tutti, con utente = null)
function riepilogoPassaggi(passaggi, mesi, utente) {
  const miei = passaggi.filter((p) => (utente == null || p.utente === utente) && nelPeriodo(p.giorno, mesi));
  const per = {};
  for (const c of ["redattore", "correttore", "deposito", "udienza"]) {
    const q = miei.filter((p) => p.compito === c);
    per[c] = { completati: q.length, entro: q.filter((p) => p.entro).length, tempo: media(q.map((p) => p.giorni)) };
  }
  return {
    completati: miei.length,
    entro: miei.filter((p) => p.entro).length,
    puntualita: percentuale(miei.filter((p) => p.entro).length, miei.length),
    tempo: media(miei.map((p) => p.giorni)),
    per,
    mesi: mesi.map((m) => { const q = miei.filter((p) => p.giorno.startsWith(m.chiave)); const e = q.filter((p) => p.entro).length; return { ...m, entro: e, dopo: q.length - e }; }),
  };
}

// Le statistiche di tutto lo studio
function statisticheStudio(db, n) {
  const mesi = mesiDelPeriodo(n), prima = mesiDelPeriodo(n, n);
  const ev = eventi(db);
  const chiuse = (ms) => ev.chiusure.filter((c) => nelPeriodo(c.giorno, ms));
  const ora = chiuse(mesi), prec = chiuse(prima);
  const aperte = elencoScadenze(db, {});
  const oggiT = oggi();

  // Per materia: chiuse nel periodo e aperte adesso
  const materie = new Map();
  const voce = (nome) => { if (!materie.has(nome)) materie.set(nome, { nome, chiuse: 0, entro: 0, aperte: 0 }); return materie.get(nome); };
  for (const c of ora) { const v = voce(c.materia); v.chiuse++; if (c.entro) v.entro++; }
  for (const s of aperte) if (s.tipo !== "udienza") voce(s.materia || "Senza categoria").aperte++;

  // Per persona: i suoi passaggi, e la situazione di adesso
  const persone = utentiAttivi(db).map((p) => {
    const r = riepilogoPassaggi(ev.passaggi, mesi, p.id);
    const sue = aperte.filter((s) => s.squadra.some((x) => x.id === p.id));
    return { persona: p, ...r, diTurno: sue.filter((s) => s.diTurno?.id === p.id).length, scadute: sue.filter((s) => s.tipo !== "udienza" && s.data < oggiT).length };
  }).filter((p) => p.completati || p.diTurno || p.scadute)
    .sort((a, b) => b.completati - a.completati || a.persona.nome.localeCompare(b.persona.nome));

  const tutti = riepilogoPassaggi(ev.passaggi, mesi, null);
  return {
    mesi: mesi.map((m) => { const q = ora.filter((c) => c.giorno.startsWith(m.chiave)); const e = q.filter((c) => c.entro).length; return { ...m, entro: e, dopo: q.length - e }; }),
    chiuse: ora.length, chiusePrima: prec.length,
    puntualita: percentuale(ora.filter((c) => c.entro).length, ora.length),
    puntualitaPrima: percentuale(prec.filter((c) => c.entro).length, prec.length),
    margine: media(ora.filter((c) => c.entro).map((c) => c.margine)),
    tempi: { redattore: tutti.per.redattore.tempo, correttore: tutti.per.correttore.tempo, deposito: tutti.per.deposito.tempo },
    udienze: {
      tenute: ev.tenute.filter((t) => nelPeriodo(t.giorno, mesi)).length,
      rinviate: ev.rinvii.filter((t) => nelPeriodo(t.giorno, mesi)).length,
      esitoDaRegistrare: aperte.filter((s) => s.tipo === "udienza" && giorniDaOggi(s.data) < 0).length,
    },
    scaduteOra: aperte.filter((s) => s.tipo !== "udienza" && s.data < oggiT).length,
    persone,
    materie: [...materie.values()].filter((m) => m.chiuse || m.aperte).sort((a, b) => b.chiuse - a.chiuse || b.aperte - a.aperte),
  };
}

// Le statistiche di una persona
function statistichePersona(db, n, utenteId) {
  const mesi = mesiDelPeriodo(n), prima = mesiDelPeriodo(n, n);
  const ev = eventi(db);
  const ora = riepilogoPassaggi(ev.passaggi, mesi, utenteId);
  const prec = riepilogoPassaggi(ev.passaggi, prima, utenteId);
  const sue = elencoScadenze(db, { persona: utenteId });
  const oggiT = oggi();
  // Gli ultimi passaggi completati, con il nome della pratica
  const ultimi = db.prepare(`SELECT st.quando, st.testo, s.id, s.tipo, s.cliente, s.attivita, s.data FROM storico st JOIN scadenze s ON s.id = st.scadenza_id
    WHERE st.utente_id = ? AND st.testo LIKE 'Stato: % → %' ORDER BY st.quando DESC LIMIT 40`).all(utenteId)
    .map((r) => { const [, prima, dopo] = /^Stato: (.+) → (.+)$/.exec(r.testo) ?? []; const f = FASE[r.tipo] ?? {};
      return (f[dopo] ?? -1) > (f[prima] ?? 99) ? { ...r, compito: turnoDi(r.tipo, prima), giorno: giornoDi(r.quando) } : null; })
    .filter((r) => r?.compito).slice(0, 6).map((r) => ({ ...r, entro: r.giorno <= r.data }));
  return {
    ...ora,
    completatiPrima: prec.completati, puntualitaPrima: prec.puntualita, tempoPrima: prec.tempo,
    diTurno: sue.filter((s) => s.diTurno?.id === utenteId).length,
    scadute: sue.filter((s) => s.tipo !== "udienza" && s.data < oggiT).length,
    ultimi,
  };
}

module.exports = { PERIODI, statisticheStudio, statistichePersona, mesiDelPeriodo, eventi };
