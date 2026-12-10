// ─────────────────────────────────────────────────────────────
// DATABASE
// Usiamo SQLite, già incluso in Node.js: niente da installare.
// Il database è un unico file (dati/scadenzario.db).
// Dentro ci sono "tabelle", come fogli Excel: righe e colonne.
// ─────────────────────────────────────────────────────────────
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");

function apriDatabase(percorso) {
  // ":memory:" = database temporaneo in memoria, lo usano i test.
  if (percorso !== ":memory:") {
    fs.mkdirSync(path.dirname(percorso), { recursive: true });
  }
  const db = new DatabaseSync(percorso);

  // Controlla che i collegamenti tra tabelle siano sempre validi
  // (es. una sessione deve appartenere a un utente che esiste).
  db.exec("PRAGMA foreign_keys = ON;");

  creaTabelle(db);
  aggiornaTabelle(db);
  return db;
}

// Aggiunge le colonne nate dopo la creazione delle tabelle.
// (Così un database già esistente si aggiorna da solo, senza perdere dati.)
function aggiornaTabelle(db) {
  const colonne = (tabella) => db.prepare(`PRAGMA table_info(${tabella})`).all().map((c) => c.name);
  const aggiungi = (tabella, colonna, definizione) => {
    if (!colonne(tabella).includes(colonna)) db.exec(`ALTER TABLE ${tabella} ADD COLUMN ${colonna} ${definizione}`);
  };
  // La preferenza personale chiaro/scuro
  aggiungi("utenti", "tema", "TEXT NOT NULL DEFAULT 'chiaro'");
  // Dalla Tappa 3: preferenze personali e qualifica di titolare
  aggiungi("utenti", "minuti_blocco", "INTEGER NOT NULL DEFAULT 10");
  aggiungi("utenti", "email", "TEXT NOT NULL DEFAULT ''");
  aggiungi("utenti", "titolare", "INTEGER NOT NULL DEFAULT 0");
  // Dalla Tappa 3: blocco dello schermo
  aggiungi("sessioni", "bloccata", "INTEGER NOT NULL DEFAULT 0");
  aggiungi("sessioni", "tentativi_sblocco", "INTEGER NOT NULL DEFAULT 0");
  // Gestione utenti: password provvisoria da cambiare, utenti eliminati
  aggiungi("utenti", "cambia_password", "INTEGER NOT NULL DEFAULT 0"); // 1 = deve sceglierne una nuova
  aggiungi("utenti", "eliminato", "INTEGER"); // quando è stato eliminato (vuoto = no)
  // Menu laterale compresso (solo icone): preferenza personale
  aggiungi("utenti", "menu_compresso", "INTEGER NOT NULL DEFAULT 0");
  // Dalla Tappa 4: una notifica può portare a una pagina (segnalazioni, fascicoli)
  aggiungi("notifiche", "link", "TEXT");
  // Categorie e squadre: ogni scadenza ha la sua categoria (la materia),
  // e ogni categoria può avere una squadra predefinita (vedi db/categorie.js)
  aggiungi("scadenze", "materia", "TEXT NOT NULL DEFAULT ''");
  // Le scadenze con un atto ma senza categoria prendono la categoria del loro atto
  db.exec(`UPDATE scadenze SET materia = (SELECT a.materia FROM atti a WHERE a.id = scadenze.atto_id)
           WHERE atto_id IS NOT NULL AND materia = ''`);
  db.exec(`CREATE TABLE IF NOT EXISTS categorie_squadre (
    materia   TEXT NOT NULL,
    utente_id INTEGER NOT NULL REFERENCES utenti(id),
    referente INTEGER NOT NULL DEFAULT 0,  -- 1 = è il referente predefinito
    PRIMARY KEY (materia, utente_id)
  )`);
  // La Guida: le pagine scritte dall'Admin ("Procedure dello studio").
  // Il manuale dell'app invece sta nella cartella guida/ del progetto.
  db.exec(`CREATE TABLE IF NOT EXISTS guida_pagine (
    id         INTEGER PRIMARY KEY,
    titolo     TEXT NOT NULL,
    testo      TEXT NOT NULL,
    ordine     INTEGER NOT NULL DEFAULT 0,
    modificata INTEGER NOT NULL,
    autore_id  INTEGER REFERENCES utenti(id)
  )`);
  // Il tutorial: 1 = già visto (completato o saltato)
  aggiungi("utenti", "tutorial_visto", "INTEGER NOT NULL DEFAULT 0");
  // Gli incarichi (redattore, correttore, deposito; per le udienze chi la segue).
  // Sostituiscono la "squadra" con referente: vedi src/dominio/incarichi.js.
  // La tabella squadre resta, ma ora è solo l'elenco delle persone con un incarico
  // (la tiene aggiornata db/scadenze.js): serve a permessi, filtri e promemoria.
  db.exec(`CREATE TABLE IF NOT EXISTS incarichi (
      scadenza_id INTEGER NOT NULL REFERENCES scadenze(id),
      compito     TEXT NOT NULL CHECK (compito IN ('redattore', 'correttore', 'deposito', 'udienza')),
      utente_id   INTEGER NOT NULL REFERENCES utenti(id),
      PRIMARY KEY (scadenza_id, compito)
    )`);
  // Le persone decise dal catalogo per ogni atto
  aggiungi("atti", "redattore_id", "INTEGER REFERENCES utenti(id)");
  aggiungi("atti", "correttore_id", "INTEGER REFERENCES utenti(id)");
  aggiungi("atti", "deposito_id", "INTEGER REFERENCES utenti(id)");
  migraIncarichi(db);
  // Verifica in due passaggi (facoltativa, ognuno la attiva dal profilo). Vedi src/auth/due-passaggi.js.
  aggiungi("utenti", "totp_attivo", "INTEGER NOT NULL DEFAULT 0");
  aggiungi("utenti", "totp_segreto", "TEXT");        // cifrato
  aggiungi("utenti", "totp_in_attesa", "TEXT");      // cifrato: durante l'attivazione
  aggiungi("utenti", "totp_ultimo", "INTEGER NOT NULL DEFAULT 0"); // l'ultimo codice usato (non si riusa)
  aggiungi("utenti", "totp_riserva", "TEXT");        // impronte dei codici di riserva (JSON)
  // I PC su cui la persona ha scelto «ricorda questo PC per 30 giorni»
  db.exec(`CREATE TABLE IF NOT EXISTS dispositivi_fidati (
      token_hash TEXT PRIMARY KEY,
      utente_id  INTEGER NOT NULL REFERENCES utenti(id),
      scade      INTEGER NOT NULL
    )`);
  // Quando è stata scelta la password (per il cambio periodico). Chi non ce l'ha parte da oggi.
  aggiungi("utenti", "password_cambiata", "INTEGER");
  db.prepare("UPDATE utenti SET password_cambiata = ? WHERE password_cambiata IS NULL").run(Date.now());
  // Le impronte delle ultime password, per non riusarle (mai le password vere)
  db.exec(`CREATE TABLE IF NOT EXISTS password_precedenti (
      id        INTEGER PRIMARY KEY,
      utente_id INTEGER NOT NULL REFERENCES utenti(id),
      hash      TEXT NOT NULL,
      fino_al   INTEGER NOT NULL
    )`);
  // L'elenco delle categorie: così una categoria esiste anche senza atti
  // (es. creata per le udienze). All'avvio si aggiungono quelle già in uso.
  db.exec(`CREATE TABLE IF NOT EXISTS categorie (nome TEXT PRIMARY KEY COLLATE NOCASE);
    INSERT OR IGNORE INTO categorie (nome)
      SELECT materia FROM atti WHERE materia <> '' UNION SELECT materia FROM categorie_squadre
      UNION SELECT materia FROM scadenze WHERE materia <> '';`);
  // Dalla Tappa 5: per quanti giorni tenere ogni tipo di backup (lo decide l'Admin)
  db.exec("CREATE TABLE IF NOT EXISTS impostazioni_backup (tipo TEXT PRIMARY KEY, giorni INTEGER NOT NULL)");
  // Recupero della password: i codici a 6 cifre mandati per email.
  // Del codice si salva solo l'impronta, come per le password.
  db.exec(`CREATE TABLE IF NOT EXISTS recupero_password (
      id          INTEGER PRIMARY KEY,
      utente_id   INTEGER NOT NULL REFERENCES utenti(id),
      codice_hash TEXT NOT NULL,
      creato      INTEGER NOT NULL,
      scade       INTEGER NOT NULL,
      tentativi   INTEGER NOT NULL DEFAULT 0,
      usato       INTEGER NOT NULL DEFAULT 0       -- 1 = usato, annullato o bruciato dai tentativi
    )`);
  // Posta in uscita (Impostazioni → Posta in uscita). Una sola riga.
  // La password della casella è CIFRATA (vedi src/servizi/posta.js).
  db.exec(`CREATE TABLE IF NOT EXISTS impostazioni_posta (
      id               INTEGER PRIMARY KEY CHECK (id = 1),
      host             TEXT NOT NULL DEFAULT '',
      porta            INTEGER NOT NULL DEFAULT 587,
      sicurezza        TEXT NOT NULL DEFAULT 'starttls',   -- starttls | ssl | nessuna
      utente           TEXT NOT NULL DEFAULT '',
      password_cifrata TEXT,                               -- mai in chiaro
      mittente         TEXT NOT NULL DEFAULT '',
      modalita         TEXT NOT NULL DEFAULT 'spenta',     -- spenta | prova | attiva
      indirizzo_prova  TEXT NOT NULL DEFAULT '',
      ultimo_ok        INTEGER,
      ultimo_errore    TEXT
    )`);
  // Dalla Tappa 5: i valori predefiniti scelti dall'Admin (promemoria, termini…)
  // e lo storico di ogni atto del catalogo (chi ha cambiato cosa, perché, da quando)
  db.exec(`
    CREATE TABLE IF NOT EXISTS impostazioni (
      chiave TEXT PRIMARY KEY,
      valore TEXT NOT NULL          -- in formato JSON, es. [7,1] oppure 30
    );
    CREATE TABLE IF NOT EXISTS atti_versioni (
      id        INTEGER PRIMARY KEY,
      atto_id   INTEGER NOT NULL REFERENCES atti(id),
      quando    INTEGER NOT NULL,
      utente_id INTEGER REFERENCES utenti(id),
      motivo    TEXT NOT NULL,      -- creazione, normativa, errore, interna
      norma     TEXT NOT NULL DEFAULT '',  -- riferimento normativo (per le modifiche normative)
      testo     TEXT NOT NULL,      -- la spiegazione
      prima     TEXT NOT NULL DEFAULT '',  -- la regola prima, a parole
      dopo      TEXT NOT NULL DEFAULT '',  -- la regola dopo, a parole
      modo      TEXT NOT NULL DEFAULT ''   -- da quando vale e quante scadenze ha ricalcolato
    );`);
  // Dalla Tappa 5: il contatore delle modifiche (vedi sotto)
  contaModifiche(db);
}

// ── Dalla squadra agli incarichi (una volta sola) ────────────
// Le scadenze create prima avevano una squadra con un referente ★.
// Le trasformiamo: il referente (o il primo) diventa redattore,
// il secondo correttore, il terzo deposito; per le udienze il
// referente segue l'udienza. Serve anche dopo il ripristino di un
// backup fatto prima di questo cambiamento.
function migraIncarichi(db) {
  const daMigrare = db.prepare(
    `SELECT DISTINCT s.id, s.tipo, s.referente_id FROM scadenze s JOIN squadre q ON q.scadenza_id = s.id
      WHERE NOT EXISTS (SELECT 1 FROM incarichi i WHERE i.scadenza_id = s.id)`
  ).all();
  if (!daMigrare.length) return 0;
  const persone = db.prepare("SELECT utente_id FROM squadre WHERE scadenza_id = ? ORDER BY utente_id");
  const ins = db.prepare("INSERT OR IGNORE INTO incarichi (scadenza_id, compito, utente_id) VALUES (?, ?, ?)");
  db.exec("BEGIN");
  try {
    for (const s of daMigrare) {
      const ids = persone.all(s.id).map((r) => r.utente_id);
      const ordine = [...new Set([s.referente_id, ...ids].filter((id) => ids.includes(id)))];
      const compiti = s.tipo === "udienza" ? ["udienza"] : ["redattore", "correttore", "deposito"];
      compiti.forEach((c, i) => { if (ordine[i]) ins.run(s.id, c, ordine[i]); });
      // La squadra diventa: solo chi ha un incarico
      db.prepare("DELETE FROM squadre WHERE scadenza_id = ? AND utente_id NOT IN (SELECT utente_id FROM incarichi WHERE scadenza_id = ?)")
        .run(s.id, s.id);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return daMigrare.length;
}

// ── Il contatore delle modifiche (serve ai backup) ──────────
// Un numero che sale di 1 a ogni modifica dei dati "veri" (scadenze,
// utenti, fascicoli…). Lo fanno dei "trigger": piccole regole che SQLite
// esegue da solo dopo ogni INSERT, UPDATE o DELETE su una tabella.
// Il backup automatico confronta il numero con quello dell'ultimo
// backup: se è uguale, non è cambiato niente e il backup non serve.
// Registro, sessioni, email in coda, presenze e impostazioni dei backup
// non contano: non tornano indietro con un ripristino.
const NON_NEI_BACKUP = ["registro", "sessioni", "email", "presenze", "modifiche", "impostazioni_backup", "impostazioni_posta", "recupero_password", "dispositivi_fidati"];

function contaModifiche(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS modifiche (id INTEGER PRIMARY KEY CHECK (id = 1), n INTEGER NOT NULL);
           INSERT OR IGNORE INTO modifiche (id, n) VALUES (1, 0);`);
  for (const t of tabelleDeiDati(db)) {
    for (const op of ["INSERT", "UPDATE", "DELETE"]) {
      db.exec(`CREATE TRIGGER IF NOT EXISTS conta_${t}_${op.toLowerCase()} AFTER ${op} ON ${t}
               BEGIN UPDATE modifiche SET n = n + 1 WHERE id = 1; END;`);
    }
  }
}

// Le tabelle con i dati "veri": tutte tranne quelle escluse
function tabelleDeiDati(db, schema = "main") {
  return db.prepare(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`)
    .all().map((r) => r.name).filter((t) => !NON_NEI_BACKUP.includes(t));
}

// Crea le tabelle se non esistono ancora. "IF NOT EXISTS" fa sì che,
// riavviando l'app, le tabelle già piene non vengano toccate.
function creaTabelle(db) {
  db.exec(`
    -- Le persone che possono accedere
    CREATE TABLE IF NOT EXISTS utenti (
      id                INTEGER PRIMARY KEY,
      nome_utente       TEXT NOT NULL UNIQUE,  -- es. d.carlomusto
      nome              TEXT NOT NULL,         -- es. Daniela Carlomusto
      titolo            TEXT NOT NULL DEFAULT '', -- es. Segreteria, Avvocato
      ruolo             TEXT NOT NULL CHECK (ruolo IN ('admin', 'editor', 'collab')),
      password_hash     TEXT NOT NULL,         -- mai la password vera!
      attivo            INTEGER NOT NULL DEFAULT 1,  -- 1 = sì, 0 = disattivato
      tentativi_falliti INTEGER NOT NULL DEFAULT 0,
      bloccato_fino     INTEGER                -- ora (in millisecondi) o vuoto
    );

    -- Chi è collegato in questo momento
    CREATE TABLE IF NOT EXISTS sessioni (
      token_hash      TEXT PRIMARY KEY,
      utente_id       INTEGER NOT NULL REFERENCES utenti(id),
      creata          INTEGER NOT NULL,
      ultima_attivita INTEGER NOT NULL
    );

    -- Il registro attività: ogni azione importante, con chi e quando.
    -- Nell'app non c'è nessuna funzione che modifica o cancella righe qui.
    -- ── Dalla Tappa 2 ──────────────────────────────────────

    -- Il catalogo degli atti: per ogni atto, come si calcola il termine
    CREATE TABLE IF NOT EXISTS atti (
      id                  INTEGER PRIMARY KEY,
      nome                TEXT NOT NULL,
      materia             TEXT NOT NULL,
      tipo                TEXT NOT NULL CHECK (tipo IN ('scadenza', 'adempimento')),
      evento              TEXT NOT NULL CHECK (evento IN ('notifica', 'deposito', 'comunicazione', 'invio', 'udienza')),
      direzione           TEXT NOT NULL CHECK (direzione IN ('avanti', 'ritroso')),
      giorni              INTEGER NOT NULL CHECK (giorni > 0),
      sospensione_feriale INTEGER NOT NULL DEFAULT 1,
      sposta_giorno_utile INTEGER NOT NULL DEFAULT 1,
      promemoria          TEXT NOT NULL DEFAULT '7,1',  -- giorni prima, separati da virgola
      attivo              INTEGER NOT NULL DEFAULT 1
    );

    -- Chiusure aggiunte dallo studio (oltre alle festività nazionali)
    CREATE TABLE IF NOT EXISTS chiusure (
      data   TEXT PRIMARY KEY,   -- AAAA-MM-GG
      motivo TEXT NOT NULL
    );

    -- Le scadenze (comprese udienze e adempimenti): una riga per riga della tabella Word
    CREATE TABLE IF NOT EXISTS scadenze (
      id                 INTEGER PRIMARY KEY,    -- è anche il "N." della tabella
      tipo               TEXT NOT NULL CHECK (tipo IN ('scadenza', 'adempimento', 'udienza')),
      cliente            TEXT NOT NULL,
      attivita           TEXT NOT NULL,
      ufficio            TEXT NOT NULL DEFAULT '',
      fascicolo          TEXT NOT NULL DEFAULT '',
      atto_id            INTEGER REFERENCES atti(id),  -- vuoto per udienze e atti "Altro"
      data_evento        TEXT,                    -- la decorrenza (es. la notifica)
      calcolo            TEXT NOT NULL DEFAULT '',-- come è stata calcolata, a parole
      data               TEXT NOT NULL,           -- la scadenza (o la data dell'udienza)
      ora                TEXT NOT NULL DEFAULT '',
      stato              TEXT NOT NULL,
      da_verificare      INTEGER NOT NULL DEFAULT 0,  -- 1 = atto fuori catalogo, deve controllare l'Admin
      correzione_manuale TEXT,                    -- il motivo, se la data è stata corretta a mano
      referente_id       INTEGER REFERENCES utenti(id),  -- non più usato: ora ci sono gli incarichi
      rinviata_a         INTEGER REFERENCES scadenze(id), -- per le udienze rinviate
      creata             INTEGER NOT NULL,
      creata_da          INTEGER REFERENCES utenti(id)
    );

    -- Chi se ne occupa: una riga per ogni persona di ogni scadenza
    CREATE TABLE IF NOT EXISTS squadre (
      scadenza_id INTEGER NOT NULL REFERENCES scadenze(id),
      utente_id   INTEGER NOT NULL REFERENCES utenti(id),
      PRIMARY KEY (scadenza_id, utente_id)
    );

    -- Lo storico di ogni scadenza: tutto quello che le è successo
    CREATE TABLE IF NOT EXISTS storico (
      id          INTEGER PRIMARY KEY,
      scadenza_id INTEGER NOT NULL REFERENCES scadenze(id),
      quando      INTEGER NOT NULL,
      utente_id   INTEGER REFERENCES utenti(id),
      testo       TEXT NOT NULL
    );

    -- ── Dalla Tappa 3 ──────────────────────────────────────

    -- Le notifiche di ognuno: restano "da leggere" finché non si preme Letto
    CREATE TABLE IF NOT EXISTS notifiche (
      id          INTEGER PRIMARY KEY,
      utente_id   INTEGER NOT NULL REFERENCES utenti(id),
      scadenza_id INTEGER REFERENCES scadenze(id),
      tipo        TEXT NOT NULL DEFAULT 'evento',  -- 'evento' o 'promemoria'
      testo       TEXT NOT NULL,
      chiave      TEXT,      -- per non creare due volte lo stesso promemoria
      creata      INTEGER NOT NULL,
      letta       INTEGER,   -- quando è stata letta (vuoto = da leggere)
      avvisata    INTEGER NOT NULL DEFAULT 0,  -- 1 = il suono è già stato emesso
      UNIQUE (utente_id, chiave)
    );

    -- Le email in uscita (promemoria anonimi, senza nomi di clienti)
    CREATE TABLE IF NOT EXISTS email (
      id           INTEGER PRIMARY KEY,
      utente_id    INTEGER NOT NULL REFERENCES utenti(id),
      destinatario TEXT NOT NULL,
      oggetto      TEXT NOT NULL,
      testo        TEXT NOT NULL,
      creata       INTEGER NOT NULL,
      inviata      INTEGER,   -- quando è partita (vuoto = in coda)
      errore       TEXT
    );

    -- Ingressi e uscite: una riga per persona per giorno.
    -- Solo orari, nessun calcolo di ore.
    CREATE TABLE IF NOT EXISTS presenze (
      utente_id       INTEGER NOT NULL REFERENCES utenti(id),
      data            TEXT NOT NULL,     -- AAAA-MM-GG
      entrata         INTEGER NOT NULL,  -- primo accesso del giorno
      uscita          INTEGER,           -- ultima uscita con "Esci" (vuoto = non registrata)
      ultima_attivita INTEGER NOT NULL,
      PRIMARY KEY (utente_id, data)
    );

    -- ── Dalla Tappa 4 ──────────────────────────────────────

    -- Segnalazioni: messaggi per attirare l'attenzione di un collega.
    -- Non è una chat: ogni segnalazione ha un oggetto, un testo e chi la deve leggere.
    CREATE TABLE IF NOT EXISTS segnalazioni (
      id          INTEGER PRIMARY KEY,
      da_id       INTEGER NOT NULL REFERENCES utenti(id),
      oggetto     TEXT NOT NULL,
      testo       TEXT NOT NULL,
      priorita    TEXT NOT NULL CHECK (priorita IN ('normale', 'importante')),
      scadenza_id INTEGER REFERENCES scadenze(id),      -- facoltativa
      fascicolo   TEXT NOT NULL DEFAULT '',             -- facoltativo
      risposta_a  INTEGER REFERENCES segnalazioni(id),  -- se è una risposta
      creata      INTEGER NOT NULL
    );
    -- I destinatari, con il momento in cui ognuno l'ha letta (la "conferma di lettura")
    CREATE TABLE IF NOT EXISTS segnalazioni_a (
      segnalazione_id INTEGER NOT NULL REFERENCES segnalazioni(id),
      utente_id       INTEGER NOT NULL REFERENCES utenti(id),
      letta           INTEGER,   -- vuoto = da leggere
      PRIMARY KEY (segnalazione_id, utente_id)
    );

    -- Fascicoli cartacei: dove sono adesso. Il numero è quello scritto sulla copertina.
    CREATE TABLE IF NOT EXISTS fascicoli (
      numero  TEXT PRIMARY KEY,   -- es. 1234/2025 (in maiuscolo, spazi sistemati)
      cliente TEXT NOT NULL DEFAULT '',
      stato   TEXT NOT NULL CHECK (stato IN ('archivio', 'consultazione', 'consegna')),
      chi_id  INTEGER REFERENCES utenti(id),  -- chi ce l'ha (o chi lo sta consegnando)
      a_id    INTEGER REFERENCES utenti(id),  -- a chi lo sta consegnando (deve confermare)
      dal     INTEGER NOT NULL                -- da quando è in questo stato
    );
    -- Tutti i passaggi di ogni fascicolo
    CREATE TABLE IF NOT EXISTS movimenti_fascicoli (
      id        INTEGER PRIMARY KEY,
      numero    TEXT NOT NULL REFERENCES fascicoli(numero),
      quando    INTEGER NOT NULL,
      utente_id INTEGER REFERENCES utenti(id),
      testo     TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registro (
      id        INTEGER PRIMARY KEY,
      quando    INTEGER NOT NULL,
      utente_id INTEGER REFERENCES utenti(id),
      azione    TEXT NOT NULL,
      dettaglio TEXT NOT NULL DEFAULT ''
    );
  `);
}

module.exports = { apriDatabase, tabelleDeiDati, NON_NEI_BACKUP, migraIncarichi };
