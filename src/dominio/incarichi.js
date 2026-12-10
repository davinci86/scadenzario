// ─────────────────────────────────────────────────────────────
// GLI INCARICHI: CHI FA COSA SU OGNI SCADENZA
// Come ha chiesto lo studio, ogni scadenza (e ogni adempimento) ha
// tre incarichi, ognuno affidato a una persona:
//   • Redattore   prepara la bozza
//   • Correttore  corregge la bozza
//   • Deposito    deposita l'atto
// Le udienze ne hanno uno solo: chi segue l'udienza.
//
// Per gli atti del catalogo le tre persone le decide il catalogo
// (Impostazioni → Catalogo degli atti): si assegnano da sole quando
// si inserisce la scadenza. Admin ed Editor possono sempre cambiarle,
// tutte e tre o una sola.
//
// Lo STATO dice di chi è il turno: «In elaborazione» tocca al
// redattore, «Da correggere» al correttore, «Da depositare» a chi
// deposita. Quando lo stato cambia, la persona di turno riceve
// la notifica «Tocca a te».
// ─────────────────────────────────────────────────────────────
const { eChiuso } = require("./stati");

const COMPITI = {
  redattore: { nome: "Redattore", spiega: "prepara la bozza", tocca: "preparare la bozza" },
  correttore: { nome: "Correttore", spiega: "corregge la bozza", tocca: "correggere la bozza" },
  deposito: { nome: "Deposito", spiega: "deposita l'atto", tocca: "depositare l'atto" },
  udienza: { nome: "Udienza", spiega: "segue l'udienza", tocca: "preparare e seguire l'udienza" },
};

// Gli incarichi previsti per ogni tipo
const compitiDi = (tipo) => (tipo === "udienza" ? ["udienza"] : ["redattore", "correttore", "deposito"]);

// Gli incarichi che il catalogo può decidere per un atto (le udienze non hanno atto)
const COMPITI_ATTO = ["redattore", "correttore", "deposito"];

// Di chi è il turno, in base allo stato
const TURNO = {
  "Da iniziare": "redattore",
  "In elaborazione": "redattore",
  "Da correggere": "correttore",
  "Da depositare": "deposito",
};
function turnoDi(tipo, stato) {
  if (eChiuso(stato)) return null;
  if (tipo === "udienza") return "udienza";
  return TURNO[stato] ?? null;
}

// «Redattore e Deposito»: i compiti di una persona su una scadenza, a parole
function compitiDiPersona(s, utenteId) {
  const nomi = Object.entries(s.incarichi ?? {})
    .filter(([, p]) => p?.id === utenteId).map(([c]) => COMPITI[c].nome);
  return nomi.length > 1 ? `${nomi.slice(0, -1).join(", ")} e ${nomi.at(-1)}` : nomi[0] ?? "";
}

module.exports = { COMPITI, COMPITI_ATTO, compitiDi, turnoDi, compitiDiPersona };
