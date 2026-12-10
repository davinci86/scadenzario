// ─────────────────────────────────────────────────────────────
// DASHBOARD: le schede in alto e il calendario
//  • clic su una scheda (es. «Scadute»): il riquadro sotto mostra
//    quell'elenco; ricliccandola si torna all'elenco iniziale;
//  • clic su un giorno del calendario: sotto compare quel giorno.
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
    const giorno = evento.target.closest(".cal5 [data-giorno]");
    if (giorno) {
      const box = giorno.closest("section");
      box.querySelectorAll("[data-giorno]").forEach((c) => c.classList.toggle("sel", c === giorno));
      box.querySelectorAll("[data-dettaglio]").forEach((d) => (d.hidden = d.dataset.dettaglio !== giorno.dataset.giorno));
    }
  });
})();
