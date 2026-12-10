// ─────────────────────────────────────────────────────────────
// RECUPERO DELLA PASSWORD (dalla pagina di accesso)
// 1. La persona scrive il suo nome utente.
// 2. L'app manda alla sua email un CODICE di 6 cifre (niente link:
//    l'app è solo nella rete dello studio, il codice si scrive da un PC dello studio).
// 3. Con il codice sceglie una password nuova.
//
// Regole:
//   - il codice vale 15 minuti e una volta sola;
//   - 5 codici sbagliati e quel codice non vale più;
//   - al massimo 3 richieste all'ora per persona;
//   - del codice salviamo solo l'impronta (come per le password);
//   - la pagina dice sempre la stessa frase, così non si scopre
//     quali nomi utente esistono;
//   - a password cambiata si chiudono tutte le sessioni aperte
//     e arriva un'email di avviso.
// Se la posta è spenta, resta la password provvisoria data dall'Admin.
// ─────────────────────────────────────────────────────────────
const crypto = require("node:crypto");
const { creaHash, verificaPassword, HASH_FINTO } = require("../auth/password");
const { controllaPassword } = require("../auth/regole-password");
const { registra } = require("../db/registro");
const { configEffettiva, inviaSubito } = require("./posta");
const { accodaEmail } = require("./email");
const U = require("../db/utenti");

const MINUTI_VALIDITA = 15;
const TENTATIVI_MASSIMI = 5;
const RICHIESTE_ORA = 3;

const postaAttiva = (db) => configEffettiva(db).modalita !== "spenta";

const utenteDa = (db, nomeUtente) =>
  db.prepare("SELECT * FROM utenti WHERE nome_utente = ? AND attivo = 1").get(String(nomeUtente ?? "").trim().toLowerCase());

// Passo 1-2: crea e manda il codice. Risponde sempre { ok: true } se la posta è attiva
// (anche se l'utente non esiste): cosa è successo davvero finisce nel Registro.
async function richiediCodice(db, nomeUtente) {
  if (!postaAttiva(db)) return { ok: false, spenta: true };
  const ora = Date.now();
  db.prepare("DELETE FROM recupero_password WHERE creato < ?").run(ora - 24 * 3600_000); // pulizia
  const utente = utenteDa(db, nomeUtente);
  if (!utente) return { ok: true };
  if (!utente.email) {
    registra(db, utente.id, "Recupero password", "Richiesto, ma l'utente non ha un indirizzo email");
    return { ok: true };
  }
  const recenti = db.prepare("SELECT COUNT(*) AS n FROM recupero_password WHERE utente_id = ? AND creato > ?").get(utente.id, ora - 3600_000).n;
  if (recenti >= RICHIESTE_ORA) {
    registra(db, utente.id, "Recupero password", "Troppe richieste in un'ora: codice non mandato");
    return { ok: true };
  }
  // Un solo codice valido alla volta: i precedenti si annullano
  db.prepare("UPDATE recupero_password SET usato = 1 WHERE utente_id = ? AND usato = 0").run(utente.id);
  const codice = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  db.prepare("INSERT INTO recupero_password (utente_id, codice_hash, creato, scade) VALUES (?, ?, ?, ?)")
    .run(utente.id, creaHash(codice), ora, ora + MINUTI_VALIDITA * 60_000);
  const esito = await inviaSubito(db, {
    utenteId: utente.id,
    a: utente.email,
    oggetto: "Scadenzario: codice per la nuova password",
    testo: `Il tuo codice è: ${codice}\n\nScrivilo nella pagina «Password dimenticata» dello Scadenzario, da un PC dello studio. ` +
      `Vale ${MINUTI_VALIDITA} minuti e una volta sola.\n\nSe non l'hai chiesto tu, ignora questa email e avvisa l'Admin.\n\n— Messaggio automatico, non rispondere.`,
    traccia: "Codice per la nuova password (il codice non viene salvato).",
  });
  registra(db, utente.id, "Recupero password", esito.ok ? "Codice mandato per email" : `Codice NON mandato: ${esito.errore ?? "posta spenta"}`);
  return { ok: true };
}

// Passo 3: controlla il codice e imposta la password nuova.
// Restituisce un testo d'errore, oppure "" se è andato tutto bene.
function usaCodice(db, { nomeUtente, codice, nuova, conferma }) {
  const ora = Date.now();
  codice = String(codice ?? "").replace(/\s/g, "");
  nuova = String(nuova ?? "");
  // Prima le regole generali (non dipendono dalla persona, non consumano tentativi)
  const regole = controllaPassword(nuova);
  if (regole.length) return regole[0];
  if (nuova !== String(conferma ?? "")) return "Le due password non coincidono.";

  const utente = utenteDa(db, nomeUtente);
  const riga = utente && db.prepare("SELECT * FROM recupero_password WHERE utente_id = ? AND usato = 0 AND scade > ? ORDER BY id DESC LIMIT 1").get(utente.id, ora);
  const giusto = /^\d{6}$/.test(codice) && verificaPassword(codice, riga?.codice_hash ?? HASH_FINTO) && !!riga;
  const SBAGLIATO = "Codice non valido o scaduto. Controlla nome utente e codice, oppure chiedine uno nuovo.";
  if (!giusto) {
    if (riga) {
      const tentativi = riga.tentativi + 1;
      db.prepare("UPDATE recupero_password SET tentativi = ?, usato = ? WHERE id = ?").run(tentativi, tentativi >= TENTATIVI_MASSIMI ? 1 : 0, riga.id);
      registra(db, utente.id, "Recupero password", tentativi >= TENTATIVI_MASSIMI ? "Troppi codici sbagliati: codice annullato" : "Codice sbagliato");
    }
    return SBAGLIATO;
  }
  // Codice giusto: ora i controlli sulla persona (nome, password già usate). Il codice resta valido.
  const problemi = controllaPassword(nuova, { persona: { nome: utente.nome, nomeUtente: utente.nome_utente, email: utente.email },
    hashVecchi: U.hashVecchi(db, utente.id) });
  if (problemi.length) return problemi[0];

  db.prepare("UPDATE recupero_password SET usato = 1 WHERE id = ?").run(riga.id);
  U.impostaPassword(db, utente.id, nuova, { provvisoria: false }); // chiude tutte le sessioni aperte
  registra(db, utente.id, "Recupero password", "Password cambiata con il codice");
  accodaEmail(db, utente.id, "La password del tuo accesso allo Scadenzario è stata cambiata con un codice di recupero. Se non sei stato tu, avvisa subito l'Admin.",
    "Scadenzario: la tua password è stata cambiata");
  return "";
}

module.exports = { richiediCodice, usaCodice, postaAttiva, MINUTI_VALIDITA };
