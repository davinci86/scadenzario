// ─────────────────────────────────────────────────────────────
// REGOLE DELLE PASSWORD
// Valgono per ogni password nuova: quella scelta dalla persona,
// quella del recupero con il codice e quella provvisoria dell'Admin.
// Le password già in uso restano valide finché non si cambiano.
//
// Le stesse regole si vedono nella pagina mentre si scrive
// (public/js/password.js): ogni regola si spunta quando è rispettata.
// Il controllo vero però è questo, sul server.
// ─────────────────────────────────────────────────────────────
const { verificaPassword } = require("./password");

const MINIMO = 12;
const MASSIMO = 64;
const QUANTE_VECCHIE = 3; // non si possono riusare le ultime 3

// Le regole, in ordine, come compaiono nella pagina
const REGOLE = [
  { id: "lunghezza", testo: `Da ${MINIMO} a ${MASSIMO} caratteri`, ok: (p) => p.length >= MINIMO && p.length <= MASSIMO },
  { id: "maiuscola", testo: "Almeno una lettera maiuscola", ok: (p) => /\p{Lu}/u.test(p) },
  { id: "numero", testo: "Almeno un numero", ok: (p) => /\p{Nd}/u.test(p) },
  { id: "speciale", testo: "Almeno un carattere speciale (es. ! ? . - _ @ #)", ok: (p) => /[^\p{L}\p{N}\s]/u.test(p) },
];

// Parole troppo prevedibili: se, tolti numeri e simboli, la password è solo una di queste, non va bene
const COMUNI = new Set([
  "password", "passw", "qwerty", "qwertyuiop", "asdfgh", "abcdef", "abc", "ciao", "benvenuto", "welcome",
  "admin", "amministratore", "studio", "studiolegale", "avvocato", "avvocata", "legale", "scadenzario",
  "scadenze", "migliaccio", "napoli", "napoletano", "forzanapoli", "juventus", "inter", "milan",
  "estate", "inverno", "primavera", "autunno", "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre", "amore", "tesoro", "segreto", "cambiami",
]);

const normalizza = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// Pezzi del nome della persona che non devono stare nella password
// (es. "Avv. Luigi Migliaccio", "l.migliaccio" → luigi, migliaccio)
function pezziDelNome({ nome = "", nomeUtente = "", email = "" } = {}) {
  const parole = [nome, nomeUtente, String(email).split("@")[0]].join(" ");
  return [...new Set(normalizza(parole).split(/[^a-z]+/).filter((p) => p.length >= 4 && !["avv", "dott", "dottssa"].includes(p)))];
}

// Restituisce l'elenco dei problemi (vuoto = va bene).
// "persona" serve per il controllo sul nome; "hashVecchi" per non riusare le ultime password.
function controllaPassword(password, { persona = null, hashVecchi = [] } = {}) {
  const p = String(password ?? "");
  const problemi = REGOLE.filter((r) => !r.ok(p)).map((r) => r.testo);
  if (problemi.length) return [`La password non rispetta queste regole: ${problemi.map((t) => t.toLowerCase()).join("; ")}.`];

  const semplice = normalizza(p);
  if (persona && pezziDelNome(persona).some((pezzo) => semplice.includes(pezzo))) {
    return ["La password non può contenere il tuo nome, cognome o nome utente."];
  }
  if (COMUNI.has(semplice.replace(/[^a-z]/g, ""))) return ["Questa password è troppo facile da indovinare: scegline una meno comune."];
  if (hashVecchi.some((h) => verificaPassword(p, h))) {
    return [`Non puoi riusare la password attuale né le ${QUANTE_VECCHIE} precedenti.`];
  }
  return [];
}

// Le regole da mostrare nella pagina (per il riquadro che si spunta)
const regoleInHtml = () =>
  `<ul class="regole-password" aria-label="Regole della password">${REGOLE.map((r) =>
    `<li data-regola="${r.id}">${r.testo}</li>`).join("")}
    <li class="nota-regola">Non deve contenere il tuo nome e non deve essere troppo comune.</li></ul>`;

module.exports = { REGOLE, MINIMO, MASSIMO, QUANTE_VECCHIE, controllaPassword, regoleInHtml, pezziDelNome };
