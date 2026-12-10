// ─────────────────────────────────────────────────────────────
// MODULO "NUOVA SCADENZA": comodità nel browser
// Questo codice gira nel browser, non sul server. Fa tre cose:
//  1. mostra solo i campi che servono per il tipo e l'atto scelti
//  2. chiede al server il calcolo del termine e lo mostra in anteprima
//  3. mostra gli incarichi giusti per il tipo (tre per scadenze e
//     adempimenti, uno per le udienze)
//  4. mette negli incarichi le persone decise dal catalogo per l'atto
//     (finché non li cambi tu: da quel momento decidi tu)
// È una funzione perché il modulo può comparire due volte in modi
// diversi: nella finestra sovrapposta (pannelli.js) o in una pagina sola.
// Se JavaScript fosse spento, il modulo funziona lo stesso.
// ─────────────────────────────────────────────────────────────
function avviaModuloNuova(modulo) {
  const $ = (id) => modulo.querySelector("#" + id);
  const tipoScelto = () => modulo.querySelector("input[name=tipo]:checked").value;

  function aggiornaCampi() {
    const tipo = tipoScelto();
    const udienza = tipo === "udienza";
    const atto = $("atto");

    // Gli atti si filtrano per tipo (scadenza o adempimento)
    for (const opzione of atto.querySelectorAll("option[data-tipo]")) {
      opzione.hidden = opzione.dataset.tipo !== tipo;
      if (opzione.hidden && opzione.selected) atto.value = "";
    }

    const scelta = atto.value;
    const altro = scelta === "altro";
    const manuale = altro && $("termine_altro").value === "manuale";
    const opzione = atto.selectedOptions[0];

    $("blocco-atto").hidden = udienza;
    $("blocco-altro").hidden = udienza || !altro;
    $("blocco-feriale").hidden = manuale;
    $("blocco-evento").hidden = udienza || !scelta;
    $("blocco-data").hidden = !(udienza || manuale);
    $("ora").hidden = !udienza;

    $("etichetta-evento").textContent = altro
      ? (manuale ? "Data di decorrenza (facoltativa)" : "Data di decorrenza")
      : opzione?.dataset.evento || "Data di decorrenza";
    $("etichetta-data").textContent = udienza ? "Data e ora dell'udienza" : "Data di scadenza, forzata a mano";
    $("regola-atto").textContent = opzione?.dataset.regola || "";

    // La categoria: per un atto del catalogo è la sua materia (e non si cambia)
    const categoria = $("categoria");
    const materiaAtto = !udienza && opzione?.dataset.materia;
    if (materiaAtto) categoria.value = materiaAtto;
    categoria.disabled = !!materiaAtto; // il server usa comunque la materia dell'atto

    // L'attività si compila con il nome dell'atto, se non l'hai già scritta tu
    const attivita = $("attivita");
    if (opzione?.dataset.tipo && (!attivita.value || attivita.dataset.automatica === "1")) {
      attivita.value = opzione.textContent;
      attivita.dataset.automatica = "1";
    }
    aggiornaAnteprima();
  }

  // Chiede al server di calcolare il termine: la regola sta in un posto solo.
  async function aggiornaAnteprima() {
    const box = $("anteprima");
    const scelta = $("atto").value;
    const dataEvento = $("data_evento").value;
    const manuale = scelta === "altro" && $("termine_altro").value === "manuale";
    if (tipoScelto() === "udienza" || !scelta || manuale || !dataEvento) { box.hidden = true; return; }

    const parametri = new URLSearchParams({ data: dataEvento });
    if (scelta === "altro") {
      parametri.set("giorni", $("termine_altro").value);
      parametri.set("feriale", modulo.feriale_altro.checked ? "1" : "0");
    } else {
      parametri.set("atto", scelta);
    }
    const risposta = await fetch("/api/termine?" + parametri);
    if (!risposta.ok) { box.hidden = true; return; }
    const r = await risposta.json();

    // Costruiamo il testo con textContent (mai innerHTML con dati): è più sicuro
    box.hidden = false;
    box.replaceChildren();
    const riga1 = document.createElement("div");
    const data = document.createElement("b");
    data.textContent = r.formattata;
    riga1.append("Scade ", data);
    if (r.giorniDaOggi < 0) riga1.append(" · già scaduta");
    else if (r.giorniDaOggi <= 7) riga1.append(` · tra ${r.giorniDaOggi} giorni`);
    const riga2 = document.createElement("div");
    riga2.className = "nota";
    riga2.textContent = r.spiegazione + ".";
    box.append(riga1, riga2);
  }

  // ── Gli incarichi ──
  const toccati = modulo.querySelector("input[name=incarichi_toccati]");
  const notaIncarichi = $("nota-incarichi");

  function proponiIncarichi() {
    const udienza = tipoScelto() === "udienza";
    // Quali incarichi si vedono: le udienze ne hanno uno solo
    for (const blocco of modulo.querySelectorAll(".incarico")) {
      const perUdienza = blocco.dataset.compito === "udienza";
      blocco.hidden = udienza !== perUdienza;
      blocco.querySelector("select").disabled = blocco.hidden; // i campi nascosti non si inviano
    }
    const opzione = $("atto").selectedOptions[0];
    const dalCatalogo = !udienza && opzione?.dataset.tipo;
    if (toccati.value !== "1") {
      for (const compito of ["redattore", "correttore", "deposito"]) {
        $("incarico_" + compito).value = dalCatalogo ? opzione.dataset[compito] || "" : "";
      }
    }
    notaIncarichi.replaceChildren();
    if (toccati.value === "1") {
      notaIncarichi.append("Scelti a mano. ");
      if (dalCatalogo) {
        const ripristina = document.createElement("button");
        ripristina.type = "button";
        ripristina.className = "link";
        ripristina.textContent = "Rimetti quelli del catalogo";
        ripristina.addEventListener("click", () => { toccati.value = "0"; proponiIncarichi(); });
        notaIncarichi.append(ripristina);
      }
    } else if (dalCatalogo) {
      notaIncarichi.append(`Proposti dal catalogo per «${opzione.textContent}»: puoi cambiarli prima di inserire.`);
    } else if (udienza) {
      notaIncarichi.append("Scegli chi segue l'udienza, oppure lasciala da assegnare.");
    } else {
      notaIncarichi.append("Atto fuori catalogo: scegli tu le persone, oppure lasciale da assegnare.");
    }
  }

  modulo.addEventListener("change", (evento) => {
    if (evento.target.name?.startsWith("incarico_")) {
      toccati.value = "1"; // l'hai toccato tu: da qui in poi decidi tu
      return proponiIncarichi();
    }
    if (evento.target.id === "attivita") return;
    aggiornaCampi();
    if (["tipo", "atto"].includes(evento.target.name)) proponiIncarichi();
  });
  $("attivita").addEventListener("input", (e) => (e.target.dataset.automatica = "0"));
  $("data_evento").addEventListener("input", aggiornaAnteprima);
  aggiornaCampi();
  proponiIncarichi();
  // Il campo disabilitato non verrebbe inviato: prima di inviare lo riabilitiamo
  modulo.addEventListener("submit", () => { $("categoria").disabled = false; });
}

// Se la pagina contiene già il modulo (pagina intera), lo avviamo subito.
const moduloInPagina = document.getElementById("nuova");
if (moduloInPagina) avviaModuloNuova(moduloInPagina);
