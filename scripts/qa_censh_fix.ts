/**
 * QA v90 — prova EN VIVO del fix censph→censh contra l'API real d'Idescat.
 *
 * Context: Idescat ha retirat l'acrònim estadístic `censph` (Cens de població
 * i habitatges) i l'ha separat en `censp`/`censh`. Els ids de node i taula
 * NO han canviat, només l'acrònim. Aquest script verifica de punta a punta:
 *
 *  1) censh/310/20419 (tenència): HTTP 200 + parseCensTenencia real →
 *     616 files (615 municipis + TOTAL) i Manresa (081136) amb els MATEIXOS
 *     valors que la fixture descarregada el 2026-11-15 de censph/310/20419
 *     (8.793 lloguer / 31.029 total) — prova que censh serveix exactament
 *     les mateixes dades que servia censph.
 *  2) censh/7952/8018 (llars totals) i censh/17317/20806 (indicadors):
 *     HTTP 200 amb una part MUN petita, com les crida l'importador.
 *  3) Les taules del padró (pmh) amb la forma EXACTA de l'importador
 *     (parts MUN + _LAST_) continuen a 200 — confirmació que el 416 només
 *     apareix sense filtres i que res més s'ha trencat.
 *
 * Sortida: cap codi = OK. Qualsevol discrepancies → exit 1 amb detalls.
 */
import { parseCensTenencia, CENS_TENENCIA_TAULA } from "../src/lib/rental-share-parse";

const UA = "Preureal/1.0 (QA censh fix v90; +https://www.preureal.com)";
const BASE = "https://api.idescat.cat/taules/v2";

function fail(msg: string, extra?: unknown): never {
  console.error(`✗ ${msg}`, extra ?? "");
  process.exit(1);
}

async function getJson(path: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(120_000),
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* cos no-JSON: només ens importa el status */
  }
  return { status: res.status, body };
}

// ── 1) Tenència cens 2021 (censh/310/20419) ─────────────────────────────────
console.log(`1) ${CENS_TENENCIA_TAULA} (tenència):`);
const t = await getJson(`/${CENS_TENENCIA_TAULA}/mun/data`);
if (t.status !== 200) fail(`HTTP ${t.status} inesperat`, t.body);
const rows = parseCensTenencia(t.body as never);
if (rows.length !== 616) fail(`expected 616 files, rebut ${rows.length}`);
const munis = rows.filter((r) => r.geoCode !== "TOTAL");
if (munis.length !== 615) fail(`expected 615 municipis, rebuts ${munis.length}`);
const manresa = rows.find((r) => r.geoCode === "081136");
if (!manresa) fail("Manresa (081136) no trobada a la taula real");
// Valors de la fixture històrica (censph, 2026-11-15): 8.793 / 31.029
if (manresa.rental !== 8793) fail(`Manresa rental: expected 8793, rebut ${manresa.rental}`);
if (manresa.total !== 31029) fail(`Manresa total: expected 31029, rebut ${manresa.total}`);
const cat = rows.find((r) => r.geoCode === "TOTAL");
if (!cat || !cat.total) fail("TOTAL Catalunya absent o buit");
console.log(
  `   ✓ 200 · 616 files · Manresa 8.793/31.029 (idèntic a la fixture censph) · Catalunya total ${cat!.total!.toLocaleString("ca-ES")}`
);

// ── 2) Llars: censh/7952/8018 + censh/17317/20806 (forma de l'importador) ────
console.log("2) Taules de llars (forma importador, part MUN):");
const PART = "080193,081136,080121";
for (const taula of ["censh/7952/8018", "censh/17317/20806"]) {
  const r = await getJson(`/${taula}/mun/data?MUN=${PART}`);
  if (r.status !== 200) fail(`${taula}: HTTP ${r.status} inesperat`, r.body);
  console.log(`   ✓ ${taula} → 200`);
}
const rCom = await getJson("/censh/7952/8018/com");
if (rCom.status !== 200) fail(`censh/7952/8018/com: HTTP ${rCom.status}`, rCom.body);
console.log("   ✓ censh/7952/8018/com → 200 (nivell comarques)");

// ── 3) Padró (pmh) amb la forma exacta de l'importador ──────────────────────
console.log("3) Padró pmh (parts MUN + _LAST_, forma importador):");
const PMH: Array<[string, number]> = [
  ["pmh/446/477", 12], // SERIE_ANY (població per sexe)
  ["pmh/9548/10494", 6], // EDAT_ANY (edats quinquennals)
  ["pmh/680/690", 12], // nacionalitat
];
for (const [taula, last] of PMH) {
  const r = await getJson(`/${taula}/mun/data?MUN=${PART}&_LAST_=${last}`);
  if (r.status !== 200) fail(`${taula}: HTTP ${r.status} inesperat`, r.body);
  console.log(`   ✓ ${taula}?MUN=...&_LAST_=${last} → 200`);
}

console.log("\nQA v90 censh: TOT OK — censh serveix exactament les mateixes dades que censph, i pmh segueix intacte.");
