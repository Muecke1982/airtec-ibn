// Test: Fuhrpark-Hinweise schlummern lassen / als gelesen melden und Protokoll-Verlauf
// Aufruf:  node test/schlummern-verlauf.test.mjs
import assert from "node:assert/strict";
import { fakeD1 } from "./d1-fake.mjs";
import { run, jetzt } from "../lib/db.js";
import { liste, aktion } from "../lib/austausch.js";
import { resetUsers } from "../lib/auth.js";
import { merken, verlauf } from "../lib/protokolle.js";

const env = { DB: fakeD1(), CLIENT_SECRET: "x" };
await run(env, "INSERT INTO mitarbeiter (name, rechte, schreiben) VALUES ('Christina Schatz', 'hinweise,protokolle', 1)");
resetUsers();
const chr = { name: "Christina Schatz", rechte: ["hinweise", "protokolle"] };

// Fuhrpark-Hinweis ans Büro (wie lib/autos.js)
const jz = jetzt();
const r = await run(env, "INSERT INTO nachrichten (typ, von, text, prio, pin, bis, erinnerung, erstellt, zuletzt) VALUES ('auto', 'Fuhrpark', ?, 'wichtig', 0, '', 0, ?, ?)", "🚗 TÜV fällig: Auto ST-AB 1", jz, jz);
const id = r.meta.last_row_id;
await run(env, "INSERT INTO nachricht_an (nachricht_id, empfaenger) VALUES (?, '*buero')", id);
let l = await liste(env, chr);
let m = l.nachrichten.find(x => x.id === id);
assert.equal(m.brauchtOk, true); assert.equal(l.wichtigOffen, 1); assert.equal(l.ungelesen, 1);

// „Gelesen – erledige ich später“ = bestätigen → Zähler runter, bleibt offen
await aktion(env, chr, { aktion: "bestaetigen", id });
l = await liste(env, chr); m = l.nachrichten.find(x => x.id === id);
assert.equal(l.wichtigOffen, 0); assert.equal(l.ungelesen, 0); assert.equal(m.ordner, "offen");

// schlummern: verschwindet aus Zähler, kommt nach Ablauf als neu + unbestätigt zurück
await aktion(env, chr, { aktion: "schlummern", id, tage: 7 });
l = await liste(env, chr); m = l.nachrichten.find(x => x.id === id);
assert.ok(m.schlummert > jz); assert.equal(m.neu, false); assert.equal(l.offen, 0); assert.equal(l.wichtigOffen, 0);
await run(env, "UPDATE nachricht_status SET schlummer = '2020-01-01 00:00' WHERE nachricht_id = ?", id);   // Woche vorbei
l = await liste(env, chr); m = l.nachrichten.find(x => x.id === id);
assert.equal(m.schlummert, ""); assert.equal(m.neu, true); assert.equal(l.wichtigOffen, 1);
// wecken beendet vorzeitig
await aktion(env, chr, { aktion: "schlummern", id });
await aktion(env, chr, { aktion: "wecken", id });
l = await liste(env, chr); assert.equal(l.nachrichten.find(x => x.id === id).schlummert, "");
// erledigt → Verlauf
await aktion(env, chr, { aktion: "schliessen", id });
assert.equal((await liste(env, chr)).nachrichten.find(x => x.id === id).ordner, "verlauf");

// Protokoll-Verlauf
await merken(env, { wer: "Nick Pauls", art: "ibn", name: "IBN_123.pdf", ordner: "Protokolle/Inbetriebnahmeprotokolle", url: "https://x/1", projekt: "123", bv: "Musterbau" });
await merken(env, { wer: "Elvin Morawez", art: "aufmass", name: "Aufmass_9.pdf", ordner: "Protokolle/Aufmaß" });
await merken(env, { wer: "Elvin Morawez", art: "quatsch", name: "Alt.pdf" });
let v = await verlauf(env);
assert.equal(v.eintraege.length, 3); assert.equal(v.eintraege[0].name, "Alt.pdf"); assert.equal(v.eintraege[0].art, "");
assert.deepEqual((await verlauf(env, { art: "ibn" })).eintraege.map(e => [e.wer, e.bv, e.url]), [["Nick Pauls", "Musterbau", "https://x/1"]]);
assert.equal((await verlauf(env, { art: "sonst" })).eintraege.length, 1);
v = await verlauf(env, { anzahl: 2 }); assert.equal(v.eintraege.length, 2); assert.equal(v.mehr, true);
console.log("Schlummern, gelesen melden und Protokoll-Verlauf: alle Prüfungen bestanden.");
