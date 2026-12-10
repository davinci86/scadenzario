// ─────────────────────────────────────────────────────────────
// LA DASHBOARD (nuova versione, dal documento di revisione)
// Due dashboard diverse:
//   • STUDIO (Admin, Editor e titolari): capire in pochi secondi se lo
//     studio ha criticità, cosa va assegnato e chi deve intervenire.
//   • PERSONALE (tutti gli altri): cosa devo fare, quando, e cosa mi
//     hanno scritto.
// In alto le schede con i numeri: cliccandone una, il riquadro sotto
// mostra quell'elenco (public/js/dashboard.js). Ogni scheda dice se i
// numeri sono «di tutto lo studio» o «solo tuoi».
// Le criticità restano finché il problema non è risolto: «Letto» vale
// solo per i messaggi, non fa sparire una scadenza superata o scoperta.
// ─────────────────────────────────────────────────────────────
const { esc, layout } = require("./html");
const { formattaEsteso, giorniDaOggi, oggi, aggiungiGiorni } = require("../dominio/date");
const { COMPITI, compitiDi } = require("../dominio/incarichi");
const { campione } = require("./scadenze-comuni");
const { segnapostoTutorial } = require("./tutorial");

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const GIORNI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const giornoMese = (t) => { const [, m, g] = t.split("-").map(Number); return `${g} ${MESI[m - 1]}`; };
const giornoSett = (t) => GIORNI[new Date(t + "T12:00:00Z").getUTCDay()];
const cognome = (nome) => nome.replace(/^(Avv\.|Dott\.(ssa)?)\s*/, "").split(" ").slice(1).join(" ") || nome;
const iniziali = (nome) => nome.replace(/^(Avv\.|Dott\.(ssa)?)\s*/, "").split(" ").map((p) => p[0]).slice(0, 2).join("");

// ── Icone (disegnate qui: niente file esterni) ──
const ICONE = {
  cartella: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  allarme: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>',
  persona: '<circle cx="10" cy="8" r="4"/><path d="M3 20c1-4 4-6 7-6M17 13v6M14 16h6"/>',
  bilancia: '<path d="M12 4v16M6 20h12M5 8h14M5 8l-3 6a3 3 0 0 0 6 0zM19 8l-3 6a3 3 0 0 0 6 0z"/>',
  campana: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  tocca: '<path d="M5 12l4 4L19 6"/>',
  orologio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
const icona = (nome) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONE[nome]}</svg>`;

// ── Le etichette di una scadenza: urgenza · stato · assegnazione (tre cose diverse) ──
function urgenza(s) {
  const g = giorniDaOggi(s.data);
  const udienza = s.tipo === "udienza";
  // Un'udienza passata non è una scadenza mancata: probabilmente si è tenuta e va solo registrato l'esito
  if (udienza && g < 0) return `<span class="etic att">Esito da registrare</span>`;
  if (g < 0) return `<span class="etic urg">Scaduta da ${-g} ${-g === 1 ? "giorno" : "giorni"}</span>`;
  if (g === 0) return `<span class="etic urg">${udienza ? "Udienza oggi" : "Scade oggi"}</span>`;
  if (g === 1) return `<span class="etic ${udienza ? "udi" : "att"}">${udienza ? "Udienza domani" : "Scade domani"}</span>`;
  if (g <= 7) return `<span class="etic ${udienza ? "udi" : "att"}">Tra ${g} giorni</span>`;
  return "";
}
const stato = (s) => `<span class="etic stato">${campione(s.stato)}${esc(s.stato)}</span>`;
function assegnazione(s) {
  const mancano = compitiDi(s.tipo).filter((c) => !s.incarichi[c]?.attivo).map((c) => COMPITI[c].nome.toLowerCase());
  if (!s.turno || s.diTurno?.attivo) return "";
  if (mancano.length === compitiDi(s.tipo).length) return `<span class="etic ass">Nessun incarico</span>`;
  const elenco = mancano.length > 1 ? `${mancano.slice(0, -1).join(", ")} e ${mancano.at(-1)}` : mancano[0];
  return `<span class="etic ass">${mancano.length > 1 ? "Mancano" : "Manca"} ${elenco}</span>`;
}
const verifica = (s) => (s.da_verificare ? `<span class="etic att">Termine da verificare</span>` : "");

// La riga sotto il titolo: quando, e chi deve fare il prossimo passo
function dettaglio(s, utente) {
  const g = giorniDaOggi(s.data);
  const quando = s.tipo === "udienza"
    ? `${g === 0 ? "Oggi" : g === 1 ? "Domani" : `${giornoSett(s.data)} ${giornoMese(s.data)}`}${s.ora ? ` alle ${esc(s.ora)}` : ""}`
    : `Scade ${g === 0 ? "oggi" : g === 1 ? "domani" : `il ${giornoMese(s.data)}`}`;
  return [quando, s.ufficio ? esc(s.ufficio) : ""].filter(Boolean).join(" · ");
}

// Di chi è il turno, su una riga a parte: «Tocca a te» si vede a colpo d'occhio,
// distinto dalle pratiche in cui si è solo coinvolti.
const FASE_NOME = { redattore: "Redazione", correttore: "Correzione", deposito: "Deposito", udienza: "Udienza" };
const DELLA = { redattore: "della redazione", correttore: "della correzione", deposito: "del deposito", udienza: "dell'udienza" };
const ICONA_PERSONA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>';
const ICONA_ATTESA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
function turno(s, utente) {
  if (!s.turno) return "";
  if (s.diTurno?.attivo) {
    return s.diTurno.id === utente.id
      ? `<div class="turno4 mio">${ICONA_PERSONA}Tocca a te · ${FASE_NOME[s.turno]}</div>`
      : `<div class="turno4">${ICONA_PERSONA}Tocca a ${esc(cognome(s.diTurno.nome))} · ${FASE_NOME[s.turno]}</div>`;
  }
  return `<div class="turno4 attesa">${ICONA_ATTESA}In attesa di assegnazione ${DELLA[s.turno]}</div>`;
}

// L'avanzamento redazione → correzione → deposito
const PASSO = { "Da iniziare": 0, "In elaborazione": 0, "Da correggere": 1, "Da depositare": 2 };
function avanzamento(s, utente) {
  if (s.tipo === "udienza" || PASSO[s.stato] === undefined) return "";
  const n = PASSO[s.stato];
  const NOMI = ["Redazione", "Correzione", "Deposito"];
  const tratti = [0, 1, 2].map((i) => `<span class="${i < n ? "f" : i === n ? "c" : ""}" title="${NOMI[i]}: ${i < n ? "fatta" : i === n ? "in corso" : "in attesa"}"></span>`).join("");
  // Solo la barretta: chi è di turno è già scritto nella riga
  const fase = ["redazione", "correzione", "deposito"][n];
  return `<span class="flusso" role="img" aria-label="A che punto è: ${fase}" title="A che punto è: ${fase}">${tratti}</span>`;
}

// Una riga dell'elenco, compatta: titolo, poi etichette e dettagli sulla stessa riga.
// «Assegna» compare solo a chi può davvero cambiare gli incarichi (Admin ed Editor):
// gli altri vedono «Apri».
function riga(s, utente, { admin = false, puoAssegnare = false } = {}) {
  const g = giorniDaOggi(s.data);
  const esito = s.tipo === "udienza" && g < 0;
  const colore = esito ? "att" : g <= 0 ? "" : s.tipo === "udienza" ? "blu" : g <= 7 || s.da_verificare || assegnazione(s) ? "att" : "quieta";
  // Il bordeaux pieno è riservato alle azioni da fare (Assegna, Verifica, l'esito di un'udienza);
  // «Apri» resta un pulsante leggero.
  let azioni;
  if (esito && (puoAssegnare || s.squadra.some((p) => p.id === utente.id))) {
    azioni = `<span class="az-gruppo"><form method="post" action="/scadenze/${s.id}/stato" data-rapido><input type="hidden" name="stato" value="Tenuta"><button class="az piena" title="L'udienza si è tenuta">Tenuta</button></form>
      <a class="az" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}" title="Apri la scheda e indica la nuova data">Rinviata</a></span>`;
  } else if (assegnazione(s) && puoAssegnare) {
    azioni = `<a class="az piena" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}">Assegna</a>`;
  } else if (s.da_verificare && admin) {
    azioni = `<a class="az piena" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}">Verifica</a>`;
  } else {
    azioni = `<a class="az" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}">Apri</a>`;
  }
  return `<div class="crit ${colore}"><span class="barretta"></span>
    <div><a class="tit" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}">${esc(s.cliente)} · ${esc(s.attivita)}</a>
      <div class="det">${urgenza(s)}${stato(s)}${assegnazione(s)}${verifica(s)}<span class="testo-det">${dettaglio(s, utente)}</span>${avanzamento(s, utente)}</div>${turno(s, utente)}</div>
    ${azioni}</div>`;
}

// Il peso di un'attività tra le scadute: prima i termini processuali, poi le
// udienze, poi gli adempimenti (es. un sollecito). Quando arriverà il catalogo
// dello studio, il peso potrà dipendere anche dall'atto.
const PESO = { scadenza: 0, udienza: 1, adempimento: 2 };
const perPeso = (a, b) => (PESO[a.tipo] ?? 3) - (PESO[b.tipo] ?? 3) || a.data.localeCompare(b.data);
const perData = (a, b) => a.data.localeCompare(b.data) || (a.ora ?? "").localeCompare(b.ora ?? "");

// Le priorità divise per gruppi: ogni gruppo mostra le prime righe e
// «Vedi tutte» apre l'elenco completo (lo stesso della scheda in alto).
// gruppi: [{ chiave, titolo, colore, righe (html), max, filtro }]
const LEGENDA_FLUSSO = `<p class="leg-flusso"><span class="flusso"><span class="f"></span></span>fatto <span class="flusso"><span class="c"></span></span>in corso <span class="flusso"><span></span></span>in attesa · i tre trattini sono redazione, correzione e deposito</p>`;
// I gruppi sono comprimibili (si apre e si chiude cliccando il titolo): aperti all'inizio
// i primi due che hanno qualcosa. Ogni attività compare UNA volta sola, nel primo
// gruppo che la riguarda. Il numero del gruppo è quello VERO (uguale alla scheda in alto);
// sotto il titolo, quante sono già incluse in un gruppo precedente. «Vedi tutte» le mostra tutte.
// gruppi: [{ titolo, colore, elenco (scadenze), r (funzione riga), max, filtro }]
function priorita(gruppi, vuoto) {
  const viste = new Set();
  const pieni = gruppi.map((g) => {
    const proprie = g.elenco.filter((s) => !viste.has(s.id));
    proprie.forEach((s) => viste.add(s.id));
    return { ...g, proprie, sopra: g.elenco.length - proprie.length };
  }).filter((g) => g.proprie.length);
  if (!pieni.length) return `<div class="vuoto4"><b>✓</b>${vuoto}</div>`;
  return LEGENDA_FLUSSO + pieni.map((g, i) => `<details class="gruppo ${g.colore}"${i < 2 ? " open" : ""}>
    <summary><span class="nome-gruppo">${g.titolo}${g.sopra ? `<small>${g.sopra} già ${g.sopra === 1 ? "inclusa" : "incluse"} in altre categorie</small>` : ""}</span><span class="conta-gruppo">${g.elenco.length}</span></summary>
    ${g.proprie.slice(0, g.max).map(g.r).join("")}
    ${(g.proprie.length > g.max || g.sopra) && g.filtro ? `<button type="button" class="tutte" data-filtro="${g.filtro}">Vedi tutte (${g.elenco.length}) ›</button>` : g.proprie.length > g.max ? `<p class="altre-n">e altre ${g.proprie.length - g.max}</p>` : ""}</details>`).join("");
}

// ── Le schede in alto e i loro elenchi ──
const scheda = (chiave, ico, colore, n, titolo, attiva, spiega = "") => `
  <button type="button" class="k ${colore}${n === 0 ? " zero" : ""}" data-filtro="${chiave}" aria-pressed="${attiva}"${spiega ? ` title="${spiega}"` : ""}>
    <span class="ic">${icona(ico)}</span><span class="n">${n}</span><span class="t">${titolo}</span><span class="vai">Mostra l’elenco ›</span></button>`;

// "liste": { chiave: { titolo, sotto, righe (html), vuoto } }. La prima è quella che si vede all'inizio.
function pannelloElenchi(id, liste, tour) {
  const chiavi = Object.keys(liste);
  return `<section class="box" id="${id}" data-tour="${tour}">${chiavi.map((k, i) => {
    const l = liste[k];
    return `<div class="elenco-d" data-elenco="${k}"${i ? " hidden" : ""}>
      <h2><span>${l.titolo}${i ? ` <button type="button" class="torna" data-filtro="${chiavi[0]}">× torna a «${liste[chiavi[0]].titolo}»</button>` : ""}</span> <small>${l.sotto}</small></h2>
      ${l.html ?? (l.righe.length ? l.righe.slice(0, 8).join("") : `<div class="vuoto4"><b>✓</b>${l.vuoto}</div>`)}
      ${l.html ? "" : l.righe.length > 8 ? `<a class="tutte" href="${l.tutte ?? "/scadenzario"}">Vedi tutte (${l.righe.length}) nello scadenzario ›</a>` : l.tutte && l.righe.length ? `<a class="tutte" href="${l.tutte}">Apri nello scadenzario ›</a>` : ""}
    </div>`;
  }).join("")}</section>`;
}

// ── Comunicazioni: fascicoli da confermare, segnalazioni, notifiche raggruppate per pratica ──
function comunicazioni(d) {
  const righe = [];
  for (const f of d.fascicoliDaConfermare) {
    righe.push(`<div class="com pers"><span><b>Fascicolo ${esc(f.numero)}</b> da confermare<small>${esc(f.chi_nome ?? "")} te lo ha consegnato</small></span>
      <a class="letto" href="/fascicoli?n=${encodeURIComponent(f.numero)}">Conferma</a></div>`);
  }
  for (const s of d.segnalazioni) {
    righe.push(`<div class="com pers"><span>Segnalazione di ${esc(s.da_nome)}${s.priorita === "importante" ? ` · <b class="imp">importante</b>` : ""}<small>«${esc(s.oggetto)}»</small></span>
      <a class="letto" href="/segnalazioni">Apri</a></div>`);
  }
  // Le notifiche della stessa pratica diventano una riga sola (es. i promemoria a 48 e 24 ore)
  const gruppi = new Map();
  for (const n of d.daLeggere) {
    const chiave = n.scadenza_id ? `s${n.scadenza_id}` : `n${n.id}`;
    if (!gruppi.has(chiave)) gruppi.set(chiave, []);
    gruppi.get(chiave).push(n);
  }
  for (const [, el] of gruppi) {
    const n = el[0];
    const azione = n.scadenza_id ? `/notifiche/scadenza/${n.scadenza_id}/lette` : `/notifiche/${n.id}/letta`;
    righe.push(`<div class="com${n.tipo === "promemoria" ? " auto" : ""}"><span>${n.scadenza_id ? `<a href="/scadenze/${n.scadenza_id}" target="_blank" data-scadenza="${n.scadenza_id}">${esc(n.cliente)}</a>` : esc(n.testo)}${el.length > 1 ? ` <span class="num" title="Notifiche di questa pratica">${el.length}</span>` : ""}
      <small>${n.tipo === "promemoria" ? "Promemoria automatico · " : ""}${n.scadenza_id ? esc(n.testo) : ""}</small></span>
      <form method="post" action="${azione}" data-rapido><button class="letto">Segna come letto</button></form></div>`);
  }
  return `<section class="box" data-tour="comunicazioni"><h2>Comunicazioni <small>raggruppate per pratica</small></h2>
    ${righe.length ? righe.slice(0, 5).join("") : `<div class="vuoto4"><b>✓</b>Nessun messaggio nuovo.</div>`}
    ${righe.length > 5 ? `<p class="nota spazio-sopra">Le altre nella campanella in alto.</p>` : ""}
    <p class="nota-letto">«Segna come letto» toglie il messaggio, non risolve la pratica.</p></section>`;
}

// ── Azioni rapide: gli strumenti, compatti ──
const azioniRapide = (puoInserire) => `<section class="box" data-tour="strumenti"><h2>Azioni rapide</h2>
  <div class="rapide">
    ${puoInserire ? `<a class="pri" href="/scadenze/nuova" data-nuova><span class="i">＋</span>Nuova scadenza</a>` : ""}
    <a href="/segnalazioni/nuova" data-segnala><span class="i">✉</span>Segnala</a>
    <a href="/fascicoli"><span class="i">▤</span>Cerca fascicolo</a>
    <a href="/scadenzario"><span class="i">≡</span>Apri scadenzario</a>
    <a href="/statistiche"><span class="i">▥</span>Statistiche</a>
  </div></section>`;

// ── L'agenda: vista settimanale (predefinita) e mensile ──
// Le due viste sono già nella pagina: i pulsanti «Settimana» e «Mese»
// passano dall'una all'altra senza ricaricare (public/js/dashboard.js).
const SETT = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
const maiuscola = (t) => t.replace(/^./, (c) => c.toUpperCase());
const lunediDi = (t) => aggiungiGiorni(t, -((new Date(t + "T12:00:00Z").getUTCDay() + 6) % 7));

function agenda(d, eventi, scope) {
  const oggiT = oggi();
  const perGiorno = new Map();
  for (const s of [...eventi].sort(perData)) { if (!perGiorno.has(s.data)) perGiorno.set(s.data, []); perGiorno.get(s.data).push(s); }
  const chiusure = d.chiusure;
  const prossimo = (t) => [...eventi].filter((s) => s.data > t && s.data >= oggiT).sort(perData)[0];

  // Le pillole di un giorno: scadenze (rosso), udienze (blu, con l'ora), chiusura (grigio)
  const pillole = (t, max) => {
    const ev = perGiorno.get(t) ?? [];
    const p = ev.map((s) => s.tipo === "udienza"
      ? `<span class="pill u">${esc(s.ora || "udienza")}</span>`
      : `<span class="pill ${t < oggiT ? "scad" : "s"}">${esc(s.cliente.split(" ")[0])}</span>`);
    if (chiusure.has(t)) p.push(`<span class="pill c">chiuso</span>`);
    return p.length > max ? p.slice(0, max - 1).join("") + `<span class="pill altro">+${p.length - max + 1}</span>` : p.join("");
  };
  const conta = (t) => { const n = (perGiorno.get(t) ?? []).length; return n ? `<span class="conta" title="${n} ${n === 1 ? "impegno" : "impegni"}">${n}</span>` : ""; };
  const cella = (t, col, classeExtra = "") => {
    const n = (perGiorno.get(t) ?? []).length;
    return `<button type="button" class="cella${col > 4 ? " fest" : ""}${t < oggiT ? " passato" : ""}${t === oggiT ? " oggi" : ""}${classeExtra}" data-giorno="${t}" aria-label="${Number(t.slice(8))} ${MESI[Number(t.slice(5, 7)) - 1]}${n ? `, ${n} impegni` : ""}">`;
  };

  // Settimana
  const lun = lunediDi(d.sett ?? oggiT);
  const giorniSett = [0, 1, 2, 3, 4, 5, 6].map((i) => aggiungiGiorni(lun, i));
  const fine = giorniSett[6];
  const titoloSett = lun.slice(5, 7) === fine.slice(5, 7)
    ? `${Number(lun.slice(8))} – ${Number(fine.slice(8))} ${MESI[Number(fine.slice(5, 7)) - 1]} ${fine.slice(0, 4)}`
    : `${giornoMese(lun)} – ${giornoMese(fine)} ${fine.slice(0, 4)}`;
  const vistaSett = `<div class="sett5">${giorniSett.map((t, i) =>
    `${cella(t, i)}<span class="gs">${SETT[i]}</span><span class="gn">${Number(t.slice(8))}</span>${conta(t)}${pillole(t, 3)}</button>`).join("")}</div>`;

  // Mese
  const [a, m] = d.mese.split("-").map(Number);
  const giorni = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const vuoteIniziali = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7;
  let celle = SETT.map((g, i) => `<span class="gs${i > 4 ? " fest" : ""}">${g}</span>`).join("") + '<span class="cella vuota"></span>'.repeat(vuoteIniziali);
  const giorniMese = [];
  for (let g = 1; g <= giorni; g++) {
    const t = `${d.mese}-${String(g).padStart(2, "0")}`;
    giorniMese.push(t);
    celle += `${cella(t, (vuoteIniziali + g - 1) % 7)}<span class="gn">${g}</span>${conta(t)}${pillole(t, 2)}</button>`;
  }
  celle += '<span class="cella vuota"></span>'.repeat((7 - ((vuoteIniziali + giorni) % 7)) % 7);
  const prec = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
  const succ = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;

  // Il giorno scelto all'inizio: oggi, se si vede; altrimenti il primo giorno della vista
  const visibili = d.vista === "mese" ? giorniMese : giorniSett;
  const scelto = visibili.includes(oggiT) ? oggiT : visibili[0];

  // Il dettaglio di ogni giorno (già nella pagina). Se il giorno è vuoto, il prossimo impegno.
  const dettagli = [...new Set([...giorniSett, ...giorniMese])].map((t) => {
    const ev = perGiorno.get(t) ?? [];
    const g = Number(t.slice(8));
    const titolo = `${maiuscola(giornoSett(t))} ${g} ${MESI[Number(t.slice(5, 7)) - 1]}${t === oggiT ? " · oggi" : ""}`;
    const voce = (s, conData) => `<a class="ev" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}"><i class="${s.tipo === "udienza" ? "u" : "s"}"></i>
      <span class="ora">${conData ? `${giornoSett(s.data).slice(0, 3)} ${Number(s.data.slice(8))}` : s.tipo === "udienza" ? esc(s.ora || "—") : "scade"}</span>
      <span><b>${esc(s.cliente)}</b><small>${esc(s.attivita)}${conData && s.ora ? ` · ore ${esc(s.ora)}` : ""}${s.diTurno ? ` · tocca a ${esc(cognome(s.diTurno.nome))}` : ""}</small></span></a>`;
    let corpo = ev.map((s) => voce(s, false)).join("");
    if (chiusure.has(t)) corpo += `<div class="ev"><i class="c"></i><span class="ora"></span><span><b>Studio chiuso</b><small>${esc(chiusure.get(t))}</small></span></div>`;
    if (!corpo) {
      const p = prossimo(t);
      corpo = `<p class="nulla">Niente in programma.</p>${p ? `<p class="prossimo">Prossimo impegno</p>${voce(p, true)}` : ""}`;
    }
    return `<div class="det5" data-dettaglio="${t}"${t === scelto ? "" : " hidden"}><h3>${titolo}</h3>${corpo}</div>`;
  }).join("");

  const blocco = (v) => (d.vista === v ? "" : " hidden");
  return `<section class="box agenda4" data-tour="agenda"><h2>${scope === "studio" ? "Agenda dello studio" : "La mia agenda"}
    <span class="viste" role="group" aria-label="Vista dell'agenda">
      <button type="button" data-vista="settimana" aria-pressed="${d.vista === "settimana"}">Settimana</button><button type="button" data-vista="mese" aria-pressed="${d.vista === "mese"}">Mese</button></span></h2>
    <div data-vista-blocco="settimana"${blocco("settimana")}>
      <div class="mese-nav"><a href="/?sett=${aggiungiGiorni(lun, -7)}" aria-label="Settimana precedente">‹</a><b>${titoloSett}</b><a href="/?sett=${aggiungiGiorni(lun, 7)}" aria-label="Settimana successiva">›</a></div>
      ${vistaSett}</div>
    <div data-vista-blocco="mese"${blocco("mese")}>
      <div class="mese-nav"><a href="/?vista=mese&amp;mese=${prec}" aria-label="Mese precedente">‹</a><b>${maiuscola(MESI[m - 1])} ${a}</b><a href="/?vista=mese&amp;mese=${succ}" aria-label="Mese successivo">›</a></div>
      <div class="cal5">${celle}</div></div>
    <div class="leg5"><span><i class="s"></i>scadenze</span><span><i class="u"></i>udienze</span><span><i class="c"></i>chiusura</span></div>
    ${dettagli}</section>`;
}

// ── Il carico di lavoro: una barra per persona (in rosso la parte scaduta) ──
// Chi non ha incarichi nello Scadenzario non è detto che sia libero: può
// essere impegnato in altro. Per questo non lo chiamiamo mai «disponibile».
function caricoDiLavoro(carico) {
  const con = carico.filter((c) => c.attivita > 0), senza = carico.filter((c) => c.attivita === 0);
  const conScadute = con.filter((c) => c.scadute).length;
  const max = Math.max(1, ...con.map((c) => c.attivita));
  // Si vedono le prime 5; l'ordine si cambia con i pulsanti (public/js/dashboard.js), senza ricaricare
  const riga = (c, i) => `<a class="persona4" href="/scadenzario?persona=${c.persona.id}" data-scadute="${c.scadute}" data-attivita="${c.attivita}" data-turno="${c.turno}" data-nome="${esc(c.persona.nome)}"${i >= 5 ? " hidden" : ""}><span class="av4">${esc(iniziali(c.persona.nome))}</span>
    <span class="chi"><b>${esc(c.persona.nome)}</b><small>${c.attivita} attività · <span title="Attività per le quali il prossimo passaggio spetta adesso a questa persona">${c.turno} da gestire</span></small></span>
    <svg class="barra4" viewBox="0 0 100 8" preserveAspectRatio="none" role="img" aria-label="${c.attivita} attività, di cui ${c.scadute} scadute">
      <rect class="fondo" width="100" height="8" rx="2"/><rect class="tot" width="${((c.attivita / max) * 100).toFixed(1)}" height="8" rx="2"/>${c.scadute ? `<rect class="sc" width="${((c.scadute / max) * 100).toFixed(1)}" height="8" rx="2"/>` : ""}</svg>
    <span class="num4${c.scadute ? " rosso" : ""}">${c.scadute ? `${c.scadute} ${c.scadute === 1 ? "scaduta" : "scadute"}` : "nessuna scaduta"}</span></a>`;
  return `<section class="box" data-tour="carico" data-carico><h2>Carico di lavoro <small>${carico.length} persone</small></h2>
    <div class="sintesi4"><span><small>Con incarichi</small><b>${con.length}</b></span><span><small>Senza incarichi</small><b>${senza.length}</b></span><span><small>Con scadenze superate</small><b class="${conScadute ? "rosso" : ""}">${conScadute}</b></span></div>
    ${con.length > 1 ? `<div class="ordina4" role="group" aria-label="Ordina per"><span>Ordina per</span>
      <button type="button" data-ordina="scadute" aria-pressed="true">Scadute</button><button type="button" data-ordina="attivita" aria-pressed="false">Carico totale</button><button type="button" data-ordina="turno" aria-pressed="false" title="Attività per le quali il prossimo passaggio spetta adesso alla persona">Da gestire</button></div>` : ""}
    <div class="persone4">${con.map(riga).join("") || `<p class="nota">Nessuna attività aperta.</p>`}</div>
    <div class="leg-carico"><span><i class="tot"></i>attività aperte</span><span><i class="sc"></i>di cui scadute</span></div>
    ${con.length > 5 ? `<button type="button" class="tutte" data-mostra-tutti>Mostra tutte le ${con.length} persone con incarichi ›</button>` : ""}
    ${senza.length ? `<details class="senza"><summary>Senza incarichi nello Scadenzario: ${senza.length}</summary>
      <p class="nota">${senza.map((c) => esc(c.persona.nome)).join(" · ")}</p></details>` : ""}
  </section>`;
}

// ── La pagina ────────────────────────────────────────────────
function paginaDashboard(utente, d) {
  const nomeProprio = utente.nome.replace(/^(Avv\.|Dott\.(ssa)?)\s*/, "").split(" ")[0];
  const r = (s) => riga(s, utente, { admin: d.admin, puoAssegnare: d.puoInserire });
  const g = (s) => giorniDaOggi(s.data);
  let corpo;

  if (d.studio) {
    // ── Dashboard dello studio ──
    const st = d.studio;
    // Imminenti: tutto quello che cade oggi o domani (udienze comprese), sempre in cima
    const imminenti = st.aperte.filter((s) => g(s) >= 0 && g(s) <= 1).sort(perData);
    const scadute = [...st.scadute].sort(perPeso);
    const gruppi = priorita([
      { titolo: "Impegni imminenti", colore: "blu", elenco: imminenti, r, max: 3 },
      { titolo: "Scadute", colore: "rosso", elenco: scadute, r, max: 3, filtro: "scadute" },
      { titolo: "Udienze: esito da registrare", colore: "ambra", elenco: st.esito, r, max: 2, filtro: "esito" },
      { titolo: "Termini da verificare", colore: "ambra", elenco: st.daVerificare, r, max: 2, filtro: "verificare" },
      { titolo: "Da assegnare", colore: "bord", elenco: st.daAssegnare, r, max: 2, filtro: "assegnare" },
    ], "Nessuna criticità nello studio.");
    const liste = {
      crit: { titolo: "Priorità dello studio", sotto: "imminenti, scadute, da verificare, da assegnare", html: gruppi },
      aperte: { titolo: "Attività aperte", sotto: `le più vicine per data · ${st.aperte.length} in tutto`, righe: st.aperte.map(r), vuoto: "Nessuna attività aperta.", tutte: "/scadenzario" },
      scadute: { titolo: "Scadute", sotto: "prima i termini processuali", righe: scadute.map(r), vuoto: "Nessuna scadenza superata nello studio." },
      esito: { titolo: "Esito da registrare", sotto: "udienze passate ancora aperte: tenuta o rinviata?", righe: st.esito.map(r), vuoto: "Tutte le udienze passate hanno un esito." },
      assegnare: { titolo: "Da assegnare", sotto: "manca chi deve fare il prossimo passo", righe: st.daAssegnare.map(r), vuoto: "Ogni attività ha chi deve fare il prossimo passo.", tutte: "/scadenzario?persona=nessuno" },
      verificare: { titolo: "Termini da verificare", sotto: "atti fuori catalogo", righe: st.daVerificare.map(r), vuoto: "Nessun termine da verificare." },
      udienze: { titolo: "Udienze in settimana", sotto: "nello studio, prossimi 7 giorni", righe: st.udienze.map(r), vuoto: "Nessuna udienza nei prossimi 7 giorni." },
    };
    corpo = `
<div class="testa4"><h1 class="saluto4">Buongiorno, ${esc(nomeProprio)}</h1>
<p class="sotto4">${formattaEsteso(oggi())} <span class="ambito">Panoramica dello studio</span></p></div>
<div class="kpi4" data-tour="numeri" data-gruppo="studio">
  ${scheda("aperte", "cartella", "neutro", st.aperte.length, "Attività aperte", false)}
  ${scheda("scadute", "allarme", "rosso", st.scadute.length, "Scadute", false)}
  ${scheda("assegnare", "persona", "ambra", st.daAssegnare.length, "Da assegnare", false)}
  ${scheda("verificare", "bilancia", "ambra", st.daVerificare.length, "Termini da verificare", false)}
  ${scheda("udienze", "calendario", "blu", st.udienze.length, "Udienze in settimana", false)}
</div>
<div class="riga4">${pannelloElenchi("elenchi-studio", liste, "criticita")}
  <div class="pila4">${agenda(d, st.eventi, "studio")}${azioniRapide(d.puoInserire)}</div></div>
<div class="riga4 meta">${caricoDiLavoro(st.carico)}${comunicazioni(d)}</div>
${d.mie.length ? `<details class="altre" data-tour="mie"><summary>Le mie attività <small>${d.mie.length} in cui ho un incarico ▾</small></summary>
  ${d.mie.slice(0, 12).map(r).join("")}</details>` : ""}`;
  } else {
    // ── Dashboard personale ──
    // Ogni attività compare UNA volta sola, nel primo gruppo che la riguarda:
    // scadute → esito da registrare → impegni imminenti → prossime attività.
    // «Tocca a te» resta scritto sulla riga, non è un gruppo a parte.
    const tocca = d.mie.filter((s) => s.diTurno?.id === utente.id);
    const scadute = d.mie.filter((s) => s.tipo !== "udienza" && g(s) < 0).sort(perPeso);
    const esito = d.mie.filter((s) => s.tipo === "udienza" && g(s) < 0).sort(perData);
    const settimana = d.mie.filter((s) => g(s) >= 0 && g(s) <= 7);
    const udienze = settimana.filter((s) => s.tipo === "udienza");
    const imminenti = d.mie.filter((s) => g(s) >= 0 && (g(s) <= 2 || (s.tipo === "udienza" && g(s) <= 7))).sort(perData);
    const prossime = d.mie.filter((s) => g(s) >= 0 && !imminenti.includes(s) && (s.diTurno?.id === utente.id || g(s) <= 7)).sort(perData);
    const mostrate = new Set([...scadute, ...esito, ...imminenti, ...prossime]);
    const altre = d.mie.filter((s) => !mostrate.has(s));
    const gruppi = priorita([
      { titolo: "Scadute", colore: "rosso", elenco: scadute, r, max: 3, filtro: "scadute" },
      { titolo: "Udienze: esito da registrare", colore: "ambra", elenco: esito, r, max: 3 },
      { titolo: "Impegni imminenti", colore: "blu", elenco: imminenti, r, max: 4 },
      { titolo: "Prossime attività", colore: "bord", elenco: prossime, r, max: 4 },
    ], "Sei in pari: nessuna scadenza richiede il tuo intervento.");
    const liste = {
      prio: { titolo: "Le mie priorità", sotto: `${mostrate.size} ${mostrate.size === 1 ? "attività" : "attività"}`, html: gruppi },
      tocca: { titolo: "Tocca a te", sotto: "il prossimo passo è tuo", righe: tocca.map(r), vuoto: "In questo momento nessuna attività aspetta te." },
      scadute: { titolo: "Scadute", sotto: "prima i termini processuali", righe: scadute.map(r), vuoto: "Nessuna scadenza superata. Bene così." },
      settimana: { titolo: "Entro 7 giorni", sotto: "solo tue", righe: settimana.map(r), vuoto: "Niente nei prossimi 7 giorni." },
      udienze: { titolo: "Udienze in settimana", sotto: "solo tue", righe: udienze.map(r), vuoto: "Nessuna udienza nei prossimi 7 giorni." },
    };
    corpo = `
<div class="testa4"><h1 class="saluto4">Buongiorno, ${esc(nomeProprio)}</h1>
<p class="sotto4">${formattaEsteso(oggi())} <span class="ambito">Attività personali</span></p></div>
<div class="kpi4" data-tour="numeri" data-gruppo="mie">
  ${scheda("tocca", "tocca", "bord", tocca.length, "Tocca a te", false, "Richiedono il tuo intervento")}
  ${scheda("scadute", "allarme", "rosso", scadute.length, "Scadute", false)}
  ${scheda("settimana", "orologio", "ambra", settimana.length, "Entro 7 giorni", false)}
  ${scheda("udienze", "calendario", "blu", udienze.length, "Udienze in settimana", false)}
</div>
<div class="riga4">${pannelloElenchi("elenchi-mie", liste, "tocca")}<div class="pila4">${agenda(d, d.mie, "mie")}${azioniRapide(d.puoInserire)}</div></div>
<div class="riga4 meta"><details class="altre box" data-tour="altre"${altre.length ? " open" : ""}><summary>In attesa di altri <small>${altre.length} · non richiedono il tuo intervento ▾</small></summary>
  ${altre.length ? altre.map(r).join("") : `<p class="nota">Nessuna.</p>`}</details>${comunicazioni(d)}</div>`;
  }

  return layout({
    titolo: "Dashboard",
    utente,
    attiva: "dash",
    script: ["nuova-scadenza.js", "pannelli.js", "dashboard.js", ...(d.tutorial ? ["tutorial.js"] : [])],
    contenuto: `${d.tutorial ? segnapostoTutorial(utente) : ""}<div class="dash4" data-aggiornabile>${corpo}</div>`,
  });
}

module.exports = { paginaDashboard };
