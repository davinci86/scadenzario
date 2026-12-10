// ─────────────────────────────────────────────────────────────
// REGOLE DELLA PASSWORD: mentre si scrive, ogni regola rispettata
// si spunta. È solo un aiuto: il controllo vero lo fa il server
// (src/auth/regole-password.js).
// ─────────────────────────────────────────────────────────────
(function () {
  const REGOLE = {
    lunghezza: (p) => p.length >= 12 && p.length <= 64,
    maiuscola: (p) => /\p{Lu}/u.test(p),
    numero: (p) => /\p{Nd}/u.test(p),
    speciale: (p) => /[^\p{L}\p{N}\s]/u.test(p),
  };
  document.querySelectorAll("input[data-regole]").forEach((campo) => {
    const elenco = campo.closest("form")?.querySelector(".regole-password");
    if (!elenco) return;
    const aggiorna = () => {
      elenco.querySelectorAll("li[data-regola]").forEach((li) => {
        li.classList.toggle("ok", REGOLE[li.dataset.regola]?.(campo.value) ?? false);
      });
    };
    campo.addEventListener("input", aggiorna);
    aggiorna();
  });
})();
