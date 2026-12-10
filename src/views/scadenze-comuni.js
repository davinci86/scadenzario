// ─────────────────────────────────────────────────────────────
// PEZZI COMUNI DELLE PAGINE DELLO SCADENZARIO
// ─────────────────────────────────────────────────────────────
const { esc } = require("./html");
const { coloreDi, eChiuso } = require("../dominio/stati");
const { giorniDaOggi } = require("../dominio/date");
const { COMPITI, compitiDi } = require("../dominio/incarichi");
const { oggi } = require("../dominio/date");

// Il "semaforo": quanti giorni mancano, con il colore giusto.
function mancano(s) {
  if (eChiuso(s.stato)) return `<span class="giorni chiusa">chiusa</span>`;
  const g = giorniDaOggi(s.data);
  if (g < 0) return `<span class="giorni scaduta">scaduta da ${-g} gg</span>`;
  if (g === 0) return `<span class="giorni oggi">oggi</span>`;
  if (g === 1) return `<span class="giorni oggi">domani</span>`;
  if (g <= 7) return `<span class="giorni presto">tra ${g} gg</span>`;
  return `<span class="giorni lontana">tra ${g} gg</span>`;
}

// Chi se ne occupa, in breve: "R De Luca · C Esposito · D Romano".
// In grassetto chi è di turno; "?" dove manca qualcuno.
const cognome = (nome) => nome.replace(/^(Avv\.|Dott\.)\s*/, "").split(" ").slice(1).join(" ") || nome;
function squadraBreve(s) {
  if (!s.squadra.length) return `<span class="etichetta attenzione">Da assegnare</span>`;
  return Object.entries(s.incarichi).map(([compito, p]) => {
    const iniziale = `<abbr class="sigla" title="${COMPITI[compito].nome}">${COMPITI[compito].nome[0]}</abbr>`;
    const nome = p ? esc(cognome(p.nome)) : `<span class="manca" title="Da assegnare">?</span>`;
    return `<span class="inc${s.turno === compito ? " di-turno" : ""}"${s.turno === compito ? ' title="Prossimo intervento"' : ""}>${iniziale} ${nome}</span>`;
  }).join(" ");
}

// Il quadratino colorato dello stato
const campione = (stato) => `<span class="campione ev-${coloreDi(stato)}"></span>`;
const pillola = (stato) => `<span class="pillola">${campione(stato)}${esc(stato)}</span>`;

// ── Le fasi R · C · D: un quadratino per fase ──
// Il colore dice SOLO lo stato della fase; il motivo di un problema è scritto
// accanto, in un'etichetta (es. «Deposito non assegnato»).
//   verde  = completata          blu   = attuale (il prossimo passo da fare)
//   grigio = in attesa           rosso = attuale e oltre il termine della pratica
//   ambra (solo bordo) = nessuno è incaricato di quella fase
// Se una fase è insieme scaduta e senza incaricato, prevale il rosso.
// Le udienze hanno una fase sola: niente quadratini.
const FASI = [["redattore", "R", "Redazione"], ["correttore", "C", "Correzione"], ["deposito", "D", "Deposito"]];
const PASSO = { "Da iniziare": 0, "In elaborazione": 0, "Da correggere": 1, "Da depositare": 2 };
function fasi(s) {
  if (s.tipo === "udienza") return "";
  const n = eChiuso(s.stato) ? 3 : PASSO[s.stato] ?? 0;
  const scaduta = !eChiuso(s.stato) && s.data < oggi();
  const quadratini = FASI.map(([compito, lettera, nome], i) => {
    const p = s.incarichi?.[compito];
    const assegnata = !!p?.attivo;
    const chi = assegnata ? ` · ${esc(p.nome)}` : "";
    let classe, testo;
    if (i < n) [classe, testo] = ["completata", "completata"];
    else if (i === n && scaduta) [classe, testo] = ["scaduta", `attuale, oltre il termine${assegnata ? "" : ", non assegnata"}`];
    else if (!assegnata) [classe, testo] = ["non-assegnata", i === n ? "attuale, non assegnata" : "non assegnata"];
    else if (i === n) [classe, testo] = ["attuale", "attuale"];
    else [classe, testo] = ["attesa", "in attesa"];
    return `<span class="fase ${classe}" title="${nome}: ${testo}${chi}">${lettera}</span>`;
  }).join("");
  const riepilogo = FASI.map(([, , nome], i) => `${nome} ${i < n ? "completata" : i === n ? "attuale" : "in attesa"}`).join(", ");
  return `<span class="fasi" role="img" aria-label="${riepilogo}">${quadratini}</span>`;
}

// «Deposito non assegnato», «Correzione e deposito non assegnati», «Non assegnata»
const GENERE = { redattore: ["Redazione", "f"], correttore: ["Correzione", "f"], deposito: ["Deposito", "m"], udienza: ["Udienza", "f"] };
function nonAssegnate(s) {
  if (eChiuso(s.stato)) return "";
  const tutte = compitiDi(s.tipo);
  const mancano = tutte.filter((c) => !s.incarichi?.[c]?.attivo);
  if (!mancano.length) return "";
  if (mancano.length === tutte.length && tutte.length > 1) return "Non assegnata";
  if (mancano.length === 1) { const [nome, g] = GENERE[mancano[0]]; return `${nome} non ${g === "m" ? "assegnato" : "assegnata"}`; }
  const nomi = mancano.map((c) => GENERE[c][0].toLowerCase());
  const plurale = mancano.some((c) => GENERE[c][1] === "m") ? "assegnati" : "assegnate";
  return `${nomi.slice(0, -1).join(", ").replace(/^./, (x) => x.toUpperCase())} e ${nomi.at(-1)} non ${plurale}`;
}

// La legenda, uguale ovunque
const LEGENDA_FASI = `<div class="legenda-fasi"><span><b>Fasi</b> R = Redazione · C = Correzione · D = Deposito</span>
  <span class="voci"><span><span class="fase completata">R</span>Completata</span><span><span class="fase attuale">R</span>Attuale</span>
  <span><span class="fase attesa">R</span>In attesa</span><span><span class="fase scaduta">R</span>Scaduta</span><span><span class="fase non-assegnata">R</span>Non assegnata</span></span></div>`;

module.exports = { mancano, squadraBreve, campione, pillola, cognome, fasi, nonAssegnate, LEGENDA_FASI };
