// Ähnliche Baustellennamen (app/aehnlich.js) – Aufruf: node test/aehnlich.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = {};
vm.runInNewContext(readFileSync(new URL("../app/aehnlich.js", import.meta.url), "utf8"), ctx);
const { aehnlich, teilen, zusammen, GRENZE, SICHER } = ctx.ATaehnlich;

const gleich = (a, b) => assert.ok(aehnlich(a, b) >= GRENZE, `${a} ≈ ${b} (${aehnlich(a, b).toFixed(2)})`);
const anders = (a, b) => assert.ok(aehnlich(a, b) < GRENZE, `${a} ≠ ${b} (${aehnlich(a, b).toFixed(2)})`);

assert.equal(aehnlich("Kaufland, Witten", "kaufland witten"), 1);
gleich("Rewe Hattingen", "Rewe Hatingen");
gleich("DRV Bochum", "Bochum DRV");
gleich("Bochum DRV", "Bochum DRV, Bochum");
gleich("Krankenhaus Essen", "Krankenh. Essen");
gleich("BV Müller, Dortmund", "Mueller Dortmund");
assert.ok(aehnlich("DRV Bochum", "Bochum DRV") >= SICHER, "nur vertauscht = sicher gleich");
anders("Aldi Bochum", "Aldi Dortmund");
anders("Haus 12", "Haus 14");
anders("Rewe Essen", "Edeka Essen");
anders("Bochum", "Münster");

assert.deepEqual({ ...teilen("Rewe, Markt 3, Hattingen") }, { name: "Rewe, Markt 3", ort: "Hattingen" });
assert.deepEqual({ ...teilen("Bochum DRV") }, { name: "Bochum DRV", ort: "" });
assert.equal(zusammen(" Rewe ", "Hattingen"), "Rewe, Hattingen");
assert.equal(zusammen("Aldi Münster", "Münster"), "Aldi Münster", "Ort steht schon im Namen");
assert.equal(zusammen("Rewe", ""), "Rewe");
console.log("aehnlich ok");
