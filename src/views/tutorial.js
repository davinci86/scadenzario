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
      testo: "Ogni scadenza ha tre persone: chi scrive la bozza (redattore), chi la corregge (correttore), chi la deposita. " +
        "Lo stato dice a chi tocca. In questo giro vedi dove trovi il tuo turno e come passarlo al collega. Frecce per muoverti, Esc per chiudere." },
    { dove: ".testata-dash .contatori", titolo: "Ogni mattina parti da qui",
      testo: "«Scadute» in rosso: una scadenza in cui hai un incarico è superata e non è ancora chiusa, aprila subito. " +
        "«Entro 7 giorni» in ambra: sono quelle da mettere in agenda questa settimana." },
    { dove: "[data-tour='tocca']", titolo: "Tocca a te",
      testo: "Qui ci sono le scadenze in cui il prossimo passo è tuo. Esempio: sei correttore di un ricorso; quando il redattore " +
        "finisce la bozza e porta lo stato a «Da correggere», il ricorso compare qui e ti arriva la notifica «Tocca a te: correggere la bozza». " +
        "Un clic lo apre di lato." },
    { dove: "[data-tour='altre']", titolo: "Le altre tue scadenze",
      testo: "Qui ci sono quelle in cui hai un incarico ma non è il tuo turno: ad esempio sei tu a depositare, ma la bozza è ancora " +
        "in elaborazione. Sotto ogni riga leggi il tuo incarico, es. «Sei: deposito»." },
    { dove: ".barra-voci a[href='/scadenzario']", titolo: "Finito il tuo passo? Cambia lo stato",
      testo: "Apri la scadenza e clicca il nuovo stato: hai finito la bozza → «Da correggere»; hai corretto → «Da depositare»; " +
        "hai depositato → «Depositato». Il collega successivo riceve subito «Tocca a te»: non serve avvisarlo a voce." },
    { dove: ".barra-voci a[href='/scadenzario']", titolo: "Il colore della riga è lo stato",
      testo: "Giallo: in elaborazione, tocca al redattore. Turchese: da correggere, tocca al correttore. Rosa: da depositare. " +
        "Verde: depositato, chiusa. Nella colonna «Chi se ne occupa», R C D sono redattore, correttore e deposito; in grassetto chi è di turno." },
    editor && { dove: ".griglia-dash > aside", titolo: "Quello che devi controllare tu",
      testo: (admin ? "«Termini da verificare» (a sinistra): scadenze con un atto fuori catalogo, il termine va controllato da te. " : "") +
        "«Da assegnare»: scadenze dove manca chi deve fare il prossimo passo, es. «Da correggere» senza correttore. " +
        "Finché non scegli qualcuno dalla scheda, i promemoria arrivano anche a te. «Chi ha cosa» mostra il carico di ognuno." },
    editor && { dove: ".barra-voci a[href='/scadenzario']", titolo: "Inserire una scadenza",
      testo: "Con «+ Nuova scadenza» scegli l'atto e la data di notifica: l'app calcola il termine e mette da sola redattore, " +
        "correttore e deposito decisi nel catalogo per quell'atto. Puoi cambiarli prima di inserire; dopo, dalla scheda con «Cambia». " +
        "Se l'atto non è nel catalogo scegli «Altro»: resta «da verificare»." },
    { dove: ".barra-voci a[href='/segnalazioni']", titolo: "Quando serve una traccia",
      testo: "Per qualcosa che non è un cambio di stato (una domanda, un documento mancante), segnala: scegli il collega, " +
        "«Importante» se è urgente, e collega la scadenza o il fascicolo. Resta scritto e sai quando l'ha letto." },
    { dove: ".barra-voci a[href='/fascicoli']", titolo: "Chi ha il fascicolo?",
      testo: "Prima di cercarlo per lo studio, guarda qui. Se un collega te lo passa, conferma di averlo ricevuto: da quel momento risulta a te. " +
        "Dopo 30 giorni fuori archivio ti arriva un promemoria." },
    admin && { dove: ".barra-voci a[href='/admin/utenti']", titolo: "Quando qualcuno non riesce a entrare",
      testo: "Di solito usa «Password dimenticata?» e riceve un codice per email. Se non ha l'email o la posta è spenta, da qui gli dai " +
        "una password provvisoria. Dopo 5 tentativi sbagliati l'account si blocca per 15 minuti: lo sblocchi da qui." },
    admin && { dove: ".barra-voci a[href='/admin/registro']", titolo: "«Chi ha cambiato questa data?»",
      testo: "La risposta è nel Registro: ogni modifica, con nome e ora. Non si può cancellare." },
    admin && { dove: ".barra-voci a[href='/admin/backup']", titolo: "I backup vanno da soli",
      testo: "Una copia ogni sera e una ogni volta che si lavora: non devi fare niente. Ogni tanto controlla che l'ultima copia sia recente; " +
        "prima di cambiare molte cose, fanne una a mano." },
    admin && { dove: ".barra-voci a[href='/admin/impostazioni']", titolo: "Il catalogo decide termini e persone",
      testo: "Per ogni atto: come si calcola il termine e chi redige, chi corregge, chi deposita. Se correggi un termine l'app ti mostra prima " +
        "quali scadenze cambierebbero. In «Festività e chiusure» segni i giorni in cui lo studio è chiuso." },
    { dove: "[data-campanella]", titolo: "I promemoria arrivano qui",
      testo: "Prima di ogni scadenza (di solito 7 giorni e 1 giorno prima; le udienze 48 e 24 ore prima) arriva una notifica a tutte e tre le persone, " +
        "anche per email ma senza nomi di clienti. Se la scadenza viene superata, l'avviso va a chi è di turno." },
    { dove: "[data-menu-utente]", titolo: "Ti alzi dalla scrivania?",
      testo: "Premi Ctrl+Alt+L: lo schermo si blocca e nessuno vede i dati dei clienti. Si blocca comunque da solo dopo 10 minuti " +
        "di inattività (lo cambi nel profilo)." },
    { dove: ".barra-voci a[href='/guida']", titolo: "Hai un dubbio?",
      testo: "Nella Guida la pagina «Chi fa cosa» racconta un ricorso dall'inserimento al deposito. Puoi cercare per parola, es. «correttore» " +
        "o «rinvio», e trovi anche le procedure dello studio. Questo giro lo rivedi dal menu sul tuo nome." },
  ].filter(Boolean);
}

// Il segnaposto nella pagina: i passi viaggiano in un attributo (mai come codice)
const segnapostoTutorial = (utente) => `<div id="tutorial" hidden data-passi="${esc(JSON.stringify(passiTutorial(utente)))}"></div>`;

module.exports = { passiTutorial, segnapostoTutorial };
