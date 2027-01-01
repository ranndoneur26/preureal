/**
 * v31 → v91 — Tests del cambio de plan self-service (diff de avisos).
 * Dos planes: Free + Pro Agents (Premium unificado en PRO).
 * Ejecutar: npx tsx scripts/audit_test_plan_change.ts
 */
import { diffPlanKeys, labelForDiffKey, dataNote, DIFF_LABELS, type PlanShapeLite } from "../src/lib/plan-change";

const PLANS: Record<string, PlanShapeLite> = {
  FREE: {
    quotaMonth: 3,
    comparatorMax: 2,
    features: { comparador: true, exportCsv: false, historial: false, preferits: false, pdfMunicipi: false, pdfEdifici: false, referenciaAmpliada: false, indicadorsTerritorials: false, comparadorAvancat: false },
  },
  PRO: {
    quotaMonth: -1,
    comparatorMax: 6,
    features: { comparador: true, exportCsv: true, historial: true, preferits: true, pdfMunicipi: true, pdfEdifici: true, referenciaAmpliada: true, indicadorsTerritorials: true, comparadorAvancat: true, valoracio: true, normativaCompleta: true, alertes: true, evolucioTemporal: true, comparativaTerritorial: true, observatori: true },
  },
};

let pass = 0;
let fail = 0;
function ok(cond: boolean, name: string) {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name}`);
  }
}
const same = <T,>(a: T[], b: T[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

console.log("── A. Diffs exactos entre planes (v91: Free ⇄ Pro Agents) ──");
let d = diffPlanKeys("FREE", "PRO", PLANS);
ok(
  same(d.gained, ["unlimitedQueries", "comparator6", "exportCsv", "historial", "preferits", "pdfMunicipi", "pdfEdifici", "referenciaAmpliada", "indicadorsTerritorials", "comparadorAvancat", "valoracio", "normativaCompleta", "alertes", "evolucioTemporal", "comparativaTerritorial", "observatori"]),
  "FREE→PRO gana las 16 capacidades",
);
ok(d.lost.length === 0, "FREE→PRO no pierde nada");

d = diffPlanKeys("PRO", "FREE", PLANS);
ok(same(d.lost, ["unlimitedQueries", "comparator6", "exportCsv", "historial", "preferits", "pdfMunicipi", "pdfEdifici", "referenciaAmpliada", "indicadorsTerritorials", "comparadorAvancat", "valoracio", "normativaCompleta", "alertes", "evolucioTemporal", "comparativaTerritorial", "observatori"]), "PRO→FREE pierde las 16 capacidades");
ok(d.gained.length === 0, "PRO→FREE no gana nada");

console.log("── B. Invariantes ──");
d = diffPlanKeys("PRO", "PRO", PLANS);
ok(d.gained.length === 0 && d.lost.length === 0, "mismo plan → diff vacío");
ok(differentLabelsAllKeys(), "todas las claves del diff tienen etiqueta ca y es no vacías");
ok(typeof dataNote("ca") === "string" && dataNote("ca").length > 40, "dataNote ca presente (¿pierdo información? → NO, se conservan)");
ok(typeof dataNote("es") === "string" && dataNote("es").length > 40, "dataNote es presente");
const robust = diffPlanKeys("FREE", "PRO", { FREE: PLANS.FREE, PRO: { quotaMonth: -1, comparatorMax: 6, features: { exportCsv: true } } });
ok(robust.gained.includes("exportCsv"), "features parciales: no lanza y detecta la diferencia que sí tiene etiqueta");
ok(labelForDiffKey("pdfEdifici", "es") === "Informe PDF de edificio", "etiqueta es correcta para pdfEdifici");
ok(labelForDiffKey("observatori", "ca").length > 5, "etiqueta ca presente para observatori (nuevo v91)");

function differentLabelsAllKeys(): boolean {
  for (const k of Object.keys(DIFF_LABELS) as Array<keyof typeof DIFF_LABELS>) {
    const [ca, es] = DIFF_LABELS[k];
    if (!ca || !es || ca.length < 5 || es.length < 5) return false;
  }
  return true;
}

console.log(`\n═══ PLAN-CHANGE TESTS: ${pass} PASS / ${fail} FAIL ═══`);
if (fail > 0) process.exit(1);
