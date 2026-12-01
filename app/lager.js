/* Airtec App – Modul „Lager“.
   Monteure: Hauptkategorien unten (wischen), Unterkategorien oben, Artikel mit „Aktuelle Menge“ (Rest in VE oder Einheit) / „Leer“.
   Häufig gemeldete oben. Oben „📷 QR“: Aufkleber am Artikel scannen (Zuordnung mit Recht „qr“).
   Büro: Bestellliste nach Lieferant – abhaken oder „Bei … bestellen“ mit Mail-Vorschau. Daten: /api/lager (Airtec_Lager.xlsx). */
(function () {
  const AT = window.AT;
  const ls = window.AT.ls;
  const esc = window.AT.esc;
  const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
  const toast2 = window.AT.say;
  const office = () => AT.darf("lager_bestellen");
  const short = s => String(s || "").replace(/^(\d{2}\.\d{2}\.)\d{4}/, "$1");
  const first = n => String(n || "").split(",")[0].trim().split(" ")[0];

  const root = document.getElementById("laView");
  root.innerHTML = `
    <div class="lgtop">
      <button class="lgqr" id="lgQr" title="QR-Code am Artikel scannen">📷 QR</button>
      <input id="lgQ" type="search" placeholder="Suchen …" autocomplete="off">
      <button class="lgorders hide" id="lgOrd">📋 Bestellliste <b id="lgOrdN"></b></button>
    </div>
    <div id="lgScan"></div>
    <div class="lgsubs" id="lgSubs"></div>
    <div id="lgList"><div class="hint">Wird geladen …</div></div>
    <div id="lgOrder" class="hide"></div>
    <nav class="lgkats" id="lgKats"></nav>`;
  const $ = s => root.querySelector(s);
  let data = ls.get("lg_cache"), kat = ls.get("lg_kat") || "fav", sub = "", mode = "list", busy = false, groupBy = "lief";

  async function load(fresh) {
    try {
      const d = await AT.api("lager" + (fresh ? "?t=" + Date.now() : ""));
      data = d; ls.set("lg_cache", d);
    } catch (e) {
      if (!data) { $("#lgList").innerHTML = `<div class="card"><div class="lerr">${esc(e.message)}</div></div>`; return; }
      if (navigator.onLine) toast2(e.message);
    }
    paint();
  }

  const freiList = () => (data && data.frei) || [];
  const openList = () => [...((data && data.arts) || []).filter(a => a.offen), ...freiList()];
  const findArt = nr => (data.arts || []).find(x => x.nr === nr) || freiList().find(x => x.nr === nr);
  const stLabel = (st, rest) => st === "Leer" ? "⛔ leer" : st === "Benötigt" ? "🆕 benötigt" : rest ? "📉 noch " + rest : "⚠ fast leer";
  // „Aktuelle Menge“: Eingabe in VE (vorgegeben) oder – per Antippen – in der Einheit des Artikels
  const isNum = s => /^\d+([.,]\d+)?$/.test(String(s || "").trim());
  function einheiten(a) {
    const e = a.einh || "Stk", out = [];
    if (a.ve) out.push(isNum(a.ve) ? { l: `VE à ${a.ve} ${e}`, txt: n => `${n} VE à ${a.ve} ${e}` } : { l: `VE: ${a.ve}`, txt: n => `${n} × ${a.ve}` });
    out.push({ l: e, txt: n => `${n} ${e}` });
    return out;
  }
  let mo = null;   // offene Mengen-Eingabe { nr, u (Index der Einheit), n }
  const EINH = ["Stk", "m", "Rolle", "Ring", "Karton", "Paket", "Flasche", "Dose", "Kartusche", "Satz", "kg", "l"];
  const post = body => AT.api("lager", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  // Sortierung: häufig gemeldet zuerst, dann „Häufig (x)“, dann Reihenfolge der Excel
  const byUse = (a, b) => (b.n - a.n) || ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || (a.pos - b.pos);

  function paint() {
    if (!data) return;
    $("#lgOrd").classList.toggle("hide", !office());
    const n = openList().length;
    $("#lgOrdN").textContent = n ? n : "";
    $("#lgOrd").classList.toggle("on", mode === "order");
    paintScan();
    if (mode === "order") return paintOrder();
    $("#lgOrder").classList.add("hide"); $("#lgList").classList.remove("hide"); $("#lgSubs").classList.remove("hide"); $("#lgKats").classList.remove("hide");
    // Hauptkategorien unten
    const kats = [{ id: "fav", name: "Häufig", sym: "⭐" }, ...data.kats];
    if (!kats.some(k => k.id === kat)) kat = "fav";
    $("#lgKats").innerHTML = kats.map(k => {
      const open = k.id === "fav" ? 0 : data.arts.filter(a => a.kat === k.id && a.offen).length;
      return `<button data-k="${k.id}" class="${k.id === kat ? "on" : ""}"><span>${esc(k.sym)}</span>${esc(k.name)}${open ? `<i>${open}</i>` : ""}</button>`;
    }).join("");
    // Unterkategorien oben
    const K = data.kats.find(k => k.id === kat);
    const q = norm($("#lgQ").value.trim());
    if (q) $("#lgSubs").innerHTML = `<span class="lgsubinfo">Suche in allen Kategorien</span>`;
    else if (!K) $("#lgSubs").innerHTML = `<span class="lgsubinfo">⭐ Am häufigsten gemeldet</span>`;
    else {
      const used = K.subs.filter(s => data.arts.some(a => a.kat === K.id && a.sub === s));
      if (sub && !used.includes(sub)) sub = "";
      $("#lgSubs").innerHTML = `<button data-s="" class="${sub ? "" : "on"}">Alle</button>` + used.map(s => `<button data-s="${esc(s)}" class="${s === sub ? "on" : ""}">${esc(s)}</button>`).join("");
    }
    // Artikel
    let list;
    if (q) {
      const words = q.split(/\s+/);
      list = data.arts.filter(a => { const t = norm([a.bez, a.gr, a.sub, a.herst, a.best, a.such, a.nr].join(" ")); return words.every(w => t.includes(w)); }).sort(byUse).slice(0, 80);
    } else if (!K) list = data.arts.filter(a => a.n > 0 || a.fav).sort(byUse).slice(0, 40);
    else list = data.arts.filter(a => a.kat === K.id && (!sub || a.sub === sub)).sort(byUse);
    $("#lgList").innerHTML = (list.length ? `<ul class="lglist">${list.map(row).join("")}</ul>`
      : `<div class="card"><div class="hint" style="margin:0">${q ? "Nichts gefunden – fehlt das Material in der Liste? Dann unten eintragen." : !K ? "Noch nichts gemeldet – hier erscheinen später die Artikel, die am häufigsten knapp werden." : "In dieser Kategorie sind noch keine Artikel eingetragen."}</div></div>`) + freiBox(q);
  }

  // Material, das nicht in der Liste steht: schon gemeldete + Formular
  let neuOpen = false;
  function freiBox(q) {
    const me = norm(AT.user && AT.user.name), fr = freiList();
    return `<section class="card lgneu">
      ${fr.length ? `<div class="lgneuh">🆕 Gemeldet, nicht in der Liste</div><ul class="lgneul">${fr.map(f => `<li><div class="lginfo"><b>${esc(f.bez)}</b>${f.gr ? `<small>${esc(f.gr)}</small>` : ""}
        <span class="lgst">${esc(first(f.offen.von))} ${esc(short(f.offen.am).slice(0, 6))}${f.notiz ? " · " + esc(f.notiz) : ""}${norm(f.offen.von).includes(me) ? ` <button class="lgback" data-fz="${esc(f.nr)}">zurücknehmen</button>` : ""}</span></div></li>`).join("")}</ul>` : ""}
      <button class="add" id="lgNeuBtn"${neuOpen ? ' style="display:none"' : ""}>＋ Material, das nicht in der Liste ist</button>
      <div id="lgNeuForm"${neuOpen ? "" : ' class="hide"'}>
        <div class="lgneuh">Material melden, das nicht in der Liste ist</div>
        <label>Was fehlt?</label><input id="lnBez" placeholder="z. B. Kabelkanal" value="${esc(q ? $("#lgQ").value.trim() : "")}">
        <label>Größe / Typ</label><input id="lnGr" placeholder="z. B. 40 × 60 mm, grau">
        <label>Notiz (Menge, Hersteller, Baustelle …)</label><input id="lnNotiz" placeholder="optional">
        <button class="bigbtn primary" id="lnOk">Melden</button><button class="add" id="lnX">Abbrechen</button>
      </div></section>`;
  }

  async function neuMelden() {
    const bez = $("#lnBez").value.trim();
    if (!bez) { $("#lnBez").focus(); toast2("Bitte eintragen, was fehlt"); return; }
    if (busy) return; busy = true; $("#lnOk").disabled = true;
    try {
      data = await post({ aktion: "neu", bez, gr: $("#lnGr").value.trim(), notiz: $("#lnNotiz").value.trim() });
      ls.set("lg_cache", data); neuOpen = false; $("#lgQ").value = ""; toast2(`„${bez}“ ans Büro gemeldet ✓`);
    } catch (e) { toast2(e.message); }
    busy = false; paint();
  }

  function row(a) {
    const o = a.offen, st = o && o.status, rest = o && st !== "Leer" ? o.rest || "" : "";
    const sub = [a.gr, a.ve && "VE " + a.ve, a.ort].filter(Boolean).map(esc).join(" · ");
    return `<li class="${st === "Leer" ? "leer" : st ? "wenig" : ""}" data-nr="${esc(a.nr)}">
      <div class="lginfo"><b>${esc(a.bez)}</b>${sub ? `<small>${sub}</small>` : ""}
        ${o ? `<span class="lgst">${esc(stLabel(st, rest))} · ${esc(first(o.von))} ${esc(short(o.am).slice(0, 6))} <button class="lgback" data-a="zurueck">wieder da</button></span>` : ""}</div>
      <div class="lgbtns"><button class="lgw${st === "Fast leer" || (mo && mo.nr === a.nr) ? " on" : ""}" data-a="menge">Aktuelle<br>Menge</button><button class="lgl${st === "Leer" ? " on" : ""}" data-a="Leer">Leer</button></div>
      ${mo && mo.nr === a.nr ? mengeFeld(a) : ""}</li>`;
  }

  function mengeFeld(a) {
    const U = einheiten(a), u = U[mo.u % U.length];
    return `<div class="lgmenge"><div class="lgmrow">
        <input class="lgmn" type="number" min="0" step="any" inputmode="decimal" placeholder="0" value="${esc(mo.n)}" aria-label="Anzahl">
        <button class="lgeinh" data-einh>${esc(u.l)}<small>${U.length > 1 ? "↻ antippen: " + esc(U[(mo.u + 1) % U.length].l) : "Einheit"}</small></button></div>
      <div class="lgmok"><button data-mx>Abbrechen</button><button class="go" data-mgo>Melden</button></div></div>`;
  }
  function mengeAuf(nr) {
    mo = mo && mo.nr === nr ? null : { nr, u: 0, n: "" };
    paint();
    if (mo) { const i = root.querySelector(`li[data-nr="${CSS.escape(nr)}"] .lgmn`); if (i) i.focus(); }
  }
  function mengeMelden(li) {
    const a = findArt(li.dataset.nr); if (!a || !mo) return;
    const raw = li.querySelector(".lgmn").value.trim().replace(",", ".");
    if (raw === "" || isNaN(+raw) || +raw < 0) { li.querySelector(".lgmn").focus(); toast2("Bitte die Anzahl eintragen"); return; }
    const n = +raw, U = einheiten(a), txt = U[mo.u % U.length].txt(String(n).replace(".", ","));   // Feld bleibt offen, bis wirklich gesendet wird (melden setzt mo zurück)
    if (n === 0) melden(a.nr, "Leer"); else melden(a.nr, "Fast leer", txt);
  }

  async function melden(nr, a, rest) {
    if (busy) return;
    if (!navigator.onLine) { toast2("Keine Internetverbindung"); return; }
    const art = data.arts.find(x => x.nr === nr); if (!art) return;
    if (a === "Leer" && art.offen && art.offen.status === "Leer") { toast2("Ist schon als „Leer“ gemeldet"); return; }
    busy = true; mo = null;
    // sofort anzeigen, dann speichern
    const prev = art.offen;
    art.offen = a === "zurueck" ? null : { status: a === "Leer" || (!rest && prev && prev.status === "Leer") ? "Leer" : "Fast leer", rest: rest || (prev && prev.rest) || "",
      von: AT.user.name, am: new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) };
    paint();
    try {
      data = await AT.api("lager", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(a === "zurueck" ? { aktion: "zurueck", nr } : { aktion: "melden", nr, status: a, rest }) });
      ls.set("lg_cache", data);
      toast2(a === "zurueck" ? "Zurückgenommen" : rest ? `${art.bez}: noch ${rest} gemeldet ✓` : `${art.bez}: „${a}“ gemeldet ✓`);
    } catch (e) { art.offen = prev; toast2(e.message); }
    busy = false; paint();
  }

  /* ---------- QR-Code am Artikel ---------- */
  let scan = null;   // { code, z (Zuordnung), q (Suche zum Zuordnen) }
  async function scanStart() {
    if (!AT.qr) return;
    const code = await AT.qr.scan("QR-Code am Artikel scannen");
    if (!code) return;
    if (!navigator.onLine) { toast2("Keine Internetverbindung"); return; }
    try { zeigeScan(code, await AT.qr.suchen(code)); } catch (e) { toast2(e.message); }
  }
  function zeigeScan(code, r) { scan = { code, z: r.zuordnung, q: "" }; mo = null; mode = "list"; paint(); window.scrollTo(0, 0); }
  function treffer() {
    const q = norm(scan.q.trim()); if (!q || !data) return "";
    const words = q.split(/\s+/);
    const L = data.arts.filter(a => { const t = norm([a.bez, a.gr, a.herst, a.best, a.such, a.nr].join(" ")); return words.every(w => t.includes(w)); }).slice(0, 30);
    return L.map(a => `<li data-zu="${esc(a.nr)}"><b>${esc(a.bez)}</b>${a.gr ? ` <small>${esc(a.gr)}</small>` : ""}</li>`).join("") || `<li><small>Nichts gefunden</small></li>`;
  }
  function paintScan() {
    const box = $("#lgScan");
    if (!scan || mode === "order" || !data) { box.innerHTML = ""; return; }
    const z = scan.z, a = z && z.art === "artikel" && data.arts.find(x => x.nr === z.ziel);
    const zuordnen = AT.darf("qr") ? `<label>Artikel suchen und diesem Aufkleber zuordnen</label>
        <input id="lgScQ" type="search" placeholder="Name, Größe, Bestellnr. …" value="${esc(scan.q)}" autocomplete="off"><ul class="lgscanl">${treffer()}</ul>`
      : `<div class="hint">Die Zuordnung der Lager-Aufkleber folgt noch.</div>`;
    let h;
    if (a) h = `<div class="hint" style="margin:0 0 6px">📷 Gescannt:</div><ul class="lglist">${row(a)}</ul>`;
    else if (z && z.art === "artikel") h = `<div class="warn">„${esc(z.bezeichnung || z.ziel)}“ steht nicht mehr in der Lager-Liste.</div>${zuordnen}`;
    else if (z) h = `<b>Dieser Code gehört nicht zum Lager.</b><div class="hint" style="margin:6px 0 0">${esc((AT.qr.ART || {})[z.art] || "")}: ${esc(z.bezeichnung || z.ziel)}</div>
        <button class="bigbtn primary" data-scanopen style="margin-top:10px">Öffnen</button>`;
    else h = `<b>Dieser QR-Code ist noch keinem Artikel zugeordnet.</b> <span class="qrcode">${esc(scan.code)}</span>${zuordnen}`;
    box.innerHTML = `<section class="card">${h}<button class="add" data-scanx>Schließen</button></section>`;
  }
  async function scanZuordnen(nr) {
    const a = findArt(nr); if (!a || busy) return;
    busy = true;
    try {
      await AT.api("qr", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aktion: "zuordnen", code: scan.code, art: "artikel", ziel: a.nr, bezeichnung: [a.bez, a.gr].filter(Boolean).join(" – "), ersetzen: !!scan.z }) });
      scan.z = (await AT.qr.suchen(scan.code)).zuordnung; scan.q = "";
      toast2("QR-Code zugeordnet ✓");
    } catch (e) { toast2(e.message); }
    busy = false; paint();
  }

  /* ---------- Büro: Bestellliste ---------- */
  function paintOrder() {
    $("#lgList").classList.add("hide"); $("#lgSubs").classList.add("hide"); $("#lgKats").classList.add("hide");
    const box = $("#lgOrder"); box.classList.remove("hide");
    const all = openList();
    const neu = all.filter(a => a.frei && !a.lief), items = all.filter(a => !(a.frei && !a.lief));
    const imp = `<button class="add" id="lgImp">📥 Artikel aus Excel in die Liste importieren</button>`;
    if (!all.length) { box.innerHTML = `<section class="card"><h2>Bestellliste</h2><div class="hint" style="margin:0">Nichts zu bestellen – alles da. 👍</div>${imp}</section>`; return; }
    const keyOf = a => groupBy === "lief" ? (a.lief || "Ohne Lieferant") : (data.kats.find(k => k.id === a.kat) || {}).name || "–";
    const keyOf2 = a => a.frei && groupBy !== "lief" ? "🆕 Nicht in der Liste" : keyOf(a);
    const groups = new Map();
    for (const a of items.sort((x, y) => (x.offen.status === "Leer" ? 0 : 1) - (y.offen.status === "Leer" ? 0 : 1) || x.bez.localeCompare(y.bez)))
      { const k = keyOf2(a); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
    box.innerHTML = `<section class="card lgohead"><h2>Bestellliste</h2>
        <div class="machips"><button data-g="lief" class="${groupBy === "lief" ? "on" : ""}">nach Lieferant</button><button data-g="kat" class="${groupBy === "kat" ? "on" : ""}">nach Kategorie</button></div>${imp}</section>` +
      (neu.length ? `<section class="card lgogroup lgonew"><div class="lgogh"><h3>🆕 Nicht in der Liste <small>${neu.length} Meldung${neu.length === 1 ? "" : "en"}</small></h3></div>
        <div class="hint" style="margin-top:2px">In die Lager-Liste aufnehmen (mit Kategorie und Lieferant) oder nur einmalig bei einem Lieferanten bestellen.</div>
        <ul class="lgolist">${neu.map(a => `<li data-nr="${esc(a.nr)}" class="lgnewli"><div class="lgnewrow">
            <div class="lginfo"><b>${esc(a.bez)}</b>${a.gr ? `<small>${esc(a.gr)}</small>` : ""}${a.notiz ? `<small>„${esc(a.notiz)}“</small>` : ""}
              <span class="lgst">${esc(a.offen.von)} · ${esc(short(a.offen.am).slice(0, 6))}</span></div>
            <button class="lgdone" data-done="${esc(a.nr)}" title="ohne Bestellung abhaken">✓</button></div>
            <div class="lgnewbtns"><button class="add" data-auf="${esc(a.nr)}">📋 In Liste aufnehmen</button><button class="add" data-once="${esc(a.nr)}">Nur einmalig bestellen</button></div>
            <div class="lgnewform hide"></div></li>`).join("")}</ul></section>` : "") +
      [...groups].map(([g, list]) => {
        const L = groupBy === "lief" && (data.lieferanten || []).find(l => norm(l.name) === norm(g));
        const canBuy = groupBy === "lief" && g !== "Ohne Lieferant";
        return `<section class="card lgogroup" data-g="${esc(g)}"><div class="lgogh"><h3>${esc(g)} <small>${list.length} Artikel</small></h3>
            <label class="lgoall"><input type="checkbox" data-all${list.every(a => sel.has(a.nr)) ? " checked" : ""}> alle</label></div>
          <ul class="lgolist">${list.map(a => `<li data-nr="${esc(a.nr)}" class="${sel.has(a.nr) ? "on" : ""}">
            <label class="lgochk"><input type="checkbox" data-sel${sel.has(a.nr) ? " checked" : ""}></label>
            <div class="lginfo"><b>${esc(a.bez)}</b><small>${[a.gr, a.best && "Best.-Nr. " + a.best, groupBy !== "lief" && a.lief].filter(Boolean).map(esc).join(" · ")}</small>
              ${a.ve ? `<small class="lgove">📦 VE: ${esc(a.ve)}</small>` : ""}
              <span class="lgst">${a.frei ? "🆕 nicht in der Liste" : esc(stLabel(a.offen.status, a.offen.rest))} · ${esc(a.offen.von)} · ${esc(short(a.offen.am).slice(0, 6))}</span></div>
            <div class="lgoqty"><input type="number" min="1" inputmode="numeric" placeholder="Anz." value="${esc(qty[a.nr] ?? (parseInt(a.menge) || ""))}"><small>${esc(a.einh || "Menge")}</small></div>
            <button class="lgdone" data-done="${esc(a.nr)}" title="ohne Bestellung abhaken">✓</button></li>`).join("")}</ul>
          <div class="lgobar">${canBuy ? `<button class="bigbtn primary lgobuy" data-buy="${esc(g)}">✉️ <span class="n">0</span> ausgewählte bei ${esc(g)} bestellen</button>` : ""}
            <button class="add lgooff" data-off>✓ <span class="n">0</span> ausgewählte abhaken (ohne Bestellung)</button></div>
          ${canBuy ? `${L && !L.mail ? `<div class="hint">Für ${esc(g)} ist noch keine Bestell-E-Mail in der Excel (Blatt „Lieferanten“) hinterlegt.</div>` : ""}` : groupBy === "lief" ? `<div class="hint">Diesen Artikeln ist in der Excel kein Lieferant zugeordnet.</div>` : ""}
        </section>`;
      }).join("");
    box.querySelectorAll(".lgogroup").forEach(counts);
  }

  // Auswahl und Mengen bleiben beim Neuzeichnen erhalten
  const sel = new Set(), qty = {};
  function counts(grp) {
    const n = grp.querySelectorAll("input[data-sel]:checked").length;
    grp.querySelectorAll(".lgobar .n").forEach(x => x.textContent = n);
    grp.querySelectorAll(".lgobar button").forEach(b => b.disabled = !n);
    const all = grp.querySelector("input[data-all]"); if (all) all.checked = n && n === grp.querySelectorAll("input[data-sel]").length;
  }

  function liefField(id) {
    return `<select id="${id}"><option value="">– Lieferant wählen –</option>${(data.lieferanten || []).map(l => `<option>${esc(l.name)}</option>`).join("")}<option value="+">＋ Neuer Lieferant …</option></select>
      <input id="${id}N" class="hide" placeholder="Name des neuen Lieferanten"><input id="${id}M" class="hide" placeholder="Bestell-E-Mail (optional)" type="email">`;
  }
  const liefVal = (f, id) => { const s = f.querySelector("#" + id); return s.value === "+" ? f.querySelector("#" + id + "N").value.trim() : s.value; };

  function openForm(li, kind) {
    const f = li.querySelector(".lgnewform"), a = findArt(li.dataset.nr);
    root.querySelectorAll(".lgnewform").forEach(x => { if (x !== f) { x.classList.add("hide"); x.innerHTML = ""; } });
    if (!f.classList.contains("hide") && f.dataset.kind === kind) { f.classList.add("hide"); f.innerHTML = ""; return; }
    f.dataset.kind = kind; f.classList.remove("hide");
    if (kind === "once") {
      f.innerHTML = `<label>Lieferant</label>${liefField("nfL")}
        <div class="hint">Der Artikel erscheint dann einmalig in der Bestellliste bei diesem Lieferanten – ohne in die Excel-Liste aufgenommen zu werden.</div>
        <button class="bigbtn primary" data-save="once">Lieferant zuordnen</button>`;
    } else {
      const kopts = data.kats.map(k => `<option value="${k.id}">${esc(k.sym)} ${esc(k.name)}</option>`).join("");
      f.innerHTML = `<label>Kategorie</label><select id="nfK"><option value="">– wählen –</option>${kopts}</select>
        <label>Unterkategorie</label><select id="nfS"><option value="">– erst Kategorie wählen –</option></select><input id="nfSN" class="hide" placeholder="Name der neuen Unterkategorie">
        <label>Bezeichnung</label><input id="nfB" value="${esc(a.bez)}">
        <label>Größe / Typ</label><input id="nfG" value="${esc(a.gr)}">
        <label>Lieferant</label>${liefField("nfL")}
        <label>Bestellnummer beim Lieferanten</label><input id="nfBn" placeholder="optional">
        <div class="lgnf2"><div><label>Einheit</label><select id="nfE">${EINH.map(x => `<option>${x}</option>`).join("")}</select></div>
          <div><label>VE</label><input id="nfV" placeholder="z. B. Ring 50 m"></div></div>
        <label>Hersteller</label><input id="nfH" placeholder="optional">
        <label class="lgnfchk"><input type="checkbox" id="nfF"> Häufig gebraucht (⭐)</label>
        <div class="hint">Wird mit der nächsten Art.-Nr. in die Lager-Excel in SharePoint geschrieben und steht danach bei den Monteuren in der Liste.</div>
        <button class="bigbtn primary" data-save="auf">In Liste aufnehmen</button>`;
      const subs = () => {
        const K = data.kats.find(k => k.id === f.querySelector("#nfK").value);
        f.querySelector("#nfS").innerHTML = K ? `<option value="">– keine –</option>${K.subs.map(s => `<option>${esc(s)}</option>`).join("")}<option value="+">＋ Neue Unterkategorie …</option>` : `<option value="">– erst Kategorie wählen –</option>`;
        f.querySelector("#nfSN").classList.add("hide");
      };
      f.querySelector("#nfK").onchange = subs;
      f.querySelector("#nfS").onchange = e => f.querySelector("#nfSN").classList.toggle("hide", e.target.value !== "+");
    }
    const ls2 = f.querySelector("#nfL");
    ls2.onchange = () => { const n = ls2.value === "+"; f.querySelector("#nfLN").classList.toggle("hide", !n); f.querySelector("#nfLM").classList.toggle("hide", !n); };
    f.querySelector("[data-save]").onclick = async e => {
      const btn = e.target, lief = liefVal(f, "nfL");
      let body;
      if (kind === "once") {
        if (!lief) { toast2("Bitte einen Lieferanten wählen"); return; }
        body = { aktion: "lieferant", nr: a.nr, lief };
      } else {
        const kat = f.querySelector("#nfK").value, sv = f.querySelector("#nfS").value;
        const sub = sv === "+" ? f.querySelector("#nfSN").value.trim() : sv;
        if (!kat) { toast2("Bitte eine Kategorie wählen"); return; }
        if (sv === "+" && !sub) { toast2("Bitte die neue Unterkategorie benennen"); return; }
        if (!f.querySelector("#nfB").value.trim()) { toast2("Bezeichnung fehlt"); return; }
        body = { aktion: "aufnehmen", nr: a.nr, kat, sub, lief, liefMail: f.querySelector("#nfLM").value.trim(), bez: f.querySelector("#nfB").value.trim(), gr: f.querySelector("#nfG").value.trim(),
          best: f.querySelector("#nfBn").value.trim(), einh: f.querySelector("#nfE").value, ve: f.querySelector("#nfV").value.trim(), herst: f.querySelector("#nfH").value.trim(), fav: f.querySelector("#nfF").checked };
      }
      btn.disabled = true; const t = btn.textContent; btn.textContent = "Wird gespeichert …";
      try {
        data = await post(body); ls.set("lg_cache", data);
        toast2(kind === "once" ? `Bei ${lief} in die Bestellliste ✓` : `In die Lager-Liste aufgenommen ✓`); paint();
      } catch (err) { toast2(err.message); btn.disabled = false; btn.textContent = t; }
    };
  }

  /* ---------- Büro: Artikel aus Excel importieren ---------- */
  let impItems = null;
  function openImport() {
    const box = $("#lgOrder");
    box.innerHTML = `<section class="card lgimp"><h2>Artikel importieren</h2>
      <div class="hint" style="margin-top:0">Excel-Datei wählen: entweder im Lager-Format (Spalten Kategorie, Unterkategorie, Bezeichnung, Größe / Typ, Hersteller, Lieferant, Bestellnummer, Einheit, VE …)
      oder ein Artikel-Export vom Lieferanten (z. B. Mosecker). Danach siehst du eine Vorschau und kannst Kategorie und Unterkategorie je Artikel festlegen.</div>
      <input type="file" id="liFile" accept=".xlsx">
      <div id="liPrev"></div>
      <button class="add" id="liX">Zurück zur Bestellliste</button></section>`;
    window.scrollTo(0, 0);
  }

  function paintImport() {
    const P = $("#liPrev"), it = impItems;
    const neuK = [...new Set(it.map(x => x.kat).filter(k => /^neu:/.test(k || "")))];
    const kopt = sel => `<option value="">– Kategorie –</option>` + data.kats.map(k => `<option value="${k.id}"${k.id === sel ? " selected" : ""}>${esc(k.sym)} ${esc(k.name)}</option>`).join("")
      + neuK.map(k => `<option value="${esc(k)}"${k === sel ? " selected" : ""}>🧰 ${esc(k.slice(4))} (neue Kategorie)</option>`).join("");
    const sopt = x => { const K = data.kats.find(k => k.id === x.kat) || (/^neu:/.test(x.kat || "") ? { subs: [] } : null); if (!K) return `<option value="">–</option>`;
      const subs = [...K.subs]; if (x.sub && !subs.includes(x.sub)) subs.push(x.sub);
      return `<option value="">– keine –</option>` + subs.map(s => `<option${s === x.sub ? " selected" : ""}>${esc(s)}${K.subs.includes(s) ? "" : " (neu)"}</option>`).join(""); };
    const n = it.filter(x => x.on).length;
    P.innerHTML = `<div class="lgimpall"><label>Kategorie für alle markierten</label><select id="liAllK">${kopt("")}</select></div>
      <ul class="lgimpl">${it.map((x, i) => `<li data-i="${i}" class="${x.doppelt ? "dup" : ""}">
        <label class="lgochk"><input type="checkbox" data-on${x.on ? " checked" : ""}></label>
        <div class="lgimpb"><input data-f="bez" value="${esc(x.bez)}"><input data-f="gr" value="${esc(x.gr)}" placeholder="Größe / Typ">
          <small>${[x.best && "Best.-Nr. " + x.best, x.lief, x.herst, x.einh].filter(Boolean).map(esc).join(" · ")}${x.doppelt ? ` · <b>schon in der Liste</b>` : ""}</small>
          <div class="lgimpk"><select data-f="kat">${kopt(x.kat)}</select><select data-f="sub">${sopt(x)}</select></div></div></li>`).join("")}</ul>
      <button class="bigbtn primary" id="liGo">${n} Artikel importieren</button>`;
  }

  async function importFile(f) {
    const P = $("#liPrev"); P.innerHTML = `<div class="hint">Datei wird gelesen …</div>`;
    const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(f); });
    try {
      const d = await post({ aktion: "vorschau", datei: b64 });
      impItems = d.vorschau.map(x => ({ ...x, on: !x.doppelt }));
      paintImport();
    } catch (e) { P.innerHTML = `<div class="lerr">${esc(e.message)}</div>`; }
  }

  async function importGo(btn) {
    const sel = impItems.filter(x => x.on);
    if (!sel.length) { toast2("Bitte Artikel anhaken"); return; }
    const ohne = sel.filter(x => !x.kat).length;
    if (ohne) { toast2(`${ohne} Artikel ohne Kategorie – bitte zuordnen`); return; }
    btn.disabled = true; btn.textContent = "Wird in die Excel geschrieben …";
    try {
      data = await post({ aktion: "importieren", items: sel.map(({ on, doppelt, katName, subNeu, ...x }) => x) });
      ls.set("lg_cache", data);
      toast2(`${data.importiert.length} Artikel importiert ✓${data.uebersprungen ? ` (${data.uebersprungen} schon vorhanden)` : ""}`);
      impItems = null; paint();
    } catch (e) { toast2(e.message); btn.disabled = false; btn.textContent = sel.length + " Artikel importieren"; }
  }

  root.addEventListener("change", e => {
    const t = e.target;
    if (t.matches("input[data-sel]")) { const li = t.closest("li"); t.checked ? sel.add(li.dataset.nr) : sel.delete(li.dataset.nr); li.classList.toggle("on", t.checked); counts(t.closest(".lgogroup")); return; }
    if (t.matches("input[data-all]")) { const g = t.closest(".lgogroup");
      g.querySelectorAll("input[data-sel]").forEach(c => { c.checked = t.checked; const li = c.closest("li"); t.checked ? sel.add(li.dataset.nr) : sel.delete(li.dataset.nr); li.classList.toggle("on", t.checked); });
      counts(g); return; }
    if (t.closest(".lgoqty")) { qty[t.closest("li").dataset.nr] = t.value; t.classList.remove("miss"); return; }
    if (t.id === "liFile" && t.files[0]) { importFile(t.files[0]); return; }
    if (!impItems) return;
    if (t.id === "liAllK") { impItems.forEach(x => { if (x.on) { x.kat = t.value; x.sub = ""; } }); paintImport(); return; }
    const li = t.closest(".lgimpl li"); if (!li) return;
    const x = impItems[+li.dataset.i];
    if (t.hasAttribute("data-on")) { x.on = t.checked; $("#liGo").textContent = impItems.filter(y => y.on).length + " Artikel importieren"; return; }
    const f = t.dataset.f; if (!f) return;
    x[f] = t.value;
    if (f === "kat") { x.sub = ""; paintImport(); }
  });

  function selected(groupEl) {
    const out = [];
    groupEl.querySelectorAll("li[data-nr]").forEach(li => {
      const c = li.querySelector("input[data-sel]");
      if (c && c.checked) out.push({ a: findArt(li.dataset.nr), menge: li.querySelector(".lgoqty input").value.trim(), li });
    });
    return out;
  }

  // Vorlage aus Verwaltung → E-Mail (Lager). Platzhalter: {positionen} {kommission} {kundennummer} {lieferant} {name} {datum}
  // Zeilen, deren Platzhalter leer bleiben (z. B. keine Kundennummer), fallen im Text weg.
  const STD_VORLAGE = { betreff: "Bestellung Airtec Kältetechnik – Kommission {kommission}",
    text: "Sehr geehrte Damen und Herren,\n\nbitte liefern Sie uns folgende Artikel:\n\n{positionen}\n\nKommission: {kommission}\nAnsprechpartner: {ansprechpartner}\nKundennummer: {kundennummer}\nLieferanschrift: Airtec Kältetechnik GmbH, Max-Planck-Str. 2, 48599 Gronau\n\nBitte bestätigen Sie uns kurz den Liefertermin.\n\nVielen Dank und freundliche Grüße\n{name}\nAirtec Kältetechnik GmbH" };
  const fillV = (t, v) => String(t || "").replace(/\{(\w+)\}/g, (x, k) => k in v ? v[k] : x);
  function mailText(lief, pos, kommission, ansprech) {
    const L = (data.lieferanten || []).find(l => norm(l.name) === norm(lief)) || {};
    const V = Object.assign({}, STD_VORLAGE, data.bestellVorlage || {});
    const lines = pos.map(({ a, menge }) => `${menge} ${a.einh || "x"}  ${a.best || "(ohne Best.-Nr.)"}  ${a.bez}${a.gr ? " – " + a.gr : ""}${a.ve ? " (VE " + a.ve + ")" : ""}`);
    const d = new Date(), v = { positionen: lines.join("\n"), kommission: String(kommission || "").trim(), ansprechpartner: String(ansprech || "").trim(), kundennummer: L.kd || "", lieferant: lief,
      name: AT.user.name, datum: `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}` };
    const leer = line => [...line.matchAll(/\{(\w+)\}/g)].some(m => m[1] in v && v[m[1]] === "");
    return {
      an: L.mail || "", cc: L.cc || "",
      betreff: fillV(V.betreff, v).replace(/\s*[–-]\s*(Kommission|Kd\.?-?Nr\.?)?:?\s*$/, "").trim(),
      text: fillV(String(V.text).split("\n").filter(l => !leer(l)).join("\n"), v),
    };
  }
  // PDF der Bestellung (Vorlage: app/pdfvorlage.js) – hängt an der Mail, z. B. fürs Label-Programm
  function pdfBestellung(lief, pos, b) {
    const L = (data.lieferanten || []).find(l => norm(l.name) === norm(lief)) || {};
    const d = new Date(), datum = `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
    return AT.pdfVorlage({
      titel: `Bestellung bei ${lief}`, zeile: `Bestellung  ·  ${lief}${b.kommission ? "  ·  Kommission " + b.kommission : ""}  ·  ${datum}`,
      kopf: [["Lieferant", lief], ["Kundennummer", L.kd || ""], ["Datum", datum], ["Bestellt von", AT.user.name], ["Ansprechpartner", b.ansprechpartner], ["Kommission", b.kommission],
        ["Lieferanschrift", "Airtec Kältetechnik GmbH, Max-Planck-Str. 2, 48599 Gronau"]],
      tabellen: [{ titel: "Artikel", head: ["Pos.", "Best.-Nr.", "Artikel", "Menge", "Einheit"],
        body: pos.map(({ a, menge }, i) => [String(i + 1), a.best || "", a.bez + (a.gr ? " – " + a.gr : "") + (a.ve ? " (VE " + a.ve + ")" : ""),
          { content: String(menge), styles: { halign: "right", fontStyle: "bold" } }, a.einh || ""]),
        spalten: { 0: { cellWidth: 11, halign: "center" }, 1: { cellWidth: 30 }, 3: { cellWidth: 18 }, 4: { cellWidth: 18 } } }],
      datei: ["Bestellung", lief, b.kommission],
    });
  }

  function openMail(lief, pos) {
    let m = mailText(lief, pos, "Lager");
    const box = $("#lgOrder");
    box.innerHTML = `<section class="card lgmail"><h2>Bestellung an ${esc(lief)}</h2>
      <div class="hint" style="margin-top:0">${pos.length} Position${pos.length === 1 ? "" : "en"} – bitte prüfen und bei Bedarf ändern.</div>
      <label>An</label><input id="lmTo" value="${esc(m.an)}" placeholder="E-Mail des Lieferanten">
      <label>Kopie (CC)</label><input id="lmCc" value="${esc(m.cc)}">
      <label>Kommission</label><input id="lmKom" value="Lager" placeholder="z. B. Baustelle / Auftrag">
      <label>Ansprechpartner</label><input id="lmAp" placeholder="Name – wer nimmt die Ware an?">
      <label>Betreff</label><input id="lmSub" value="${esc(m.betreff)}">
      <label>Text</label><textarea id="lmText" rows="${Math.min(24, 14 + pos.length)}">${esc(m.text)}</textarea>
      ${data.direktSenden ? `<button class="bigbtn primary" id="lmSend">Absenden</button><button class="add" id="lmApp">Stattdessen im Mail-Programm öffnen</button>`
        : `<button class="bigbtn primary" id="lmApp">Im Mail-Programm öffnen</button><div class="hint">Nach dem Senden im Mail-Programm hier bestätigen:</div><button class="add" id="lmDone">✓ Bestellung ist raus – als bestellt markieren</button>`}
      <button class="add" id="lmX">Zurück zur Bestellliste</button></section>`;
    const g = s => box.querySelector(s);
    const payload = senden => ({ aktion: "bestellt", lieferant: lief, nrs: pos.map(p => p.a.nr), mengen: Object.fromEntries(pos.map(p => [p.a.nr, p.menge])),
      senden, an: g("#lmTo").value.trim(), cc: g("#lmCc").value.trim(), betreff: g("#lmSub").value.trim(), text: g("#lmText").value, kommission: g("#lmKom").value.trim(), ansprechpartner: g("#lmAp").value.trim() });
    const done = async (senden, btn) => {
      if (senden && !g("#lmTo").value.trim()) { g("#lmTo").focus(); toast2("Bitte E-Mail-Adresse eintragen"); return; }
      btn.disabled = true; const t = btn.textContent; btn.textContent = senden ? "Wird gesendet …" : "Wird gespeichert …";
      try {
        const body = payload(senden);
        if (senden) { const p = pdfBestellung(lief, pos, body); body.pdf = p.base64; body.pdfName = p.name; }
        data = await AT.api("lager", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        ls.set("lg_cache", data); toast2(senden ? `Bestellung an ${lief} gesendet ✓` : `Als bestellt markiert ✓`); paint();
      } catch (e) { toast2(e.message); btn.disabled = false; btn.textContent = t; }
    };
    // Kommission ändern → Betreff/Text neu, solange sie nicht von Hand geändert wurden
    g("#lmKom").oninput = g("#lmAp").oninput = () => {
      const n = mailText(lief, pos, g("#lmKom").value, g("#lmAp").value);
      if (g("#lmSub").value === m.betreff) g("#lmSub").value = n.betreff;
      if (g("#lmText").value === m.text) g("#lmText").value = n.text;
      m = { ...m, betreff: n.betreff, text: n.text };
    };
    if (g("#lmSend")) g("#lmSend").onclick = e => done(true, e.target);
    g("#lmApp").onclick = () => {
      const href = `mailto:${encodeURIComponent(g("#lmTo").value.trim())}?${g("#lmCc").value.trim() ? "cc=" + encodeURIComponent(g("#lmCc").value.trim()) + "&" : ""}subject=${encodeURIComponent(g("#lmSub").value)}&body=${encodeURIComponent(g("#lmText").value)}`;
      try { AT.pdfSpeichern(pdfBestellung(lief, pos, payload(false))); toast2("PDF gespeichert – bitte an die Mail anhängen"); } catch (e) { toast2("PDF: " + e.message); }
      setTimeout(() => { location.href = href; }, 400);
      if (data.direktSenden) {   // beim Umweg über das Mail-Programm danach bestätigen lassen
        g("#lmApp").insertAdjacentHTML("afterend", `<button class="add" id="lmDone">✓ Bestellung ist raus – als bestellt markieren</button>`);
        g("#lmDone").onclick = e => done(false, e.target);
      }
    };
    if (g("#lmDone")) g("#lmDone").onclick = e => done(false, e.target);
    g("#lmX").onclick = paint;
    window.scrollTo(0, 0);
  }

  /* ---------- Bedienung ---------- */
  root.addEventListener("click", async e => {
    const t = e.target;
    const kb = t.closest("#lgKats button");
    if (kb) { kat = kb.dataset.k; sub = ""; ls.set("lg_kat", kat); $("#lgQ").value = ""; paint(); window.scrollTo(0, 0); return; }
    const sb = t.closest("#lgSubs button");
    if (sb) { sub = sb.dataset.s; paint(); return; }
    const ab = t.closest(".lglist [data-a]");
    if (ab) { const nr = ab.closest("li").dataset.nr; if (ab.dataset.a === "menge") mengeAuf(nr); else melden(nr, ab.dataset.a); return; }
    if (t.closest("[data-einh]")) { const li = t.closest("li"); mo.n = li.querySelector(".lgmn").value; mo.u++; paint();
      const i = root.querySelector(`li[data-nr="${CSS.escape(li.dataset.nr)}"] .lgmn`); if (i) i.focus(); return; }
    if (t.closest("[data-mx]")) { mo = null; paint(); return; }
    if (t.closest("[data-mgo]")) { mengeMelden(t.closest("li")); return; }
    if (t.closest("#lgQr")) { scanStart(); return; }
    if (t.closest("[data-scanx]")) { scan = null; paint(); return; }
    if (t.closest("[data-scanopen]")) { const c = scan.code; scan = null; paint(); AT.qr.oeffnen(c); return; }
    const zu = t.closest("[data-zu]");
    if (zu) { scanZuordnen(zu.dataset.zu); return; }
    const gb = t.closest("[data-g]");
    if (gb && gb.tagName === "BUTTON") { groupBy = gb.dataset.g; paint(); return; }
    const dn = t.closest("[data-done]");
    if (dn) {
      if (!dn.classList.contains("sure")) { dn.classList.add("sure"); dn.textContent = "abhaken?"; setTimeout(() => { if (dn.isConnected) { dn.classList.remove("sure"); dn.textContent = "✓"; } }, 4000); return; }
      dn.disabled = true;
      try { data = await AT.api("lager", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aktion: "abhaken", nrs: [dn.dataset.done] }) }); ls.set("lg_cache", data); toast2("Abgehakt ✓"); }
      catch (err) { toast2(err.message); }
      paint(); return;
    }
    if (t.closest("#lgNeuBtn")) { neuOpen = true; $("#lgNeuForm").classList.remove("hide"); $("#lgNeuBtn").style.display = "none"; $("#lnBez").focus(); return; }
    if (t.closest("#lnX")) { neuOpen = false; paint(); return; }
    if (t.closest("#lnOk")) { neuMelden(); return; }
    const fz = t.closest("[data-fz]");
    if (fz) {
      if (!fz.classList.contains("sure")) { fz.classList.add("sure"); fz.textContent = "wirklich?"; return; }
      try { data = await post({ aktion: "zurueck", nr: fz.dataset.fz }); ls.set("lg_cache", data); toast2("Zurückgenommen"); } catch (err) { toast2(err.message); }
      paint(); return;
    }
    const nf = t.closest("[data-auf],[data-once]");
    if (nf) { openForm(nf.closest("li"), nf.dataset.auf ? "auf" : "once"); return; }
    if (t.closest("#lgImp")) { openImport(); return; }
    if (t.closest("#liX")) { impItems = null; paint(); return; }
    if (t.closest("#liGo")) { importGo(t.closest("#liGo")); return; }
    const buy = t.closest("[data-buy]");
    if (buy) {
      const pos = selected(buy.closest(".lgogroup"));
      if (!pos.length) { toast2("Bitte mindestens einen Artikel anhaken"); return; }
      const leer = pos.filter(p => !(+p.menge > 0));
      buy.closest(".lgogroup").querySelectorAll(".lgoqty input").forEach(i => i.classList.remove("miss"));
      if (leer.length) { leer.forEach(p => p.li.querySelector(".lgoqty input").classList.add("miss")); leer[0].li.querySelector(".lgoqty input").focus();
        toast2(`Bitte bei ${leer.length === 1 ? "dem markierten Artikel" : leer.length + " Artikeln"} die Menge eintragen`); return; }
      openMail(buy.dataset.buy, pos.map(({ a, menge }) => ({ a, menge }))); return;
    }
    const off = t.closest("[data-off]");
    if (off) {
      const pos = selected(off.closest(".lgogroup")); if (!pos.length) return;
      if (!off.classList.contains("sure")) { off.classList.add("sure"); off.innerHTML = `Wirklich ${pos.length} Artikel ohne Bestellung abhaken?`;
        setTimeout(() => { if (off.isConnected) { off.classList.remove("sure"); counts(off.closest(".lgogroup")); off.innerHTML = `✓ <span class="n">${pos.length}</span> ausgewählte abhaken (ohne Bestellung)`; } }, 4000); return; }
      off.disabled = true;
      try { data = await post({ aktion: "abhaken", nrs: pos.map(p => p.a.nr) }); ls.set("lg_cache", data); pos.forEach(p => sel.delete(p.a.nr)); toast2(`${pos.length} Artikel abgehakt ✓`); }
      catch (err) { toast2(err.message); }
      paint(); return;
    }
  });
  $("#lgQ").oninput = paint;
  root.addEventListener("input", e => {
    if (e.target.classList.contains("lgmn") && mo) mo.n = e.target.value;
    if (e.target.id === "lgScQ" && scan) { scan.q = e.target.value; $("#lgScan .lgscanl").innerHTML = treffer(); }
  });
  root.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.classList.contains("lgmn")) mengeMelden(e.target.closest("li")); });
  $("#lgOrd").onclick = () => { mode = mode === "order" ? "list" : "order"; paint(); window.scrollTo(0, 0); };

  AT.modules.lager = { show() { if (mode !== "order") mode = "list"; paint(); load(); } };
  AT.lagerOrders = () => { mode = "order"; AT.tab("lager"); };
  // QR-Code eines Lagerartikels (z. B. Link aus der Handy-Kamera)
  AT.lagerScan = (code, r) => { scan = { code, z: r.zuordnung, q: "" }; mo = null; mode = "list"; AT.tab("lager"); };
})();
