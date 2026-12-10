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
