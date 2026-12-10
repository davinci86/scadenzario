titolo: Backup e ripristino
ruoli: admin
---
**Menu Backup.** Le copie di sicurezza si fanno da sole: entro 10 minuti da ogni modifica, ogni sera e ogni mese. Ogni copia viene controllata, compressa e, se configurato, salvata anche sul NAS.

# Fare un backup a mano
**Fai un backup adesso**: utile prima di un'operazione importante.

# Per quanto tenerli
Lo decidi tu, per ogni tipo, in «Per quanto tenerli» (0 = per sempre). Pesano pochissimo.

# Ripristinare
**Ripristina…** su un backup: la pagina mostra cosa cambierebbe (scadenze, utenti, segnalazioni, fascicoli: oggi e nel backup) e chiede conferma.
- Tutti i dati tornano com'erano al momento del backup, **tranne il Registro**, che resta la prova di cosa è successo.
- Prima di ripristinare l'app salva una copia di com'è adesso: se ti accorgi di un errore, ripristini quella.
- Gli altri utenti collegati dovranno rientrare.

# Backup cifrati e la chiave
I backup sono **cifrati**: chi trova una copia sul NAS o su una chiavetta non può aprirla. La chiave sta solo sul server.
- **Conserva una copia della chiave fuori dal server**: Backup → «Chiave di cifratura» → «Mostra la chiave» (serve la tua password). Scrivila o stampala e tienila in cassaforte, oppure in un gestore di password. Non mandarla per email e non metterla sul NAS insieme ai backup.
- L'**impronta** (8 caratteri) serve a controllare che la copia conservata sia quella giusta.
- **Server nuovo**: per aprire i backup del vecchio server, Backup → «Server nuovo: usa la chiave del vecchio». Dopo, la posta in uscita e le verifiche in due passaggi impostate sul server nuovo vanno rifatte.
- I backup fatti prima della cifratura si possono ancora ripristinare.
