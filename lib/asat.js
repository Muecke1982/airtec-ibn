// Reiter „AS/AT“ – Verrechnung intern zwischen AK (Airtec Kältetechnik), AT und AS:
//  • Lagerentnahme bei AK / AT / AS: Artikel in einen Warenkorb legen → Mail an die Adresse aus Verwaltung → E-Mail
//    (Bereiche entnahme_ak / entnahme_at / entnahme_as). AK nutzt die Lagerliste (lib/lager.js), AT und AS eigene
//    Artikel, die beim ersten Eintragen angelegt werden (Tabelle asat_artikel).
//  • Interne Dienste: wie ein Stundenzettel – Tätigkeiten mit Zeiten, Kilometer, Person, Baustelle, Firma AT oder AS
//    → Mail (Bereiche dienste_at / dienste_as).
// Jeder Vorgang wird in asat_vorgaenge gespeichert (Verlauf).
import { all, run, jetzt, heute } from "./db.js";
import { darf } from "./rechte.js";
import { users } from "./auth.js";
import { sendMail, pdfAnhang } from "./graph.js";
import { mailEinstellung } from "./mailcfg.js";
import { list as lagerListe } from "./lager.js";

export const LAGER = { ak: "AK", at: "AT", as: "AS" };
export const FIRMA = { at: "AT", as: "AS" };
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const t = (v, n = 200) => String(v ?? "").trim().slice(0, n);
const de = iso => iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "";
const lc = s => String(s || "").toLowerCase().trim();
const zeitOk = s => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s);
const minuten = s => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const stdText = min => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")} Std.`;
const kmText = km => String(km).replace(".", ",");

async function senden(env, bereich, betreff, text, me, anhang) {
  const s = await mailEinstellung(env, bereich);
  if (!s.an) throw fail("Für diesen Bereich ist noch keine Empfänger-Adresse eingetragen (Verwaltung → E-Mail)");
  if (!s.von) throw fail("Kein Absender eingetragen (Verwaltung → E-Mail)");
  try {
    await sendMail(env, s.von, { to: s.an.split(/[;,]\s*/), cc: [...s.cc.split(/[;,]\s*/), me.mail || ""].filter(Boolean), subject: betreff, text, replyTo: s.antwort, anhaenge: [anhang] });
  } catch (e) {
    if (e.status === 403 || /access|denied|authoriz/i.test(e.message)) e.message = `Mail konnte nicht gesendet werden – die App darf (noch) nicht aus „${s.von}“ senden`;
    else if (e.status === 404) e.message = `Absender-Postfach „${s.von}“ nicht gefunden`;
    throw e;
  }
  return s.an;
}

// Daten für den Reiter
export async function daten(env, me) {
  const out = { lager: LAGER, firmen: FIRMA, artikel: { at: [], as: [] }, ak: { kats: [], arts: [] } };
  for (const r of await all(env, "SELECT id, lager, nr, bez, einh FROM asat_artikel ORDER BY bez COLLATE NOCASE"))
    if (out.artikel[r.lager]) out.artikel[r.lager].push({ id: r.id, nr: r.nr, bez: r.bez, einh: r.einh });
  try {
    const l = await lagerListe(env, me);
    out.ak = { kats: l.kats.map(k => ({ id: k.id, name: k.name, sym: k.sym })), arts: l.arts.map(a => ({ nr: a.nr, kat: a.kat, bez: a.bez, gr: a.gr, einh: a.einh, ve: a.ve })) };
  } catch (e) { out.akFehler = "Lagerliste AK nicht geladen: " + e.message; }
  out.personen = (await users(env)).map(u => u.name).sort((a, b) => a.localeCompare(b, "de"));
  const buero = darf(me, "hinweise");
  const rows = buero ? await all(env, "SELECT * FROM asat_vorgaenge ORDER BY id DESC LIMIT 30")
    : await all(env, "SELECT * FROM asat_vorgaenge WHERE wer = ? COLLATE NOCASE ORDER BY id DESC LIMIT 15", me.name);
  out.verlauf = rows.map(r => ({ id: r.id, am: r.am, art: r.art, ziel: r.ziel, wer: r.wer, person: r.person, baustelle: r.baustelle, kurz: r.kurz, an: r.an }));
  out.baustellen = [...new Set((await all(env, "SELECT baustelle FROM asat_vorgaenge WHERE baustelle <> '' ORDER BY id DESC LIMIT 200")).map(r => r.baustelle))].slice(0, 40);
  out.darfArtikelLoeschen = darf(me, "hinweise") || darf(me, "lager_bestellen");
  return out;
}

async function merken(env, v) {
  await run(env, "INSERT INTO asat_vorgaenge (am, art, ziel, wer, person, baustelle, kurz, inhalt, an) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    jetzt(), v.art, v.ziel, v.wer, v.person || "", v.baustelle || "", t(v.kurz, 300), JSON.stringify(v.inhalt), v.an || "");
}

// b: { lager: ak|at|as, positionen: [{ nr?, bez, menge, einh? }], baustelle?, ansprechpartner?, notiz?, pdf?, pdfName? }
export async function entnahme(env, me, b) {
  const lager = lc(b.lager); if (!LAGER[lager]) throw fail("Bitte das Lager wählen (AK, AT oder AS)");
  const pos = (Array.isArray(b.positionen) ? b.positionen : []).slice(0, 150)
    .map(p => ({ nr: t(p.nr, 40), bez: t(p.bez, 200), menge: t(p.menge, 20), einh: t(p.einh, 20) })).filter(p => p.bez);
  if (!pos.length) throw fail("Der Warenkorb ist leer");
  const ohne = pos.find(p => !p.menge); if (ohne) throw fail(`Bitte eine Menge eintragen bei „${ohne.bez}“`);
  const baustelle = t(b.baustelle, 120), notiz = t(b.notiz, 1000), ansprech = t(b.ansprechpartner, 80), L = LAGER[lager];
  const anhang = pdfAnhang(b.pdf, b.pdfName);
  const zeilen = pos.map(p => `${p.menge} ${p.einh || "x"}  ${p.nr ? p.nr + "  " : ""}${p.bez}`);
  const text = `Lagerentnahme bei ${L} – Verrechnung intern\n\nEntnommen von: ${me.name}\nDatum: ${de(heute())}\n` +
    (ansprech ? `Ansprechpartner (erhalten von): ${ansprech}\n` : "") + (baustelle ? `Baustelle / Kommission: ${baustelle}\n` : "") + `\nArtikel:\n${zeilen.join("\n")}\n` + (notiz ? `\nBemerkung:\n${notiz}\n` : "") +
    (anhang ? `\nDie Entnahme hängt als PDF an (${anhang.name}).\n` : "") + `\nGesendet aus der Airtec KApp.`;
  const an = await senden(env, "entnahme_" + lager, `Lagerentnahme ${L}${baustelle ? " – " + baustelle : ""} – ${me.name}`, text, me, anhang);
  // AT/AS: neue Artikel für die nächste Entnahme merken
  if (lager !== "ak") for (const p of pos)
    await run(env, "INSERT OR IGNORE INTO asat_artikel (lager, nr, bez, einh, von, am) VALUES (?, ?, ?, ?, ?, ?)", lager, p.nr, p.bez, p.einh, me.name, jetzt());
  await merken(env, { art: "entnahme", ziel: lager, wer: me.name, person: ansprech, baustelle, an, inhalt: { pos, notiz, ansprechpartner: ansprech },
    kurz: `${pos.length} Artikel: ` + pos.slice(0, 3).map(p => p.bez).join(", ") + (pos.length > 3 ? " …" : "") });
  return { gesendet: true, an, ...(await daten(env, me)) };
}

// b: { firma: at|as, datum, person, baustelle, ansprechpartner?, zeilen: [{ taetigkeit, von, bis }], km, notiz, pdf?, pdfName? }
export async function dienste(env, me, b) {
  const firma = lc(b.firma); if (!FIRMA[firma]) throw fail("Bitte die Firma wählen (AT oder AS)");
  const datum = /^\d{4}-\d{2}-\d{2}$/.test(b.datum || "") ? b.datum : heute();
  const person = t(b.person, 80) || me.name, baustelle = t(b.baustelle, 120), notiz = t(b.notiz, 1000), ansprech = t(b.ansprechpartner, 80);
  const anhang = pdfAnhang(b.pdf, b.pdfName);
  if (!baustelle) throw fail("Bitte die Baustelle eintragen");
  const zeilen = (Array.isArray(b.zeilen) ? b.zeilen : []).slice(0, 30)
    .map(z => ({ taetigkeit: t(z.taetigkeit, 300), von: t(z.von, 5), bis: t(z.bis, 5) })).filter(z => z.taetigkeit || z.von || z.bis);
  if (!zeilen.length) throw fail("Bitte mindestens eine Tätigkeit eintragen");
  let summe = 0;
  for (const z of zeilen) {
    if (!z.taetigkeit) throw fail("Bitte bei jeder Zeile die Tätigkeit eintragen");
    if (!zeitOk(z.von) || !zeitOk(z.bis)) throw fail(`Bitte Uhrzeiten „von“ und „bis“ eintragen bei „${z.taetigkeit}“`);
    let d = minuten(z.bis) - minuten(z.von); if (d <= 0) d += 24 * 60;   // über Mitternacht
    z.min = d; summe += d;
  }
  const km = Math.max(0, Math.round((+String(b.km || "0").replace(",", ".") || 0) * 10) / 10);
  const F = FIRMA[firma];
  const text = `Interne Dienste für ${F} – Verrechnung intern\n\nDatum: ${de(datum)}\nAusgeführt von: ${person}\n` + (ansprech ? `Ansprechpartner: ${ansprech}\n` : "") + `Baustelle: ${baustelle}\n\nTätigkeiten:\n` +
    zeilen.map(z => `${z.von}–${z.bis} Uhr (${stdText(z.min)})  ${z.taetigkeit}`).join("\n") +
    `\n\nArbeitszeit gesamt: ${stdText(summe)}\nKilometer: ${kmText(km)} km\n` + (notiz ? `\nBemerkung:\n${notiz}\n` : "") +
    (anhang ? `\nDer Stundenzettel hängt als PDF an (${anhang.name}).\n` : "") + `\nEingetragen von ${me.name} in der Airtec KApp.`;
  const an = await senden(env, "dienste_" + firma, `Interne Dienste ${F} – ${baustelle} – ${person} – ${de(datum)}`, text, me, anhang);
  await merken(env, { art: "dienste", ziel: firma, wer: me.name, person, baustelle, an, inhalt: { datum, zeilen, km, notiz, ansprechpartner: ansprech },
    kurz: `${de(datum)} · ${stdText(summe)} · ${kmText(km)} km` });
  return { gesendet: true, an, ...(await daten(env, me)) };
}

// angelegten AT/AS-Artikel entfernen (Büro)
export async function artikelLoeschen(env, me, b) {
  if (!darf(me, "hinweise") && !darf(me, "lager_bestellen")) throw fail("Artikel entfernen kann nur das Büro", 403);
  await run(env, "DELETE FROM asat_artikel WHERE id = ?", +b.id);
  return daten(env, me);
}
