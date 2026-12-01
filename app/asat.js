/* Airtec App – Reiter „AS/AT“ (Verrechnung intern). Daten: /api/asat (lib/asat.js)
   • Lagerentnahme bei AK / AT / AS: Artikel suchen (AK: Lagerliste, AT/AS: dort angelegte Artikel) oder neu eintragen,
     Warenkorb füllen → Mail (Adressen: Verwaltung → E-Mail). Warenkorb bleibt auf dem Handy, bis er gesendet ist.
   • Interne Dienste: Stundenzettel für AT oder AS – Tätigkeiten mit von/bis, Kilometer, Person, Baustelle → Mail. */
(function () {
  const AT = window.AT, ls = AT.ls, esc = AT.esc, say = AT.say;
  const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
  const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const dd = iso => iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}${iso.length > 10 ? " " + iso.slice(11, 16) : ""}` : "";
  const NAMEN = { ak: "AK", at: "AT", as: "AS" };

  const root = document.createElement("main");
  root.id = "asView"; root.dataset.mod = "asat"; root.className = "hide";
  const vor = document.getElementById("bsView") || document.getElementById("laView");
  vor.parentNode.insertBefore(root, vor);
  const css = document.createElement("style");
  css.textContent = `#asView .asmode{margin-bottom:12px} #asView .asmode button{font-weight:600}
    #asView .aslager{display:flex;gap:8px;margin:0 0 12px} #asView .aslager button{flex:1;border:1.5px solid var(--line);background:#fff;border-radius:12px;padding:12px 6px;font:inherit;font-size:15px;font-weight:700;color:var(--ink)}
    #asView .aslager button.on{background:var(--blue);border-color:var(--blue);color:#fff} #asView .aslager small{display:block;font-weight:400;font-size:12px;opacity:.8}
    #asView .astreffer{max-height:330px;overflow:auto;margin-top:8px}
    #asView .asart{display:flex;gap:8px;align-items:center;padding:9px 0;border-top:1px solid var(--line)} #asView .asart .t{flex:1;min-width:0;font-size:14px}
    #asView .asart small{display:block;color:var(--mut);font-size:12px} #asView .asart button{flex:0 0 auto;border:0;background:#e3effc;color:var(--blue);border-radius:9px;padding:8px 12px;font:inherit;font-weight:700}
    #asView .asart button.drin{background:#e5f4ea;color:#2f7d43} #asView .asart .weg{background:none;color:var(--bad);padding:8px 4px;font-weight:400}
    #asView .askorb .asart input{width:74px;flex:0 0 auto;padding:7px 8px;text-align:center} #asView .askorb .asart .einh{width:58px;flex:0 0 auto;font-size:13px;color:var(--mut)}
    #asView .asneu{display:grid;grid-template-columns:2fr 1fr 1fr;gap:6px;margin-top:6px}
    #asView .aszeile{display:grid;grid-template-columns:1fr 1fr 30px;gap:6px;align-items:center;margin-bottom:10px;padding-bottom:8px;border-bottom:1px dashed var(--line)} #asView .aszeile [data-f=taetigkeit]{grid-column:1/-1}
    #asView .aszeile input{padding:9px 8px} #asView .aszeile button{border:0;background:none;color:var(--bad);font-size:18px}
    #asView .assum{font-weight:700;margin:6px 0 0} #asView .asverl .asart{display:block} #asView h2 small{font-weight:400;color:var(--mut);font-size:13px}
    #asView .kb{background:var(--blue);color:#fff;border-radius:10px;padding:0 7px;font-size:13px;margin-left:4px}`;
  document.head.appendChild(css);

  let data = ls.get("as_cache"), modus = ls.get("as_modus") || "entnahme", lager = ls.get("as_lager") || "ak", q = "", laden = false, busy = false;
  const korbKey = () => "as_korb_" + lager;
  let korb = {};   // je Lager: [{ nr, bez, einh, menge }]
  const korbLaden = () => { korb[lager] = ls.get(korbKey()) || []; };
  const korbSpeichern = () => ls.set(korbKey(), korb[lager]);
  let dienst = ls.get("as_dienst") || null;
  const neuerDienst = () => ({ firma: "at", datum: heute(), person: (AT.user && AT.user.name) || "", baustelle: "", ansprechpartner: "", zeilen: [{ taetigkeit: "", von: "", bis: "" }], km: "", notiz: "" });

  async function load() {
    if (laden || !navigator.onLine || !AT.user) return; laden = true;
    try { data = await AT.api("asat"); ls.set("as_cache", data); } catch (e) { if (!data) say(e.message); }
    laden = false; if (!root.classList.contains("hide") && !tippt()) paint();
  }
  const tippt = () => { const a = document.activeElement; return !!(a && root.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)); };

  function artikelListe() {
    if (!data) return [];
    if (lager === "ak") return (data.ak.arts || []).map(a => ({ nr: a.nr, bez: a.bez + (a.gr ? " – " + a.gr : ""), einh: a.einh, info: [a.nr, a.ve ? "VE " + a.ve : ""].filter(Boolean).join(" · ") }));
    return (data.artikel[lager] || []).map(a => ({ id: a.id, nr: a.nr, bez: a.bez, einh: a.einh, info: a.nr || "" }));
  }

  function paintEntnahme() {
    korbLaden();
    const K = korb[lager], drin = new Set(K.map(p => norm(p.bez)));
    const alle = artikelListe(), w = norm(q).split(/\s+/).filter(Boolean);
    const treffer = w.length ? alle.filter(a => w.every(x => norm(a.bez + " " + a.nr).includes(x))).slice(0, 60) : (lager === "ak" ? [] : alle.slice(0, 60));
    const neuHinweis = lager === "ak" ? "Nicht in der Liste? Hier frei eintragen:" : "Neuer Artikel (wird für das nächste Mal gemerkt):";
    return `<div class="aslager">${Object.entries(NAMEN).map(([k, l]) => `<button data-lager="${k}" class="${k === lager ? "on" : ""}">${l}<small>Lager ${l}${(ls.get("as_korb_" + k) || []).length ? ` · ${(ls.get("as_korb_" + k) || []).length} im Korb` : ""}</small></button>`).join("")}</div>
      <section class="card"><h2>Lagerentnahme bei ${NAMEN[lager]} <small>– Verrechnung intern</small></h2>
        ${lager === "ak" && data && data.akFehler ? `<div class="warn">${esc(data.akFehler)}</div>` : ""}
        <input type="search" id="asQ" placeholder="${lager === "ak" ? "Lagerliste AK durchsuchen …" : "Artikel suchen …"}" value="${esc(q)}" autocomplete="off">
        <div class="astreffer">${treffer.map(a => `<div class="asart"><span class="t">${esc(a.bez)}${a.info ? `<small>${esc(a.info)}</small>` : ""}</span>
          ${lager !== "ak" && data.darfArtikelLoeschen && a.id ? `<button class="weg" data-artweg="${a.id}" title="Artikel aus der Liste entfernen">✕</button>` : ""}
          <button data-rein="${esc(a.nr)}" data-bez="${esc(a.bez)}" data-einh="${esc(a.einh || "")}" class="${drin.has(norm(a.bez)) ? "drin" : ""}">${drin.has(norm(a.bez)) ? "✓ drin" : "+ Korb"}</button></div>`).join("")}
          ${w.length && !treffer.length ? `<div class="hint">Nichts gefunden.</div>` : ""}
          ${!w.length && lager === "ak" ? `<div class="hint">Suchbegriff eingeben, z. B. „Kupferrohr 12“.</div>` : ""}
          ${!w.length && lager !== "ak" && !alle.length ? `<div class="hint">Für ${NAMEN[lager]} sind noch keine Artikel angelegt – einfach unten eintragen.</div>` : ""}</div>
        <label>${neuHinweis}</label>
        <div class="asneu"><input id="asNeuBez" placeholder="Bezeichnung"><input id="asNeuMenge" placeholder="Menge" inputmode="decimal"><input id="asNeuEinh" placeholder="Einheit" list="asEinh"></div>
        <datalist id="asEinh"><option>Stk</option><option>m</option><option>kg</option><option>l</option><option>Pck</option><option>Rolle</option><option>Karton</option></datalist>
        <button class="add" id="asNeuAdd">+ In den Warenkorb</button></section>
      <section class="card askorb"><h2>🛒 Warenkorb ${K.length ? `<span class="kb">${K.length}</span>` : ""}</h2>
        ${K.length ? K.map((p, i) => `<div class="asart"><span class="t">${esc(p.bez)}${p.nr ? `<small>${esc(p.nr)}</small>` : ""}</span>
          <input data-menge="${i}" value="${esc(p.menge)}" placeholder="Menge" inputmode="decimal"><span class="einh">${esc(p.einh || "")}</span>
          <button class="weg" data-raus="${i}" aria-label="entfernen">✕</button></div>`).join("") : `<div class="hint" style="margin-top:0">Noch leer – oben Artikel mit „+ Korb“ hinzufügen.</div>`}
        ${K.length ? `<label>Ansprechpartner <small>(wer hat die Ware bekommen?)</small></label><input id="asAp" list="asApL" value="${esc(ls.get("as_ap_" + lager) || "")}" placeholder="Name">
          <datalist id="asApL">${((data && data.personen) || []).map(n => `<option>${esc(n)}</option>`).join("")}</datalist>
          <label>Baustelle / Kommission</label><input id="asBst" list="asBstL" value="${esc(ls.get("as_bst_" + lager) || "")}" placeholder="optional">
          <datalist id="asBstL">${((data && data.baustellen) || []).map(b => `<option>${esc(b)}</option>`).join("")}</datalist>
          <label>Bemerkung</label><textarea id="asNotiz" rows="2" placeholder="optional">${esc(ls.get("as_notiz_" + lager) || "")}</textarea>
          <button class="bigbtn primary" id="asSend" style="margin-top:12px">📧 Entnahme an ${NAMEN[lager]} senden</button>
          <button class="add" id="asLeeren">Warenkorb leeren</button>` : ""}</section>`;
  }

  function paintDienste() {
    const D = dienst || (dienst = neuerDienst());
    let summe = 0;
    for (const z of D.zeilen) { const m = /^(\d{1,2}):(\d{2})$/, a = String(z.von).match(m), b = String(z.bis).match(m);
      if (a && b) { let d = (+b[1] * 60 + +b[2]) - (+a[1] * 60 + +a[2]); if (d <= 0) d += 1440; summe += d; } }
    return `<section class="card"><h2>🛠️ Interne Dienste <small>– wie ein Stundenzettel</small></h2>
      <label>Für Firma</label><select id="dFirma"><option value="at" ${D.firma === "at" ? "selected" : ""}>AT</option><option value="as" ${D.firma === "as" ? "selected" : ""}>AS</option></select>
      <div class="row"><div><label>Datum</label><input type="date" id="dDatum" value="${esc(D.datum)}"></div>
        <div><label>Ausgeführt von</label><select id="dPerson">${[...new Set([D.person, ...((data && data.personen) || [])].filter(Boolean))].map(n => `<option ${n === D.person ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div></div>
      <label>Ansprechpartner <small>(vor Ort / Auftraggeber)</small></label><input id="dAp" value="${esc(D.ansprechpartner || "")}" placeholder="Name">
      <label>Baustelle</label><input id="dBst" list="dBstL" value="${esc(D.baustelle)}" placeholder="Bauvorhaben / Ort">
      <datalist id="dBstL">${((data && data.baustellen) || []).map(b => `<option>${esc(b)}</option>`).join("")}</datalist>
      <label>Tätigkeiten</label>
      ${D.zeilen.map((z, i) => `<div class="aszeile"><input data-z="${i}" data-f="taetigkeit" value="${esc(z.taetigkeit)}" placeholder="Tätigkeit">
        <input type="time" data-z="${i}" data-f="von" value="${esc(z.von)}" aria-label="von"><input type="time" data-z="${i}" data-f="bis" value="${esc(z.bis)}" aria-label="bis">
        ${D.zeilen.length > 1 ? `<button data-zweg="${i}" aria-label="Zeile entfernen">✕</button>` : "<span></span>"}</div>`).join("")}
      <button class="add" id="dZeile" style="margin-top:2px">+ weitere Tätigkeit</button>
      <div class="assum">Arbeitszeit: ${Math.floor(summe / 60)}:${String(summe % 60).padStart(2, "0")} Std.</div>
      <label>Gefahrene Kilometer</label><input id="dKm" inputmode="decimal" value="${esc(D.km)}" placeholder="z. B. 42">
      <label>Bemerkung</label><textarea id="dNotiz" rows="2" placeholder="optional">${esc(D.notiz)}</textarea>
      <button class="bigbtn primary" id="dSend" style="margin-top:12px">📧 An ${D.firma === "as" ? "AS" : "AT"} senden</button>
      <button class="add" id="dNeu">Formular leeren</button></section>`;
  }

  function paintVerlauf() {
    const V = (data && data.verlauf) || [];
    if (!V.length) return "";
    return `<section class="card asverl"><h2>Zuletzt gesendet</h2>${V.map(v => `<div class="asart"><span class="t"><b>${v.art === "entnahme" ? "📦 Entnahme " + (NAMEN[v.ziel] || v.ziel) : "🛠️ Dienste " + (NAMEN[v.ziel] || v.ziel)}</b>${v.baustelle ? " · " + esc(v.baustelle) : ""}
      <small>${esc(dd(v.am))} · ${esc(v.wer)}${v.person && v.person !== v.wer ? " für " + esc(v.person) : ""} · ${esc(v.kurz)}</small></span></div>`).join("")}</section>`;
  }

  function paint() {
    if (!AT.user) { root.innerHTML = ""; return; }
    root.innerHTML = `<div class="seg asmode"><button data-modus="entnahme" class="${modus === "entnahme" ? "on" : ""}">📦 Lagerentnahme</button><button data-modus="dienste" class="${modus === "dienste" ? "on" : ""}">🛠️ Interne Dienste</button></div>
      ${!data ? `<section class="card">Lade …</section>` : modus === "entnahme" ? paintEntnahme() : paintDienste()}${paintVerlauf()}`;
    bind();
  }

  /* ---------- PDF (Vorlage: app/pdfvorlage.js) ---------- */
  const deDatum = iso => iso ? iso.split("-").reverse().join(".") : "";
  function pdfEntnahme(b) {
    const L = NAMEN[b.lager];
    return AT.pdfVorlage({
      titel: `Lagerentnahme bei ${L} – Verrechnung intern`, zeile: `Lagerentnahme ${L}${b.baustelle ? "  ·  " + b.baustelle : ""}  ·  ${deDatum(heute())}`,
      kopf: [["Lager", L], ["Datum", deDatum(heute())], ["Entnommen von", AT.user.name], ["Ansprechpartner", b.ansprechpartner], ["Baustelle / Kommission", b.baustelle]],
      tabellen: [{ titel: "Artikel", head: ["Pos.", "Art.-Nr.", "Artikel", "Menge", "Einheit"],
        body: b.positionen.map((p, i) => [String(i + 1), p.nr || "", p.bez, { content: p.menge, styles: { halign: "right", fontStyle: "bold" } }, p.einh || ""]),
        spalten: { 0: { cellWidth: 11, halign: "center" }, 1: { cellWidth: 24 }, 3: { cellWidth: 18 }, 4: { cellWidth: 18 } } }],
      bemerkung: b.notiz, datei: ["Lagerentnahme", L, b.baustelle],
    });
  }
  const dauer = z => { const m = /^(\d{1,2}):(\d{2})$/, a = String(z.von).match(m), b = String(z.bis).match(m); if (!a || !b) return 0;
    let d = (+b[1] * 60 + +b[2]) - (+a[1] * 60 + +a[2]); if (d <= 0) d += 1440; return d; };
  const hm = min => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
  function pdfDienste(D) {
    const F = D.firma === "as" ? "AS" : "AT", Z = D.zeilen.filter(z => z.taetigkeit || z.von || z.bis), sum = Z.reduce((s, z) => s + dauer(z), 0);
    return AT.pdfVorlage({
      titel: `Interne Dienste für ${F} – Verrechnung intern`, zeile: `Interne Dienste ${F}  ·  ${D.baustelle}  ·  ${deDatum(D.datum)}`,
      kopf: [["Firma", F], ["Datum", deDatum(D.datum)], ["Ausgeführt von", D.person], ["Ansprechpartner", D.ansprechpartner], ["Baustelle", D.baustelle],
        ["Gefahrene Kilometer", D.km ? String(D.km).replace(".", ",") + " km" : "–"]],
      tabellen: [{ titel: "Tätigkeiten", head: ["Pos.", "Tätigkeit", "von", "bis", "Std."],
        body: Z.map((z, i) => [String(i + 1), z.taetigkeit, z.von, z.bis, { content: hm(dauer(z)), styles: { halign: "right" } }]),
        fuss: [{ content: "Arbeitszeit gesamt", colSpan: 4 }, { content: hm(sum), styles: { halign: "right" } }],
        spalten: { 0: { cellWidth: 11, halign: "center" }, 2: { cellWidth: 17 }, 3: { cellWidth: 17 }, 4: { cellWidth: 17 } } }],
      bemerkung: D.notiz, datei: ["Interne_Dienste", F, D.baustelle, D.person],
    });
  }

  async function senden(btn, body, danach) {
    if (busy) return; busy = true; btn.disabled = true; const txt = btn.textContent; btn.textContent = "Wird gesendet …";
    try { data = await AT.api("asat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); ls.set("as_cache", data);
      danach(); say(`Gesendet an ${data.an} ✓`); paint(); window.scrollTo(0, 0); }
    catch (e) { say(e.message); btn.disabled = false; btn.textContent = txt; }
    busy = false;
  }

  function bind() {
    const $ = s => root.querySelector(s);
    root.querySelectorAll("[data-modus]").forEach(b => b.onclick = () => { modus = b.dataset.modus; ls.set("as_modus", modus); paint(); });
    if (modus === "entnahme" && data) {
      root.querySelectorAll("[data-lager]").forEach(b => b.onclick = () => { lager = b.dataset.lager; ls.set("as_lager", lager); q = ""; paint(); });
      const qi = $("#asQ"); qi.oninput = () => { q = qi.value; const pos = qi.selectionStart; paint(); const n = $("#asQ"); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} };
      const K = korb[lager];
      const rein = p => { const i = K.findIndex(x => norm(x.bez) === norm(p.bez)); if (i < 0) K.push({ nr: p.nr || "", bez: p.bez, einh: p.einh || "", menge: p.menge || "" }); korbSpeichern(); };
      root.querySelectorAll("[data-rein]").forEach(b => b.onclick = () => { if (b.classList.contains("drin")) return; rein({ nr: b.dataset.rein, bez: b.dataset.bez, einh: b.dataset.einh }); paint();
        const m = root.querySelector(`[data-menge="${K.length - 1}"]`); if (m) m.focus(); });
      $("#asNeuAdd").onclick = () => { const bez = $("#asNeuBez").value.trim(); if (!bez) { $("#asNeuBez").focus(); return; }
        rein({ bez, menge: $("#asNeuMenge").value.trim(), einh: $("#asNeuEinh").value.trim() }); paint(); };
      root.querySelectorAll("[data-menge]").forEach(i => i.oninput = () => { K[+i.dataset.menge].menge = i.value.trim(); korbSpeichern(); });
      root.querySelectorAll("[data-raus]").forEach(b => b.onclick = () => { K.splice(+b.dataset.raus, 1); korbSpeichern(); paint(); });
      root.querySelectorAll("[data-artweg]").forEach(b => b.onclick = async () => {
        if (!b.classList.contains("sure")) { b.classList.add("sure"); b.textContent = "entfernen?"; return; }
        try { data = await AT.api("asat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aktion: "artikel_loeschen", id: +b.dataset.artweg }) }); paint(); } catch (e) { say(e.message); } });
      const bst = $("#asBst"); if (bst) bst.oninput = () => ls.set("as_bst_" + lager, bst.value);
      const ap = $("#asAp"); if (ap) ap.oninput = () => ls.set("as_ap_" + lager, ap.value);
      const no = $("#asNotiz"); if (no) no.oninput = () => ls.set("as_notiz_" + lager, no.value);
      const le = $("#asLeeren"); if (le) le.onclick = () => { if (!le.classList.contains("sure")) { le.classList.add("sure"); le.textContent = "Wirklich leeren?"; return; } korb[lager] = []; korbSpeichern(); paint(); };
      const se = $("#asSend"); if (se) se.onclick = () => {
        const ohne = K.findIndex(p => !String(p.menge).trim()); if (ohne >= 0) { say("Bitte bei jedem Artikel die Menge eintragen"); root.querySelector(`[data-menge="${ohne}"]`).focus(); return; }
        const body = { aktion: "entnahme", lager, positionen: K, baustelle: $("#asBst").value.trim(), ansprechpartner: $("#asAp").value.trim(), notiz: $("#asNotiz").value.trim() };
        let p; try { p = pdfEntnahme(body); } catch (e) { say("PDF konnte nicht erstellt werden: " + e.message); return; }
        senden(se, { ...body, pdf: p.base64, pdfName: p.name }, () => { korb[lager] = []; korbSpeichern(); ls.del("as_notiz_" + lager); ls.del("as_ap_" + lager); });
      };
    }
    if (modus === "dienste" && data) {
      const D = dienst, merk = () => ls.set("as_dienst", D);
      const feld = (id, k, neu) => { const e = $(id); e.oninput = e.onchange = () => { D[k] = e.value; merk(); if (neu) paint(); }; };
      feld("#dFirma", "firma", true); feld("#dDatum", "datum"); feld("#dPerson", "person"); feld("#dBst", "baustelle"); feld("#dAp", "ansprechpartner"); feld("#dKm", "km"); feld("#dNotiz", "notiz");
      root.querySelectorAll("[data-z]").forEach(e => { e.oninput = () => { D.zeilen[+e.dataset.z][e.dataset.f] = e.value; merk(); };
        if (e.type === "time") e.onchange = () => { D.zeilen[+e.dataset.z][e.dataset.f] = e.value; merk(); paint(); }; });
      root.querySelectorAll("[data-zweg]").forEach(b => b.onclick = () => { D.zeilen.splice(+b.dataset.zweg, 1); merk(); paint(); });
      $("#dZeile").onclick = () => { const l = D.zeilen[D.zeilen.length - 1]; D.zeilen.push({ taetigkeit: "", von: l && l.bis || "", bis: "" }); merk(); paint();
        const n = root.querySelector(`[data-z="${D.zeilen.length - 1}"][data-f="taetigkeit"]`); if (n) n.focus(); };
      const dn = $("#dNeu"); dn.onclick = () => { if (!dn.classList.contains("sure")) { dn.classList.add("sure"); dn.textContent = "Wirklich leeren?"; return; } dienst = neuerDienst(); ls.del("as_dienst"); paint(); };
      $("#dSend").onclick = e => {
        let p; try { p = pdfDienste(D); } catch (x) { say("PDF konnte nicht erstellt werden: " + x.message); return; }
        senden(e.target, { aktion: "dienste", ...D, pdf: p.base64, pdfName: p.name }, () => { dienst = neuerDienst(); ls.del("as_dienst"); });
      };
    }
  }

  AT.modules.asat = { show() { paint(); load(); } };
  // ungespeicherte Eingaben bleiben ohnehin auf dem Handy – beim Abmelden alles dieser Person entfernen
  document.addEventListener("at:tab", e => { if (e.detail && e.detail.nach === null) { data = null; dienst = null; korb = {};
    ["as_cache", "as_dienst", "as_korb_ak", "as_korb_at", "as_korb_as", "as_notiz_ak", "as_notiz_at", "as_notiz_as"].forEach(k => ls.del(k)); } });
})();
