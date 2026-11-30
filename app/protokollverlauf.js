/* Protokoll-Verlauf (Reiter „Protokolle“, unter der Dokumentauswahl):
   Wer hat wann welches Protokoll in SharePoint abgelegt – nur mit Recht „protokoll_verlauf“ (Verwaltung → Mitarbeiter). */
(function () {
  const AT = window.AT, esc = AT.esc;
  const ARTEN = [["", "Alle"], ["ibn", "IBN"], ["abnahme", "Abnahme"], ["aufmass", "Aufmaß"], ["mappe", "Mappe"]];
  const ICON = { ibn: "🧊", abnahme: "✍️", aufmass: "📏", mappe: "📁", "": "📄" };
  const css = document.createElement("style");
  css.textContent = `#pvCard .pvart{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 0 8px} #pvCard .pvart::-webkit-scrollbar{display:none}
    #pvCard .pvart button{flex:0 0 auto;border:1.5px solid var(--line);background:#fff;border-radius:18px;padding:6px 12px;font:inherit;font-size:14px;font-weight:600;color:var(--ink)}
    #pvCard .pvart button.on{background:var(--blue);border-color:var(--blue);color:#fff}
    #pvCard .pvrow{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--line);text-decoration:none;color:inherit}
    #pvCard .pvrow .i{font-size:20px;line-height:1.2} #pvCard .pvrow .t{flex:1;min-width:0}
    #pvCard .pvrow b{display:block;font-size:14px;word-break:break-word} #pvCard .pvrow small{color:var(--mut);font-size:12.5px}
    #pvCard .pvneu{background:#e3effc;color:var(--blue);border-radius:6px;padding:1px 6px;font-size:11px;font-weight:700;margin-left:4px}
    #pvCard .pvmehr{width:100%;margin-top:8px}`;
  document.head.appendChild(css);
  const card = document.createElement("section");
  card.className = "card hide"; card.id = "pvCard";
  const doc = document.getElementById("docCard");
  doc.after(card);
  let art = "", anzahl = 30, daten = null, laden = false, fehler = "";
  const KEY = "pv_gesehen";
  const gesehen = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  const merk = v => { try { localStorage.setItem(KEY, v); } catch (e) {} };
  const wann = s => { const [d, t] = String(s).split(" "); const [y, m, tg] = d.split("-"); return `${tg}.${m}.${y.slice(2)}${t ? " " + t.slice(0, 5) : ""}`; };

  function paint() {
    const alt = gesehen();
    const list = (daten && daten.eintraege) || [];
    card.innerHTML = `<h2>📋 Zuletzt abgelegte Protokolle</h2>
      <div class="pvart">${ARTEN.map(([k, l]) => `<button data-pv="${k}" class="${k === art ? "on" : ""}">${l}</button>`).join("")}</div>
      ${fehler ? `<div class="warn">${esc(fehler)}</div>` : ""}
      ${!daten && !fehler ? `<div class="hint">Lade …</div>` : ""}
      ${daten && !list.length ? `<div class="hint">Noch nichts abgelegt${art ? " in dieser Art" : ""}. Erfasst wird ab jetzt jedes Protokoll, das über die App in SharePoint landet.</div>` : ""}
      ${list.map(e => { const tag = e.url ? "a" : "div";
        return `<${tag} class="pvrow" ${e.url ? `href="${esc(e.url)}" target="_blank" rel="noopener"` : ""}><span class="i">${ICON[e.art] || "📄"}</span>
          <span class="t"><b>${esc(e.name)}${alt && e.am > alt ? `<span class="pvneu">neu</span>` : ""}</b>
          <small>${esc(wann(e.am))} · ${esc(e.wer || "?")}${e.bv ? " · " + esc(e.bv) : ""}${e.projekt ? " · Proj. " + esc(e.projekt) : ""}</small></span></${tag}>`; }).join("")}
      ${daten && daten.mehr ? `<button class="add pvmehr" id="pvMehr">Weitere anzeigen</button>` : ""}`;
    card.querySelectorAll("[data-pv]").forEach(b => b.onclick = () => { art = b.dataset.pv; anzahl = 30; daten = null; paint(); load(); });
    const mehr = card.querySelector("#pvMehr"); if (mehr) mehr.onclick = () => { anzahl += 50; load(); };
  }
  async function load() {
    if (laden || !navigator.onLine) return; laden = true;
    try { daten = await AT.api(`upload?art=${encodeURIComponent(art)}&anzahl=${anzahl}`); fehler = ""; }
    catch (e) { fehler = "Verlauf nicht geladen: " + e.message; }
    laden = false; paint();
    // „neu“ = seit dem letzten Ansehen; beim nächsten Öffnen gilt das Neueste als gesehen
    const neuestes = daten && daten.eintraege && daten.eintraege[0];
    if (neuestes && !art) setTimeout(() => merk(neuestes.am), 3000);
  }
  function zeigen() {
    const ok = !!(AT.user && AT.darf("protokoll_verlauf")) && !doc.classList.contains("hide");
    const war = !card.classList.contains("hide");
    card.classList.toggle("hide", !ok);
    if (ok && !war) { paint(); load(); }
  }
  new MutationObserver(zeigen).observe(doc, { attributes: true, attributeFilter: ["class"] });
  const app = document.getElementById("app");
  if (app) new MutationObserver(() => { if (!app.classList.contains("hide")) { card.classList.add("hide"); zeigen(); } }).observe(app, { attributes: true, attributeFilter: ["class"] });
  // beim Öffnen des Reiters neu laden (z. B. nach dem Anmelden oder wenn inzwischen etwas hochgeladen wurde)
  document.addEventListener("at:tab", e => { if (e.detail && e.detail.nach === "protokolle") { card.classList.add("hide"); setTimeout(zeigen, 50); } });
  setTimeout(zeigen, 500);
})();
