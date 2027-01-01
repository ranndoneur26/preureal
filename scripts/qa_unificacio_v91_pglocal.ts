/**
 * QA v91 — UNIFICACIÓ DE PLANS · fase BD (contra el PG local del sandbox).
 *
 * Preparació: usuaris FREE / PREMIUM (legacy) / PRO amb subscripcions vigents
 * i una fila PlanSetting PRO amb pdfEdifici=false (com producció); després
 * executa EXACTAMENT les sentències de la migració v91 (idempotents, per
 * ordre, llegides del fitxer SQL real) i verifica:
 *   1) els usuaris PREMIUM passen a PRO (i cap FREE es toca);
 *   2) l'Event d'auditoria captura els IDs originals (reversibilitat);
 *   3) PlanSetting PRO queda amb pdfEdifici=true (reactivació de Marc);
 *   4) reexecutar la migració és un no-op (idempotència);
 *   5) el rollback documentat només toca els IDs capturats;
 *   6) normalizePlan/syncUserPlan llegeixen Subscription "PREMIUM" com a PRO.
 *
 * Executar: DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal \
 *           bun scripts/qa_unificacio_v91_pglocal.ts
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";

const db = new PrismaClient();

// ── Lectura de les sentències REALS de la migració (cap SQL duplicat al QA) ──
const sqlFile = readFileSync(
  "prisma/migrations/20270102120000_plans_v91_unificacio_free_pro_agents/migration.sql",
  "utf8",
);
// separa per files vuides i agrupa statements (cada statement acaba en ';')
const statements: string[] = [];
let cur = "";
let inComment = false;
for (const line of sqlFile.split("\n")) {
  const stripped = line.trim();
  if (!inComment && stripped.startsWith("--")) continue;
  if (stripped.startsWith("/*")) inComment = true;
  if (inComment) {
    if (stripped.endsWith("*/")) inComment = false;
    continue;
  }
  cur += line + "\n";
  if (stripped.endsWith(";")) {
    statements.push(cur.trim());
    cur = "";
  }
}
// només els statements SQL (els comentaris ja filtrats)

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

async function main() {
  console.log("── 0) neteja d'usuaris de prova previs (idempotent) ──");
  await db.subscription.deleteMany({ where: { id: { startsWith: "s_qa_v91" } } });
  await db.user.deleteMany({ where: { email: { startsWith: "qa_v91_" } } });
  await db.event.deleteMany({ where: { id: "migration-v91-unificacio-plans" } });

  console.log("── 1) usuaris de prova: FREE, PREMIUM legacy (2) i PRO ──");
  await db.user.createMany({
    data: [
      { id: "u_qa_v91_free", email: "qa_v91_free@test.local", passwordHash: "x", locale: "ca", role: "USER", plan: "FREE", active: true, tokenVersion: 0 },
      { id: "u_qa_v91_prem1", email: "qa_v91_prem1@test.local", passwordHash: "x", locale: "ca", role: "USER", plan: "PREMIUM", active: true, tokenVersion: 0 },
      { id: "u_qa_v91_prem2", email: "qa_v91_prem2@test.local", passwordHash: "x", locale: "es", role: "USER", plan: "PREMIUM", active: true, tokenVersion: 0 },
      { id: "u_qa_v91_pro", email: "qa_v91_pro@test.local", passwordHash: "x", locale: "ca", role: "USER", plan: "PRO", active: true, tokenVersion: 0 },
    ],
  });
  const end = new Date(Date.now() + 20 * 86400 * 1000);
  await db.subscription.createMany({
    data: [
      { id: "s_qa_v91_prem1", userId: "u_qa_v91_prem1", plan: "PREMIUM", status: "active", currentPeriodEnd: end, demo: false },
      { id: "s_qa_v91_prem2", userId: "u_qa_v91_prem2", plan: "PREMIUM", status: "active", currentPeriodEnd: end, demo: false },
      { id: "s_qa_v91_pro", userId: "u_qa_v91_pro", plan: "PRO", status: "active", currentPeriodEnd: end, demo: false },
    ],
  });
  // fila PlanSetting PRO com producció: pdfEdifici=false (sobrescriptura antiga)
  await db.planSetting.upsert({
    where: { plan: "PRO" },
    create: { plan: "PRO", quotaMonth: -1, priceEur: 24.99, features: JSON.stringify({ pdfMunicipi: true, pdfEdifici: false, pdfMonth: 30, exportCsv: true }) },
    update: { quotaMonth: -1, priceEur: 24.99, features: JSON.stringify({ pdfMunicipi: true, pdfEdifici: false, pdfMonth: 30, exportCsv: true }) },
  });
  ok(true, "usuaris i dades de prova creats");

  console.log("── 2) executa EXACTAMENT les sentències de la migració v91 ──");
  ok(statements.length === 3, `la migració té exactament 3 statements (trobat ${statements.length})`);
  for (const st of statements) {
    await db.$executeRawUnsafe(st);
  }
  console.log("   (aplicada)");

  console.log("── 3) verificacions ──");
  const premiumRestants = await db.user.count({ where: { plan: "PREMIUM" } });
  ok(premiumRestants === 0, `cap usuari PREMIUM restant (0 esperat, hi ha ${premiumRestants})`);
  const proTotals = await db.user.count({ where: { plan: "PRO", id: { startsWith: "u_qa_v91" } } });
  ok(proTotals === 3, `3 usuaris de prova PRO (2 migrats + 1 de sempre; hi ha ${proTotals})`);
  const freeIntacte = await db.user.findUnique({ where: { id: "u_qa_v91_free" }, select: { plan: true } });
  ok(freeIntacte?.plan === "FREE", "l'usuari FREE NO s'ha tocat");
  const ev = await db.event.findUnique({ where: { id: "migration-v91-unificacio-plans" } });
  ok(!!ev && ev.type === "PLAN_MIGRATION", "Event PLAN_MIGRATION creat");
  const meta = ev ? (JSON.parse(ev.meta || "{}") as { from: string; to: string; count: number; ids: string[] }) : null;
  ok(meta?.from === "PREMIUM" && meta?.to === "PRO", `event: from PREMIUM to PRO`);
  ok(meta?.count === 2, `event: count 2 (capturat ABANS del canvi; hi ha ${meta?.count})`);
  ok(Array.isArray(meta?.ids) && meta!.ids.length === 2 && meta!.ids.includes("u_qa_v91_prem1") && meta!.ids.includes("u_qa_v91_prem2"), "event: els 2 IDs originals capturats (reversibilitat)");
  const proSetting = await db.planSetting.findUnique({ where: { plan: "PRO" } });
  const proFeats = proSetting ? (JSON.parse(proSetting.features || "{}") as Record<string, unknown>) : {};
  ok(proFeats.pdfEdifici === true, "PlanSetting PRO: pdfEdifici REACTIVAT (true) — decisió de Marc");
  ok(proFeats.pdfMonth === 30 && proFeats.exportCsv === true, "PlanSetting PRO: merge ADDITIU (pdfMonth 30 i exportCsv intactes)");
  const filaPremium = await db.planSetting.count({ where: { plan: "PREMIUM" } });
  console.log(`   (files PlanSetting PREMIUM presents: ${filaPremium} — la de producció queda arxivada, la del QA local no existia)`);
  const subsPrem = await db.subscription.count({ where: { id: { startsWith: "s_qa_v91" }, plan: "PREMIUM" } });
  ok(subsPrem === 2, "Subscriptions HISTÒRIQUES intactes (2 encara diuen PREMIUM — rastre auditable)");

  console.log("── 4) reexecució idempotent (no-op) ──");
  for (const st of statements) {
    await db.$executeRawUnsafe(st);
  }
  const ev2 = await db.event.findUnique({ where: { id: "migration-v91-unificacio-plans" } });
  const meta2 = ev2 ? (JSON.parse(ev2.meta || "{}") as { count: number }) : null;
  ok(meta2?.count === 2, `reexecució: l'Event conserva el count original (2; ara ${meta2?.count}) — no es duplica`);
  const proTotals2 = await db.user.count({ where: { plan: "PRO", id: { startsWith: "u_qa_v91" } } });
  ok(proTotals2 === 3, "reexecució: cap canvi addicional en usuaris");

  console.log("── 5) ROLLBACK documentat (només els IDs capturats) ──");
  await db.$executeRawUnsafe(`UPDATE "User" SET "plan" = 'PREMIUM'
    WHERE "id" IN (SELECT jsonb_array_elements_text((meta::jsonb)->'ids')
                  FROM "Event" WHERE "id" = 'migration-v91-unificacio-plans')`);
  const prem1 = await db.user.findUnique({ where: { id: "u_qa_v91_prem1" }, select: { plan: true } });
  const proDeSempre = await db.user.findUnique({ where: { id: "u_qa_v91_pro" }, select: { plan: true } });
  ok(prem1?.plan === "PREMIUM", "rollback: prem1 torna a PREMIUM");
  ok(proDeSempre?.plan === "PRO", "rollback: el PRO de sempre NO es toca (mai massiu)");

  console.log("── 6) tornem a aplicar (estat final coherent) + neteja ──");
  for (const st of statements) {
    await db.$executeRawUnsafe(st);
  }
  const prem1Final = await db.user.findUnique({ where: { id: "u_qa_v91_prem1" }, select: { plan: true } });
  ok(prem1Final?.plan === "PRO", "estat final: prem1 PRO");
  // syncUserPlan llegeix Subscription "PREMIUM" com a PRO (transició defensiva)
  const { syncUserPlan } = await import("../src/lib/plans");
  const sync = await syncUserPlan("u_qa_v91_prem1", { force: true });
  ok(sync === "PRO", `syncUserPlan: una Subscription «PREMIUM» vigent deriva PRO (torna ${sync})`);
  await db.subscription.deleteMany({ where: { id: { startsWith: "s_qa_v91" } } });
  await db.user.deleteMany({ where: { email: { startsWith: "qa_v91_" } } });
  // restaura la fila PRO del QA al default net per als següents passos
  await db.planSetting.update({
    where: { plan: "PRO" },
    data: { features: JSON.stringify({ pdfMunicipi: true, pdfEdifici: true, pdfMonth: 30, exportCsv: true, observatori: true, obsZonesMax: 10, obsVivendesMax: 10, obsComparacioMax: 5 }) },
  });
  console.log(`\n═══ QA BD v91: ${pass} PASS / ${fail} FAIL ═══`);
  await db.$disconnect();
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error("QA v91 ERROR:", e);
  process.exit(1);
});
