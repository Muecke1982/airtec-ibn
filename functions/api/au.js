import { darf } from "../../lib/rechte.js";
import { auth } from "../../lib/auth.js";
import { json } from "../../lib/graph.js";
import { daten, melden, abgerufen, uebertragen, loeschen } from "../../lib/au.js";

// Reiter „AU“ (lib/au.js) – Recht „au“ (eigene Meldung) bzw. „au_buero“ (alle sehen, übertragen)
const fehler = e => { console.error(e); return json(e.status && e.status < 500 ? e.status : 500, { error: e.message }); };
async function wer(env, request) {
  const me = await auth(env, request);
  if (!me || !me.name) throw Object.assign(new Error("Nicht angemeldet"), { status: 401 });
  if (!darf(me, "au") && !darf(me, "au_buero")) throw Object.assign(new Error("Kein Zugriff auf AU"), { status: 403 });
  return me;
}

export async function onRequestGet({ request, env }) {
  try { return json(200, await daten(env, await wer(env, request))); } catch (e) { return fehler(e); }
}

// POST { aktion: melden | abgerufen | uebertragen | loeschen, … }
export async function onRequestPost({ request, env }) {
  try {
    const me = await wer(env, request);
    const b = await request.json().catch(() => ({}));
    const f = { melden, abgerufen, uebertragen, loeschen }[b.aktion];
    if (!f) return json(400, { error: "Unbekannte Aktion" });
    return json(200, await f(env, me, b));
  } catch (e) { return fehler(e); }
}
