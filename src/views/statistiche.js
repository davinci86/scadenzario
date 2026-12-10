// ─────────────────────────────────────────────────────────────
// LA PAGINA DELLE STATISTICHE
// Due viste con la stessa struttura:
//   • STUDIO: pratiche chiuse, puntualità, tempi per passaggio,
//     udienze, per persona, per materia;
//   • PERSONA: i passaggi completati da quella persona.
// I grafici sono disegni SVG fatti qui; passando il mouse su una barra
// compare il dettaglio (public/js/statistiche.js). I colori dei
// grafici stanno nel CSS: la regola di sicurezza dell'app non permette
// stili scritti nella pagina.
// ─────────────────────────────────────────────────────────────
const { esc, layout } = require("./html");
const { PERIODI } = require("../db/statistiche");

const COMPITI = [["redattore", "Redazione", "fino a «Da correggere»"], ["correttore", "Correzione", "fino a «Da depositare»"],
  ["deposito", "Deposito", "fino a «Depositato» o «Completato»"]];
const NOMI_COMPITO = { redattore: "Redazione", correttore: "Correzione", deposito: "Deposito", udienza: "Udienza" };
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const virgola = (n) => String(n).replace(".", ",");
const giorni = (n) => (n == null ? "—" : `${virgola(n)} gg`);
const perc = (n) => (n == null ? "—" : `${n}%`);
const iniziali = (nome) => nome.replace(/^(Avv\.|Dott\.(ssa)?|Abg\.)\s*/, "").split(" ").map((p) => p[0]).slice(0, 2).join("");
const dataBreve = (t) => `${Number(t.slice(8))} ${MESI[Number(t.slice(5, 7)) - 1]}`;

// Il confronto con il periodo precedente («▲ 3 sul periodo prima»)
function variazione(ora, prima, { meglio = "su", unita = "" } = {}) {
  if (ora == null || prima == null) return `<span class="var">nessun dato nel periodo prima</span>`;
  const d = Math.round((ora - prima) * 10) / 10;
  if (d === 0) return `<span class="var">come il periodo prima</span>`;
  const buono = (d > 0) === (meglio === "su");
  const valore = Math.abs(d);
  const u = unita === " punti" && valore === 1 ? " punto" : unita;
  return `<span class="var ${buono ? "su" : "giu"}">${d > 0 ? "▲" : "▼"} ${virgola(valore)}${u} sul periodo prima</span>`;
}
const scheda = (titolo, valore, sotto = "", classe = "") =>
  `<div class="st-k ${classe}"><small>${titolo}</small><b>${valore}</b>${sotto}</div>`;

// Grafico a barre per mese: entro il termine (blu) in basso, dopo il termine (rosso) sopra.
// Un solo asse; il dettaglio di ogni mese compare al passaggio del mouse.
function grafico(serie, unita) {
  const W = 640, H = 220, sx = 30, sy = 10, bh = H - sy - 24, n = serie.length;
  const gap = n > 6 ? 10 : 18, bw = (W - sx - gap * n) / n;
  const max = Math.max(...serie.map((s) => s.entro + s.dopo), 0);
  // Le righe dell'asse: 4-6 righe "tonde"; la cima del grafico è sempre una riga
  const passo = [1, 2, 5, 10, 20, 50, 100].find((p) => max / p <= 5) ?? 200;
  const cima = Math.max(passo * 4, Math.ceil(max / passo) * passo);
  const y = (v) => sy + bh - (v / cima) * bh;
  let g = "";
  for (let v = 0; v <= cima; v += passo) {
    g += `<line class="st-griglia" x1="${sx}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="st-asse" x="${sx - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  serie.forEach((s, i) => {
    const x = sx + gap / 2 + i * (bw + gap), ya = y(s.entro), yb = y(s.entro + s.dopo), base = y(0);
    const tot = s.entro + s.dopo;
    const dettaglio = tot
      ? `${s.lungo}|Entro il termine: ${s.entro}|Dopo il termine: ${s.dopo}|Totale: ${tot} ${unita} · ${Math.round((s.entro / tot) * 100)}% entro il termine`
      : `${s.lungo}|Nessun dato`;
    g += `<g class="st-barra" data-dettaglio="${esc(dettaglio)}" tabindex="0" aria-label="${esc(dettaglio.replaceAll("|", ", "))}">`;
    g += `<rect class="st-bersaglio" x="${x - gap / 2}" y="${sy}" width="${bw + gap}" height="${bh}"/>`;
    if (s.entro) g += `<rect class="st-entro" x="${x}" y="${ya}" width="${bw}" height="${base - ya}" rx="3"/>`;
    if (s.dopo) g += `<rect class="st-dopo" x="${x}" y="${yb}" width="${bw}" height="${Math.max(1, ya - yb - (s.entro ? 2 : 0))}" rx="3"/>`;
    g += `<text class="st-asse" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${s.breve}</text></g>`;
  });
  return `<div class="st-grafico"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafico per mese">${g}</svg><div class="st-tip" hidden></div></div>
    <div class="st-leg"><span><i class="entro"></i>Entro il termine</span><span><i class="dopo"></i>Dopo il termine</span></div>`;
}

// Una barretta orizzontale (SVG) e una percentuale con barretta
const barretta = (v, max, classe = "") =>
  `<svg class="st-barretta" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="fondo" width="100" height="10" rx="3"/>${v ? `<rect class="pieno ${classe}" width="${((v / max) * 100).toFixed(1)}" height="10" rx="3"/>` : ""}</svg>`;
const conBarretta = (p) => (p == null ? "—" : `<span class="st-pct">${barretta(p, 100, p < 85 ? "basso" : "")}${p}%</span>`);

function tempiPerPassaggio(tempi) {
  const valori = COMPITI.map(([c]) => tempi[c] ?? 0);
  const max = Math.max(...valori, 1) * 1.1;
  return COMPITI.map(([c, nome, sotto]) => `<div class="st-fase"><span>${nome}<small>${sotto}</small></span>
    ${barretta(tempi[c] ?? 0, max)}<span class="v">${giorni(tempi[c])}</span></div>`).join("");
}

const vuoto = (testo) => `<p class="st-vuoto">${testo}</p>`;

function vistaStudio(st, mesi) {
  const nessuno = !st.chiuse && !st.persone.some((p) => p.completati);
  return `
<div class="st-kpi">
  ${scheda("Pratiche chiuse", st.chiuse, variazione(st.chiuse, st.chiusePrima))}
  ${scheda("Chiuse entro il termine", perc(st.puntualita), variazione(st.puntualita, st.puntualitaPrima, { unita: " punti" }))}
  ${scheda("Margine medio", giorni(st.margine), `<span class="var">prima del termine</span>`)}
  ${scheda("Udienze tenute", st.udienze.tenute, `<span class="var">${st.udienze.rinviate} rinviate</span>`)}
  ${scheda("Scadute ora", st.scaduteOra, `<span class="var">aperte e oltre il termine</span>`, st.scaduteOra ? "rosso" : "")}
</div>
${nessuno ? `<div class="st-avviso">Nel periodo scelto non ci sono ancora pratiche chiuse né passaggi completati. I numeri si riempiono man mano che lo studio aggiorna gli stati delle scadenze.</div>` : ""}
<div class="st-riga">
  <section class="st-box"><h2>Pratiche chiuse per mese <small>ultimi ${mesi} mesi</small></h2>
    <p class="st-sotto">Chiuse entro il termine o dopo. Una pratica conta una volta sola, anche se ci hanno lavorato più persone.</p>
    ${grafico(st.mesi, "pratiche")}</section>
  <section class="st-box"><h2>Tempo medio per passaggio <small>giorni</small></h2>
    <p class="st-sotto">Da quando il passaggio diventa «di turno» a quando viene completato.</p>
    ${tempiPerPassaggio(st.tempi)}
    <div class="st-udi"><span><small>Udienze tenute</small><b>${st.udienze.tenute}</b></span><span><small>Rinviate</small><b>${st.udienze.rinviate}</b></span>
      <span><small>Esito da registrare</small><b class="${st.udienze.esitoDaRegistrare ? "ambra" : ""}">${st.udienze.esitoDaRegistrare}</b></span></div></section>
</div>
<div class="st-riga">
  <section class="st-box"><h2>Per persona <small>clicca un nome per le sue statistiche</small></h2>
    ${st.persone.length ? `<div class="scorre"><table class="st-tab"><thead><tr><th>Persona</th><th class="n">Passaggi</th><th class="n">Entro il termine</th><th class="n">Tempo medio</th><th class="n" title="Attività in cui ora tocca a questa persona">Di turno</th><th class="n" title="Scadute adesso, con un suo incarico">Scadute</th></tr></thead>
    <tbody>${st.persone.map((p) => `<tr><td class="chi"><a href="/statistiche?mesi=${mesi}&amp;persona=${p.persona.id}"><span class="av4">${esc(iniziali(p.persona.nome))}</span>${esc(p.persona.nome)}</a></td>
      <td class="n">${p.completati}</td><td class="n">${conBarretta(p.puntualita)}</td><td class="n">${giorni(p.tempo)}</td><td class="n">${p.diTurno}</td><td class="n${p.scadute ? " rosso" : ""}">${p.scadute}</td></tr>`).join("")}</tbody></table></div>`
      : vuoto("Nessuno ha ancora completato passaggi nel periodo.")}
    <p class="st-nota">Una pratica passa da più persone (redazione, correzione, deposito): qui si contano i passaggi di ciascuno, quindi il totale non coincide con le pratiche chiuse dello studio.</p></section>
  <section class="st-box"><h2>Per materia</h2>
    ${st.materie.length ? `<table class="st-tab"><thead><tr><th>Materia</th><th class="n">Chiuse</th><th class="n">Entro il termine</th><th class="n">Aperte</th></tr></thead>
    <tbody>${st.materie.map((m) => `<tr><td>${esc(m.nome)}</td><td class="n">${m.chiuse}</td><td class="n">${conBarretta(m.chiuse ? Math.round((m.entro / m.chiuse) * 100) : null)}</td><td class="n">${m.aperte}</td></tr>`).join("")}</tbody></table>`
      : vuoto("Nessuna pratica nel periodo.")}</section>
</div>`;
}

function vistaPersona(p, mesi, propria) {
  const tu = propria ? "te" : "lui o lei";
  return `
<div class="st-kpi">
  ${scheda("Passaggi completati", p.completati, variazione(p.completati, p.completatiPrima))}
  ${scheda("Entro il termine", perc(p.puntualita), variazione(p.puntualita, p.puntualitaPrima, { unita: " punti" }))}
  ${scheda("Tempo medio", giorni(p.tempo), variazione(p.tempo, p.tempoPrima, { meglio: "giu", unita: " gg" }))}
  ${scheda("Di turno ora", p.diTurno, `<span class="var">tocca a ${tu}</span>`)}
  ${scheda("Scadute ora", p.scadute, `<span class="var">con ${propria ? "un tuo" : "un suo"} incarico</span>`, p.scadute ? "rosso" : "")}
</div>
${p.completati ? "" : `<div class="st-avviso">Nel periodo scelto non ci sono ancora passaggi completati. Un passaggio si completa cambiando lo stato quando il proprio turno è finito (es. «In elaborazione» → «Da correggere»).</div>`}
<div class="st-riga">
  <section class="st-box"><h2>Passaggi completati per mese <small>ultimi ${mesi} mesi</small></h2>
    <p class="st-sotto">Redazioni, correzioni e depositi completati, entro il termine della pratica o dopo.</p>
    ${grafico(p.mesi, "passaggi")}</section>
  <section class="st-box"><h2>Tempo medio per passaggio <small>giorni</small></h2>
    <p class="st-sotto">Da quando il passaggio diventa «di turno» a quando viene completato.</p>
    ${tempiPerPassaggio({ redattore: p.per.redattore.tempo, correttore: p.per.correttore.tempo, deposito: p.per.deposito.tempo })}</section>
</div>
<div class="st-riga">
  <section class="st-box"><h2>Per passaggio <small>ultimi ${mesi} mesi</small></h2>
    <table class="st-tab"><thead><tr><th>Passaggio</th><th class="n">Completati</th><th class="n">Entro il termine</th><th class="n">Tempo medio</th></tr></thead>
    <tbody>${[...COMPITI, ["udienza", "Udienze tenute"]].map(([c, nome]) => { const x = p.per[c];
      return `<tr><td>${nome}</td><td class="n">${x.completati}</td><td class="n">${conBarretta(x.completati ? Math.round((x.entro / x.completati) * 100) : null)}</td><td class="n">${giorni(x.tempo)}</td></tr>`; }).join("")}</tbody></table></section>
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
  // Admin e titolari scelgono di chi vedere le statistiche; il menu si invia da solo (public/js/statistiche.js)
  const scegli = d.tutto ? `<form class="st-scegli" method="get" action="/statistiche"><input type="hidden" name="mesi" value="${d.mesi}">
    <select name="persona" aria-label="Di chi vedere le statistiche" data-invia><option value="">Tutto lo studio</option>
    ${d.persone.map((p) => `<option value="${p.id}"${d.scelta?.id === p.id ? " selected" : ""}>${esc(p.nome)}</option>`).join("")}</select>
    <noscript><button class="pulsante secondario">Vedi</button></noscript></form>` : "";
  const contenuto = `<div class="statistiche">
<div class="st-testa"><h1 class="saluto4">${esc(titolo)}</h1><span class="ambito">${ambito}</span>
  <div class="st-comandi">${d.tutto && d.scelta ? `<a class="st-torna" href="/statistiche?mesi=${d.mesi}">← Tutto lo studio</a>` : ""}${scegli}
    <span class="viste" role="group" aria-label="Periodo">${PERIODI.map((m) => `<a href="${qs(m)}"${m === d.mesi ? ' aria-current="true"' : ""}>${m} mesi</a>`).join("")}</span></div></div>
${d.studio ? vistaStudio(d.studio, d.mesi) : vistaPersona(d.persona, d.mesi, propria)}
<p class="st-piede">I numeri si calcolano dallo storico delle scadenze: contano i cambi di stato registrati dal giorno in cui lo studio usa lo Scadenzario.</p>
</div>`;
  return layout({ titolo: "Statistiche", utente, attiva: "statistiche", script: ["pannelli.js", "statistiche.js"], contenuto });
}

module.exports = { paginaStatistiche };
