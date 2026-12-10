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
const { formattaEsteso, giorniDaOggi, oggi } = require("../dominio/date");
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
  const turno = s.diTurno?.attivo
    ? (s.diTurno.id === utente.id ? `tocca a te (${COMPITI[s.turno].nome.toLowerCase()})` : `tocca a ${esc(cognome(s.diTurno.nome))} (${COMPITI[s.turno].nome.toLowerCase()})`)
    : "";
  return [quando, s.ufficio ? esc(s.ufficio) : "", turno].filter(Boolean).join(" · ");
}

// L'avanzamento redazione → correzione → deposito
const PASSO = { "Da iniziare": 0, "In elaborazione": 0, "Da correggere": 1, "Da depositare": 2 };
function avanzamento(s, utente) {
  if (s.tipo === "udienza" || PASSO[s.stato] === undefined) return "";
  const n = PASSO[s.stato];
  const tratti = [0, 1, 2].map((i) => `<span class="${i < n ? "f" : i === n ? "c" : ""}"></span>`).join("");
  const chi = s.diTurno?.id === utente.id ? "tocca a te" : "tocca";
  return `<div class="flusso" aria-label="Avanzamento">${tratti}<em>${chi}: ${["redazione", "correzione", "deposito"][n]}</em></div>`;
}

// Una riga dell'elenco, con l'azione giusta già sulla riga
function riga(s, utente, { admin = false } = {}) {
  const g = giorniDaOggi(s.data);
  const colore = g < 0 || g === 0 ? "" : s.tipo === "udienza" ? "blu" : g <= 7 || s.da_verificare || assegnazione(s) ? "att" : "quieta";
  const azione = assegnazione(s) ? "Assegna" : s.da_verificare && admin ? "Verifica" : "Apri";
  const mia = s.diTurno?.id === utente.id;
  return `<div class="crit ${colore}"><span class="barretta"></span>
    <div><a class="tit" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}">${esc(s.cliente)} · ${esc(s.attivita)}</a>
      <div class="det">${dettaglio(s, utente)}</div>
      <div>${urgenza(s)}${stato(s)}${assegnazione(s)}${verifica(s)}</div>${avanzamento(s, utente)}</div>
    <a class="az${mia || g < 0 ? " piena" : ""}" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}">${azione}</a></div>`;
}

// ── Le schede in alto e i loro elenchi ──
const scheda = (chiave, ico, colore, n, titolo, attiva) => `
  <button type="button" class="k ${colore}${n === 0 ? " zero" : ""}" data-filtro="${chiave}" aria-pressed="${attiva}">
    <span class="ic">${icona(ico)}</span><span class="n">${n}</span><span class="t">${titolo}</span><span class="vai">Mostra l’elenco ›</span></button>`;

// "liste": { chiave: { titolo, sotto, righe (html), vuoto } }. La prima è quella che si vede all'inizio.
function pannelloElenchi(id, liste, tour) {
  const chiavi = Object.keys(liste);
  return `<section class="box" id="${id}" data-tour="${tour}">${chiavi.map((k, i) => {
    const l = liste[k];
    return `<div class="elenco-d" data-elenco="${k}"${i ? " hidden" : ""}>
      <h2><span>${l.titolo}${i ? ` <button type="button" class="torna" data-filtro="${chiavi[0]}">× torna a «${liste[chiavi[0]].titolo}»</button>` : ""}</span> <small>${l.sotto}</small></h2>
      ${l.righe.length ? l.righe.slice(0, 8).join("") : `<div class="vuoto4"><b>✓</b>${l.vuoto}</div>`}
      ${l.righe.length > 8 ? `<a class="tutte" href="${l.tutte ?? "/scadenzario"}">Vedi tutte (${l.righe.length}) nello scadenzario ›</a>` : l.tutte && l.righe.length ? `<a class="tutte" href="${l.tutte}">Apri nello scadenzario ›</a>` : ""}
    </div>`;
  }).join("")}</section>`;
}

// ── Comunicazioni: fascicoli da confermare, segnalazioni, notifiche raggruppate per pratica ──
function comunicazioni(d) {
  const righe = [];
  for (const f of d.fascicoliDaConfermare) {
    righe.push(`<div class="com"><span><b>Fascicolo ${esc(f.numero)}</b> da confermare<small>${esc(f.chi_nome ?? "")} te lo ha consegnato</small></span>
      <a class="letto" href="/fascicoli?n=${encodeURIComponent(f.numero)}">Conferma</a></div>`);
  }
  for (const s of d.segnalazioni) {
    righe.push(`<div class="com"><span>Segnalazione di ${esc(s.da_nome)}${s.priorita === "importante" ? ` · <b class="imp">importante</b>` : ""}<small>«${esc(s.oggetto)}»</small></span>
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
    righe.push(`<div class="com"><span>${n.scadenza_id ? `<a href="/scadenze/${n.scadenza_id}" target="_blank" data-scadenza="${n.scadenza_id}">${esc(n.cliente)}</a>` : esc(n.testo)}${el.length > 1 ? ` <span class="num" title="Notifiche di questa pratica">${el.length}</span>` : ""}
      <small>${n.scadenza_id ? esc(n.testo) : ""}</small></span>
      <form method="post" action="${azione}" data-rapido><button class="letto">Letto</button></form></div>`);
  }
  return `<section class="box" data-tour="comunicazioni"><h2>Comunicazioni <small>raggruppate per pratica</small></h2>
    ${righe.length ? righe.slice(0, 7).join("") : `<div class="vuoto4"><b>✓</b>Nessun messaggio nuovo.</div>`}
    ${righe.length > 7 ? `<p class="nota spazio-sopra">Le altre nella campanella in alto.</p>` : ""}
    <p class="nota-letto">«Letto» toglie il messaggio, non risolve la pratica.</p></section>`;
}

// ── Azioni rapide: gli strumenti, sempre a portata di mano ──
const azioniRapide = (puoInserire) => `<section class="box" data-tour="strumenti"><h2>Azioni rapide</h2>
  <form class="cerca4" method="get" action="/scadenzario" role="search"><input name="q" placeholder="Cerca cliente, attività o n. fascicolo" aria-label="Cerca nello scadenzario"></form>
  <div class="rapide">
    ${puoInserire ? `<a class="pri" href="/scadenze/nuova" data-nuova><span class="i">＋</span>Nuova scadenza</a>` : ""}
    <a href="/segnalazioni/nuova" data-segnala><span class="i">✉</span>Segnala a un collega</a>
    <a href="/fascicoli"><span class="i">▤</span>Dov'è un fascicolo?</a>
    <a href="/scadenzario"><span class="i">≡</span>Lo scadenzario completo</a>
  </div></section>`;

// ── Il calendario del mese ──
function calendario(mese, eventi, chiusure, scope) {
  const [a, m] = mese.split("-").map(Number);
  const primo = new Date(Date.UTC(a, m - 1, 1));
  const giorni = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const vuoteIniziali = (primo.getUTCDay() + 6) % 7; // lunedì = 0
  const oggiT = oggi();
  const prec = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
  const succ = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
  const perGiorno = new Map();
  for (const s of eventi) { if (!perGiorno.has(s.data)) perGiorno.set(s.data, []); perGiorno.get(s.data).push(s); }

  let celle = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"].map((g, i) => `<span class="gs${i > 4 ? " fest" : ""}">${g}</span>`).join("");
  celle += '<span class="cella vuota"></span>'.repeat(vuoteIniziali);
  let dettagli = "";
  const giornoIniziale = oggiT.startsWith(mese) ? oggiT : [...perGiorno.keys()].sort()[0] ?? `${mese}-01`;
  for (let g = 1; g <= giorni; g++) {
    const t = `${mese}-${String(g).padStart(2, "0")}`;
    const col = (vuoteIniziali + g - 1) % 7;
    const ev = perGiorno.get(t) ?? [];
    const sc = ev.filter((s) => s.tipo !== "udienza"), ud = ev.filter((s) => s.tipo === "udienza");
    let pill = "";
    if (sc.length) pill += `<span class="pill ${t < oggiT ? "scad" : "s"}">${sc.length === 1 ? esc(sc[0].cliente.split(" ")[0]) : `${sc.length} scadenze`}</span>`;
    pill += ud.map((s) => `<span class="pill u">${esc(s.ora || "udienza")}</span>`).join("");
    if (chiusure.has(t)) pill += `<span class="pill c">chiuso</span>`;
    celle += `<button type="button" class="cella${col > 4 ? " fest" : ""}${t < oggiT ? " passato" : ""}${t === oggiT ? " oggi" : ""}${t === giornoIniziale ? " sel" : ""}" data-giorno="${t}" aria-label="${g} ${MESI[m - 1]}${ev.length ? `, ${ev.length} impegni` : ""}"><span class="gn">${g}</span>${pill}</button>`;
    // Il dettaglio di ogni giorno è già nella pagina: cliccando si mostra (niente attese)
    const titolo = `${giornoSett(t).replace(/^./, (c) => c.toUpperCase())} ${g} ${MESI[m - 1]}${t === oggiT ? " · oggi" : ""}`;
    dettagli += `<div class="det5" data-dettaglio="${t}"${t === giornoIniziale ? "" : " hidden"}><h3>${titolo}</h3>${
      ev.length || chiusure.has(t)
        ? ev.map((s) => `<a class="ev" href="/scadenze/${s.id}" target="_blank" data-scadenza="${s.id}"><i class="${s.tipo === "udienza" ? "u" : "s"}"></i>
            <span class="ora">${s.tipo === "udienza" ? esc(s.ora || "—") : "scade"}</span>
            <span><b>${esc(s.cliente)}</b><small>${esc(s.attivita)}${s.diTurno ? ` · tocca a ${esc(cognome(s.diTurno.nome))}` : ""}</small></span></a>`).join("")
          + (chiusure.has(t) ? `<div class="ev"><i class="c"></i><span class="ora"></span><span><b>Studio chiuso</b><small>${esc(chiusure.get(t))}</small></span></div>` : "")
        : `<p class="nulla">Niente in programma.</p>`}</div>`;
  }
  const resto = (7 - ((vuoteIniziali + giorni) % 7)) % 7;
  celle += '<span class="cella vuota"></span>'.repeat(resto);
  return `<section class="box" data-tour="agenda"><h2>${scope === "studio" ? "Agenda dello studio" : "La mia agenda"}
    <span class="mese-nav"><a href="/?mese=${prec}" aria-label="Mese precedente">‹</a><b>${MESI[m - 1].replace(/^./, (c) => c.toUpperCase())} ${a}</b><a href="/?mese=${succ}" aria-label="Mese successivo">›</a></span></h2>
    <div class="cal5">${celle}</div>
    <div class="leg5"><span><i class="s"></i>scadenze</span><span><i class="u"></i>udienze</span><span><i class="c"></i>chiusura dello studio</span></div>
    ${dettagli}</section>`;
}

// ── Il carico di lavoro (al posto di «Chi ha cosa») ──
function caricoDiLavoro(carico) {
  const con = carico.filter((c) => c.attivita > 0), senza = carico.filter((c) => c.attivita === 0);
  const riga = (c) => `<tr><td><a href="/scadenzario?persona=${c.persona.id}"><span class="av4">${esc(iniziali(c.persona.nome))}</span>${esc(c.persona.nome)}</a></td>
    <td class="n">${c.attivita}</td><td class="n">${c.turno}</td><td class="n${c.scadute ? " rosso" : ""}">${c.scadute}</td>
    <td><span class="sit ${c.scadute ? "r" : c.turno >= 5 ? "a" : c.attivita ? "v" : "g"}">${c.scadute ? "Ha scadute" : c.turno >= 5 ? "Carico alto" : c.attivita ? "In regola" : "Nessun incarico"}</span></td></tr>`;
  return `<section class="box" data-tour="carico"><h2>Carico di lavoro <small>ordinato per criticità</small></h2>
    <div class="scorre"><table class="carico"><thead><tr><th>Persona</th><th class="n">Attività</th><th class="n">Di turno</th><th class="n">Scadute</th><th>Situazione</th></tr></thead>
    <tbody>${con.map(riga).join("") || `<tr><td colspan="5" class="nota">Nessuna attività aperta.</td></tr>`}</tbody></table></div>
    ${senza.length ? `<details class="senza"><summary>Mostra anche ${senza.length === 1 ? "la persona" : `le ${senza.length} persone`} senza attività</summary>
      <div class="scorre"><table class="carico"><tbody>${senza.map(riga).join("")}</tbody></table></div></details>` : ""}
  </section>`;
}

// ── La pagina ────────────────────────────────────────────────
function paginaDashboard(utente, d) {
  const nomeProprio = utente.nome.replace(/^(Avv\.|Dott\.(ssa)?)\s*/, "").split(" ")[0];
  const r = (s) => riga(s, utente, { admin: d.admin });
  let corpo;

  if (d.studio) {
    // ── Dashboard dello studio ──
    const st = d.studio;
    const liste = {
      crit: { titolo: "Richiede il tuo intervento", sotto: "ordinate per urgenza", righe: st.criticita.map(r), vuoto: "Nessuna criticità nello studio." },
      aperte: { titolo: "Attività aperte", sotto: `le più vicine per data · ${st.aperte.length} in tutto`, righe: st.aperte.map(r), vuoto: "Nessuna attività aperta.", tutte: "/scadenzario" },
      scadute: { titolo: "Scadute", sotto: "nello studio", righe: st.scadute.map(r), vuoto: "Nessuna scadenza superata nello studio." },
      assegnare: { titolo: "Da assegnare", sotto: "manca chi deve fare il prossimo passo", righe: st.daAssegnare.map(r), vuoto: "Ogni attività ha chi deve fare il prossimo passo.", tutte: "/scadenzario?persona=nessuno" },
      verificare: { titolo: "Termini da verificare", sotto: "atti fuori catalogo", righe: st.daVerificare.map(r), vuoto: "Nessun termine da verificare." },
      udienze: { titolo: "Udienze in settimana", sotto: "nello studio, prossimi 7 giorni", righe: st.udienze.map(r), vuoto: "Nessuna udienza nei prossimi 7 giorni." },
    };
    corpo = `
<h1 class="saluto4">Buongiorno, ${esc(nomeProprio)}</h1>
<p class="sotto4">${formattaEsteso(oggi())} · Panoramica dello studio <span class="ambito">I numeri sono di tutto lo studio</span></p>
<div class="kpi4" data-tour="numeri" data-gruppo="studio">
  ${scheda("aperte", "cartella", "neutro", st.aperte.length, "Attività aperte", false)}
  ${scheda("scadute", "allarme", "rosso", st.scadute.length, "Scadute", false)}
  ${scheda("assegnare", "persona", "ambra", st.daAssegnare.length, "Da assegnare", false)}
  ${scheda("verificare", "bilancia", "ambra", st.daVerificare.length, "Termini da verificare", false)}
  ${scheda("udienze", "calendario", "blu", st.udienze.length, "Udienze in settimana", false)}
</div>
<div class="riga4">${pannelloElenchi("elenchi-studio", liste, "criticita")}
  <div class="pila4">${azioniRapide(d.puoInserire)}${comunicazioni(d)}</div></div>
<div class="riga4 meta">${caricoDiLavoro(st.carico)}${calendario(d.mese, st.eventi, d.chiusure, "studio")}</div>
${d.mie.length ? `<details class="altre" data-tour="mie"><summary>Le mie attività <small>${d.mie.length} in cui ho un incarico ▾</small></summary>
  ${d.mie.slice(0, 12).map(r).join("")}</details>` : ""}`;
  } else {
    // ── Dashboard personale ──
    const tocca = d.mie.filter((s) => s.diTurno?.id === utente.id);
    const scadute = d.mie.filter((s) => giorniDaOggi(s.data) < 0);
    const settimana = d.mie.filter((s) => { const g = giorniDaOggi(s.data); return g >= 0 && g <= 7; });
    const udienze = settimana.filter((s) => s.tipo === "udienza");
    const priorita = [...new Set([...scadute, ...tocca])].sort((a, b) => a.data.localeCompare(b.data));
    const altre = d.mie.filter((s) => !priorita.includes(s));
    const liste = {
      prio: { titolo: "Le tue priorità", sotto: "scadute e quelle in cui tocca a te", righe: priorita.map(r), vuoto: "Sei in pari: nessuna scadenza richiede il tuo intervento." },
      tocca: { titolo: "Tocca a te", sotto: "il prossimo passo è tuo", righe: tocca.map(r), vuoto: "In questo momento nessuna attività aspetta te." },
      scadute: { titolo: "Scadute", sotto: "solo tue", righe: scadute.map(r), vuoto: "Nessuna scadenza superata. Bene così." },
      settimana: { titolo: "Entro 7 giorni", sotto: "solo tue", righe: settimana.map(r), vuoto: "Niente nei prossimi 7 giorni." },
      udienze: { titolo: "Udienze in settimana", sotto: "solo tue", righe: udienze.map(r), vuoto: "Nessuna udienza nei prossimi 7 giorni." },
    };
    corpo = `
<h1 class="saluto4">Buongiorno, ${esc(nomeProprio)}</h1>
<p class="sotto4">${formattaEsteso(oggi())} · La tua giornata <span class="ambito">I numeri sono solo tuoi</span></p>
<div class="kpi4" data-tour="numeri" data-gruppo="mie">
  ${scheda("tocca", "tocca", "bord", tocca.length, "Tocca a te", false)}
  ${scheda("scadute", "allarme", "rosso", scadute.length, "Scadute", false)}
  ${scheda("settimana", "orologio", "ambra", settimana.length, "Entro 7 giorni", false)}
  ${scheda("udienze", "calendario", "blu", udienze.length, "Udienze in settimana", false)}
</div>
<div class="riga4">${pannelloElenchi("elenchi-mie", liste, "tocca")}<div class="pila4">${azioniRapide(d.puoInserire)}</div></div>
<div class="riga4 meta">${calendario(d.mese, d.mie, d.chiusure, "mie")}${comunicazioni(d)}</div>
<details class="altre" data-tour="altre"><summary>Le altre mie scadenze <small>${altre.length} in attesa di altri ▾</small></summary>
  ${altre.length ? altre.map(r).join("") : `<p class="nota">Nessuna.</p>`}</details>`;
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
