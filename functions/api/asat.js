import { darf } from "../../lib/rechte.js";
import { auth } from "../../lib/auth.js";
import { json } from "../../lib/graph.js";
import { daten, entnahme, dienste, artikelLoeschen } from "../../lib/asat.js";

// Reiter „AS/AT“ (lib/asat.js) – Recht „asat“
const fehler = e => { console.error(e); return json(e.status && e.status < 500 ? e.status : 500, { error: e.message }); };
async function wer(env, request) {
  const me = await auth(env, request);
  if (!me || !me.name) throw Object.assign(new Error("Nicht angemeldet"), { status: 401 });
  if (!darf(me, "asat")) throw Object.assign(new Error("Kein Zugriff auf AS/AT"), { status: 403 });
  return me;
}

export async function onRequestGet({ request, env }) {
  try { return json(200, await daten(env, await wer(env, request))); } catch (e) { return fehler(e); }
}

// POST { aktion: entnahme | dienste | artikel_loeschen, … }
export async function onRequestPost({ request, env }) {
  try {
    const me = await wer(env, request);
    const b = await request.json().catch(() => ({}));
    const f = { entnahme, dienste, artikel_loeschen: artikelLoeschen }[b.aktion];
    if (!f) return json(400, { error: "Unbekannte Aktion" });
    return json(200, await f(env, me, b));
  } catch (e) { return fehler(e); }
}
