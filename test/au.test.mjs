// Test: Reiter „AU“ – Krankschreibung melden (Mail ans Büro), Sichtbarkeit, eAU abgerufen, löschen, Arbeitstage
// Aufruf:  node test/au.test.mjs
import assert from "node:assert/strict";
import { fakeD1 } from "./d1-fake.mjs";
import { run, all, heute } from "../lib/db.js";
import { resetUsers } from "../lib/auth.js";
import { speichern, mailEinstellung } from "../lib/mailcfg.js";
import { daten, melden, abgerufen, uebertragen, loeschen, arbeitstage, feiertag } from "../lib/au.js";

const env = { DB: fakeD1(), CLIENT_ID: "c", CLIENT_SECRET: "s", TENANT_ID: "t" };
const mails = [];
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.includes("login.microsoftonline")) return { ok: true, status: 200, json: async () => ({ access_token: "a", expires_in: 3600 }) };
  if (url.includes("sendMail")) { mails.push({ von: decodeURIComponent(url.split("/users/")[1].split("/")[0]), ...JSON.parse(opt.body).message }); return { ok: true, status: 202, json: async () => ({}), text: async () => "" }; }
  return { ok: false, status: 404, json: async () => ({}), text: async () => "nicht da" };
};
const rejects = (p, rx) => assert.rejects(p, e => rx.test(e.message), "erwartet: " + rx);
const addDays = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Feiertage / Arbeitstage
assert.ok(feiertag("2026-12-25") && feiertag("2026-04-03") && feiertag("2026-06-04"), "Weihnachten, Karfreitag, Fronleichnam 2026");
assert.ok(!feiertag("2026-12-07"));
assert.deepEqual(arbeitstage("2026-12-23", "2026-12-29"), ["2026-12-23", "2026-12-24", "2026-12-28", "2026-12-29"], "Wochenende und Feiertage raus");

await run(env, "INSERT INTO mitarbeiter (name, mail, rechte) VALUES ('Nick Pauls', 'nick@example.org', 'wochenplan,au')");
await run(env, "INSERT INTO mitarbeiter (name, mail, rechte) VALUES ('Christina Schatz', 'christina@example.org', 'hinweise,au,au_buero')");
resetUsers();
const nick = { name: "Nick Pauls", rechte: ["wochenplan", "au"] }, chr = { name: "Christina Schatz", rechte: ["hinweise", "au", "au_buero"] };

// Empfänger: ohne Einstellung Frau Schatz
assert.equal((await mailEinstellung(env, "au")).an, "christina@example.org");
await speichern(env, "au", { von: "noreply@airtec.de", an: "personal@airtec.de", cc: "", antwort: "" });

const h = heute(), bis = addDays(h, 4);
await rejects(melden(env, nick, { von: h, bis: "", art: "erst" }), /krank von/);
await rejects(melden(env, nick, { von: h, bis: addDays(h, -1), art: "erst" }), /vor/);
await rejects(melden(env, nick, { von: h, bis }), /Erst- oder Folge/);
let r = await melden(env, nick, { von: h, bis, art: "erst", bemerkung: "Dr. Müller", person: "Christina Schatz" });
assert.equal(r.gesendet, true); assert.equal(mails.length, 1);
const m = mails[0];
assert.equal(m.von, "noreply@airtec.de");
assert.deepEqual(m.toRecipients.map(x => x.emailAddress.address), ["personal@airtec.de"]);
assert.match(m.subject, /^AU Nick Pauls – .* \(Erstbescheinigung\)$/, "Monteur kann nur für sich selbst melden");
assert.ok(m.body.content.includes("Arbeitsunfähig von: ") && m.body.content.includes("Dr. Müller") && m.body.content.includes("bitte bei der Krankenkasse abrufen"));
assert.equal(r.buero, false); assert.equal(r.meldungen.length, 1); assert.equal(r.personen, undefined, "Monteur sieht keine Namensliste");

// Büro meldet für jemand anderen (Folgebescheinigung)
await melden(env, chr, { person: "Nick Pauls", von: addDays(bis, 1), bis: addDays(bis, 8), art: "folge" });
assert.match(mails[1].subject, /Folgebescheinigung/); assert.ok(mails[1].body.content.includes("Eingetragen von Christina Schatz"));
await melden(env, chr, { von: h, bis: h, art: "erst" });

// Sichtbarkeit: Monteur nur eigene, Büro alle
assert.equal((await daten(env, nick)).meldungen.length, 2);
assert.equal((await daten(env, { name: "Elvin", rechte: ["au"] })).meldungen.length, 0);
let d = await daten(env, chr);
assert.equal(d.buero, true); assert.equal(d.meldungen.length, 3); assert.ok(d.personen.includes("Nick Pauls"));
assert.equal((await daten(env, nick)).letzteBis, addDays(bis, 8), "für den Vorschlag „Folgebescheinigung“");

// Büro-Aktionen nur mit au_buero
const id = d.meldungen.find(x => x.person === "Nick Pauls" && x.art === "erst").id;
await rejects(abgerufen(env, nick, { id }), /Büro/);
await rejects(uebertragen(env, nick, { id }), /Büro/);
await rejects(loeschen(env, nick, { id }), /Büro/);
d = await abgerufen(env, chr, { id });
assert.equal(d.meldungen.find(x => x.id === id).abgerufen_von, "Christina Schatz");
d = await abgerufen(env, chr, { id, ja: false });
assert.equal(d.meldungen.find(x => x.id === id).abgerufen, "");
d = await loeschen(env, chr, { id });
assert.equal(d.meldungen.length, 2);
assert.equal((await all(env, "SELECT * FROM au_meldungen")).length, 2);
console.log("AU – Krankschreibung melden: alle Prüfungen bestanden.");
