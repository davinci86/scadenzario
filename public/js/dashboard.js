// ─────────────────────────────────────────────────────────────
// DASHBOARD: le schede in alto e il calendario
//  • clic su una scheda (es. «Scadute»): il riquadro sotto mostra
//    quell'elenco; ricliccandola si torna all'elenco iniziale;
//  • «Settimana» / «Mese» cambiano la vista dell'agenda;
//  • clic su un giorno dell'agenda: sotto compare quel giorno.
// Tutto è già nella pagina: qui si mostra e si nasconde soltanto.
// Gli ascoltatori stanno sul documento, così funzionano anche dopo che
// la dashboard si aggiorna da sola (pannelli.js la ricarica).
// ─────────────────────────────────────────────────────────────
(function () {
  function mostraElenco(chiave) {
    const pannello = document.querySelector("[data-elenco]")?.closest("section");
    if (!pannello) return;
    const elenchi = [...pannello.querySelectorAll("[data-elenco]")];
    const iniziale = elenchi[0].dataset.elenco;
    const attuale = elenchi.find((e) => !e.hidden)?.dataset.elenco;
    const scelta = chiave === attuale ? iniziale : chiave; // ricliccando si torna all'inizio
    elenchi.forEach((e) => (e.hidden = e.dataset.elenco !== scelta));
    document.querySelectorAll(".kpi4 .k").forEach((k) => k.setAttribute("aria-pressed", String(k.dataset.filtro === scelta && scelta !== iniziale)));
    if (scelta !== iniziale) pannello.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  document.addEventListener("click", (evento) => {
    const filtro = evento.target.closest(".dash4 [data-filtro]");
    if (filtro) return mostraElenco(filtro.dataset.filtro);
    // Carico di lavoro: cambia l'ordine e mostra le prime 5 (o tutte)
    const ordina = evento.target.closest("[data-carico] [data-ordina]");
    if (ordina) {
      const box = ordina.closest("[data-carico]");
      box.querySelectorAll("[data-ordina]").forEach((b) => b.setAttribute("aria-pressed", String(b === ordina)));
      const chiave = ordina.dataset.ordina;
      const elenco = box.querySelector(".persone4");
      const righe = [...elenco.querySelectorAll(".persona4")];
      righe.sort((x, y) => Number(y.dataset[chiave]) - Number(x.dataset[chiave]) || x.dataset.nome.localeCompare(y.dataset.nome));
      const tutte = box.dataset.tutte === "1";
      righe.forEach((r, i) => { r.hidden = !tutte && i >= 5; elenco.append(r); });
      return;
    }
    const mostra = evento.target.closest("[data-carico] [data-mostra-tutti]");
    if (mostra) {
      const box = mostra.closest("[data-carico]");
      const tutte = box.dataset.tutte !== "1";
      box.dataset.tutte = tutte ? "1" : "0";
      box.querySelectorAll(".persona4").forEach((r, i) => (r.hidden = !tutte && i >= 5));
      if (!mostra.dataset.testo) mostra.dataset.testo = mostra.textContent; // il testo di partenza, per tornarci
      mostra.textContent = tutte ? "Mostra solo le prime 5 ›" : mostra.dataset.testo;
      return;
    }
    const vista = evento.target.closest(".dash4 [data-vista]");
    if (vista) {
      const box = vista.closest("section");
      box.querySelectorAll("[data-vista]").forEach((b) => b.setAttribute("aria-pressed", String(b === vista)));
      box.querySelectorAll("[data-vista-blocco]").forEach((b) => (b.hidden = b.dataset.vistaBlocco !== vista.dataset.vista));
      return;
    }
    const giorno = evento.target.closest(".dash4 [data-giorno]");
    if (giorno) {
      const box = giorno.closest("section");
      // Lo stesso giorno può essere sia nella settimana sia nel mese: si segnano entrambi
      box.querySelectorAll("[data-giorno]").forEach((c) => c.classList.toggle("sel", c.dataset.giorno === giorno.dataset.giorno));
      box.querySelectorAll("[data-dettaglio]").forEach((d) => (d.hidden = d.dataset.dettaglio !== giorno.dataset.giorno));
    }
  });
})();
