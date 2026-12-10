// ─────────────────────────────────────────────────────────────
// EMAIL
// Le email si mettono "in coda" nel database; un incaricato le spedisce.
// Il testo NON contiene mai nomi di clienti né dettagli della pratica:
// le informazioni restano nella rete dello studio.
// Finché la posta in uscita non è configurata (o è «spenta»), restano in coda.
// ─────────────────────────────────────────────────────────────
const config = require("../config");

function accodaEmail(db, utenteId, frase, oggetto = "Scadenzario: hai un promemoria") {
  const utente = db.prepare("SELECT email FROM utenti WHERE id = ? AND attivo = 1").get(utenteId);
  if (!utente?.email) return; // chi non ha un indirizzo riceve solo la notifica nell'app
  db.prepare("INSERT INTO email (utente_id, destinatario, oggetto, testo, creata) VALUES (?, ?, ?, ?, ?)").run(
    utenteId,
    utente.email,
    oggetto,
    `${frase}\n\nApri lo Scadenzario dalla rete dello studio per i dettagli.\n\n— Messaggio automatico, non rispondere.`,
    Date.now()
  );
}

// Spedisce le email in coda. "trasporto" si può sostituire nei test.
// I dati del server e la modalità (spenta / prova / attiva) si scelgono
// in Impostazioni → Posta in uscita (vedi src/servizi/posta.js).
async function inviaEmailInCoda(db, trasporto = null) {
  const { configEffettiva, creaTrasporto, annotaEsito, spiegaErrore } = require("./posta");
  const cfg = configEffettiva(db);
  // "Spenta": non parte niente, le email restano in coda.
  // (Senza impostazioni salvate, un trasporto finto dei test spedisce comunque.)
  if (cfg.modalita === "spenta" && (cfg.daPagina || !trasporto)) return 0;
  if (!trasporto) {
    if (!cfg.host) return 0;
    trasporto = creaTrasporto(cfg);
  }
  const daInviare = db.prepare("SELECT * FROM email WHERE inviata IS NULL AND errore IS NULL ORDER BY id LIMIT 50").all();
  let inviate = 0;
  for (const m of daInviare) {
    // "Prova": tutto va all'indirizzo di prova, mai alle persone dello studio
    const prova = cfg.modalita === "prova";
    try {
      await trasporto.sendMail({
        from: cfg.mittente || config.email.mittente,
        to: prova ? cfg.indirizzoProva : m.destinatario,
        subject: prova ? `[PROVA per ${m.destinatario}] ${m.oggetto}` : m.oggetto,
        text: m.testo,
      });
      db.prepare("UPDATE email SET inviata = ? WHERE id = ?").run(Date.now(), m.id);
      inviate++;
    } catch (errore) {
      const spiegato = spiegaErrore(errore);
      annotaEsito(db, false, spiegato);
      // Server irraggiungibile o password sbagliata: è un problema di tutti,
      // non di questa email. Ci fermiamo e riproviamo al prossimo giro.
      if (["EAUTH", "ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS"].includes(errore?.code)) break;
      db.prepare("UPDATE email SET errore = ? WHERE id = ?").run(spiegato.slice(0, 300), m.id);
    }
  }
  if (inviate) annotaEsito(db, true);
  return inviate;
}

const ultimeEmail = (db, quante = 20) =>
  db.prepare(`SELECT e.*, u.nome FROM email e JOIN utenti u ON u.id = e.utente_id ORDER BY e.id DESC LIMIT ?`).all(quante);

module.exports = { accodaEmail, inviaEmailInCoda, ultimeEmail };
