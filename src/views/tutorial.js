// ─────────────────────────────────────────────────────────────
// IL TUTORIAL: i passi del giro guidato
// Parte da solo al primo accesso (dopo la scelta della password) e si
// può rivedere dal menu sul nome o dalla Guida. È diverso per ruolo:
// ognuno vede solo quello che può fare.
//
// Ogni passo: dove puntare ("dove": un selettore CSS della dashboard;
// vuoto = al centro dello schermo), titolo e testo. Se l'elemento non c'è
// (es. la voce Ingressi per chi non è titolare) il passo si salta da solo.
// I testi si correggono qui.
// ─────────────────────────────────────────────────────────────
const { esc } = require("./html");

function passiTutorial(utente) {
  const nome = utente.nome.replace(/^(Avv\.|Dott\.)\s*/, "").split(" ")[0];
  const editor = utente.ruolo === "admin" || utente.ruolo === "editor";
  const admin = utente.ruolo === "admin";
  return [
    { titolo: `Benvenuto nello Scadenzario, ${nome}`,
      testo: "In un minuto: dove guardare ogni mattina, come far avanzare una scadenza, come avvisare un collega. Frecce per muoverti, Esc per chiudere." },
    { dove: ".testata-dash .contatori", titolo: "Ogni mattina parti da qui",
      testo: "«Scadute» in rosso: una tua scadenza è superata e non è ancora chiusa, aprila subito. «Entro 7 giorni» in ambra: sono quelle da mettere in agenda questa settimana." },
    { dove: ".griglia-dash > .colonna", titolo: "Solo quello che riguarda te",
      testo: "Una scadenza compare qui quando sei nella sua squadra. Un clic la apre di lato senza perdere questa pagina. La ★ vuol dire che sei il referente: se la scadenza viene superata, l'avviso arriva a te." },
    editor && { dove: ".griglia-dash > aside", titolo: "Quello che devi controllare tu",
      testo: (admin ? "«Da verificare»: scadenze con un atto fuori catalogo, il termine va controllato a mano da te. " : "Qui vedi le scadenze superate di tutto lo studio. ") + "Più in basso «Da assegnare»: nessuno se ne occupa e i promemoria arrivano a te finché non le assegni." },
    { dove: ".barra-voci a[href='/scadenzario']", titolo: "Il colore è lo stato",
      testo: "Nello scadenzario il colore della riga dice a che punto è: giallo in elaborazione, turchese da correggere, rosa da depositare, verde fatto. Quando avanzi col lavoro cambia lo stato nella scheda: tutti vedono il nuovo colore, senza chiedere." },
    editor && { dove: ".barra-voci a[href='/scadenzario']", titolo: "Il termine lo calcola l'app",
      testo: "Con «+ Nuova scadenza» scegli l'atto e la data da cui decorre: l'app calcola il termine, con sospensione feriale e giorni di chiusura, e propone la squadra della categoria. Se l'atto non è nel catalogo scegli «Altro»: resta «da verificare»." },
    { dove: ".barra-voci a[href='/segnalazioni']", titolo: "Quando serve una traccia",
      testo: "Invece di dirlo a voce, segnala: scegli il collega, «Importante» se è urgente, e collega la scadenza o il fascicolo. Resta scritto e sai quando l'ha letto." },
    { dove: ".barra-voci a[href='/fascicoli']", titolo: "Chi ha il fascicolo?",
      testo: "Prima di cercarlo per lo studio, guarda qui. Se un collega te lo passa, conferma di averlo ricevuto: da quel momento risulta a te. Dopo 30 giorni fuori archivio ti arriva un promemoria." },
    admin && { dove: ".barra-voci a[href='/admin/utenti']", titolo: "Quando qualcuno non riesce a entrare",
      testo: "Password dimenticata: da qui gli dai una password provvisoria, che cambierà al primo accesso. Dopo 5 tentativi sbagliati l'account si blocca per 15 minuti: lo sblocchi da qui." },
    admin && { dove: ".barra-voci a[href='/admin/registro']", titolo: "«Chi ha cambiato questa data?»",
      testo: "La risposta è nel Registro: ogni modifica, con nome e ora. Non si può cancellare." },
    admin && { dove: ".barra-voci a[href='/admin/backup']", titolo: "I backup vanno da soli",
      testo: "Una copia ogni sera e una ogni volta che si lavora: non devi fare niente. Ogni tanto controlla che l'ultima copia sia recente; prima di cambiare molte cose, fanne una a mano." },
    admin && { dove: ".barra-voci a[href='/admin/impostazioni']", titolo: "Se cambia un termine o lo studio chiude",
      testo: "Nel catalogo correggi il termine di un atto: l'app ti mostra prima quali scadenze cambierebbero. In «Festività e chiusure» segna i giorni in cui lo studio è chiuso: i termini non cadranno lì." },
    { dove: "[data-campanella]", titolo: "I promemoria arrivano qui",
      testo: "Prima di ogni tua scadenza (di solito 7 giorni e 1 giorno prima; le udienze 48 e 24 ore prima) ti arriva una notifica, anche per email ma senza nomi di clienti. Resta qui finché non premi «Letto»." },
    { dove: "[data-menu-utente]", titolo: "Ti alzi dalla scrivania?",
      testo: "Premi Ctrl+Alt+L: lo schermo si blocca e nessuno vede i dati dei clienti. Si blocca comunque da solo dopo 10 minuti di inattività (lo cambi nel profilo)." },
    { dove: ".barra-voci a[href='/guida']", titolo: "Hai un dubbio?",
      testo: "Nella Guida cerchi per parola, es. «referente» o «rinvio», e trovi anche le procedure dello studio. Nei moduli, passa il mouse sulle piccole «i». Questo giro lo rivedi dal menu sul tuo nome." },
  ].filter(Boolean);
}

// Il segnaposto nella pagina: i passi viaggiano in un attributo (mai come codice)
const segnapostoTutorial = (utente) => `<div id="tutorial" hidden data-passi="${esc(JSON.stringify(passiTutorial(utente)))}"></div>`;

module.exports = { passiTutorial, segnapostoTutorial };
