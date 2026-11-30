// Protokoll-Verlauf: jedes PDF, das die App in SharePoint ablegt (functions/api/upload.js), wird hier vermerkt –
// damit das Büro schnell sieht, was reingekommen ist. Sehen darf es, wer das Recht „protokoll_verlauf“ hat.
import { all, run, jetzt, heute } from "./db.js";

export const ARTEN = { ibn: "Inbetriebnahmeprotokoll", abnahme: "Abnahmeprotokoll", aufmass: "Aufmaß", mappe: "Baustellenmappe" };
const TAGE = 400;   // so lange bleiben Einträge stehen
const t = (v, n) => String(v ?? "").trim().slice(0, n);

export async function merken(env, p) {
  await run(env, "INSERT INTO protokolle (am, wer, art, name, ordner, url, projekt, bv) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    jetzt(), t(p.wer, 80), ARTEN[p.art] ? p.art : "", t(p.name, 200), t(p.ordner, 300), t(p.url, 1000), t(p.projekt, 80), t(p.bv, 200));
}

// letzte Einträge, neueste oben. art: ibn | abnahme | aufmass | mappe | sonst (ohne Art) | leer = alle
export async function verlauf(env, { art = "", anzahl = 50 } = {}) {
  await run(env, "DELETE FROM protokolle WHERE am < ?", heute(new Date(Date.now() - TAGE * 864e5)));
  const n = Math.min(Math.max(+anzahl || 50, 1), 300);
  const wo = art === "sonst" ? "WHERE art = ''" : ARTEN[art] ? "WHERE art = ?" : "";
  const rows = await all(env, `SELECT * FROM protokolle ${wo} ORDER BY am DESC, id DESC LIMIT ?`, ...(ARTEN[art] ? [art, n + 1] : [n + 1]));
  return { eintraege: rows.slice(0, n), mehr: rows.length > n, arten: ARTEN };
}
