// ─────────────────────────────────────────────────────────────
// CIFRATURA (AES-256-GCM)
// Una sola chiave, in un file a parte accanto al database
// (dati/chiave.key, fuori da Git e fuori dai backup). Serve a:
//   • la password della casella email (Posta in uscita)
//   • il segreto della verifica in due passaggi di ogni persona
//   • i backup: un file di backup copiato altrove (NAS, chiavetta)
//     senza la chiave non si può aprire
//
// IMPORTANTE: la chiave va conservata anche FUORI dal server
// (pagina Backup → «Chiave di cifratura»). Se il server si rompe,
// per aprire i backup su un altro computer serve questa chiave.
//
// Il file nasce da solo al primo uso. Prima si chiamava
// chiave-posta.key: se c'è, viene ripresa la stessa chiave.
// ─────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const config = require("../config");

const cartellaDati = () => path.dirname(config.percorsoDb);
const fileChiave = () => process.env.CHIAVE_APP || process.env.CHIAVE_POSTA || path.join(cartellaDati(), "chiave.key");

function chiave() {
  const file = fileChiave();
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const vecchia = path.join(cartellaDati(), "chiave-posta.key");
    const testo = !process.env.CHIAVE_APP && !process.env.CHIAVE_POSTA && fs.existsSync(vecchia)
      ? fs.readFileSync(vecchia, "utf8").trim()
      : crypto.randomBytes(32).toString("base64");
    fs.writeFileSync(file, testo, { mode: 0o600 });
  }
  const buf = Buffer.from(fs.readFileSync(file, "utf8").trim(), "base64");
  if (buf.length !== 32) throw new Error("il file della chiave non è valido");
  return buf;
}

// La chiave in forma di testo (per conservarla fuori dal server) e la sua "impronta"
// breve, utile per controllare a colpo d'occhio che sia quella giusta.
const chiaveInTesto = () => chiave().toString("base64");
const improntaChiave = () => crypto.createHash("sha256").update(chiave()).digest("hex").slice(0, 8).toUpperCase();

// Sostituisce la chiave (es. su un server nuovo, per aprire i backup del vecchio).
// Restituisce un testo d'errore, o niente.
function impostaChiave(testo) {
  const buf = Buffer.from(String(testo ?? "").trim(), "base64");
  if (buf.length !== 32) return "La chiave non è valida: deve essere il testo copiato dalla pagina Backup (44 caratteri).";
  fs.mkdirSync(path.dirname(fileChiave()), { recursive: true });
  fs.writeFileSync(fileChiave(), buf.toString("base64"), { mode: 0o600 });
  return "";
}

// ── Testi brevi (password, segreti): "v1:iv:tag:dati" in base64 ──
function cifra(testo) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", chiave(), iv);
  const dati = Buffer.concat([c.update(String(testo), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), dati.toString("base64")].join(":");
}
// Restituisce il testo, oppure null se non si riesce a leggere (chiave diversa o dato rovinato)
function decifra(cifrato) {
  if (!cifrato) return "";
  try {
    const [, iv, tag, dati] = cifrato.split(":");
    const d = crypto.createDecipheriv("aes-256-gcm", chiave(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(dati, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ── File interi (i backup): "SCADC1" + iv (12) + tag (16) + dati ──
const INTESTAZIONE = Buffer.from("SCADC1");
function cifraFile(buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", chiave(), iv);
  const dati = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([INTESTAZIONE, iv, c.getAuthTag(), dati]);
}
function decifraFile(buf) {
  if (!buf.subarray(0, INTESTAZIONE.length).equals(INTESTAZIONE)) throw new Error("il file non è un backup cifrato dello Scadenzario");
  const da = INTESTAZIONE.length;
  const d = crypto.createDecipheriv("aes-256-gcm", chiave(), buf.subarray(da, da + 12));
  d.setAuthTag(buf.subarray(da + 12, da + 28));
  try {
    return Buffer.concat([d.update(buf.subarray(da + 28)), d.final()]);
  } catch {
    throw new Error("il backup è stato cifrato con un'altra chiave (o il file è rovinato)");
  }
}

module.exports = { cifra, decifra, cifraFile, decifraFile, chiaveInTesto, improntaChiave, impostaChiave, fileChiave };
