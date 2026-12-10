titolo: Posta in uscita (email)
ruoli: admin
---
**Impostazioni → Posta in uscita.** Qui si collega lo Scadenzario a una casella email, così può mandare i promemoria e i codici per recuperare la password (finché è spenta, chi dimentica la password deve chiedere a te una password provvisoria). L'app si collega **solo in uscita**: da Internet nessuno può entrare.

# Le tre modalità
- **Spenta**: non parte niente. Le email restano in coda.
- **Prova**: tutte le email vanno **solo** all'indirizzo di prova, con l'oggetto «[PROVA per …]». Le persone dello studio non ricevono niente. Usala per le prove.
- **Attiva**: le email partono verso gli indirizzi delle persone.

# I dati del server
Indirizzo del server, porta, sicurezza, nome utente e password li dà chi gestisce la casella (Aruba, Gmail, Outlook…). Di solito: porta **587** con STARTTLS, oppure **465** con SSL/TLS.

Con **Gmail** non si usa la password normale ma una **«password per le app»** (Account Google → Sicurezza → Verifica in due passaggi → Password per le app).

# La password
Viene salvata **cifrata** e non si vede più. Per cambiarla scrivi quella nuova; se lasci il campo vuoto resta quella di prima.

# Provare
Salva, poi **Invia un'email di prova**: parte subito all'indirizzo che scegli. Se non arriva, controlla anche lo spam; se c'è un problema, la pagina lo spiega.

# La coda
Se durante le prove si sono accumulate email che non vuoi far partire, usa **Togli dalla coda**: restano nel database, segnate come non spedite.
