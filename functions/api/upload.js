import { darf } from "../../lib/rechte.js";
import { auth } from "../../lib/auth.js";
import { cfg, upload, cleanName, json } from "../../lib/graph.js";
import { hasDb } from "../../lib/db.js";
import { dokumentMerken } from "../../lib/baustellen.js";
import { merken, verlauf } from "../../lib/protokolle.js";
const MAX = 60 * 1024 * 1024;

// GET ?art=&anzahl= → Protokoll-Verlauf (wer hat wann was abgelegt) – nur mit Recht „protokoll_verlauf“
export async function onRequestGet({ request, env }) {
  try {
    const me = await auth(env, request);
    if (!me) return json(401, { error: "Nicht angemeldet" });
    if (!darf(me, "protokoll_verlauf")) return json(403, { error: "Kein Zugriff auf den Protokoll-Verlauf" });
    const q = new URL(request.url).searchParams;
    return json(200, await verlauf(env, { art: q.get("art") || "", anzahl: q.get("anzahl") }));
  } catch (e) {
    console.error(e);
    return json(e.status && e.status < 500 ? e.status : 500, { error: e.message });
  }
}

// PDF-Protokoll in SharePoint ablegen
export async function onRequestPost({ request, env }) {
  try {
    const me = await auth(env, request);
    if (!me) return json(401, { error: "Nicht angemeldet" });
    if (!darf(me, "protokolle")) return json(403, { error: "Kein Zugriff auf Protokolle" });
    const q = new URL(request.url).searchParams;
    let filename = cleanName(q.get("name"));
    if (!filename.toLowerCase().endsWith(".pdf")) filename += ".pdf";
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length < 100 || String.fromCharCode(...bytes.slice(0, 4)) !== "%PDF") return json(400, { error: "Keine gültige PDF-Datei" });
    if (bytes.length > MAX) return json(413, { error: "Datei zu groß" });
    let folder = cfg(env, "SP_FOLDER").replace(/^\/+|\/+$/g, "");
    const proj = cleanName(q.get("projekt"));
    if (cfg(env, "SP_PROJECT_SUBFOLDER", false).toLowerCase() === "ja" && proj) folder += "/" + proj;
    // Unterordner je Dokumentart (ältere, noch wartende Uploads ohne Angabe landen wie bisher direkt im Ordner)
    const UNTER = { ibn: "Inbetriebnahmeprotokolle", aufmass: "Aufmaß", mappe: "Baustellenmappe" };
    if (UNTER[q.get("art")]) folder += "/" + UNTER[q.get("art")];
    const item = await upload(env, folder, filename, bytes);
    console.log(`Protokoll gespeichert: ${folder}/${item.name} (${q.get("monteur") || "?"})`);
    // Protokoll-Verlauf fürs Büro (Fehler dabei dürfen den Upload nicht stören)
    if (hasDb(env)) {
      try { await merken(env, { wer: me.name || q.get("monteur") || "", art: q.get("art"), name: item.name, ordner: folder, url: item.webUrl || "", projekt: proj, bv: q.get("bv") }); }
      catch (e) { console.error("Protokoll-Verlauf:", e.message); }
    }
    // in die Baustellen-Mappe aufnehmen (Fehler dabei dürfen den Upload nicht stören)
    const ART = { ibn: "IBN-Protokoll", aufmass: "Aufmaß", abnahme: "Abnahmeprotokoll" };
    if (q.get("bv") && ART[q.get("art")] && hasDb(env)) {
      try { await dokumentMerken(env, me.name, { baustelle: q.get("bv"), art: ART[q.get("art")], name: item.name, ordner: folder, url: item.webUrl || "", projekt: proj }); }
      catch (e) { console.error("Mappe:", e.message); }
    }
    return json(200, { ok: true, name: item.name, folder, webUrl: item.webUrl });
  } catch (e) {
    console.error(e);
    return json(500, { error: e.message });
  }
}
