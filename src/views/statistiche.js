// ─────────────────────────────────────────────────────────────
// LA PAGINA DELLE STATISTICHE
// Due viste con la stessa struttura:
//   • STUDIO: pratiche chiuse, puntualità, andamento (nuove, chiuse,
//     arretrato), colli di bottiglia, udienze, per persona, per materia;
//   • PERSONA: i passaggi completati da quella persona; le udienze a parte.
// I grafici sono disegni SVG fatti qui; passando il mouse su una barra
// o su un punto compare il dettaglio (public/js/statistiche.js). I colori
// dei grafici stanno nel CSS: la regola di sicurezza dell'app non
// permette stili scritti nella pagina.
// ─────────────────────────────────────────────────────────────
const { esc, layout } = require("./html");
const { PERIODI, GIORNI_PERIODO } = require("../db/statistiche");

const COMPITI = [["redattore", "Redazione", "fino a «Da correggere»"], ["correttore", "Correzione", "fino a «Da depositare»"],
  ["deposito", "Deposito", "fino a «Depositato» o «Completato»"]];
const NOMI_COMPITO = { redattore: "Redazione", correttore: "Correzione", deposito: "Deposito" };
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const virgola = (n) => String(n).replace(".", ",");
const giorni = (n) => (n == null ? "—" : `${virgola(n)} gg`);
const perc = (n) => (n == null ? "—" : `${n}%`);
const iniziali = (nome) => nome.replace(/^(Avv\.|Dott\.(ssa)?|Abg\.)\s*/, "").split(" ").map((p) => p[0]).slice(0, 2).join("");
const dataBreve = (t) => `${Number(t.slice(8))} ${MESI[Number(t.slice(5, 7)) - 1]}`;
const dataLunga = (t) => `${dataBreve(t)} ${t.slice(0, 4)}`;

// Il confronto con il periodo precedente («▲ 3 sul periodo prima»)
function variazione(ora, prima, { meglio = "su", unita = "" } = {}) {
  if (ora == null || prima == null) return `<span class="var">nessun dato nel periodo prima</span>`;
  const d = Math.round((ora - prima) * 10) / 10;
  if (d === 0) return `<span class="var">come il periodo prima</span>`;
  const buono = (d > 0) === (meglio === "su");
  const valore = Math.abs(d);
  const u = unita === " punti" && valore === 1 ? " punto" : unita;
  return `<span class="var ${buono ? "su" : "giu"}">${d > 0 ? "▲" : "▼"} ${virgola(valore)}${u} rispetto a prima</span>`;
}
const scheda = (titolo, valore, sotto = "", classe = "") =>
  `<div class="st-k ${classe}"><small>${titolo}</small><b>${valore}</b>${sotto}</div>`;

// ── Gli assi: righe "tonde", la cima è sempre una riga ──
function asse(max) {
  const passo = [1, 2, 5, 10, 20, 50, 100, 200].find((p) => max / p <= 5) ?? 500;
  return { passo, cima: Math.max(passo * 4, Math.ceil(max / passo) * passo) };
}
const W = 640, H = 220, SX = 30, SY = 10, BH = H - SY - 24;
function griglia(cima, passo) {
  const y = (v) => SY + BH - (v / cima) * BH;
  let g = "";
  for (let v = 0; v <= cima; v += passo) g += `<line class="st-griglia" x1="${SX}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="st-asse" x="${SX - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  return { g, y };
}
// Mesi parziali: il primo (il periodo comincia a metà mese) e quello in corso, con l'asterisco
const etichettaMese = (m) => (m.inCorso || m.parziale ? `${m.breve}*` : m.breve);
const titoloMese = (m) => (m.inCorso ? `${m.lungo} (in corso)` : m.parziale ? `${m.lungo} (dal ${m.dal}: parziale)` : m.lungo);
const notaParziali = (serie) => (serie.some((m) => m.inCorso || m.parziale) ? "<span>* mese parziale: si contano solo i giorni del periodo</span>" : "");
const avvolgi = (svg, leggenda) => `<div class="st-grafico">${svg}<div class="st-tip" hidden></div></div>${leggenda}`;
const barra = (dettaglio, contenuto) =>
  `<g class="st-barra" data-dettaglio="${esc(dettaglio)}" tabindex="0" aria-label="${esc(dettaglio.replaceAll("|", ", "))}">${contenuto}</g>`;

// Barre impilate per mese: entro il termine (blu) in basso, dopo il termine (rosso) sopra
function graficoPuntualita(serie, unita) {
  const n = serie.length, gap = n > 6 ? 10 : 18, bw = (W - SX - gap * n) / n;
  const { passo, cima } = asse(Math.max(...serie.map((s) => s.entro + s.dopo), 0));
  const { g: base, y } = griglia(cima, passo);
  let g = base;
  serie.forEach((s, i) => {
    const x = SX + gap / 2 + i * (bw + gap), ya = y(s.entro), yb = y(s.entro + s.dopo), zero = y(0);
    const tot = s.entro + s.dopo;
    const d = tot ? `${titoloMese(s)}|Entro il termine: ${s.entro}|Dopo il termine: ${s.dopo}|Totale: ${tot} ${unita} · ${Math.round((s.entro / tot) * 100)}% entro il termine` : `${titoloMese(s)}|Nessun dato`;
    let c = `<rect class="st-bersaglio" x="${x - gap / 2}" y="${SY}" width="${bw + gap}" height="${BH}"/>`;
    if (s.entro) c += `<rect class="st-entro${s.inCorso || s.parziale ? " in-corso" : ""}" x="${x}" y="${ya}" width="${bw}" height="${zero - ya}" rx="3"/>`;
    if (s.dopo) c += `<rect class="st-dopo${s.inCorso || s.parziale ? " in-corso" : ""}" x="${x}" y="${yb}" width="${bw}" height="${Math.max(1, ya - yb - (s.entro ? 2 : 0))}" rx="3"/>`;
    c += `<text class="st-asse" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${etichettaMese(s)}</text>`;
    g += barra(d, c);
  });
  return avvolgi(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafico per mese">${g}</svg>`,
    `<div class="st-leg"><span><i class="entro"></i>Entro il termine</span><span><i class="dopo"></i>Dopo il termine</span>${notaParziali(serie)}</div>`);
}

// Barre affiancate per mese: nuove attività e attività chiuse
function graficoNuoveChiuse(andamento) {
  const n = andamento.length, gap = n > 6 ? 10 : 18, gw = (W - SX - gap * n) / n, bw = (gw - 2) / 2;
  const { passo, cima } = asse(Math.max(...andamento.flatMap((m) => [m.nuove, m.chiuse]), 0));
  const { g: base, y } = griglia(cima, passo);
  let g = base;
  andamento.forEach((m, i) => {
    const x = SX + gap / 2 + i * (gw + gap), zero = y(0);
    const saldo = m.chiuse - m.nuove;
    const d = `${titoloMese(m)}|Nuove: ${m.nuove}|Chiuse: ${m.chiuse}|${saldo > 0 ? `Il carico è sceso di ${saldo}` : saldo < 0 ? `Il carico è salito di ${-saldo}` : "Il carico è rimasto uguale"}`;
    let c = `<rect class="st-bersaglio" x="${x - gap / 2}" y="${SY}" width="${gw + gap}" height="${BH}"/>`;
    if (m.nuove) c += `<rect class="st-nuove${m.inCorso || m.parziale ? " in-corso" : ""}" x="${x}" y="${y(m.nuove)}" width="${bw}" height="${zero - y(m.nuove)}" rx="3"/>`;
    if (m.chiuse) c += `<rect class="st-chiuse${m.inCorso || m.parziale ? " in-corso" : ""}" x="${x + bw + 2}" y="${y(m.chiuse)}" width="${bw}" height="${zero - y(m.chiuse)}" rx="3"/>`;
    c += `<text class="st-asse" x="${x + gw / 2}" y="${H - 6}" text-anchor="middle">${etichettaMese(m)}</text>`;
    g += barra(d, c);
  });
  return avvolgi(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Nuove e chiuse per mese">${g}</svg>`,
    `<div class="st-leg"><span><i class="nuove"></i>Nuove attività</span><span><i class="chiuse"></i>Attività chiuse</span>${notaParziali(andamento)}</div>`);
}

// Linea: l'arretrato a fine mese (attività con il termine superato e non chiuse)
function graficoArretrato(andamento) {
  const n = andamento.length, passoX = (W - SX - 20) / Math.max(1, n - 1);
  const { passo, cima } = asse(Math.max(...andamento.map((m) => m.arretrato), 0));
  const { g: base, y } = griglia(cima, passo);
  const x = (i) => SX + 10 + i * passoX;
  let g = base + `<polyline class="st-linea" points="${andamento.map((m, i) => `${x(i)},${y(m.arretrato)}`).join(" ")}"/>`;
  andamento.forEach((m, i) => {
    const d = `${titoloMese(m)}|${m.inCorso ? "Oggi" : "A fine mese"}: ${m.arretrato} ${m.arretrato === 1 ? "attività" : "attività"} con il termine superato e non chiuse`;
    g += barra(d, `<rect class="st-bersaglio" x="${x(i) - passoX / 2}" y="${SY}" width="${passoX}" height="${BH}"/>
      <circle class="st-punto" cx="${x(i)}" cy="${y(m.arretrato)}" r="4.5"/><text class="st-asse" x="${x(i)}" y="${H - 6}" text-anchor="middle">${etichettaMese(m)}</text>`);
  });
  const ultimo = andamento.at(-1);
  if (ultimo) g += `<text class="st-valore" x="${x(n - 1)}" y="${y(ultimo.arretrato) - 10}" text-anchor="middle">${ultimo.arretrato}</text>`;
  return avvolgi(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Arretrato a fine mese">${g}</svg>`, "");
}

// Una barretta orizzontale (SVG) e una percentuale con barretta (sempre blu: nessuna soglia)
const barretta = (v, max, classe = "") =>
  `<svg class="st-barretta" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="fondo" width="100" height="10" rx="3"/>${v ? `<rect class="pieno ${classe}" width="${Math.min(100, (v / max) * 100).toFixed(1)}" height="10" rx="3"/>` : ""}</svg>`;
const conBarretta = (p) => (p == null ? "—" : `<span class="st-pct">${barretta(p, 100)}${p}%</span>`);

function tempiPerPassaggio(tempi) {
  const valori = COMPITI.map(([c]) => tempi[c] ?? 0);
  const max = Math.max(...valori, 1) * 1.1;
  return COMPITI.map(([c, nome, sotto]) => `<div class="st-fase"><span>${nome}<small>${sotto}</small></span>
    ${barretta(tempi[c] ?? 0, max)}<span class="v">${giorni(tempi[c])}</span></div>`).join("");
}
function colliDiBottiglia(fasi) {
  const max = Math.max(...COMPITI.map(([c]) => fasi[c].attivita), 1);
  return COMPITI.map(([c, nome]) => { const f = fasi[c];
    return `<div class="st-fase st-collo"><span>${nome}<small>in questa fase da ${giorni(f.giorni)} in media</small></span>
    <svg class="st-barretta" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${f.attivita} attività, di cui ${f.scadute} scadute"><rect class="fondo" width="100" height="10" rx="3"/>${f.attivita ? `<rect class="pieno" width="${((f.attivita / max) * 100).toFixed(1)}" height="10" rx="3"/>` : ""}${f.scadute ? `<rect class="scaduta" width="${((f.scadute / max) * 100).toFixed(1)}" height="10" rx="3"/>` : ""}</svg>
    <span class="v">${f.attivita}<small class="${f.scadute ? "rosso" : ""}">${f.scadute} ${f.scadute === 1 ? "scaduta" : "scadute"}</small></span></div>`; }).join("")
    + `<div class="st-leg"><span><i class="entro"></i>Non scadute</span><span><i class="dopo"></i>Scadute</span></div>`;
}
const riquadroUdienze = (u, propria) => `<div class="st-udi">
  <span><small>Tenute</small><b>${u.tenute}</b></span><span><small>Rinviate</small><b>${u.rinviate}</b></span>
  <span><small>In settimana</small><b>${u.inSettimana}</b></span>
  <span><small>Esito da registrare</small><b class="${u.esitoDaRegistrare ? "ambra" : ""}">${u.esitoDaRegistrare}</b></span></div>
  <p class="st-nota">Le udienze non entrano nei tempi e nella puntualità: il tempo fino all'udienza non è lavoro${propria ? "" : " di chi la segue"}.</p>`;

const vuoto = (testo) => `<p class="st-vuoto">${testo}</p>`;

function vistaStudio(st, d) {
  const nessuno = !st.chiuse && !st.persone.some((p) => p.completati);
  const f = d.filtri;
  const filtro = `<form class="st-filtri" method="get" action="/statistiche"><input type="hidden" name="mesi" value="${d.mesi}">
    <label>Fase <select name="fase" data-invia><option value="">Tutte</option>${COMPITI.map(([c, n]) => `<option value="${c}"${f.compito === c ? " selected" : ""}>${n}</option>`).join("")}</select></label>
    <label>Materia <select name="materia" data-invia><option value="">Tutte</option>${st.elencoMaterie.map((m) => `<option${f.materia === m ? " selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
    <noscript><button class="pulsante secondario">Applica</button></noscript></form>`;
  return `
<div class="st-kpi">
  ${scheda("Pratiche chiuse", st.chiuse, variazione(st.chiuse, st.chiusePrima))}
  ${scheda("Chiuse entro il termine", perc(st.puntualita), variazione(st.puntualita, st.puntualitaPrima, { unita: " punti" }))}
  ${scheda("Margine prima del termine", giorni(st.margine), `<span class="var">mediana ${giorni(st.margineMediano)}</span>`)}
  ${scheda("Attività aperte", st.aperte, `<span class="var">${st.apertoOperative} attività, ${st.aperte - st.apertoOperative} udienze</span>`)}
  ${scheda("Scadute ora", st.scaduteOra, `<span class="var">termine superato, non chiuse</span>`, st.scaduteOra ? "rosso" : "")}
</div>
${nessuno ? `<div class="st-avviso">Nel periodo scelto non ci sono ancora pratiche chiuse né passaggi completati. I numeri si riempiono man mano che lo studio aggiorna gli stati delle scadenze.</div>` : ""}
<div class="st-riga">
  <section class="st-box"><h2>Nuove e chiuse per mese <small>attività, senza udienze</small></h2>
    <p class="st-sotto">Se le chiuse superano le nuove, il carico dello studio scende.</p>
    ${graficoNuoveChiuse(st.andamento)}</section>
  <section class="st-box"><h2>Dove si ferma il lavoro <small>adesso</small></h2>
    <p class="st-sotto">Le attività aperte per fase, quante sono già scadute, e da quanti giorni sono in quella fase. Una fase più lunga non vuol dire inefficiente: redigere richiede più tempo che depositare.</p>
    ${colliDiBottiglia(st.fasi)}</section>
</div>
<div class="st-riga">
  <section class="st-box"><h2>Arretrato <small>a fine mese</small></h2>
    <p class="st-sotto">Attività con il termine superato e non ancora chiuse. Se la linea scende, lo studio sta recuperando.</p>
    ${graficoArretrato(st.andamento)}</section>
  <section class="st-box"><h2>Udienze <small>periodo scelto</small></h2>${riquadroUdienze(st.udienze, false)}</section>
</div>
<div class="st-riga">
  <section class="st-box"><h2>Pratiche chiuse per mese</h2>
    <p class="st-sotto">Chiuse entro il termine o dopo. Una pratica conta una volta sola, anche se ci hanno lavorato più persone.</p>
    ${graficoPuntualita(st.chiuseMesi, "pratiche")}</section>
  <section class="st-box"><h2>Tempo medio per passaggio <small>periodo scelto</small></h2>
    <p class="st-sotto">Dall'inizio della fase (o dall'assegnazione, se la persona è arrivata dopo) a quando viene completata. È il tempo trascorso, non le ore effettivamente lavorate.</p>
    ${tempiPerPassaggio(st.tempi)}
    <div class="st-ind">
      <span><small>Riaperte</small><b>${st.riaperte}</b><em>pratiche chiuse e poi riaperte</em></span>
      <span><small>Tempo senza assegnazione</small><b>${giorni(st.senzaAssegnazione)}</b><em>dall'inserimento all'incarico che mancava</em></span>
    </div></section>
</div>
<div class="st-riga">
  <section class="st-box"><h2>Per persona <small>clicca un nome per le sue statistiche</small></h2>
    ${filtro}
    ${st.persone.length ? `<table class="st-tab st-persone"><thead><tr><th>Persona</th><th class="n">Passaggi</th><th class="n">Entro termine</th><th class="n">Tempo medio</th><th class="n" title="Attività per le quali il prossimo passaggio spetta adesso a questa persona">Da gestire</th><th class="n" title="Scadute adesso, con un suo incarico">Scadute</th></tr></thead>
    <tbody>${st.persone.map((p, i) => `<tr${i >= 10 ? " hidden data-in-piu" : ""}><td class="chi"><a href="/statistiche?mesi=${d.mesi}&amp;persona=${p.persona.id}"><span class="av4">${esc(iniziali(p.persona.nome))}</span><span class="nome">${esc(p.persona.nome)}</span></a></td>
      <td class="n">${p.completati}</td><td class="n">${conBarretta(p.puntualita)}</td><td class="n">${giorni(p.tempo)}</td><td class="n">${p.diTurno}</td><td class="n${p.scadute ? " rosso" : ""}">${p.scadute}</td></tr>`).join("")}</tbody></table>
    ${st.persone.length > 10 ? `<button type="button" class="tutte" data-mostra-persone>Mostra tutte le ${st.persone.length} persone ›</button>` : ""}`
      : vuoto("Nessuno ha ancora completato passaggi nel periodo.")}
    <p class="st-nota">In ordine di nome: non è una classifica. Completare dieci depositi non equivale a redigere dieci ricorsi, per questo si può filtrare per fase e materia. Si contano i passaggi di ciascuno, quindi il totale non coincide con le pratiche chiuse.</p></section>
  <section class="st-box"><h2>Per materia</h2>
    ${st.materie.length ? `<table class="st-tab"><thead><tr><th>Materia</th><th class="n">Chiuse</th><th class="n">Entro il termine</th><th class="n" title="Aperte adesso, udienze comprese">Aperte</th></tr></thead>
    <tbody>${st.materie.map((m) => `<tr><td>${esc(m.nome)}</td><td class="n">${m.chiuse}</td><td class="n">${conBarretta(m.chiuse ? Math.round((m.entro / m.chiuse) * 100) : null)}</td><td class="n">${m.aperte}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Totale</td><td class="n">${st.chiuse}</td><td class="n">${perc(st.puntualita)}</td><td class="n">${st.aperte}</td></tr></tfoot></table>
    <p class="st-nota">«Aperte» comprende le udienze, come nella dashboard.</p>`
      : vuoto("Nessuna pratica nel periodo.")}</section>
</div>`;
}

function vistaPersona(p, mesi, propria) {
  const tu = propria ? "te" : "lui o lei";
  return `
<div class="st-kpi">
  ${scheda("Passaggi completati", p.completati, variazione(p.completati, p.completatiPrima))}
  ${scheda("Entro il termine", perc(p.puntualita), variazione(p.puntualita, p.puntualitaPrima, { unita: " punti" }))}
  ${scheda("Tempo medio operativo", giorni(p.tempo), variazione(p.tempo, p.tempoPrima, { meglio: "giu", unita: " gg" }))}
  ${scheda("Da gestire ora", p.diTurno, `<span class="var">${propria ? "tocca a te" : "il prossimo passo è suo"}</span>`)}
  ${scheda("Scadute ora", p.scadute, `<span class="var">con ${propria ? "un tuo" : "un suo"} incarico</span>`, p.scadute ? "rosso" : "")}
  ${scheda("Udienze tenute", p.udienze.tenute, `<span class="var">${p.udienze.rinviate} rinviate</span>`)}
</div>
${p.completati ? "" : `<div class="st-avviso">Nel periodo scelto non ci sono ancora passaggi completati. Un passaggio si completa cambiando lo stato quando il proprio turno è finito (es. «In elaborazione» → «Da correggere»).</div>`}
<div class="st-riga">
  <section class="st-box"><h2>Passaggi completati per mese <small>senza udienze</small></h2>
    <p class="st-sotto">Redazioni, correzioni e depositi completati, entro il termine della pratica o dopo.</p>
    ${graficoPuntualita(p.mesi, "passaggi")}</section>
  <section class="st-box"><h2>Tempi operativi <small>periodo scelto</small></h2>
    <p class="st-sotto">Dall'inizio della fase (o dall'assegnazione, se la persona è arrivata dopo) a quando viene completata. È il tempo trascorso, non le ore effettivamente lavorate.</p>
    ${tempiPerPassaggio({ redattore: p.per.redattore.tempo, correttore: p.per.correttore.tempo, deposito: p.per.deposito.tempo })}</section>
</div>
<div class="st-riga">
  <section class="st-box"><h2>Per passaggio <small>periodo scelto</small></h2>
    <table class="st-tab"><thead><tr><th>Passaggio</th><th class="n">Completati</th><th class="n">Entro il termine</th><th class="n">Tempo medio</th></tr></thead>
    <tbody>${COMPITI.map(([c, nome]) => { const x = p.per[c];
      return `<tr><td>${nome}</td><td class="n">${x.completati}</td><td class="n">${conBarretta(x.completati ? Math.round((x.entro / x.completati) * 100) : null)}</td><td class="n">${giorni(x.tempo)}</td></tr>`; }).join("")}</tbody></table>
    <h2 class="st-h2-sotto">Udienze</h2>${riquadroUdienze(p.udienze, propria)}</section>
  <section class="st-box"><h2>Ultimi passaggi completati</h2>
    ${p.ultimi.length ? `<div class="st-passi">${p.ultimi.map((u) => `<a class="st-passo${u.entro ? "" : " tardi"}" href="/scadenze/${u.id}" target="_blank" data-scadenza="${u.id}"><i></i>
      <span><b>${esc(u.cliente)} · ${esc(u.attivita)}</b><small>${NOMI_COMPITO[u.compito]} · ${dataBreve(u.giorno)}</small></span>
      <span class="etic ${u.entro ? "udi" : "urg"}">${u.entro ? "entro il termine" : "dopo il termine"}</span></a>`).join("")}</div>`
      : vuoto("Ancora nessun passaggio completato.")}</section>
</div>`;
}

function paginaStatistiche(utente, d) {
  const propria = d.scelta?.id === utente.id;
  const titolo = !d.scelta ? "Statistiche" : propria ? "Le mie statistiche" : d.scelta.nome;
  const ambito = !d.scelta ? "Tutto lo studio" : propria ? "Solo le tue" : "Statistiche di una persona";
  const qs = (mesi) => `/statistiche?mesi=${mesi}${d.scelta && d.tutto ? `&amp;persona=${d.scelta.id}` : ""}`;
  const periodo = (d.studio ?? d.persona).periodo;
  // Admin e titolari scelgono di chi vedere le statistiche; il menu si invia da solo (public/js/statistiche.js)
  const scegli = d.tutto ? `<form class="st-scegli" method="get" action="/statistiche"><input type="hidden" name="mesi" value="${d.mesi}">
    <select name="persona" aria-label="Di chi vedere le statistiche" data-invia><option value="">Tutto lo studio</option>
    ${d.persone.map((p) => `<option value="${p.id}"${d.scelta?.id === p.id ? " selected" : ""}>${esc(p.nome)}</option>`).join("")}</select>
    <noscript><button class="pulsante secondario">Vedi</button></noscript></form>` : "";
  const contenuto = `<div class="statistiche">
<div class="st-testa"><h1 class="saluto4">${esc(titolo)}</h1><span class="ambito">${ambito}</span>
  <div class="st-comandi">${d.tutto && d.scelta ? `<a class="st-torna" href="/statistiche?mesi=${d.mesi}">← Tutto lo studio</a>` : ""}${scegli}
    <span class="viste" role="group" aria-label="Periodo">${PERIODI.map((m) => `<a href="${qs(m)}"${m === d.mesi ? ' aria-current="true"' : ""} title="Ultimi ${GIORNI_PERIODO[m]} giorni">${m} mesi</a>`).join("")}</span></div></div>
<p class="st-periodo">Dal ${dataLunga(periodo.da)} a oggi (${GIORNI_PERIODO[d.mesi]} giorni), confrontati con i ${GIORNI_PERIODO[d.mesi]} giorni precedenti.</p>
${d.studio ? vistaStudio(d.studio, d) : vistaPersona(d.persona, d.mesi, propria)}
<p class="st-piede">I numeri si calcolano dallo storico delle scadenze: contano i cambi di stato registrati dal giorno in cui lo studio usa lo Scadenzario.</p>
</div>`;
  return layout({ titolo: "Statistiche", utente, attiva: "statistiche", script: ["pannelli.js", "statistiche.js"], contenuto });
}

module.exports = { paginaStatistiche };
