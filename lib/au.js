// Reiter „AU“ – Arbeitsunfähigkeit melden. Die AU kommt vom Arzt nur noch elektronisch (eAU) zur Krankenkasse,
// das Büro muss sie dort abrufen und braucht dafür: wer, von wann bis wann, Erst- oder Folgebescheinigung.
//  • Mitarbeiter (Recht „au“): trägt die eigene Krankschreibung ein → Mail ans Büro (Verwaltung → E-Mail, Bereich „au“).
//    Sieht nur die eigenen Meldungen.
//  • Büro (Recht „au_buero“): sieht alle Meldungen, kann für andere eintragen, „eAU abgerufen“ abhaken,
//    die Tage als „Krank“ in den Wochenplan übertragen und falsche Meldungen löschen.
// Gesundheitsdaten: Meldungen werden nach 400 Tagen gelöscht.
import { all, one, run, jetzt, heute } from "./db.js";
import { darf } from "./rechte.js";
import { users } from "./auth.js";
import { sendMail } from "./graph.js";
import { mailEinstellung } from "./mailcfg.js";
import { writePlan } from "./planwrite.js";

const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const t = (v, n = 200) => String(v ?? "").trim().slice(0, n);
const de = iso => iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "";
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const wd = s => (new Date(s + "T12:00:00Z").getUTCDay() + 6) % 7;
export const ART = { erst: "Erstbescheinigung", folge: "Folgebescheinigung" };
export const buero = me => darf(me, "au_buero");

// gesetzliche Feiertage NRW (wie app/krank.js)
function ostern(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mon = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
export function feiertag(iso) {
  const md = iso.slice(5), E = ostern(+iso.slice(0, 4));
  if (["01-01", "05-01", "10-03", "11-01", "12-25", "12-26"].includes(md)) return true;
  return [-2, 1, 39, 50, 60].some(k => addDays(E, k) === iso);
}
// Arbeitstage (Mo–Fr ohne Feiertage) von–bis
export function arbeitstage(von, bis) {
  const out = [];
  for (let d = von; d <= bis && out.length < 200; d = addDays(d, 1)) if (wd(d) < 5 && !feiertag(d)) out.push(d);
  return out;
}

const zeile = r => ({ id: r.id, am: r.am, wer: r.wer, person: r.person, von: r.von, bis: r.bis, art: r.art, bemerkung: r.bemerkung,
  abgerufen: r.abgerufen, abgerufen_von: r.abgerufen_von, uebertragen: r.uebertragen, uebertragen_von: r.uebertragen_von });

// Daten für den Reiter
export async function daten(env, me) {
  await run(env, "DELETE FROM au_meldungen WHERE am < ?", addDays(heute(), -400));
  const b = buero(me);
  const rows = b ? await all(env, "SELECT * FROM au_meldungen ORDER BY von DESC, id DESC LIMIT 60")
    : await all(env, "SELECT * FROM au_meldungen WHERE person = ? COLLATE NOCASE ORDER BY von DESC, id DESC LIMIT 10", me.name);
  const out = { buero: b, meldungen: rows.map(zeile) };
  if (b) out.personen = (await users(env)).map(u => u.name).sort((x, y) => x.localeCompare(y, "de"));
  // Folgebescheinigung vorschlagen, wenn die letzte eigene Meldung bis gestern/heute ging
  const letzte = await one(env, "SELECT bis FROM au_meldungen WHERE person = ? COLLATE NOCASE ORDER BY bis DESC LIMIT 1", me.name);
  out.letzteBis = letzte ? letzte.bis : "";
  return out;
}

// b: { person?, von, bis, art: erst|folge, bemerkung? }
export async function melden(env, me, b) {
  const person = buero(me) && t(b.person, 80) ? t(b.person, 80) : me.name;
  const von = String(b.von || ""), bis = String(b.bis || "");
  if (!ISO.test(von) || !ISO.test(bis)) throw fail("Bitte „krank von“ und „krank bis“ eintragen");
  if (bis < von) throw fail("„bis“ liegt vor „von“");
  if (bis > addDays(von, 120)) throw fail("Der Zeitraum ist länger als 120 Tage – bitte prüfen");
  if (von < addDays(heute(), -60)) throw fail("„von“ liegt mehr als 60 Tage zurück – bitte prüfen");
  const art = ART[b.art] ? b.art : "";
  if (!art) throw fail("Bitte ankreuzen: Erst- oder Folgebescheinigung");
  const bemerkung = t(b.bemerkung, 500);
  const s = await mailEinstellung(env, "au");
  if (!s.an) throw fail("Für AU-Meldungen ist noch keine Empfänger-Adresse eingetragen (Verwaltung → E-Mail)");
  if (!s.von) throw fail("Kein Absender eingetragen (Verwaltung → E-Mail)");
  const tage = arbeitstage(von, bis).length;
  const text = `Neue Krankmeldung (eAU) – bitte bei der Krankenkasse abrufen.\n\nMitarbeiter: ${person}\nArbeitsunfähig von: ${de(von)}\nArbeitsunfähig bis: ${de(bis)}\n` +
    `(${tage} Arbeitstag${tage === 1 ? "" : "e"})\nArt: ${ART[art]}\n` + (bemerkung ? `\nBemerkung:\n${bemerkung}\n` : "") +
    (person !== me.name ? `\nEingetragen von ${me.name}.\n` : "") + `\nIn der Airtec KApp unter „AU“ können die Tage in den Wochenplan übertragen werden.\nGesendet aus der Airtec KApp.`;
  try {
    await sendMail(env, s.von, { to: s.an.split(/[;,]\s*/), cc: s.cc ? s.cc.split(/[;,]\s*/) : [], replyTo: s.antwort,
      subject: `AU ${person} – ${de(von)} bis ${de(bis)} (${ART[art]})`, text });
  } catch (e) {
    if (e.status === 403 || /access|denied|authoriz/i.test(e.message)) e.message = `Mail konnte nicht gesendet werden – die App darf (noch) nicht aus „${s.von}“ senden`;
    else if (e.status === 404) e.message = `Absender-Postfach „${s.von}“ nicht gefunden`;
    throw e;
  }
  await run(env, "INSERT INTO au_meldungen (am, wer, person, von, bis, art, bemerkung, an) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    jetzt(), me.name, person, von, bis, art, bemerkung, s.an);
  return { gesendet: true, an: s.an, ...(await daten(env, me)) };
}

async function meldung(env, me, id) {
  if (!buero(me)) throw fail("Das kann nur das Büro", 403);
  const r = await one(env, "SELECT * FROM au_meldungen WHERE id = ?", +id);
  if (!r) throw fail("Meldung nicht gefunden", 404);
  return r;
}

// eAU bei der Krankenkasse abgerufen (abhaken / zurücknehmen)
export async function abgerufen(env, me, b) {
  const r = await meldung(env, me, b.id);
  const ja = b.ja !== false;
  await run(env, "UPDATE au_meldungen SET abgerufen = ?, abgerufen_von = ? WHERE id = ?", ja ? jetzt() : "", ja ? me.name : "", r.id);
  return daten(env, me);
}

// Tage als „Krank“ in den Wochenplan (Google-Tabelle). Feiertage und schon „Krank“ eingetragene Tage bleiben, was vorher
// drinstand, kommt als Notiz an die Zelle. Wochen ohne Blatt werden übersprungen und gemeldet.
export async function uebertragen(env, me, b) {
  const r = await meldung(env, me, b.id);
  const tage = arbeitstage(r.von, r.bis);
  if (!tage.length) throw fail("Im Zeitraum liegt kein Arbeitstag");
  const u = (await users(env)).find(x => x.name.toLowerCase() === r.person.toLowerCase());
  const name = (u && (u.plan || u.name)) || r.person;
  const stamp = de(heute()).slice(0, 6);
  const kurz = s => String(s || "").toLowerCase().trim();
  const list = tage.map(datum => ({ datum, name, wert: "Krank",
    skip: prev => /^(krank|feiertag)\b/.test(kurz(prev)),
    notiz: prev => (prev ? `vorher: ${prev} – ` : "") + `Krank laut AU (${ART[r.art]}) – eingetragen von ${me.name} am ${stamp}` }));
  const w = await writePlan(env, list, true);
  // Spaltenname weicht ab (z. B. nur Vorname im Plan)? → Fehler „Zelle nicht gefunden“ mit Hinweis
  const fehler = w.fehler.map(f => /Zelle nicht gefunden/.test(f) ? f + ` – Name „${name}“ steht so nicht im Wochenplan` : f);
  if (w.cells.length || w.uebersprungen) await run(env, "UPDATE au_meldungen SET uebertragen = ?, uebertragen_von = ? WHERE id = ?", jetzt(), me.name, r.id);
  return { geschrieben: w.cells.length, uebersprungen: w.uebersprungen || 0, fehler, ...(await daten(env, me)) };
}

export async function loeschen(env, me, b) {
  const r = await meldung(env, me, b.id);
  await run(env, "DELETE FROM au_meldungen WHERE id = ?", r.id);
  return daten(env, me);
}

