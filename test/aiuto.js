// Attrezzi comuni ai test: avviare un'app di prova e "fare finta di essere il browser".
// La chiave di cifratura dei test sta in una cartella temporanea, mai in dati/.
if (!process.env.CHIAVE_APP) {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  process.env.CHIAVE_APP = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "scad-chiave-")), "chiave.key");
}
const { apriDatabase } = require("../src/db/database");
const { inserisciUtentiDiProva, inserisciDatiDiProva } = require("../src/db/seed");
const { creaApp } = require("../src/app");

async function avviaApp(t, { conDati = false } = {}) {
  const db = apriDatabase(":memory:");
  inserisciUtentiDiProva(db);
  if (conDati) inserisciDatiDiProva(db);
  const server = creaApp(db).listen(0);
  await new Promise((pronto) => server.once("listening", pronto));
  t.after(() => server.close());
  return { db, indirizzo: `http://127.0.0.1:${server.address().port}` };
}

// Accede come farebbe una persona. Se risulta già collegata altrove (una sola
// connessione per persona), conferma di chiudere l'altra: come premere il pulsante.
// Con { conferma: false } si ferma alla pagina di conferma.
async function accedi(indirizzo, nomeUtente, password = "demo", { conferma = true } = {}) {
  const posta = (percorso, campi) => fetch(indirizzo + percorso, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(campi),
  });
  let risposta = await posta("/login", { nome_utente: nomeUtente, password });
  if (conferma && risposta.status === 200) {
    const html = await risposta.text();
    const attesa = /action="\/login\/conferma"[\s\S]*?name="attesa" value="([^"]+)"/.exec(html)?.[1];
    if (attesa) risposta = await posta("/login/conferma", { attesa });
  }
  const cookie = (risposta.headers.getSetCookie?.() ?? [risposta.headers.get("set-cookie")]).find((c) => c?.startsWith("sessione="));
  return { risposta, cookie: cookie ? cookie.split(";")[0] : null };
}

const apri = (indirizzo, percorso, cookie) =>
  fetch(indirizzo + percorso, { redirect: "manual", headers: cookie ? { cookie } : {} });

// Invia un modulo. "campi" può avere valori ripetuti: [["squadra","1"],["squadra","2"]]
const invia = (indirizzo, percorso, cookie, campi) =>
  fetch(indirizzo + percorso, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie },
    body: new URLSearchParams(campi),
  });

module.exports = { avviaApp, accedi, apri, invia };
