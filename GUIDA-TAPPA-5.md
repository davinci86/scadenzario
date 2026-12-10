# Guida alla Tappa 5

# Parte A: backup e ripristino

## Da provare

1. Avvia con `npm run dev`. All'avvio il server fa subito un backup **automatico**,
   uno **giornaliero** e uno **mensile** (non ce n'erano ancora). Li trovi in
   `dati/backup/`: sono file `.db.gz`, cioè il database compresso.
2. Entra come **d.carlomusto** → menu **Backup**: elenco, stato, "per quanto tenerli".
3. **Fai un backup adesso**.
4. Cambia lo stato di una scadenza. Entro 10 minuti compare un nuovo backup automatico.
   Se non cambi niente, non ne compaiono altri: un backup uguale al precedente non serve.
5. **Ripristina…** su un backup: la pagina di conferma mostra cosa cambierebbe
   (scadenze, utenti, segnalazioni, fascicoli: oggi e nel backup). Spunta e ripristina.
   Nell'elenco compare la copia **«Prima di un ripristino»**: se hai sbagliato,
   ripristini quella e torni esattamente a prima.
6. Apri il **Registro**: c'è il ripristino. Il Registro non torna mai indietro.

**Provare il NAS sul Mac**: crea una cartella, es. `~/Desktop/nas-finto`, e avvia con
`BACKUP_NAS=~/Desktop/nas-finto npm run dev`. Ogni backup compare anche lì.
Cancella la cartella mentre l'app gira: alla pagina Backup vedi «Non riuscita» con il
motivo, e nel Registro una riga (una sola, non una ogni 10 minuti).

## Come funziona (`src/servizi/backup.js`)

**La copia.** Non si copia il file del database mentre l'app lavora: si rischierebbe una
copia a metà. Si usa `VACUUM INTO`, un comando di SQLite che scrive una copia completa
e coerente. Poi:
1. `PRAGMA integrity_check` sulla copia: se non è perfetta, il backup fallisce e lo si vede;
2. compressione gzip (già inclusa in Node), circa il 90% in meno;
3. il file prende il suo nome definitivo solo alla fine (prima si chiama `.parziale`):
   nella cartella non resta mai un backup scritto a metà, nemmeno se manca la corrente.

**Quando.** Il "contatore delle modifiche" (`src/db/database.js`, `contaModifiche`):
SQLite stesso, con dei *trigger*, aumenta un numero a ogni modifica dei dati veri.
Ogni 10 minuti il server confronta il numero con quello dell'ultimo backup.

**Quanto spazio.** Un anno di lavoro (circa 3.000 scadenze con storico) è circa 2,5 MB, che
compressi diventano 0,2 MB. Con le durate iniziali (automatici 3 giorni, giornalieri 90,
mensili per sempre) i file restano qualche centinaio al massimo, e i vecchi si
cancellano da soli, anche sul NAS. Le durate le decide l'Admin dalla pagina Backup.

**Il ripristino.** Non si sostituisce il file del database (l'app lo sta usando): si
apre il backup accanto (`ATTACH`) e si ricopiano i dati tabella per tabella, in
un'**unica transazione**: o va tutto bene, o non cambia niente. Restano come sono:
Registro, presenze, email in coda, e le impostazioni dei backup stessi.

## Perché non backup "incrementali"

Un incrementale salva solo le differenze dal precedente: occupa meno, ma per
ripristinare servono **tutti** i pezzi della catena, e se uno si rovina sono persi tutti
quelli dopo. Con un database di pochi MB il risparmio sarebbe di pochi KB: non vale il
rischio. Ogni nostro backup è completo e si ripristina da solo.

## Esercizi

1. In `src/config.js`, `backup.minutiControllo`: portalo a 1 e guarda i backup automatici
   comparire dopo ogni modifica (poi rimettilo a 10).
2. Apri un `.db.gz` con 7-Zip o con Archive Utility del Mac: dentro c'è il database.


# Parte B: Impostazioni

Menu **Impostazioni** (solo Admin), con tre sezioni.

## Da provare

**Catalogo degli atti**
1. **+ Nuovo atto**: mentre compili, sotto "Come si calcola il termine" compare la regola
   a parole e un esempio di calcolo con la data di oggi. Crealo: è subito disponibile in
   «+ Nuova scadenza».
2. Apri **Ricorso al TAR** → cambia solo i promemoria → Salva: si salva subito, senza
   domande (le scadenze non cambiano). Nello «Storico» dell'atto c'è la riga.
3. Ora cambia i **giorni** da 60 a 90 → Salva: si apre **Modifica dei termini**.
   - *1 · Perché cambia*: normativa (serve il riferimento alla norma), errore, decisione interna;
     più una spiegazione.
   - *2 · Da quando vale*: retroattiva, dal giorno X, oppure una per una. L'anteprima sotto
     si aggiorna mentre scegli: quali scadenze, di quanto si spostano, se qualcuna
     risulterebbe già scaduta.
   - *3 · Applica*: prima viene fatto un backup («Prima di una modifica dei termini»), poi
     le scadenze scelte vengono ricalcolate; ognuna ha la riga nello storico e chi se ne
     occupa riceve una notifica. Le scadenze corrette a mano non vengono toccate.

**Festività e chiusure**: aggiungi una chiusura (es. un ponte). Se una scadenza aperta cade
proprio in quel giorno, in cima compare «Da controllare» con il link per aprirla.
Le chiusure valgono per i calcoli fatti da quel momento: le scadenze già calcolate non si
spostano da sole (decide l'avvocato, dal dettaglio: Ricalcola o Correggi).

**Valori predefiniti**: promemoria per le scadenze senza atto, per le udienze, termini
proposti per gli atti fuori catalogo, giorni dei fascicoli. Prima erano in `src/config.js`:
lì restano solo come valori iniziali.

## Cosa c'è nel codice

```
src/db/catalogo.js          creare/modificare atti, anteprima e applicazione dei cambi, chiusure
src/servizi/impostazioni.js valori predefiniti (tabella "impostazioni")
src/routes/impostazioni.js
src/views/impostazioni.js
public/js/impostazioni.js   anteprima della regola e del ricalcolo, nel browser
test/impostazioni.test.js
```

**Dati e regola, separati.** Nome, materia, promemoria si salvano subito. La *regola*
(decorrenza, giorni, direzione, sospensione feriale, giorno utile) no: `regolaCambia`
se ne accorge e la rotta porta alla pagina del cambio, con la nuova regola nell'indirizzo.
Finché non premi «Applica», l'atto non cambia.

**L'anteprima e l'applicazione usano lo stesso calcolo** (`scadenzeInteressate`): quello
che vedi è esattamente quello che succede. Il JavaScript della pagina serve solo a
mostrarlo prima; quando premi Applica, decide il server, in un'unica transazione.

**Lo storico dell'atto** (tabella `atti_versioni`): ogni creazione e modifica, con chi,
quando, perché, la norma, la regola prima e dopo, e quante scadenze ha ricalcolato.

# Aggiunta: assegnazione automatica per categoria

Ogni scadenza appartiene a una **categoria**, che è la materia del catalogo (Immigrazione,
Civile, Penale…). Per ogni categoria l'Admin sceglie una **squadra predefinita** con il suo
referente ★: quando si inserisce una scadenza di quella categoria, la squadra si propone da sola.

## Da provare

1. **Impostazioni → Categorie e squadre**: per ogni categoria spunta le persone e il referente,
   poi **Salva**. Nei dati di prova Immigrazione, Civile, Penale e Infortunistica hanno già una squadra.
2. **+ Nuova scadenza** → scegli un atto di Immigrazione: la categoria si compila da sola e le
   caselle di «Chi se ne occupa» si spuntano con la squadra. Sopra c'è scritto
   «Proposta dalla categoria…».
3. Cambia una casella: la nota diventa «Scelta a mano» e da lì l'app non tocca più la tua
   scelta, nemmeno se cambi atto. Con «Usa la squadra della categoria» torni alla proposta.
4. Per un'**udienza** o un atto **fuori catalogo** la categoria la scegli tu dal menu.
5. Inserisci e apri lo storico: «Assegnata in automatico (categoria …)» oppure
   «Assegnata a mano».
6. Dopo l'inserimento si cambia tutto a mano come sempre (Coinvolgi, Togli, Rendi referente).

**Cosa vale per cosa**
- Una modifica alla squadra di una categoria vale per le scadenze **nuove**.
- Se ci sono scadenze aperte di quella categoria rimaste da assegnare, nella scheda compare
  «Assegnale a questa squadra».
- Chi è disattivato viene saltato; chi viene eliminato esce anche dalle squadre delle categorie.

**Creare, rinominare, eliminare le categorie** (sempre da Categorie e squadre)
- **+ Nuova categoria**: esiste subito, anche senza atti (es. per le udienze); puoi darle una squadra.
- **Rinomina o elimina → Rinomina**: il nome cambia ovunque (atti, scadenze, squadra).
  Non si può usare il nome di un'altra categoria già esistente.
- **Rinomina o elimina → Elimina la categoria…**: una pagina dice quanti atti e scadenze ne fanno
  parte e chiede **in quale categoria spostarli**. La sua squadra predefinita viene tolta (per le
  nuove varrà quella di destinazione); le squadre già assegnate alle scadenze non cambiano; ogni
  scadenza spostata ha una riga nello storico. Una categoria vuota si elimina con la sola conferma.
- Nel modulo di un atto la categoria si sceglie da un menu: niente categorie nate da un errore
  di battitura.

## Nel codice

```
src/db/categorie.js         categorie (crea, rinomina, elimina), squadra, assegnazione delle aperte
src/routes/scadenze.js      leggiNuovaScadenza: categoria e squadra al momento dell'inserimento
public/js/nuova-scadenza.js proponiSquadra / aggiornaNotaSquadra: la proposta nel modulo
test/categorie.test.js
```

Il campo nascosto `squadra_da_categoria` dice al server se chi inserisce ha toccato la squadra
(0) oppure no (1). Così, se la squadra arriva vuota perché JavaScript è spento, il server usa
quella della categoria; se invece l'hai svuotata tu apposta, resta da assegnare.

# Aggiunta: le "i" con la spiegazione

In **Nuova scadenza** e nella **scheda di una scadenza**, accanto ai campi e ai titoli c'è una
piccola **i** nel cerchietto. Passandoci sopra con il mouse compare una breve spiegazione;
cliccandoci resta aperta finché non clicchi altrove o premi Esc (che chiude solo la
spiegazione, non la finestra o il pannello). Funziona anche su tablet, al tocco.

**I testi stanno tutti in `src/views/aiuti.js`**, uno per riga: per correggerne uno basta
cambiare la frase lì. Gli avvisi importanti (es. «da verificare», «non ancora assegnata»)
restano invece sempre a schermo.

# Aggiunta: la Guida e il tutorial

## La Guida (menu laterale → Guida)

Sempre consultabile da qualunque pagina. Ha due parti:

- **Come funziona lo Scadenzario**: il manuale, scritto da noi. Ogni pagina è un file in
  `guida/` (es. `guida/05-nuova-scadenza.md`). In testa al file c'è per chi è:
  `ruoli: tutti`, `ruoli: editor, admin` oppure `ruoli: admin`. Chi non ha il ruolo non vede
  la pagina (né nell'indice, né nella ricerca, né aprendo il link a mano). Il numero nel nome
  del file decide l'ordine. Si aggiorna con il codice: cambiare un testo = cambiare il file.
- **Procedure dello studio**: pagine scritte dall'**Admin** dall'app stessa (+ Nuova pagina,
  Modifica, Elimina). Servono per le istruzioni operative dello studio, anche non tecniche
  (a chi rivolgersi, come si archivia, le abitudini di casa). Stanno nel database (tabella
  `guida_pagine`), quindi finiscono nei backup. Ogni modifica va nel Registro.

C'è una **ricerca** su entrambe le parti. La formattazione è semplice: `#` titoli, `-` elenchi,
`**grassetto**`, `*corsivo*`, `[testo](/indirizzo)` per i link, `>` per un riquadro di avviso.
Il testo viene sempre ripulito prima di mostrarlo: nessuno può inserire codice nella pagina.

## Il tutorial guidato

Al **primo accesso** (anche dopo il cambio della password provvisoria) parte un tour sulla
dashboard: oscura lo schermo, illumina una zona alla volta e la spiega in un fumetto
(Avanti / Indietro / Salta; frecce e Esc da tastiera). È **diverso per ruolo**: il
Utente vede 9 passi, l'Editor anche Nuova scadenza, l'Admin anche Utenti, Registro,
Backup e Impostazioni (15 passi). Finito o saltato, non riparte più da solo; si rivede da
**menu sul nome → Rivedi il tutorial** oppure dal pulsante nella Guida.

## Da fare prima della messa in servizio

I testi del manuale e del tutorial sono una **prima stesura**: vanno riletti e completati
alla fine, quando l'app è definitiva (come deciso: struttura ora, testi alla fine).

## Nel codice

```
guida/*.md                 le pagine del manuale
src/servizi/testo.js       la formattazione sicura (testoInHtml)
src/servizi/guida.js       manuale, procedure dello studio, ricerca
src/views/guida.js         indice, lettura, modifica
src/routes/guida.js        /guida, /guida/studio/…, /tutorial/visto
src/views/tutorial.js      i passi del tutorial per ruolo (testi qui)
public/js/tutorial.js      il tour sullo schermo
test/guida.test.js
```

# Correzione: i nomi dei ruoli

Il ruolo base si chiamava «Collaboratore», ma in uno studio legale il collaboratore è una
figura precisa (un avvocato non centrale, sottoposto al titolare): non può essere il nome di
un livello di permessi, né coincidere con il titolare. Ora:

- **Ruolo** (cosa si può fare nell'app): **Admin**, **Editor**, **Utente**.
- **Qualifica** (la posizione nello studio, testo libero): Titolare, Avvocato, Collaboratore,
  Praticante, Segreteria…

Nel codice il ruolo base resta `collab` (cambia solo il nome mostrato, in `src/views/html.js`).
Nei dati di prova il titolare ora è l'Avv. Luigi Migliaccio (Editor) e l'Avv. Marco De Luca è un
collaboratore esterno con ruolo Utente.

# Posta in uscita (Impostazioni → Posta in uscita)

Prima i dati del server di posta si mettevano solo nelle variabili d'ambiente (`SMTP_HOST`…).
Ora l'Admin li sceglie da una pagina, insieme alla **modalità**:

- **Spenta**: le email restano in coda (è il punto di partenza: niente parte per sbaglio);
- **Prova**: ogni email va **solo** all'indirizzo di prova, con l'oggetto «[PROVA per destinatario]».
  Serve a provare l'invio con utenti veri senza scrivere a nessuno;
- **Attiva**: invio normale.

Se la pagina non è mai stata salvata valgono ancora le variabili d'ambiente.

## La password della casella

Le password degli utenti non sono mai salvate: c'è solo un'impronta (scrypt), da cui non si
risale alla password. La password della **casella email** invece l'app deve poterla rileggere
per spedire, quindi è **cifrata** (AES-256-GCM). La chiave sta in un file a parte,
`dati/chiave-posta.key`, creato da solo al primo uso (fuori da Git). Chi ha solo il database
o un backup non può leggerla. La pagina non la mostra mai: si può solo sostituire o togliere.

Se il file della chiave si perde, basta riscrivere la password nella pagina.

## Se il server non risponde

Se il server è irraggiungibile o rifiuta la password, le email **non si perdono**: restano in
coda e si riprova al giro successivo. L'ultimo problema si vede in cima alla pagina.

## Nel codice

```
src/servizi/posta.js       modalità, cifratura, email di prova, coda
src/servizi/email.js       inviaEmailInCoda usa le impostazioni della pagina
src/db/database.js         tabella impostazioni_posta (esclusa dai backup)
src/views/impostazioni.js  paginaPosta
src/routes/impostazioni.js /admin/impostazioni?scheda=posta e le POST
guida/24-posta.md
test/posta.test.js
```

# Recupero della password con un codice

Nella pagina di accesso c'è **Password dimenticata?**. Come deciso:

1. la persona scrive il nome utente;
2. riceve per email un **codice di 6 cifre**: niente link, perché l'app è solo nella rete dello
   studio e il codice si scrive da un PC dello studio;
3. scrive codice e nuova password.

Le regole di sicurezza:

- il codice vale **15 minuti** e **una volta sola**; un codice nuovo annulla il precedente;
- **5 codici sbagliati** e quel codice non vale più; al massimo **3 richieste all'ora** per persona;
- del codice si salva solo l'**impronta**, come per le password; nell'archivio delle email resta
  solo «Codice per la nuova password», mai il codice;
- la pagina risponde **sempre la stessa frase**, così non si scopre quali nomi utente esistono
  (cosa è successo davvero si vede nel Registro, alla voce «Recupero password»);
- a password cambiata si chiudono **tutte le sessioni** aperte e arriva un'email di avviso;
- il codice parte **subito**, non aspetta il giro della coda; in modalità Prova va all'indirizzo di prova.

Se la posta in uscita è **spenta**, la pagina dice di chiedere all'Admin una password provvisoria
(la strada di riserva che c'era già).

## Nel codice

```
src/servizi/recupero.js    richiediCodice, usaCodice (le regole qui sopra)
src/servizi/posta.js       inviaSubito (email immediata, testo riservato non salvato)
src/views/login.js         paginaRichiestaCodice, paginaCodice
src/routes/accesso.js      /password-dimenticata e /password-dimenticata/codice
src/db/database.js         tabella recupero_password (esclusa dai backup)
test/recupero.test.js
```

# Regole delle password e cambio periodico

**Regole** (per ogni password nuova, anche la provvisoria dell'Admin e quella del recupero):

- da 12 a 64 caratteri;
- almeno una maiuscola, un numero e un carattere speciale;
- niente nome, cognome o nome utente dentro; niente password troppo comuni
  (es. «Password123!», «Scadenzario-2026»);
- non si riusano la password attuale e le 3 precedenti (si tengono solo le **impronte**).

Le password già in uso restano valide finché non si cambiano. Mentre si scrive, un piccolo
elenco sotto il campo spunta le regole rispettate (`public/js/password.js`); il controllo
vero è sul server.

**Cambio periodico**: Impostazioni → **Sicurezza** → mai / ogni 6 mesi / ogni 3 mesi.
Il conto parte dal giorno in cui ognuno ha scelto la password attuale (colonna
`password_cambiata`). Scaduta la password, al primo click l'app porta alla pagina
«Cambia la password» con l'avviso «La tua password è scaduta».

## Nel codice

```
src/auth/regole-password.js   le regole e i controlli
src/db/utenti.js              impostaPassword salva l'impronta vecchia (ultime 3), hashVecchi
src/auth/sessioni.js          password scaduta → cambiaPassword
src/servizi/impostazioni.js   mesiCambioPassword, salvaSicurezza, scadenzaPassword
src/views/impostazioni.js     paginaSicurezza
public/js/password.js         l'elenco che si spunta
test/regole-password.test.js
```

# Dalla squadra agli incarichi: redattore, correttore, deposito

Come ha chiesto l'avvocato, la «squadra con referente ★» è sostituita da **tre incarichi** per
ogni scadenza e adempimento: **redattore** (prepara la bozza), **correttore** (la corregge),
**deposito** (deposita l'atto). Le udienze ne hanno uno: **chi segue l'udienza**.

## Le regole

- Il **catalogo** decide le persone per ogni atto (Impostazioni → Catalogo → un atto →
  «Chi se ne occupa»): sono le tre colonne del file Excel del catalogo. Si assegnano da sole
  alle scadenze **nuove** di quell'atto.
- Chi inserisce (Admin o Editor) può cambiarle prima di salvare; dopo, Admin ed Editor le
  cambiano dalla scheda con **Cambia** (tutte e tre o una sola). Ogni cambio va nello storico,
  e chi riceve o lascia l'incarico viene avvisato.
- Lo **stato** dice di chi è il **turno**: Da iniziare / In elaborazione → redattore;
  Da correggere → correttore; Da depositare → deposito; udienze aperte → chi la segue.
  Cambiando stato, la persona di turno riceve **«Tocca a te»**; gli altri l'avviso normale.
- **Da assegnare** ora vuol dire: manca (o è disattivata) la persona di turno. Admin ed Editor
  la vedono in dashboard e ricevono anche loro i promemoria, con «Da assegnare».
- I promemoria vanno a tutte le persone con un incarico; l'avviso di **scadenza superata**
  va a chi è di turno.
- Le **categorie** restano solo per raggruppare e filtrare: niente più squadre per categoria.
- Chi viene **eliminato** lascia gli incarichi delle attività aperte e sparisce dal catalogo.

## Il passaggio dei dati

Al primo avvio, le scadenze con la vecchia squadra diventano incarichi: il referente (o il
primo) diventa redattore, il secondo correttore, il terzo deposito; per le udienze il
referente segue l'udienza (`migraIncarichi` in `src/db/database.js`). Succede anche se si
ripristina un backup di prima di questo cambiamento. La tabella `squadre` resta, ma ora è
solo «chi ha almeno un incarico», tenuta aggiornata da sola: la usano permessi, filtri e
promemoria. La colonna `referente_id` e la tabella `categorie_squadre` non si usano più.

## Guida e tutorial

Nuova pagina della Guida **«Chi fa cosa»** (`guida/025-chi-fa-cosa.md`): un ricorso
seguito dall'inserimento al deposito. Riscritte dashboard, scheda, inserimento, notifiche,
categorie, catalogo, utenti. Il **tutorial** è riscritto attorno al turno, con un esempio
concreto per ogni passo (Utente 11 passi, Editor 13, Admin 17); in dashboard ci sono i
riquadri **Tocca a te** e **Le altre mie scadenze**.

## Nel codice

```
src/dominio/incarichi.js     COMPITI, compitiDi, turnoDi (lo stato → di chi è il turno)
src/db/scadenze.js           incarichi, squadra, turno e diTurno su ogni scadenza; impostaIncarico
src/db/database.js           tabella incarichi, colonne atti.redattore_id/correttore_id/deposito_id, migraIncarichi
src/db/catalogo.js           salvaIncarichiAtto
src/routes/scadenze.js       inserimento con le persone del catalogo; POST /scadenze/:id/incarico; «Tocca a te»
src/servizi/promemoria.js    destinatari e scadute secondo il turno
public/js/nuova-scadenza.js  i tre campi si compilano dall'atto scelto
test/incarichi.test.js
```

# Una connessione per persona, verifica in due passaggi, backup cifrati

## Una sola connessione alla volta

Dopo la password giusta, se la persona ha già una sessione valida altrove, l'app **non** la
fa entrare subito: mostra «Sei già collegato da un altro computer» (da che ora, ultima attività)
e chiede se chiudere l'altra connessione. Confermando, l'altra sessione si chiude e chi era là,
al primo click, torna al login con l'avviso «sei entrato da un altro computer» (`?altrove=1`).
Nel Registro: «Accesso · Chiusa la connessione aperta su un altro computer».

Come provarla: due browser diversi sullo stesso PC (es. Edge e Chrome), stesso utente.

Tra la password e l'ingresso la persona non è ancora dentro: c'è un **biglietto d'attesa**
in memoria (`attese` in `src/routes/accesso.js`), valido 5 minuti e una volta sola.

## Verifica in due passaggi (TOTP)

Facoltativa per tutti, dal profilo. Standard RFC 6238 (lo stesso di Google/Microsoft
Authenticator), funziona senza Internet; verificato con i valori di prova ufficiali.

- Attivazione: QR code (generato sul server con `src/vendor/qrcode-generator.js`, libreria
  MIT copiata nel progetto: niente da installare) e chiave da scrivere a mano; diventa attiva
  solo dopo il primo codice giusto.
- 10 **codici di riserva** (si vedono una volta; salvate solo le impronte).
- Ogni codice vale una volta (`totp_ultimo`); 5 codici sbagliati e si rifà l'accesso.
- **Ricorda questo PC per 30 giorni**: cookie `pc_fidato` + tabella `dispositivi_fidati`
  (si azzera cambiando password o togliendo la verifica).
- L'Admin può toglierla a chi ha perso telefono e codici (scheda dell'utente), con traccia nel Registro.
- Il segreto è **cifrato** con la chiave dell'app.

## Backup cifrati

I backup ora sono `.db.gz.cifrato` (AES-256-GCM, stessa chiave dell'app). Un file copiato
sul NAS o su una chiavetta, senza la chiave, non si apre. I vecchi `.db.gz` restano utilizzabili.
Pagina Backup → **Chiave di cifratura**: impronta, «Mostra la chiave» (con la password,
nel Registro) per conservarla fuori dal server, e «Server nuovo: usa la chiave del vecchio».

La chiave ora si chiama `dati/chiave.key` (prima `chiave-posta.key`: viene ripresa da sola,
quindi la password della posta già salvata continua a funzionare).

## Nel codice

```
src/servizi/cifratura.js    la chiave e la cifratura (testi e file)
src/auth/totp.js            i codici a 6 cifre, il QR code, i codici di riserva
src/auth/due-passaggi.js    attivare, verificare, togliere; «ricorda questo PC»
src/auth/sessioni.js        sessioniAperte, chiudiAltreSessioni, chiusaAltrove
src/routes/accesso.js       /login → /login/codice → /login/conferma
src/views/due-passaggi.js   le pagine del profilo
src/servizi/backup.js       backup cifrati
test/accesso-sicuro.test.js
```

## La nuova dashboard (dal documento di revisione)

Prima di cambiarla: tag Git `prima-della-nuova-dashboard`. Per tornare indietro
basta ripristinare i file elencati sotto da quel tag.

- **Due dashboard**: dello studio (`puoModificare(u) || u.titolare`) e personale.
- **Schede KPI cliccabili** (`data-filtro`): mostrano l'elenco corrispondente sotto,
  `aria-pressed` sulla scheda attiva. Logica in `public/js/dashboard.js`
  (delega sul documento, perché `pannelli.js` sostituisce l'HTML quando aggiorna).
- **Richiede il tuo intervento**: unione di scadute, da assegnare, da verificare,
  udienze entro domani; ordinate per data e ora.
- **Etichette separate**: urgenza, stato, assegnazione, verifica. Barretta di avanzamento.
- **Comunicazioni raggruppate per pratica**: `POST /notifiche/scadenza/:id/lette` segna
  lette tutte le notifiche di quella scadenza. «Letto» non risolve la criticità.
- **Carico di lavoro**: tabella per persona (attività, di turno, scadute, situazione).
- **Agenda a calendario**: mese con `?mese=AAAA-MM`, giorni di chiusura dal catalogo.
- **Caratteri**: Inter e Libre Baskerville (licenza OFL) in `public/fonts`, senza Internet.
- Palette del documento: nuove variabili `--blu`, `--verde`, `--rosso-tenue` (chiaro e scuro).

```
src/views/dashboard.js      la pagina (riscritta)
src/routes/pagine.js        i dati della dashboard
src/routes/notifiche.js     «Letto» per pratica
public/js/dashboard.js      schede e calendario
public/stile.css            sezione «DASHBOARD (nuova versione)» + @font-face
public/fonts/               i caratteri
src/views/tutorial.js       il giro guidato punta ai nuovi blocchi (data-tour)
```

### Seconda revisione della dashboard

- Sfondo più chiaro (`--sfondo: #f7f8fa`), bordi più leggeri, ombre quasi invisibili (`--ombra-lieve`), `--chip` per le etichette.
- Schede in alto compatte e in orizzontale.
- Priorità a gruppi (`priorita()`): imminenti, scadute (ordinate per `PESO`: scadenza, udienza, adempimento), da verificare, da assegnare.
- «Assegna» solo a chi può cambiare gli incarichi (`puoAssegnare` = `puoModificare`).
- Agenda: vista settimanale (predefinita, `?sett=AAAA-MM-GG`) e mensile (`?vista=mese&mese=AAAA-MM`), prossimo impegno nei giorni liberi.
- Carico di lavoro con barre SVG (la regola di sicurezza blocca gli stili scritti nella pagina).
- Etichette: «Panoramica dello studio», «Attività personali», «Cerca fascicolo», «Apri scadenzario», «Segna come letto».

## Le statistiche

Pagina `/statistiche` (menu laterale per tutti). Admin e titolari: studio + qualsiasi
persona (`?persona=id`); gli altri solo le proprie (il parametro viene ignorato).
Periodo `?mesi=3|6|12`, confronto con i mesi precedenti della stessa durata.

Tutto si calcola dallo **storico** (righe «Stato: X → Y» con data e autore), senza tabelle nuove:
- pratica chiusa = ultima chiusura (Depositato/Completato) non seguita da una riapertura;
- passaggio = cambio di stato «in avanti» (`FASE`): il turno di prima (`turnoDi`) è completato
  da chi ha cambiato lo stato; il tempo parte dall'inizio di quel turno (creazione o cambio precedente);
- udienze tenute = «→ Tenuta»; rinviate = righe «Udienza rinviata al…».

```
src/db/statistiche.js       i calcoli (eventi, statisticheStudio, statistichePersona)
src/routes/statistiche.js   la rotta e i permessi
src/views/statistiche.js    la pagina e i grafici SVG
public/js/statistiche.js    dettaglio al passaggio del mouse, scelta della persona
test/statistiche.test.js
guida/085-statistiche.md
```

## Terza revisione della dashboard

- Udienze passate e ancora aperte: non sono «scadute» ma «Esito da registrare» (ambra), con i pulsanti
  **Tenuta** (modulo rapido) e **Rinviata** (apre la scheda). Escluse dalle scadute anche nel carico di lavoro.
- Dashboard personale: ogni attività una volta sola (scadute → esito → imminenti → prossime attività).
- Carico di lavoro: blu per le attività aperte (il verde vuol dire completato).
- Barretta di avanzamento più grande, con legenda e nome del passo al passaggio del mouse.
- Storico della scheda come linea del tempo.
- Barra in alto: ricerca sempre disponibile; «Nuova scadenza» per Admin ed Editor.
- «Apri» leggero; bordeaux pieno solo per le azioni da fare (Assegna, Verifica, Tenuta).
- Comunicazioni: messaggi dei colleghi evidenziati, promemoria automatici più discreti.
- Agenda: numero di impegni su ogni giorno. Azioni rapide 2 × 2 (con Statistiche).
- «Altre mie scadenze» chiusa quando è vuota.

## Dati campione

Per provare dashboard e statistiche con un carico realistico, senza dati veri dei clienti:

```
npm run campione          inserisce i dati campione (ferma prima l'app)
npm run togli-campione    li toglie tutti, e solo loro
```

Usa le persone già presenti e distribuisce su di loro gli incarichi. Inserisce circa 300 pratiche
chiuse negli ultimi 12 mesi (con redazione, correzione e deposito), 80 udienze passate (tenute o
rinviate) e 50 attività aperte (alcune scadute, 2 udienze con l'esito da registrare, 3 da assegnare,
2 termini da verificare). Clienti e attività sono inventati. Ogni scadenza campione ha il fascicolo
`CAMP-…`: è così che si riconoscono e si tolgono. I dati sono uguali a ogni lancio.

**Prima della messa in servizio vanno tolti.** Con la posta in modalità «attiva» i loro promemoria
arriverebbero alle persone dello studio.

```
src/strumenti/dati-campione.js
test/dati-campione.test.js
```

## Quarta revisione: statistiche corrette e dashboard admin compatta

**Statistiche** (`src/db/statistiche.js` riscritto):
- periodo in giorni (90/180/365, `intervallo()`), confronto con gli stessi giorni prima; mese in corso segnato con `*`;
- passaggi, tempi e puntualità solo sulle attività operative (`OPERATIVI`): le udienze sono a parte
  (tenute, rinviate, in settimana, esito da registrare), anche nella vista persona;
- nuovi: nuove/chiuse per mese, arretrato a fine mese, colli di bottiglia (attività per fase e
  giorni nella fase, da `inizioTurno`), margine mediano, riaperte, tempo senza assegnazione
  (righe di storico «Compito: nessuno → …»);
- tabella per persona in ordine di nome, filtri `?fase=` e `?materia=`, prime 10 righe;
- «Aperte» per materia comprende le udienze (totale = dashboard); percentuali senza soglia rossa;
- colori delle serie `--serie-1` / `--serie-2` (validati anche per il daltonismo e per il tema scuro).

**Dashboard**:
- gruppi delle priorità comprimibili (`<details>`), poche righe per gruppo, ogni pratica una volta sola
  anche nella dashboard dello studio («+n già sopra»);
- carico di lavoro: prime 5 persone, ordinabili (scadute / carico totale / di turno), «Mostra tutte»;
- promemoria automatici superati segnati come letti da soli (`togliPromemoriaSuperati` in
  `db/notifiche.js`, chiamata dopo ogni azione riuscita sulla scadenza).

## Quinta revisione: rifiniture finali

- Mesi dei grafici = tutti quelli toccati dal periodo (`mesiDelPeriodo(periodo)`): il primo
  `parziale`, l'ultimo `inCorso`; si contano solo i giorni dentro il periodo (`nelMese`), così il
  totale dei grafici coincide con i KPI (c'è un test apposta).
- Gruppi delle priorità: il numero è il totale vero (= KPI), con la nota «n già incluse in altre
  categorie»; «Vedi tutte» compare anche quando ci sono attività già incluse altrove.
- Riga del turno a parte (`turno()` in views/dashboard.js): «Tocca a te · Fase» in bordeaux,
  «Tocca a Cognome · Fase», «In attesa di assegnazione del/della …».
- «Dove si ferma il lavoro»: quante scadute per fase (barra divisa), «in questa fase da».
- Nota: il tempo operativo è tempo trascorso, non ore lavorate.

## Terminologia «Da gestire» e tempi dall'assegnazione

- «di turno» sostituito ovunque: **Tocca a te** (dashboard personale), **Da gestire** (dashboard dello
  studio, carico di lavoro, statistiche; con spiegazione al passaggio del mouse), **Prossimo intervento**
  (scheda della pratica), **In attesa di altri** (al posto di «Altre mie scadenze»).
- Tempo del passaggio (deciso): statistiche dello studio dall'inizio della fase (`giorniFase`);
  statistiche di una persona da max(inizio della fase, ultima assegnazione di quel compito) (`giorni`).

## Le fasi R · C · D (al posto dei trattini)

`fasi(s)`, `nonAssegnate(s)` e `LEGENDA_FASI` in `src/views/scadenze-comuni.js`, usati da dashboard,
Scadenzario (colonna Stato) e scheda. Il colore dice solo lo stato della fase; il motivo è scritto accanto.
Precedenza: completata (verde) > attuale oltre il termine (rosso) > senza incaricato (ambra, bordo) >
attuale (blu) > in attesa (grigio). Udienze senza quadratini. Riquadri 28 × 28, raggio 6, distanza 4,
lettera 13/700 (22 px nella tabella dello Scadenzario). Etichetta «Deposito non assegnato» anche per le
fasi future; «Assegna» e il colore della riga restano legati alla fase attuale. Test: `test/fasi.test.js`.
