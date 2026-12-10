// ─────────────────────────────────────────────────────────────
// LE STATISTICHE
// Tutti i numeri si calcolano dallo STORICO delle scadenze, cioè dai
// cambi di stato già registrati (chi, quando, da quale stato a quale).
// Nessuno deve inserire niente in più.
//
// Le definizioni (le stesse scritte nella pagina e nella Guida):
//   • PERIODO: gli ultimi 90, 180 o 365 giorni, oggi compreso; il
//     confronto è con gli stessi giorni subito prima. Così il mese in
//     corso non viene paragonato a mesi interi.
//   • ATTIVITÀ OPERATIVE: scadenze e adempimenti. Le UDIENZE sono a
//     parte: il tempo tra l'inserimento di un'udienza e il giorno in cui
//     si tiene non è lavoro, e falserebbe tempi e puntualità.
//   • PRATICA CHIUSA: una scadenza portata a «Depositato» o un
//     adempimento portato a «Completato». Conta una volta sola, anche
//     se ci hanno lavorato più persone. La data è quella del cambio di stato.
//   • ENTRO IL TERMINE: chiusa nel giorno del termine o prima.
//   • MARGINE: quanti giorni prima del termine è stata chiusa (media e
//     mediana delle sole pratiche chiuse entro il termine).
//   • PASSAGGIO: una persona completa il suo turno e manda avanti la
//     pratica (es. «In elaborazione» → «Da correggere» completa la
//     redazione). Va a chi ha cambiato lo stato.
//   • TEMPO DEL PASSAGGIO (deciso con Luigi Grillo):
//       – statistiche dello STUDIO: dall'inizio della fase (per la redazione,
//         dall'inserimento nello Scadenzario) al completamento;
//       – statistiche di una PERSONA: dal momento in cui ha ricevuto
//         l'incarico, se è arrivato dopo l'inizio della fase (pratica rimasta
//         senza incaricato, o passata da un collega a un altro).
//     Con l'assegnazione automatica dal catalogo i due momenti coincidono quasi sempre.
//   • RIAPERTA: una pratica chiusa che torna a uno stato aperto.
//   • ARRETRATO: le attività operative che, a fine mese, avevano il
//     termine superato e non erano ancora chiuse.
//   • TEMPO SENZA ASSEGNAZIONE: da quando una pratica è inserita a
//     quando riceve un incarico che mancava (es. «Deposito: nessuno → …»).
//   • UDIENZE: «tenute» quando lo stato diventa «Tenuta», «rinviate»
//     quando si usa il rinvio; «esito da registrare» se la data è
//     passata e l'udienza è ancora aperta.
// ─────────────────────────────────────────────────────────────
const { eChiuso } = require("../dominio/stati");
const { turnoDi } = require("../dominio/incarichi");
const { oggi, aggiungiGiorni } = require("../dominio/date");
const { elencoScadenze, utentiAttivi } = require("./scadenze");

const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const MESI_LUNGHI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
// Il periodo si sceglie in mesi (3, 6, 12) ma si conta in giorni
const PERIODI = [3, 6, 12];
const GIORNI_PERIODO = { 3: 90, 6: 180, 12: 365 };
const OPERATIVI = ["redattore", "correttore", "deposito"];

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
const ultimoDelMese = (chiave) => { const [a, m] = chiave.split("-").map(Number); return `${chiave}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`; };

// Il periodo in giorni: { da, a } (estremi compresi). "indietro" = il periodo subito prima.
function intervallo(mesi, indietro = false, oggiT = oggi()) {
  const n = GIORNI_PERIODO[mesi] ?? 180;
  const a = indietro ? aggiungiGiorni(oggiT, -n) : oggiT;
  return { da: aggiungiGiorni(a, -(n - 1)), a };
}
const dentro = (giorno, p) => giorno >= p.da && giorno <= p.a;

// I mesi del grafico: tutti quelli toccati dal periodo, dal mese in cui comincia a quello
// in corso. Il primo è di solito PARZIALE (il periodo comincia a metà mese) e l'ultimo è
// IN CORSO: in entrambi si contano solo i giorni dentro il periodo, così il totale del
// grafico coincide sempre con quello delle schede in alto.
function mesiDelPeriodo(periodo, oggiT = oggi()) {
  const elenco = [];
  let [a, m] = periodo.da.split("-").map(Number);
  const [af, mf] = periodo.a.split("-").map(Number);
  while (a < af || (a === af && m <= mf)) {
    const chiave = `${a}-${String(m).padStart(2, "0")}`;
    const parziale = periodo.da.startsWith(chiave) && !periodo.da.endsWith("-01");
    elenco.push({ chiave, breve: MESI[m - 1], lungo: `${MESI_LUNGHI[m - 1]} ${a}`, inCorso: oggiT.startsWith(chiave),
      parziale, dal: parziale ? Number(periodo.da.slice(8)) : null });
    if (++m > 12) { m = 1; a++; }
  }
  return elenco;
}
// Un giorno è in quel mese E dentro il periodo
const nelMese = (giorno, m, periodo) => giorno.startsWith(m.chiave) && dentro(giorno, periodo);

// Legge una volta sola lo storico, scadenza per scadenza, e ne ricava gli eventi utili.
function eventi(db) {
  const scadenze = new Map(db.prepare("SELECT id, tipo, data, materia, creata, stato FROM scadenze").all().map((s) => [s.id, s]));
  const righe = db.prepare("SELECT scadenza_id, quando, utente_id, testo FROM storico ORDER BY scadenza_id, quando, id").all();
  const chiusure = new Map(); // id → ultima chiusura valida { giorno, entro, margine, materia }
  const passaggi = [];        // { utente, compito, giorno, entro, giorni, materia }
  const tenute = [], rinvii = [], riaperte = [], senzaAssegnazione = [];
  const inizioTurno = new Map(); // id → quando è iniziato il turno attuale
  const assegnata = new Set();
  const assegnazioni = new Map(); // "id:compito" → quando è stato affidato l'ultima volta
  const COMPITO_DA_NOME = { Redattore: "redattore", Correttore: "correttore", Deposito: "deposito", Udienza: "udienza" };
  for (const r of righe) {
    const s = scadenze.get(r.scadenza_id);
    if (!s) continue;
    if (!inizioTurno.has(s.id)) inizioTurno.set(s.id, s.creata);
    const giorno = giornoDi(r.quando);
    const materia = s.materia || "Senza categoria";
    if (r.testo.startsWith("Udienza rinviata al")) { rinvii.push({ giorno, utente: r.utente_id }); continue; }
    // Un cambio di incarico: «Deposito: nessuno → Avv. …» oppure «Redattore: Avv. A → Avv. B»
    const inc = /^(Redattore|Correttore|Deposito|Udienza): (.+) → (.+)$/.exec(r.testo);
    if (inc) {
      if (inc[3] !== "nessuno") assegnazioni.set(`${s.id}:${COMPITO_DA_NOME[inc[1]]}`, r.quando);
      if (inc[2] === "nessuno" && inc[3] !== "nessuno" && !assegnata.has(s.id)) {
        assegnata.add(s.id);
        if (s.tipo !== "udienza") senzaAssegnazione.push({ giorno, giorni: Math.max(0, (r.quando - s.creata) / 86400000) });
      }
      continue;
    }
    const m = /^Stato: (.+) → (.+)$/.exec(r.testo);
    if (!m) continue;
    const [, prima, dopo] = m;
    const fase = FASE[s.tipo] ?? {};
    // Un passo avanti: il turno di prima è completato da chi ha cambiato lo stato
    if ((fase[dopo] ?? -1) > (fase[prima] ?? 99)) {
      const compito = turnoDi(s.tipo, prima);
      if (compito && r.utente_id) {
        const inizioFase = inizioTurno.get(s.id);
        const daAssegnazione = Math.max(inizioFase, assegnazioni.get(`${s.id}:${compito}`) ?? 0);
        passaggi.push({ utente: r.utente_id, compito, giorno, entro: giorno <= s.data, materia,
          giorniFase: Math.max(0, (r.quando - inizioFase) / 86400000),      // per lo studio
          giorni: Math.max(0, (r.quando - daAssegnazione) / 86400000) });  // per la persona
      }
    }
    if (dopo === CHIUSURA[s.tipo]) chiusure.set(s.id, { giorno, entro: giorno <= s.data, margine: giorniTra(giorno, s.data), materia });
    else if (!eChiuso(dopo) && eChiuso(prima)) { chiusure.delete(s.id); if (s.tipo !== "udienza") riaperte.push({ giorno }); }
    if (dopo === "Tenuta") tenute.push({ giorno, utente: r.utente_id });
    if (turnoDi(s.tipo, dopo) !== turnoDi(s.tipo, prima)) inizioTurno.set(s.id, r.quando);
  }
  return { scadenze, chiusure, passaggi, tenute, rinvii, riaperte, senzaAssegnazione, inizioTurno };
}

const media = (v) => (v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null);
const mediana = (v) => { if (!v.length) return null; const o = [...v].sort((a, b) => a - b), k = Math.floor(o.length / 2); return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2; };
const percentuale = (parte, tutto) => (tutto ? Math.round((parte / tutto) * 100) : null);

// I passaggi OPERATIVI (senza udienze) di una persona, o di tutti (utente = null),
// con i filtri facoltativi per fase e materia
function riepilogoPassaggi(passaggi, periodo, mesi, { utente = null, compito = null, materia = null } = {}) {
  const tempoDi = (p) => (utente == null ? p.giorniFase : p.giorni);
  const ok = (p) => OPERATIVI.includes(p.compito) && (utente == null || p.utente === utente)
    && (!compito || p.compito === compito) && (!materia || p.materia === materia);
  const nel = passaggi.filter((p) => ok(p) && dentro(p.giorno, periodo));
  const per = {};
  for (const c of OPERATIVI) {
    const q = nel.filter((p) => p.compito === c);
    per[c] = { completati: q.length, entro: q.filter((p) => p.entro).length, tempo: media(q.map(tempoDi)) };
  }
  const entro = nel.filter((p) => p.entro).length;
  return {
    completati: nel.length, entro, puntualita: percentuale(entro, nel.length), tempo: media(nel.map(tempoDi)), per,
    mesi: mesi.map((m) => { const q = passaggi.filter((p) => ok(p) && nelMese(p.giorno, m, periodo)); const e = q.filter((p) => p.entro).length; return { ...m, entro: e, dopo: q.length - e }; }),
  };
}

// Le statistiche di tutto lo studio. "filtri" = { compito, materia } per la tabella per persona.
function statisticheStudio(db, n, filtri = {}) {
  const periodo = intervallo(n), prima = intervallo(n, true), mesi = mesiDelPeriodo(periodo);
  const oggiT = oggi();
  const ev = eventi(db);
  const chiuse = [...ev.chiusure.values()];
  const ora = chiuse.filter((c) => dentro(c.giorno, periodo)), prec = chiuse.filter((c) => dentro(c.giorno, prima));
  const aperte = elencoScadenze(db, {});
  const operative = aperte.filter((s) => s.tipo !== "udienza");

  // Per materia: chiuse nel periodo e aperte adesso (udienze comprese, come nella dashboard)
  const materie = new Map();
  const voce = (nome) => { if (!materie.has(nome)) materie.set(nome, { nome, chiuse: 0, entro: 0, aperte: 0, udienze: 0 }); return materie.get(nome); };
  for (const c of ora) { const v = voce(c.materia); v.chiuse++; if (c.entro) v.entro++; }
  for (const s of aperte) { const v = voce(s.materia || "Senza categoria"); v.aperte++; if (s.tipo === "udienza") v.udienze++; }

  // Per persona: i suoi passaggi operativi (con i filtri), e la situazione di adesso. In ordine di nome:
  // non è una classifica.
  const persone = utentiAttivi(db).map((p) => {
    const r = riepilogoPassaggi(ev.passaggi, periodo, mesi, { utente: p.id, compito: filtri.compito, materia: filtri.materia });
    const sue = aperte.filter((s) => s.squadra.some((x) => x.id === p.id));
    return { persona: p, ...r, diTurno: sue.filter((s) => s.diTurno?.id === p.id).length, scadute: sue.filter((s) => s.tipo !== "udienza" && s.data < oggiT).length };
  }).filter((p) => p.completati || p.diTurno || p.scadute)
    .sort((a, b) => a.persona.nome.replace(/^(Avv\.|Dott\.(ssa)?|Abg\.)\s*/, "").localeCompare(b.persona.nome.replace(/^(Avv\.|Dott\.(ssa)?|Abg\.)\s*/, "")));

  // Nuove e chiuse per mese, e l'arretrato a fine mese (o a oggi, per il mese in corso)
  const andamento = mesi.map((m) => {
    const fine = m.inCorso ? oggiT : ultimoDelMese(m.chiave);
    let nuove = 0, arretrato = 0;
    for (const s of ev.scadenze.values()) {
      if (s.tipo === "udienza") continue;
      const creata = giornoDi(s.creata);
      if (nelMese(creata, m, periodo)) nuove++;
      const chiusa = ev.chiusure.get(s.id)?.giorno;
      if (creata <= fine && s.data < fine && (!chiusa || chiusa > fine) && !(eChiuso(s.stato) && !chiusa)) arretrato++;
    }
    const chiuseMese = chiuse.filter((c) => nelMese(c.giorno, m, periodo)).length;
    return { ...m, nuove, chiuse: chiuseMese, arretrato };
  });

  // I colli di bottiglia: dove sono ferme adesso le attività operative, e da quanti giorni
  const fasi = {};
  for (const c of OPERATIVI) {
    const q = operative.filter((s) => s.turno === c);
    fasi[c] = { attivita: q.length, scadute: q.filter((s) => s.data < oggiT).length, giorni: media(q.map((s) => Math.max(0, (Date.now() - (ev.inizioTurno.get(s.id) ?? ev.scadenze.get(s.id)?.creata ?? Date.now())) / 86400000))) };
  }

  const tutti = riepilogoPassaggi(ev.passaggi, periodo, mesi);
  const margini = ora.filter((c) => c.entro).map((c) => c.margine);
  return {
    periodo, mesi,
    chiuseMesi: mesi.map((m) => { const q = chiuse.filter((c) => nelMese(c.giorno, m, periodo)); const e = q.filter((c) => c.entro).length; return { ...m, entro: e, dopo: q.length - e }; }),
    chiuse: ora.length, chiusePrima: prec.length,
    puntualita: percentuale(ora.filter((c) => c.entro).length, ora.length),
    puntualitaPrima: percentuale(prec.filter((c) => c.entro).length, prec.length),
    margine: media(margini), margineMediano: mediana(margini),
    tempi: { redattore: tutti.per.redattore.tempo, correttore: tutti.per.correttore.tempo, deposito: tutti.per.deposito.tempo },
    riaperte: ev.riaperte.filter((r) => dentro(r.giorno, periodo)).length,
    senzaAssegnazione: media(ev.senzaAssegnazione.filter((r) => dentro(r.giorno, periodo)).map((r) => r.giorni)),
    udienze: {
      tenute: ev.tenute.filter((t) => dentro(t.giorno, periodo)).length,
      rinviate: ev.rinvii.filter((t) => dentro(t.giorno, periodo)).length,
      esitoDaRegistrare: aperte.filter((s) => s.tipo === "udienza" && s.data < oggiT).length,
      inSettimana: aperte.filter((s) => s.tipo === "udienza" && s.data >= oggiT && s.data <= aggiungiGiorni(oggiT, 7)).length,
    },
    aperte: aperte.length, apertoOperative: operative.length,
    scaduteOra: operative.filter((s) => s.data < oggiT).length,
    andamento, fasi, persone,
    materie: [...materie.values()].filter((m) => m.chiuse || m.aperte).sort((a, b) => b.chiuse - a.chiuse || b.aperte - a.aperte),
    elencoMaterie: [...new Set([...materie.keys()])].sort(),
  };
}

// Le statistiche di una persona
function statistichePersona(db, n, utenteId) {
  const periodo = intervallo(n), prima = intervallo(n, true), mesi = mesiDelPeriodo(periodo);
  const ev = eventi(db);
  const ora = riepilogoPassaggi(ev.passaggi, periodo, mesi, { utente: utenteId });
  const prec = riepilogoPassaggi(ev.passaggi, prima, mesi, { utente: utenteId });
  const sue = elencoScadenze(db, { persona: utenteId });
  const oggiT = oggi();
  // Gli ultimi passaggi operativi completati, con il nome della pratica
  const ultimi = db.prepare(`SELECT st.quando, st.testo, s.id, s.tipo, s.cliente, s.attivita, s.data FROM storico st JOIN scadenze s ON s.id = st.scadenza_id
    WHERE st.utente_id = ? AND s.tipo <> 'udienza' AND st.testo LIKE 'Stato: % → %' ORDER BY st.quando DESC LIMIT 40`).all(utenteId)
    .map((r) => { const [, da, a] = /^Stato: (.+) → (.+)$/.exec(r.testo) ?? []; const f = FASE[r.tipo] ?? {};
      return (f[a] ?? -1) > (f[da] ?? 99) ? { ...r, compito: turnoDi(r.tipo, da), giorno: giornoDi(r.quando) } : null; })
    .filter((r) => r?.compito).slice(0, 6).map((r) => ({ ...r, entro: r.giorno <= r.data }));
  return {
    periodo, ...ora,
    completatiPrima: prec.completati, puntualitaPrima: prec.puntualita, tempoPrima: prec.tempo,
    diTurno: sue.filter((s) => s.diTurno?.id === utenteId).length,
    scadute: sue.filter((s) => s.tipo !== "udienza" && s.data < oggiT).length,
    udienze: {
      tenute: ev.tenute.filter((t) => t.utente === utenteId && dentro(t.giorno, periodo)).length,
      rinviate: ev.rinvii.filter((t) => t.utente === utenteId && dentro(t.giorno, periodo)).length,
      inSettimana: sue.filter((s) => s.tipo === "udienza" && s.data >= oggiT && s.data <= aggiungiGiorni(oggiT, 7)).length,
      esitoDaRegistrare: sue.filter((s) => s.tipo === "udienza" && s.data < oggiT).length,
    },
    ultimi,
  };
}

module.exports = { PERIODI, GIORNI_PERIODO, statisticheStudio, statistichePersona, mesiDelPeriodo, intervallo, eventi };
