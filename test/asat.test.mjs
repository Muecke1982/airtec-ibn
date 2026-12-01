// Test: Reiter „AS/AT“ – Lagerentnahme bei AK/AT/AS und interne Dienste (Mail, Verlauf, angelegte Artikel)
// Aufruf:  node test/asat.test.mjs
import assert from "node:assert/strict";
import { fakeD1 } from "./d1-fake.mjs";
import { run, all } from "../lib/db.js";
import { resetUsers } from "../lib/auth.js";
import { speichern } from "../lib/mailcfg.js";
import { daten, entnahme, dienste, artikelLoeschen } from "../lib/asat.js";

const env = { DB: fakeD1(), CLIENT_ID: "c", CLIENT_SECRET: "s", TENANT_ID: "t" };   // ohne SharePoint: Lagerliste AK fehlt
const mails = [];
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.includes("login.microsoftonline")) return { ok: true, status: 200, json: async () => ({ access_token: "a", expires_in: 3600 }) };
  if (url.includes("sendMail")) { mails.push({ von: decodeURIComponent(url.split("/users/")[1].split("/")[0]), ...JSON.parse(opt.body).message }); return { ok: true, status: 202, json: async () => ({}), text: async () => "" }; }
  return { ok: false, status: 404, json: async () => ({}), text: async () => "nicht da" };
};
const rejects = (p, rx) => assert.rejects(p, e => rx.test(e.message), "erwartet: " + rx);
await run(env, "INSERT INTO mitarbeiter (name, mail, rechte) VALUES ('Nick Pauls', 'nick@example.org', 'lager,asat')");
await run(env, "INSERT INTO mitarbeiter (name, rechte) VALUES ('Christina Schatz', 'hinweise,asat')");
resetUsers();
const nick = { name: "Nick Pauls", mail: "nick@example.org", rechte: ["lager", "asat"] }, chr = { name: "Christina Schatz", rechte: ["hinweise", "asat"] };

// ohne Empfänger-Adresse: klare Meldung
await rejects(entnahme(env, nick, { lager: "at", positionen: [{ bez: "Kältemittel R32", menge: "2", einh: "kg" }] }), /Empfänger-Adresse/);
await speichern(env, "entnahme_at", { von: "noreply@airtec.de", an: "lager@at.example", cc: "", antwort: "" });
await speichern(env, "dienste_as", { von: "noreply@airtec.de", an: "buero@as.example", cc: "chef@as.example", antwort: "" });

// Lagerentnahme bei AT: Mail von noreply, Kopie an den Absender, neuer Artikel wird gemerkt
await rejects(entnahme(env, nick, { lager: "at", positionen: [] }), /leer/);
await rejects(entnahme(env, nick, { lager: "at", positionen: [{ bez: "Rohr" }] }), /Menge/);
let r = await entnahme(env, nick, { lager: "at", positionen: [{ bez: "Kältemittel R32", menge: "2", einh: "kg" }, { nr: "A-7", bez: "Isolierband", menge: "3", einh: "Rolle" }], baustelle: "Schule Gronau", notiz: "für Montag" });
assert.equal(r.gesendet, true); assert.equal(mails.length, 1);
const m = mails[0];
assert.equal(m.von, "noreply@airtec.de");
assert.deepEqual(m.toRecipients.map(x => x.emailAddress.address), ["lager@at.example"]);
assert.deepEqual(m.ccRecipients.map(x => x.emailAddress.address), ["nick@example.org"]);
assert.match(m.subject, /Lagerentnahme AT – Schule Gronau – Nick Pauls/);
assert.match(m.body.content, /2 kg  Kältemittel R32/); assert.match(m.body.content, /3 Rolle  A-7  Isolierband/); assert.match(m.body.content, /Verrechnung intern/);
assert.deepEqual(r.artikel.at.map(a => a.bez), ["Isolierband", "Kältemittel R32"]);
assert.equal(r.akFehler !== undefined, true, "ohne SharePoint: Hinweis statt Absturz");
// gleicher Artikel nochmal → nicht doppelt
await entnahme(env, nick, { lager: "at", positionen: [{ bez: "kältemittel r32", menge: "1", einh: "kg" }] });
assert.equal((await all(env, "SELECT * FROM asat_artikel WHERE lager = 'at'")).length, 2);

// Interne Dienste für AS
await rejects(dienste(env, nick, { firma: "as", baustelle: "", zeilen: [{ taetigkeit: "x", von: "08:00", bis: "09:00" }] }), /Baustelle/);
await rejects(dienste(env, nick, { firma: "as", baustelle: "Halle 3", zeilen: [{ taetigkeit: "Montage", von: "08:00", bis: "" }] }), /Uhrzeiten/);
r = await dienste(env, nick, { firma: "as", datum: "2026-12-01", person: "Nick Pauls", baustelle: "Halle 3", km: "42,5",
  zeilen: [{ taetigkeit: "Montage Innengeräte", von: "07:30", bis: "12:00" }, { taetigkeit: "Inbetriebnahme", von: "12:30", bis: "15:15" }] });
const d = mails[mails.length - 1];
assert.deepEqual(d.toRecipients.map(x => x.emailAddress.address), ["buero@as.example"]);
assert.deepEqual(d.ccRecipients.map(x => x.emailAddress.address), ["chef@as.example", "nick@example.org"]);
assert.match(d.subject, /Interne Dienste AS – Halle 3 – Nick Pauls – 01.12.2026/);
assert.match(d.body.content, /07:30–12:00 Uhr \(4:30 Std\.\)  Montage Innengeräte/);
assert.match(d.body.content, /Arbeitszeit gesamt: 7:15 Std\./); assert.match(d.body.content, /Kilometer: 42,5 km/);

// Verlauf: Monteur sieht eigene, Büro alle; Baustellen-Vorschläge
let v = await daten(env, nick);
assert.equal(v.verlauf.length, 3); assert.equal(v.verlauf[0].art, "dienste"); assert.deepEqual(v.baustellen, ["Halle 3", "Schule Gronau"]);
assert.equal((await daten(env, chr)).verlauf.length, 3);
assert.equal((await daten(env, { name: "Elvin", rechte: ["asat"] })).verlauf.length, 0);
// Artikel entfernen nur Büro
await rejects(artikelLoeschen(env, nick, { id: v.artikel.at[0].id }), /Büro/);
assert.equal((await artikelLoeschen(env, chr, { id: v.artikel.at[0].id })).artikel.at.length, 1);
// PDF-Anhang und Ansprechpartner
const PDF = Buffer.from("%PDF-1.4 test").toString("base64");
await rejects(entnahme(env, nick, { lager: "at", positionen: [{ bez: "Rohr", menge: "1" }], pdf: "kaputt" }), /beschädigt/);
await entnahme(env, nick, { lager: "at", positionen: [{ bez: "Rohr", menge: "1", einh: "m" }], ansprechpartner: "Herr Meier", pdf: PDF, pdfName: "Lagerentnahme_AT.pdf" });
const mp = mails[mails.length - 1];
assert.equal(mp.attachments.length, 1); assert.equal(mp.attachments[0].name, "Lagerentnahme_AT.pdf"); assert.equal(mp.attachments[0].contentBytes, PDF);
assert.equal(mp.attachments[0]["@odata.type"], "#microsoft.graph.fileAttachment");
assert.ok(mp.body.content.includes("Ansprechpartner (erhalten von): Herr Meier"));
await dienste(env, nick, { firma: "as", baustelle: "Halle 3", ansprechpartner: "Frau Kurz", zeilen: [{ taetigkeit: "Wartung", von: "08:00", bis: "09:00" }], pdf: PDF });
assert.match(mails[mails.length - 1].body.content, /Ansprechpartner: Frau Kurz/); assert.equal(mails[mails.length - 1].attachments[0].name, "Dokument.pdf");
assert.equal(mails[0].attachments, undefined, "ohne PDF kein Anhang");
console.log("AS/AT – Lagerentnahme und interne Dienste: alle Prüfungen bestanden.");
