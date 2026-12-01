/* Gemeinsame PDF-Vorlage für Lager-Bestellungen und AS/AT (Lagerentnahme, interne Dienste) –
   gleiches Layout wie die Protokolle (Logo oben rechts, blaue Tabellenköpfe, Fußzeile, Seitenzahlen).
   AT.pdfVorlage({ titel, zeile, kopf: [[Feld, Wert]], tabellen: [{ titel, head, body, spalten }], bemerkung, datei })
   → { name, base64, blob } – base64 ohne „data:“-Vorspann (für den Mail-Anhang). */
(function () {
  const AT = window.AT;
  const clean = s => String(s || "").trim().replace(/[^\wäöüÄÖÜß\- ]+/g, "").replace(/\s+/g, "_").slice(0, 40);
  const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  AT.pdfVorlage = function (o) {
    if (!window.jspdf) throw new Error("PDF-Modul nicht geladen – Internetverbindung prüfen");
    const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: "mm", format: "a4" });
    const M = 15, PW = 210, W = PW - 2 * M, blue = [0, 159, 218], green = [141, 190, 60];
    const base = { theme: "grid", margin: { left: M, right: M, top: 40, bottom: 32 }, styles: { fontSize: 9, cellPadding: 1.4, lineColor: [150, 150, 150], lineWidth: .15, textColor: [20, 20, 20] },
      headStyles: { fillColor: blue, textColor: 255, fontStyle: "bold" } };
    let y = 44;
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(o.titel, M, y, { maxWidth: W });
    y += 4;
    const kopf = (o.kopf || []).filter(r => r && r[1] !== undefined).map(([k, v]) => [k, String(v || "").trim() || "–"]);
    if (kopf.length) {
      doc.autoTable(Object.assign({}, base, { startY: y, body: kopf, columnStyles: { 0: { cellWidth: 45, fontStyle: "bold", fillColor: [244, 246, 248] } } }));
      y = doc.lastAutoTable.finalY + 7;
    }
    for (const t of o.tabellen || []) {
      if (y > 250) { doc.addPage(); y = 44; }
      doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...blue); doc.text(t.titel, M, y); doc.setTextColor(20); y += 2;
      doc.autoTable(Object.assign({}, base, { startY: y, head: [t.head], body: t.body, foot: t.fuss ? [t.fuss] : undefined, showFoot: "lastPage",
        footStyles: { fillColor: [232, 246, 252], textColor: [0, 115, 156], fontStyle: "bold" }, columnStyles: t.spalten || {} }));
      y = doc.lastAutoTable.finalY + 7;
    }
    if (o.bemerkung && String(o.bemerkung).trim()) {
      doc.autoTable(Object.assign({}, base, { startY: y, head: [["Bemerkung"]], body: [[String(o.bemerkung).trim()]] }));
      y = doc.lastAutoTable.finalY + 6;
    }
    if (y > 250) { doc.addPage(); y = 44; }
    const now = new Date();
    doc.setDrawColor(...green); doc.setLineWidth(.6); doc.line(M, y, M, y + 9);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    doc.text(`Digital erstellt am ${now.toLocaleDateString("de-DE")} um ${now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr von ${(AT.user && AT.user.name) || "–"} mit der Airtec KApp.`, M + 3, y + 5.5);
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      if (typeof LOGO !== "undefined") doc.addImage(LOGO, "JPEG", PW - M - 50, 10, 50, 21.3, "logo");
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90);
      doc.text(o.zeile || o.titel, M, 30, { maxWidth: 120 });
      doc.text("Seite " + i + "/" + n, PW - M, 36, { align: "right" }); doc.setTextColor(20);
      if (typeof FOOTER !== "undefined") doc.addImage(FOOTER, "JPEG", M, 297 - 27, W, W * 165 / 1597, "footer");
    }
    const name = [...(o.datei || [o.titel]).map(clean), heute()].filter(Boolean).join("_") + ".pdf";
    const uri = doc.output("datauristring");
    return { name, base64: uri.slice(uri.indexOf(",") + 1), blob: doc.output("blob") };
  };

  // PDF auf dem Handy speichern (z. B. beim Umweg über das eigene Mail-Programm zum Anhängen)
  AT.pdfSpeichern = function (p) {
    const url = URL.createObjectURL(p.blob), a = document.createElement("a");
    a.href = url; a.download = p.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
})();
