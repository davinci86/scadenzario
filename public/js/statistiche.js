// ─────────────────────────────────────────────────────────────
// STATISTICHE: il dettaglio dei grafici e la scelta della persona
//  • passando il mouse (o con il tasto Tab) su una barra compare il
//    dettaglio di quel mese;
//  • scegliendo un nome dal menu, la pagina si aggiorna da sola.
// ─────────────────────────────────────────────────────────────
(function () {
  function mostra(barra, x, y) {
    const box = barra.closest(".st-grafico");
    const tip = box.querySelector(".st-tip");
    const [titolo, ...righe] = barra.dataset.dettaglio.split("|");
    tip.replaceChildren();
    const b = document.createElement("b");
    b.textContent = titolo;
    tip.append(b);
    for (const r of righe) { const d = document.createElement("div"); d.textContent = r; tip.append(d); }
    const r = box.getBoundingClientRect();
    tip.hidden = false;
    tip.style.left = `${x - r.left}px`;
    tip.style.top = `${y - r.top}px`;
  }
  const nascondi = (barra) => { const t = barra.closest(".st-grafico")?.querySelector(".st-tip"); if (t) t.hidden = true; };

  document.addEventListener("mousemove", (e) => {
    const barra = e.target.closest(".st-barra");
    if (barra) mostra(barra, e.clientX, e.clientY);
  });
  document.addEventListener("mouseout", (e) => { const barra = e.target.closest(".st-barra"); if (barra && !barra.contains(e.relatedTarget)) nascondi(barra); });
  document.addEventListener("focusin", (e) => {
    const barra = e.target.closest(".st-barra");
    if (barra) { const r = barra.getBoundingClientRect(); mostra(barra, r.left + r.width / 2, r.top + 20); }
  });
  document.addEventListener("focusout", (e) => { const barra = e.target.closest(".st-barra"); if (barra) nascondi(barra); });
  // La tabella per persona: le prime 10, poi tutte
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mostra-persone]");
    if (!b) return;
    b.closest("section").querySelectorAll("tr[data-in-piu]").forEach((r) => (r.hidden = false));
    b.remove();
  });
  document.addEventListener("change", (e) => { if (e.target.matches("select[data-invia]")) e.target.form.submit(); });
})();
