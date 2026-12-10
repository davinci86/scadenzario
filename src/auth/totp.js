// ─────────────────────────────────────────────────────────────
// VERIFICA IN DUE PASSAGGI (TOTP, lo standard RFC 6238)
// È lo stesso sistema di Google Authenticator, Microsoft Authenticator
// e simili (app gratuite). Funziona SENZA Internet:
//   • all'attivazione l'app sul telefono e lo Scadenzario si scambiano
//     un "segreto" (il QR code);
//   • da quel momento entrambi calcolano, ogni 30 secondi, lo stesso
//     codice di 6 cifre a partire dal segreto e dall'ora.
// Per questo l'orologio del server deve essere giusto (lo è, se Windows
// si sincronizza da solo).
// Accettiamo anche il codice dei 30 secondi prima e dopo (telefono un
// po' avanti o indietro), e ogni codice vale una volta sola.
// ─────────────────────────────────────────────────────────────
const crypto = require("node:crypto");
const qrcode = require("../vendor/qrcode-generator");

const PERIODO = 30;   // secondi
const CIFRE = 6;
const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; // base32

function base32(buf) {
  let bit = "", testo = "";
  for (const b of buf) bit += b.toString(2).padStart(8, "0");
  for (let i = 0; i < bit.length; i += 5) testo += ALFABETO[parseInt(bit.slice(i, i + 5).padEnd(5, "0"), 2)];
  return testo;
}
function daBase32(testo) {
  const pulito = String(testo).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bit = "";
  for (const c of pulito) bit += ALFABETO.indexOf(c).toString(2).padStart(5, "0");
  const byte = [];
  for (let i = 0; i + 8 <= bit.length; i += 8) byte.push(parseInt(bit.slice(i, i + 8), 2));
  return Buffer.from(byte);
}

const nuovoSegreto = () => base32(crypto.randomBytes(20));
const passoDi = (ms = Date.now()) => Math.floor(ms / 1000 / PERIODO);

// Il codice di un certo "passo" di 30 secondi
function codice(segreto, passo) {
  const contatore = Buffer.alloc(8);
  contatore.writeBigUInt64BE(BigInt(passo));
  const h = crypto.createHmac("sha1", daBase32(segreto)).update(contatore).digest();
  const da = h[h.length - 1] & 0x0f;
  const n = (h.readUInt32BE(da) & 0x7fffffff) % 10 ** CIFRE;
  return String(n).padStart(CIFRE, "0");
}

// Controlla un codice. Restituisce il passo usato (da salvare, così non si
// può riusare), oppure null. "ultimo" = l'ultimo passo già usato.
function verifica(segreto, scritto, { ultimo = 0, ora = Date.now() } = {}) {
  const c = String(scritto ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(c) || !segreto) return null;
  const adesso = passoDi(ora);
  for (const passo of [adesso, adesso - 1, adesso + 1]) {
    if (passo <= ultimo) continue;
    if (crypto.timingSafeEqual(Buffer.from(codice(segreto, passo)), Buffer.from(c))) return passo;
  }
  return null;
}

// L'indirizzo che l'app del telefono legge dal QR code
const indirizzoApp = (segreto, nomeUtente) =>
  `otpauth://totp/${encodeURIComponent(`Scadenzario:${nomeUtente}`)}?secret=${segreto}&issuer=Scadenzario&digits=${CIFRE}&period=${PERIODO}`;

// Il QR code come disegno SVG (generato qui sul server: niente Internet)
function qrSvg(testo) {
  const qr = qrcode(0, "M");
  qr.addData(testo);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: "QR code per l'app di autenticazione" });
}

// La chiave da scrivere a mano, a gruppi di 4: «JBSW Y3DP …»
const aGruppi = (segreto) => segreto.match(/.{1,4}/g).join(" ");

// ── Codici di riserva: per entrare se il telefono si perde ──
// 10 codici, ognuno vale una volta. Si salvano solo le impronte.
const ALFABETO_RISERVA = "abcdefghjkmnpqrstuvwxyz23456789"; // niente 0/o, 1/l/i
function nuoviCodiciRiserva(quanti = 10) {
  return Array.from({ length: quanti }, () => {
    const c = Array.from(crypto.randomBytes(8), (b) => ALFABETO_RISERVA[b % ALFABETO_RISERVA.length]).join("");
    return `${c.slice(0, 4)}-${c.slice(4)}`;
  });
}
const improntaRiserva = (c) => crypto.createHash("sha256").update(String(c).toLowerCase().replace(/[^a-z0-9]/g, "")).digest("hex");

module.exports = { nuovoSegreto, codice, verifica, passoDi, indirizzoApp, qrSvg, aGruppi, nuoviCodiciRiserva, improntaRiserva, base32, daBase32 };
