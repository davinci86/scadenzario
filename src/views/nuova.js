// ─────────────────────────────────────────────────────────────
// IL MODULO "NUOVA SCADENZA"
// Funziona anche senza JavaScript (il server controlla e calcola tutto).
// Con JavaScript (public/js/nuova-scadenza.js) diventa più comodo:
// mostra solo i campi che servono e calcola l'anteprima mentre scrivi.
// ─────────────────────────────────────────────────────────────
const { esc, layout } = require("./html");
const { aiuto } = require("./aiuti");
const { TIPI, EVENTI } = require("../dominio/stati");
const { COMPITI } = require("../dominio/incarichi");
const config = require("../config");

// Solo il modulo: si usa nella finestra sovrapposta e nella pagina.
// inFinestra: nella finestra sovrapposta non c'è «Annulla» (si chiude con la ×)
// terminiAltro: i termini proposti per gli atti fuori catalogo (Impostazioni)
// categorie: le categorie (Impostazioni → Categorie)
// Ogni atto porta con sé le persone decise dal catalogo (data-redattore…):
// il JavaScript le mette nei tre campi «Chi se ne occupa».
function moduloNuova(atti, utenti, valori = {}, errori = [],
  { inFinestra = false, terminiAltro = config.terminiAltro, categorie = [] } = {}) {
  const v = (campo) => esc(valori[campo] ?? "");
  const tipo = TIPI[valori.tipo] ? valori.tipo : "scadenza";
  const ferialeAltro = valori.tipo ? valori.feriale_altro === "1" : true; // spuntato di default

  // Gli atti raggruppati per materia
  const materie = [...new Set(atti.map((a) => a.materia))];
  const opzioniAtti = materie.map((m) => `<optgroup label="${esc(m)}">${atti.filter((a) => a.materia === m)
    .map((a) => `<option value="${a.id}" data-tipo="${a.tipo}" data-evento="${esc(EVENTI[a.evento])}" data-regola="${esc(a.regolaTesto)}" data-materia="${esc(a.materia)}" data-redattore="${a.redattore_id ?? ""}" data-correttore="${a.correttore_id ?? ""}" data-deposito="${a.deposito_id ?? ""}"${String(valori.atto) === String(a.id) ? " selected" : ""}>${esc(a.nome)}</option>`)
    .join("")}</optgroup>`).join("");

  return `
<h2 class="titolo-finestra">Nuova scadenza</h2>
${errori.length ? `<div class="errore" role="alert"><b>Controlla il modulo:</b> ${errori.map(esc).join(" ")}</div>` : ""}
<form method="post" action="/scadenze" class="pannello modulo-grande" id="nuova" data-nome="Nuova scadenza"${errori.length ? " data-non-salvato" : ""}>
  <input type="hidden" name="incarichi_toccati" value="${valori.incarichi_toccati === "1" ? "1" : "0"}">

  <fieldset class="campo">
    <legend>Tipo ${aiuto("tipo")}</legend>
    <div class="scelte">${Object.entries(TIPI).map(([k, nome]) =>
      `<label class="scelta"><input type="radio" name="tipo" value="${k}"${k === tipo ? " checked" : ""}> ${nome}</label>`).join("")}</div>
  </fieldset>

  <div class="campo" id="blocco-atto">
    <div class="titolo-campo"><label for="atto">Atto</label>${aiuto("atto")}</div>
    <select id="atto" name="atto">
      <option value="">Scegli l'atto…</option>
      ${opzioniAtti}
      <option value="altro"${valori.atto === "altro" ? " selected" : ""}>Altro: non è nel catalogo</option>
    </select>
    <p class="nota" id="regola-atto"></p>
  </div>

  <div class="campo" id="blocco-categoria">
    <div class="titolo-campo"><label for="categoria">Categoria</label>${aiuto("categoria")}</div>
    <select id="categoria" name="categoria">
      <option value="">Nessuna categoria</option>
      ${categorie.map((c) => `<option value="${esc(c)}"${valori.categoria === c ? " selected" : ""}>${esc(c)}</option>`).join("")}
    </select>
  </div>

  <div class="due-colonne">
    <div class="campo"><label for="cliente">Cliente</label><input id="cliente" name="cliente" value="${v("cliente")}" placeholder="Cognome Nome" required></div>
    <div class="campo"><label for="ufficio">Ufficio <span class="facoltativo">(facoltativo)</span></label><input id="ufficio" name="ufficio" value="${v("ufficio")}" placeholder="Es. Tribunale di Napoli"></div>
  </div>
  <div class="due-colonne">
    <div class="campo"><label for="attivita">Attività da svolgere</label><input id="attivita" name="attivita" value="${v("attivita")}" placeholder="Si compila da sola scegliendo l'atto"></div>
    <div class="campo"><label for="fascicolo">N. fascicolo <span class="facoltativo">(facoltativo)</span></label><input id="fascicolo" name="fascicolo" value="${v("fascicolo")}" placeholder="Es. 1234/2025"></div>
  </div>

  <div class="riquadro" id="blocco-altro">
    <p class="avviso">Atto fuori catalogo: la scadenza resterà <b>da verificare</b> finché l'Admin non controlla il termine.</p>
    <div class="due-colonne">
      <div class="campo"><div class="titolo-campo"><label for="termine_altro">Termine</label>${aiuto("termineAltro")}</div>
        <select id="termine_altro" name="termine_altro">${terminiAltro.map((g) =>
          `<option value="${g}"${String(valori.termine_altro ?? 30) === String(g) ? " selected" : ""}>${g} giorni</option>`).join("")}
          <option value="manuale"${valori.termine_altro === "manuale" ? " selected" : ""}>Forza la data a mano…</option>
        </select></div>
      <label class="spunta" id="blocco-feriale"><input type="checkbox" name="feriale_altro" value="1"${ferialeAltro ? " checked" : ""}> Si applica la sospensione feriale (1–31 agosto) ${aiuto("feriale")}</label>
    </div>
  </div>

  <div class="due-colonne">
    <div class="campo" id="blocco-evento"><div class="titolo-campo"><label for="data_evento" id="etichetta-evento">Data di decorrenza</label>${aiuto("decorrenza")}</div><input type="date" id="data_evento" name="data_evento" value="${v("data_evento")}"></div>
    <div class="campo" id="blocco-data"><label for="data" id="etichetta-data">Data</label><div class="in-linea"><input type="date" id="data" name="data" value="${v("data")}"><input type="time" id="ora" name="ora" value="${v("ora")}" aria-label="Ora"></div></div>
  </div>
  <div class="anteprima" id="anteprima" hidden></div>

  <fieldset class="campo">
    <legend>Chi se ne occupa ${aiuto("incarichi")}</legend>
    <p class="nota" id="nota-incarichi" aria-live="polite">Per un atto del catalogo le persone si scelgono da sole. Se lasci un campo vuoto, quell'incarico resta da assegnare.</p>
    <div class="incarichi">${Object.entries(COMPITI).map(([compito, c]) => `
      <div class="campo incarico" data-compito="${compito}">
        <label for="incarico_${compito}"><b>${c.nome}</b> <span class="tenue">· ${c.spiega}</span></label>
        <select id="incarico_${compito}" name="incarico_${compito}">
          <option value="">— da assegnare —</option>
          ${utenti.map((u) => `<option value="${u.id}"${String(valori[`incarico_${compito}`]) === String(u.id) ? " selected" : ""}>${esc(u.nome)}</option>`).join("")}
        </select>
      </div>`).join("")}
    </div>
  </fieldset>

  <div class="azioni">${inFinestra ? "" : `<a class="btn" href="/scadenzario">Annulla</a>`}<button class="btn pri" type="submit">Inserisci nello scadenzario</button></div>
</form>`;
}

// La pagina intera (serve solo se JavaScript è spento)
// Il link "← Torna allo scadenzario" è lo stesso della scheda di una scadenza
const { tornaAlloScadenzario } = require("./scadenza");

function paginaNuova(utente, atti, utenti, valori, errori, opzioni = {}) {
  return layout({
    titolo: "Nuova scadenza",
    utente,
    attiva: "scadenzario",
    script: ["nuova-scadenza.js"],
    contenuto: tornaAlloScadenzario + moduloNuova(atti, utenti, valori, errori, opzioni),
  });
}

module.exports = { paginaNuova, moduloNuova };
