// La pagina di accesso.
const { esc, layout } = require("./html");
const { MINIMO, MASSIMO, regoleInHtml } = require("../auth/regole-password");

function paginaLogin({ errore = "", nomeUtente = "", scaduta = false, altrove = false, fatto = "" } = {}) {
  const avviso = errore
    ? `<p class="errore" role="alert">${esc(errore)}</p>`
    : altrove
      ? `<p class="avviso">La tua connessione è stata chiusa perché sei entrato da un altro computer. Se non sei stato tu, cambia subito la password e avvisa l'Admin.</p>`
    : scaduta
      ? `<p class="avviso">La sessione è scaduta per inattività. Accedi di nuovo.</p>`
      : fatto
        ? `<p class="avviso">${esc(fatto)}</p>`
        : "";

  return layout({
    titolo: "Accesso",
    contenuto: `
<div class="login">
  <div class="scheda">
    <div class="marchio">Scadenzario</div>
    <p class="nota">Accedi con le tue credenziali dello studio.</p>
    ${avviso}
    <form method="post" action="/login" class="modulo">
      <label for="nome_utente">Nome utente</label>
      <input id="nome_utente" name="nome_utente" autocomplete="username" value="${esc(nomeUtente)}" required autofocus>
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>
      <button class="btn pri" type="submit">Accedi</button>
    </form>
    <p><a href="/password-dimenticata">Password dimenticata?</a></p>
    <p class="nota">Raggiungibile solo dalla rete interna dello studio.</p>
  </div>
</div>`,
  });
}

// ── Password dimenticata ──
// Le due pagine sono fuori dall'app (nessuno ha ancora fatto l'accesso),
// con la stessa cornice del login.
const cornice = (titolo, contenuto, script = []) => layout({ titolo, script, contenuto: `
<div class="login">
  <div class="scheda">
    <div class="marchio">Scadenzario</div>
    ${contenuto}
    <p class="nota"><a href="/login">Torna all'accesso</a></p>
  </div>
</div>` });

function paginaRichiestaCodice({ errore = "", spenta = false } = {}) {
  if (spenta) {
    return cornice("Password dimenticata", `
    <h1>Password dimenticata</h1>
    <p>In questo momento lo Scadenzario non manda email.</p>
    <p>Chiedi all'Admin dello studio una <b>password provvisoria</b>: al primo accesso ne sceglierai una tua.</p>`);
  }
  return cornice("Password dimenticata", `
    <h1>Password dimenticata</h1>
    <p class="nota">Scrivi il tuo nome utente: ti mandiamo un codice di 6 cifre all'email che hai dato allo studio.</p>
    ${errore ? `<p class="errore" role="alert">${esc(errore)}</p>` : ""}
    <form method="post" action="/password-dimenticata" class="modulo">
      <label for="nome_utente">Nome utente</label>
      <input id="nome_utente" name="nome_utente" autocomplete="username" required autofocus>
      <button class="btn pri" type="submit">Mandami il codice</button>
    </form>
    <p class="nota"><a href="/password-dimenticata/codice">Ho già un codice</a></p>`);
}

function paginaCodice({ nomeUtente = "", errore = "", inviato = false, minuti = 15 } = {}) {
  return cornice("Nuova password", `
    <h1>Nuova password</h1>
    ${inviato ? `<p class="avviso">Se il nome utente è giusto e ha un'email, il codice sta arrivando.
      Vale ${minuti} minuti. Controlla anche lo spam.</p>` : ""}
    ${errore ? `<p class="errore" role="alert">${esc(errore)}</p>` : ""}
    <form method="post" action="/password-dimenticata/codice" class="modulo" autocomplete="off">
      <label for="nome_utente">Nome utente</label>
      <input id="nome_utente" name="nome_utente" autocomplete="username" value="${esc(nomeUtente)}" required${nomeUtente ? "" : " autofocus"}>
      <label for="codice">Codice ricevuto per email</label>
      <input id="codice" name="codice" inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]{6,7}" required${nomeUtente ? " autofocus" : ""}>
      <label for="nuova">Nuova password</label>
      <input id="nuova" name="nuova" type="password" autocomplete="new-password" required minlength="${MINIMO}" maxlength="${MASSIMO}" data-regole>
      ${regoleInHtml()}
      <label for="conferma">Ripeti la nuova password</label>
      <input id="conferma" name="conferma" type="password" autocomplete="new-password" required minlength="${MINIMO}" maxlength="${MASSIMO}">
      <button class="btn pri" type="submit">Salva la nuova password</button>
    </form>
    <p class="nota">Il codice non è arrivato? <a href="/password-dimenticata">Chiedine uno nuovo</a> oppure chiedi all'Admin una password provvisoria.</p>`,
    ["password.js"]);
}

// ── Verifica in due passaggi: il codice del telefono ──
function paginaCodiceTelefono({ attesa, errore = "" }) {
  return cornice("Verifica in due passaggi", `
    <h1>Codice dal telefono</h1>
    <p class="nota">Apri l'app di autenticazione sul telefono (es. Google o Microsoft Authenticator) e scrivi il codice di 6 cifre di «Scadenzario».</p>
    ${errore ? `<p class="errore" role="alert">${esc(errore)}</p>` : ""}
    <form method="post" action="/login/codice" class="modulo" autocomplete="off">
      <input type="hidden" name="attesa" value="${esc(attesa)}">
      <label for="codice">Codice</label>
      <input id="codice" name="codice" inputmode="numeric" autocomplete="one-time-code" maxlength="9" required autofocus>
      <label class="radio"><input type="checkbox" name="ricorda" value="1"><span>Ricorda questo PC per 30 giorni (solo sul tuo PC, non su quelli condivisi)</span></label>
      <button class="btn pri" type="submit">Entra</button>
    </form>
    <p class="nota">Non hai il telefono? Scrivi uno dei <b>codici di riserva</b> (es. abcd-2345). Se non li hai, chiedi all'Admin.</p>`);
}

// ── Una sola connessione: sei già collegato altrove ──
function paginaAltraConnessione({ attesa, dal, ultima }) {
  const ora = (ms) => new Date(ms).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  return cornice("Sei già collegato", `
    <h1>Sei già collegato da un altro computer</h1>
    <p>Risulti collegato dalle <b>${ora(dal)}</b> (ultima attività alle <b>${ora(ultima)}</b>).
      Si può essere collegati da un solo computer alla volta.</p>
    <p class="nota">Se continui, l'altra connessione si chiude: chi è davanti a quel computer dovrà rientrare con la password.
      Se non eri tu, continua e poi cambia subito la password.</p>
    <form method="post" action="/login/conferma" class="modulo">
      <input type="hidden" name="attesa" value="${esc(attesa)}">
      <button class="btn pri" type="submit">Chiudi l'altra connessione ed entra qui</button>
    </form>
    <p><a href="/login">Annulla</a></p>`);
}

module.exports = { paginaLogin, paginaRichiestaCodice, paginaCodice, paginaCodiceTelefono, paginaAltraConnessione };
