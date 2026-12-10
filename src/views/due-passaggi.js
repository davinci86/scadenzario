// ─────────────────────────────────────────────────────────────
// VERIFICA IN DUE PASSAGGI: le pagine del profilo
//   paginaDuePassaggi   lo stato, «Attiva» oppure gestione e «Togli»
//   paginaAttivazione   il QR code da inquadrare e il primo codice
//   paginaCodiciRiserva i codici di riserva (si vedono una volta sola)
// ─────────────────────────────────────────────────────────────
const { esc, layout } = require("./html");

const briciole = `<nav class="briciole"><a href="/profilo"><span aria-hidden="true">←</span> Il mio profilo</a></nav>`;
const pagina = (utente, contenuto) => layout({ titolo: "Verifica in due passaggi", utente, attiva: "profilo", contenuto: briciole + contenuto });
const messaggi = ({ fatto = "", errore = "" }) =>
  `${fatto ? `<p class="avviso">${esc(fatto)}</p>` : ""}${errore ? `<div class="errore" role="alert">${esc(errore)}</div>` : ""}`;

function paginaDuePassaggi(utente, { stato, fatto, errore }) {
  if (!stato.attivo) {
    return pagina(utente, `
<h1>Verifica in due passaggi</h1>
${messaggi({ fatto, errore })}
<section class="pannello modulo-grande">
  <p>Oltre alla password, all'accesso l'app ti chiede un <b>codice di 6 cifre</b> che compare sul tuo telefono e cambia ogni 30 secondi.
    Così, anche se qualcuno scoprisse la tua password, senza il tuo telefono non potrebbe entrare.</p>
  <p class="spazio-sopra"><b>Cosa serve:</b> un'app gratuita sul telefono, ad esempio <b>Google Authenticator</b> o <b>Microsoft Authenticator</b>
    (si scaricano dall'App Store o da Google Play). Il telefono non deve essere collegato allo Scadenzario: i codici funzionano anche senza Internet.</p>
  <p class="spazio-sopra nota">È facoltativa. Sul tuo PC puoi chiedere di ricordarlo per 30 giorni: il codice servirà una volta al mese.</p>
  <form method="post" action="/profilo/due-passaggi/inizia" class="azioni"><button class="btn pri">Attiva</button></form>
</section>`);
  }
  return pagina(utente, `
<h1>Verifica in due passaggi</h1>
${messaggi({ fatto, errore })}
<section class="pannello modulo-grande">
  <p><span class="etichetta ok">Attiva</span> All'accesso, dopo la password, l'app ti chiede il codice del telefono.</p>
  <p class="spazio-sopra">Codici di riserva rimasti: <b>${stato.riserveRimaste}</b> su 10.
    ${stato.riserveRimaste <= 3 ? `<span class="etichetta attenzione">Ne restano pochi: creane di nuovi</span>` : ""}</p>
</section>
<section class="pannello modulo-grande">
  <h2>Nuovi codici di riserva</h2>
  <p class="nota">Servono se non hai il telefono. Quelli vecchi smettono di valere.</p>
  <form method="post" action="/profilo/due-passaggi/riserva" class="modulo" data-nome="Codici di riserva">
    <label for="pw-riserva">La tua password</label>
    <input id="pw-riserva" name="password" type="password" required autocomplete="current-password">
    <button class="btn piccolo">Crea nuovi codici</button>
  </form>
</section>
<section class="pannello modulo-grande zona-pericolo">
  <h2>Togli la verifica in due passaggi</h2>
  <p class="nota">Dopo, per entrare basterà la password. I PC ricordati vengono dimenticati.</p>
  <form method="post" action="/profilo/due-passaggi/togli" class="modulo" data-nome="Togli la verifica">
    <label for="pw-togli">La tua password</label>
    <input id="pw-togli" name="password" type="password" required autocomplete="current-password">
    <label for="codice-togli">Un codice dal telefono (o di riserva)</label>
    <input id="codice-togli" name="codice" inputmode="numeric" autocomplete="one-time-code" required>
    <button class="btn piccolo pericolo">Togli</button>
  </form>
</section>`);
}

function paginaAttivazione(utente, { qr, chiave, errore = "" }) {
  return pagina(utente, `
<h1>Attiva la verifica in due passaggi</h1>
${messaggi({ errore })}
<section class="pannello modulo-grande">
  <ol class="passi-attivazione">
    <li>Apri l'app di autenticazione sul telefono e tocca <b>+</b> (o «Aggiungi un account»), poi <b>«Scansiona un codice QR»</b>.</li>
    <li>Inquadra questo codice:
      <div class="qr">${qr}</div>
      <p class="nota">Non riesci a inquadrarlo? Scegli «Inserisci una chiave» e scrivi: <code class="chiave-totp">${esc(chiave)}</code></p></li>
    <li>Nell'app compare «Scadenzario» con un codice di 6 cifre. Scrivilo qui:</li>
  </ol>
  <form method="post" action="/profilo/due-passaggi/conferma" class="modulo" autocomplete="off">
    <label for="codice">Codice dal telefono</label>
    <input id="codice" name="codice" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required autofocus>
    <button class="btn pri">Conferma e attiva</button>
  </form>
  <p class="nota spazio-sopra">Finché non confermi con il codice, non cambia niente.</p>
</section>`);
}

function paginaCodiciRiserva(utente, { codici, primaVolta }) {
  return pagina(utente, `
<h1>${primaVolta ? "Fatto: la verifica è attiva" : "I tuoi nuovi codici di riserva"}</h1>
<section class="pannello modulo-grande">
  <p><b>I tuoi codici di riserva.</b> Ognuno vale <b>una volta sola</b> e serve per entrare se non hai il telefono
    (perso, scarico, cambiato). <b>Scrivili o stampali e tienili in un posto sicuro</b>, non nel telefono: non li vedrai più.</p>
  <ul class="codici-riserva">${codici.map((c) => `<li><code>${esc(c)}</code></li>`).join("")}</ul>
  <p class="nota">Se finiscono o li perdi, dal profilo ne puoi creare di nuovi. Se non hai né telefono né codici, chiedi all'Admin.</p>
  <p class="spazio-sopra"><a class="btn pri" href="/profilo/due-passaggi">Li ho conservati</a></p>
</section>`);
}

module.exports = { paginaDuePassaggi, paginaAttivazione, paginaCodiciRiserva };
