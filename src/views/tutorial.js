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
    // ── Dashboard dello studio (Admin, Editor e titolari) ──
    { dove: "[data-gruppo='studio']", titolo: "I numeri dello studio",
      testo: "Cinque schede: scadenze aperte, scadute, da assegnare, da verificare e udienze dei prossimi 7 giorni. " +
        "Sono cliccabili: un clic mostra sotto l'elenco di quel numero, un secondo clic torna alle criticità." },
    { dove: "[data-tour='criticita']", titolo: "Priorità dello studio",
      testo: "Divise per gruppi: in cima gli impegni imminenti (oggi e domani), poi le scadute (prima i termini processuali), " +
        "i termini da verificare e le pratiche da assegnare. «Vedi tutte» apre l'elenco completo; il pulsante a destra apre la scheda di lato." },
    { dove: "[data-tour='carico']", titolo: "Il carico di lavoro",
      testo: "Una barra per persona: in verde le attività in regola, in rosso le scadute. " +
        "Un clic sul nome apre lo scadenzario filtrato su di lei. Chi non ha incarichi qui non è detto che sia libero." },
    { dove: "[data-tour='mie']", titolo: "Le tue attività",
      testo: "Le scadenze in cui hai un incarico tu sono qui sotto, chiuse in una tendina per non occupare spazio." },
    // ── Dashboard personale ──
    { dove: "[data-gruppo='mie']", titolo: "Ogni mattina parti da qui",
      testo: "«Tocca a te»: il prossimo passo è tuo. «Scadute» in rosso: un termine superato e non chiuso, aprilo subito. " +
        "Le schede sono cliccabili e mostrano sotto il loro elenco." },
    { dove: "[data-tour='tocca']", titolo: "Le mie priorità",
      testo: "Divise per gruppi, e ogni attività compare una volta sola: scadute, udienze con l'esito da registrare, impegni imminenti, prossime attività. Esempio: sei correttore di un ricorso; quando il redattore " +
        "porta lo stato a «Da correggere», il ricorso compare qui e ti arriva la notifica «Tocca a te: correggere la bozza»." },
    { dove: "[data-tour='altre']", titolo: "In attesa di altri",
      testo: "Quelle in cui hai un incarico ma non è il tuo turno: ad esempio sei tu a depositare, ma la bozza è ancora in elaborazione." },
    // ── Comuni ──
    { dove: "[data-tour='strumenti']", titolo: "Azioni rapide",
      testo: "Cerca un cliente o un numero di RG, inserisci una scadenza, segnala qualcosa a un collega, trova un fascicolo." },
    { dove: "[data-tour='agenda']", titolo: "L'agenda",
      testo: "Parte dalla settimana; con «Mese» vedi tutto il mese. Rosso le scadenze, blu le udienze, grigio la chiusura. " +
        "Clicca un giorno per vedere cosa c'è: se è libero, compare il prossimo impegno." },
    { dove: "[data-tour='comunicazioni']", titolo: "Le comunicazioni",
      testo: "Fascicoli da confermare, segnalazioni e avvisi, raggruppati per pratica. «Segna come letto» toglie il messaggio, " +
        "ma non risolve la pratica: quella resta tra le criticità finché non è sistemata davvero." },
    { dove: ".barra-voci a[href='/scadenzario']", titolo: "Finito il tuo passo? Cambia lo stato",
      testo: "Apri la scadenza e clicca il nuovo stato: hai finito la bozza → «Da correggere»; hai corretto → «Da depositare»; " +
        "hai depositato → «Depositato». Il collega successivo riceve subito «Tocca a te»: non serve avvisarlo a voce." },
    { dove: ".barra-voci a[href='/scadenzario']", titolo: "Il colore della riga è lo stato",
      testo: "Giallo: in elaborazione, tocca al redattore. Turchese: da correggere, tocca al correttore. Rosa: da depositare. " +
        "Verde: depositato, chiusa. Nella colonna «Chi se ne occupa», R C D sono redattore, correttore e deposito; in grassetto chi deve fare il prossimo passo." },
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
        "anche per email ma senza nomi di clienti. Se la scadenza viene superata, l'avviso va a chi deve fare il prossimo passo." },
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
