/* Airtec App – ähnliche Baustellennamen erkennen („Rewe Hatingen“ ≈ „Rewe Hattingen“, „DRV Bochum“ ≈ „Bochum DRV“)
   und Baustellen einheitlich benennen: „Baustelle, Ort“ (Projektnummer extra).
   Läuft im Browser (window.ATaehnlich) und im Test (node, siehe test/aehnlich.test.mjs). */
(function (g) {
  const norm = s => String(s || "").toLowerCase().replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
  function lev(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  // Füllwörter zählen beim Vergleich nicht mit
  const FUELL = new Set(["bv", "baustelle", "bauvorhaben", "in", "im", "am", "an", "der", "die", "das", "und", "str", "strasse", "gmbh", "co", "kg", "ag"]);
  const woerter = s => norm(s).split(" ").filter(w => w && !FUELL.has(w));
  // Tippfehler je Wort: ab 4 Buchstaben 1 Fehler, ab 7 Buchstaben 2; ab 5 Buchstaben zählt auch eine Abkürzung („Krankenh“)
  function gleichesWort(a, b) {
    if (a === b) return true;
    const k = Math.min(a.length, b.length);
    if (k < 4 || /\d/.test(a + b)) return false;
    return lev(a, b) <= (k >= 7 ? 2 : 1) || (k >= 5 && (a.startsWith(b) || b.startsWith(a)));
  }
  // 0 … 1: 1 = gleich, ab ca. 0,7 sehr wahrscheinlich dieselbe Baustelle
  function aehnlich(a, b) {
    const x = woerter(a), y = woerter(b);
    if (!x.length || !y.length) return 0;
    if (x.join(" ") === y.join(" ")) return 1;
    // verschiedene Hausnummern/Projektnummern im Namen = verschiedene Baustellen („Haus 12“ ≠ „Haus 14“)
    const zx = x.filter(w => /\d/.test(w)).sort().join(" "), zy = y.filter(w => /\d/.test(w)).sort().join(" ");
    if (zx && zy && zx !== zy) return 0.3;
    const frei = y.slice();
    let treffer = 0;
    for (const w of x) { const i = frei.findIndex(v => gleichesWort(w, v)); if (i >= 0) { treffer++; frei.splice(i, 1); } }
    const worte = treffer / Math.max(x.length, y.length);
    // alle Wörter des kürzeren Namens stecken im längeren („Bochum DRV“ ↔ „Bochum DRV, Bochum“) – aber nur mit einem echten Wort
    const drin = treffer === Math.min(x.length, y.length) && [...x, ...y].some(w => w.length >= 4 && !/^\d+$/.test(w)) ? 0.75 : 0;
    const ga = x.join(""), gb = y.join("");
    const zeichen = 1 - lev(ga, gb) / Math.max(ga.length, gb.length);
    return Math.min(0.99, Math.max(worte, drin, zeichen));
  }
  // „Baustelle, Ort“ ↔ { name, ort } (Ort = Teil nach dem letzten Komma)
  function teilen(titel) {
    const t = String(titel || "").replace(/\s+/g, " ").trim(), i = t.lastIndexOf(",");
    return i > 0 ? { name: t.slice(0, i).trim(), ort: t.slice(i + 1).trim() } : { name: t, ort: "" };
  }
  const zusammen = (name, ort) => {
    const n = String(name || "").replace(/\s+/g, " ").replace(/,+\s*$/, "").trim(), o = String(ort || "").replace(/\s+/g, " ").replace(/,/g, " ").trim();
    return o && !norm(n).split(" ").includes(norm(o)) ? `${n}, ${o}` : n;
  };
  g.ATaehnlich = { norm, lev, aehnlich, teilen, zusammen, GRENZE: 0.7, SICHER: 0.88 };
})(typeof window !== "undefined" ? window : globalThis);
