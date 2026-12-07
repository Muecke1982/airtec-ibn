/* Airtec App – Reiter „AU“: Krankschreibung (eAU) melden. Daten: /api/au (lib/au.js)
   • Mitarbeiter: von wann bis wann krankgeschrieben, Erst- oder Folgebescheinigung → Mail ans Büro. Sieht nur die eigenen Meldungen.
   • Büro (Recht „au_buero“): alle Meldungen, für andere eintragen, „eAU abgerufen“ abhaken,
     Tage als „Krank“ in den Wochenplan übertragen, falsche Meldung löschen. */
(function () {
  const AT = window.AT, esc = AT.esc, say = AT.say;
  const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const addDays = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const de = iso => iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "";
  const kurz = iso => iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.` : "";
  const wt = iso => ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][new Date(iso + "T12:00:00Z").getUTCDay()];
  const ART = { erst: "Erstbescheinigung", folge: "Folgebescheinigung" };
  const frage = (t, h, ok) => typeof ask === "function" ? ask(t, h, ok) : Promise.resolve(confirm(t));

  const root = document.createElement("main");
  root.id = "aeView"; root.dataset.mod = "au"; root.className = "hide";
  const vor = document.getElementById("bsView") || document.getElementById("laView");
  vor.parentNode.insertBefore(root, vor);
  const css = document.createElement("style");
  css.textContent = `#aeView .aurow{display:flex;gap:8px} #aeView .aurow>div{flex:1;min-width:0}
    #aeView .auart{margin:4px 0 4px} #aeView .aumel{border-top:1px solid var(--line);padding:10px 0}
    #aeView .aumel:first-of-type{border-top:0} #aeView .aumel b{font-size:15px} #aeView .aumel small{display:block;color:var(--mut);font-size:12.5px;margin-top:2px}
    #aeView .aubad{display:inline-block;border-radius:6px;padding:0 6px;font-size:12px;font-weight:700;margin-left:6px;vertical-align:1px}
    #aeView .aubad.f{background:#eef6ff;color:var(--blue)} #aeView .aubad.e{background:#fdecea;color:#b3261e} #aeView .aubad.ok{background:#e5f4ea;color:#2f7d43}
    #aeView .auakt{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:6px} #aeView .auakt button{border:0;background:none;color:var(--blue);font:inherit;font-size:14px;padding:4px 0;text-decoration:underline}
    #aeView .auakt button.weg{color:var(--bad)} #aeView .aufilt{margin:0 0 8px} #aeView .aufilt button{font-size:14px;padding:8px 4px}
    #aeView .aunote{font-size:13px;color:var(--mut);margin-top:6px}`;
  document.head.appendChild(css);

  let data = null, busy = false, filter = "offen";
  let F = null;   // Formular: { person, von, bis, art, bemerkung }
  const neu = () => ({ person: (AT.user && AT.user.name) || "", von: heute(), bis: "", art: "", bemerkung: "" });
  const post = body => AT.api("au", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function load() {
    if (!AT.user) return;
    try { data = await AT.api("au"); } catch (e) { if (!data) { root.innerHTML = `<section class="card"><div class="lerr">${esc(e.message)}</div></section>`; return; } }
    // Folgebescheinigung vorschlagen, wenn die letzte Meldung bis gestern oder länger ging
    if (F && !F.art && data.letzteBis && data.letzteBis >= addDays(heute(), -3) && F.person === AT.user.name) F.art = "folge";
    if (!root.classList.contains("hide") && !tippt()) paint();
  }
  const tippt = () => { const a = document.activeElement; return !!(a && root.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)); };

  function formular() {
    const tage = F.von && F.bis && F.bis >= F.von ? Math.round((new Date(F.bis) - new Date(F.von)) / 864e5) + 1 : 0;
    return `<section class="card"><h2>🤒 ${data && data.buero ? "Krankschreibung eintragen" : "Krankschreibung melden"}</h2>
      <div class="hint" style="margin-top:0">Die AU geht vom Arzt direkt an die Krankenkasse. Damit das Büro sie abrufen kann, hier eintragen, <b>von wann bis wann</b> der Arzt krankgeschrieben hat. Keine Diagnose angeben.</div>
      ${data && data.buero ? `<label>Für</label><select id="auP">${[...new Set([F.person, ...(data.personen || [])])].map(n => `<option ${n === F.person ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>` : ""}
      <div class="aurow"><div><label>Krank von</label><input type="date" id="auVon" value="${esc(F.von)}"></div>
        <div><label>Krank bis</label><input type="date" id="auBis" value="${esc(F.bis)}" min="${esc(F.von)}"></div></div>
      ${tage ? `<div class="aunote">${wt(F.von)} ${kurz(F.von)} – ${wt(F.bis)} ${de(F.bis)} · ${tage} Kalendertag${tage === 1 ? "" : "e"}</div>` : ""}
      <label>Art der Bescheinigung</label>
      <div class="seg auart"><button type="button" data-art="erst" class="${F.art === "erst" ? "on" : ""}">Erstbescheinigung</button><button type="button" data-art="folge" class="${F.art === "folge" ? "on" : ""}">Folgebescheinigung</button></div>
      <div class="aunote">Folgebescheinigung = Verlängerung einer bestehenden Krankschreibung.</div>
      <label>Bemerkung <small>(optional, z. B. Arzt, Rückfragen)</small></label><textarea id="auBem" rows="2">${esc(F.bemerkung)}</textarea>
      <button class="bigbtn primary" id="auSend" style="margin-top:12px">📧 An das Büro senden</button></section>`;
  }

  function meldungen() {
    const B = data && data.buero, L = (data && data.meldungen) || [];
    const sicht = B && filter === "offen" ? L.filter(m => !m.abgerufen || !m.uebertragen) : L;
    if (!L.length) return B ? `<section class="card"><h2>Letzte Bescheinigungen</h2><div class="hint" style="margin:0">Noch keine Meldungen.</div></section>` : "";
    return `<section class="card"><h2>${B ? "Letzte Bescheinigungen" : "Meine letzten Meldungen"}</h2>
      ${B ? `<div class="seg aufilt"><button data-f="offen" class="${filter === "offen" ? "on" : ""}">Noch zu erledigen (${L.filter(m => !m.abgerufen || !m.uebertragen).length})</button><button data-f="alle" class="${filter === "alle" ? "on" : ""}">Alle (${L.length})</button></div>` : ""}
      ${sicht.map(m => `<div class="aumel"><b>${B ? esc(m.person) + " · " : ""}${wt(m.von)} ${kurz(m.von)} – ${wt(m.bis)} ${de(m.bis)}</b><span class="aubad ${m.art === "folge" ? "f" : "e"}">${m.art === "folge" ? "Folge" : "Erst"}</span>
        <small>gemeldet ${esc(de(m.am.slice(0, 10)))} ${esc(m.am.slice(11, 16))}${m.wer !== m.person ? " von " + esc(m.wer) : ""}${m.bemerkung ? " · " + esc(m.bemerkung) : ""}</small>
        ${B ? `<small>${m.abgerufen ? `<span class="aubad ok" style="margin:0">✓ eAU abgerufen</span> ${esc(m.abgerufen_von)}, ${esc(de(m.abgerufen.slice(0, 10)))}` : "eAU noch nicht abgerufen"}
          · ${m.uebertragen ? `<span class="aubad ok" style="margin:0">✓ im Wochenplan</span> ${esc(de(m.uebertragen.slice(0, 10)))}` : "noch nicht im Wochenplan"}</small>
          <div class="auakt"><button data-abg="${m.id}" data-ja="${m.abgerufen ? 0 : 1}">${m.abgerufen ? "Abgerufen zurücknehmen" : "✓ eAU abgerufen"}</button>
            <button data-wp="${m.id}">📅 ${m.uebertragen ? "Nochmal in" : "In"} Wochenplan übertragen</button>
            <button class="weg" data-del="${m.id}">löschen</button></div>` : ""}</div>`).join("") || `<div class="hint" style="margin:0">Alles erledigt ✓</div>`}</section>`;
  }

  function paint() {
    if (!AT.user) { root.innerHTML = ""; return; }
    if (!F) F = neu();
    const liste = data ? meldungen() : `<section class="card">Lade …</section>`;
    // Büro: zuerst die letzten Bescheinigungen, darunter „für jemanden eintragen“
    root.innerHTML = data && data.buero ? liste + formular() : formular() + liste;
    bind();
  }

  function bind() {
    const $ = s => root.querySelector(s);
    const feld = (id, k, neuMalen) => { const e = $(id); if (e) e.oninput = e.onchange = () => { F[k] = e.value; if (neuMalen) paint(); }; };
    feld("#auP", "person"); feld("#auBem", "bemerkung");
    $("#auVon").onchange = e => { F.von = e.target.value; if (F.bis && F.bis < F.von) F.bis = ""; paint(); };
    $("#auBis").onchange = e => { F.bis = e.target.value; paint(); };
    root.querySelectorAll("[data-art]").forEach(b => b.onclick = () => { F.art = b.dataset.art; paint(); });
    root.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { filter = b.dataset.f; paint(); });
    $("#auSend").onclick = async () => {
      if (busy) return;
      if (!F.von || !F.bis) return say("Bitte „Krank von“ und „Krank bis“ eintragen");
      if (F.bis < F.von) return say("„bis“ liegt vor „von“");
      if (!F.art) return say("Bitte Erst- oder Folgebescheinigung wählen");
      const btn = $("#auSend"); busy = true; btn.disabled = true; btn.textContent = "Wird gesendet …";
      try {
        data = await post({ aktion: "melden", ...F });
        say("✓ Krankmeldung ans Büro gesendet – gute Besserung!");
        F = neu();
      } catch (e) { say(e.message); }
      busy = false; paint();
    };
    root.querySelectorAll("[data-abg]").forEach(b => b.onclick = async () => {
      try { data = await post({ aktion: "abgerufen", id: +b.dataset.abg, ja: b.dataset.ja === "1" }); paint(); } catch (e) { say(e.message); }
    });
    root.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
      if (!b.classList.contains("sure")) { b.classList.add("sure"); b.textContent = "Wirklich löschen?"; return; }
      try { data = await post({ aktion: "loeschen", id: +b.dataset.del }); paint(); } catch (e) { say(e.message); }
    });
    root.querySelectorAll("[data-wp]").forEach(b => b.onclick = async () => {
      const m = data.meldungen.find(x => x.id === +b.dataset.wp); if (!m) return;
      if (!(await frage("In den Wochenplan übertragen?", `<p style="font-size:15px"><b>${esc(m.person)}</b> wird von <b>${de(m.von)}</b> bis <b>${de(m.bis)}</b> an allen Arbeitstagen auf „Krank“ gesetzt.</p>
        <p style="font-size:14px">Wochenenden und Feiertage bleiben frei. Was vorher eingetragen war, bleibt als Notiz an der Zelle in der Tabelle.</p>`, "Übertragen"))) return;
      b.disabled = true; b.textContent = "Wird übertragen …";
      try {
        const r = await post({ aktion: "uebertragen", id: m.id });
        data = r;
        if (AT.wp) for (let d = m.von; d <= addDays(m.bis, 6); d = addDays(d, 7)) AT.wp.forget(d);
        const n = r.geschrieben;
        if (r.fehler && r.fehler.length) await frage("Teilweise übertragen", `<p style="font-size:15px">${n} Tag${n === 1 ? "" : "e"} eingetragen${r.uebersprungen ? `, ${r.uebersprungen} standen schon auf Krank/Feiertag` : ""}.</p>
          <p style="font-size:14px">Nicht möglich:</p><ul style="font-size:14px;padding-left:18px">${r.fehler.map(f => `<li>${esc(f)}</li>`).join("")}</ul>`, "OK");
        else say(`📅 ${n} Tag${n === 1 ? "" : "e"} als „Krank“ im Wochenplan${r.uebersprungen ? ` (${r.uebersprungen} standen schon drin)` : ""}`);
      } catch (e) { say(e.message); }
      paint();
    });
  }

  AT.modules.au = { show() { paint(); load(); } };
  document.addEventListener("at:tab", e => { if (e.detail && e.detail.nach === null) { data = null; F = null; } });
})();
