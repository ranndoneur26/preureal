/**
 * Preureal — Recálculo manual del IOC (v93 Detector d'Oportunitats).
 *
 * Ejecutar: npx tsx scripts/recalc_oportunitats.ts
 * (lo llama scripts/update_all.sh tras refrescar los datos; también se puede
 * lanzar desde el admin con POST /api/admin/oportunitats/recalc o dejar que
 * lo haga el cron mensual /api/cron/rental-share, paso 4).
 *
 * Idempotente: upsert por (municipio, período, metodología). Traza un
 * ImportRun con source OPPORTUNITY_SCORES y limpia el caché del ranking.
 * Usa el MISMO singleton db de la app (@/lib/db) vía tsconfig paths.
 */
import { recalcOpportunityScores } from "../src/lib/oportunitat-data";

async function main() {
  const started = Date.now();
  const summary = await recalcOpportunityScores("system:script");
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`✓ IOC recalculado (${secs}s): período ${summary.period}`);
  console.log(`  total=${summary.total} conIOC=${summary.withIoc} conBanda=${summary.withBand}`);
  console.log(`  creados=${summary.created} actualizados=${summary.updated} estado=${summary.status}`);
  console.log(`  por estado: ${JSON.stringify(summary.byStatus)}`);
  if (summary.error) {
    console.warn(`  ⚠ ${summary.error}`);
  }
  process.exit(summary.status === "ERROR" ? 1 : 0);
}

main().catch((e) => {
  console.error("✗ Falló el recálculo del IOC:", e);
  console.error("  ¿Está aplicada la migración 20270102140000_detector_oportunitats_ioc?");
  process.exit(1);
});
