/**
 * QA D5 fase 2 — camí AMB FETS: simula un fet real de desembre (PriceAlertLog
 * BCN PRICE amb període 2025 dins del període 2026-12), regenera l'informe i
 * comprova que el resum executiu el cita amb status OK. Deixa la BD local
 * neta (esborra la prova després: l'informe torna a SENSE_NOVETATS real).
 */
import { PrismaClient } from "@prisma/client";
import { parseInformeSummary, periodeInforme } from "../src/lib/observatori-informe";
import { ensureMonthlyReport } from "../src/lib/observatori-generate";
import { buildMonthlyReportPdf } from "../src/lib/observatori-report";
import { writeFileSync } from "node:fs";

const db = new PrismaClient();

async function main() {
  const admin = await db.user.findUnique({ where: { email: "admin@preureal.cat" } });
  if (!admin) throw new Error("falta admin");
  const periode = periodeInforme(new Date());

  // neteja l'informe per regenerar-lo amb el fet (només local)
  await db.monthlyReport.deleteMany({ where: { userId: admin.id, period: periode } });
  await db.userNotification.deleteMany({ where: { userId: admin.id, kind: "INFORME", idempotencyKey: { contains: `:${periode}` } } });
  await db.emailLog.deleteMany({ where: { userId: admin.id, type: "INFORME", idempotencyKey: `informe:${admin.id}:${periode}` } });

  // fet REAL de desembre: la fila PRICE 2025 de BCN ja existeix (D4-QA, gener);
  // movem notifiedAt al 15-12 perquè caigui dins del període tancat (reversible)
  const upd = await db.priceAlertLog.updateMany({
    where: { userId: admin.id, entityKey: "MUNI:080193", kind: "PRICE", period: "2025" },
    data: { notifiedAt: new Date("2026-12-15T03:15:00Z") },
  });
  if (upd.count === 0) throw new Error("no hi ha fila PRICE 2025 per moure (executa abans el setup D4)");

  const r = await ensureMonthlyReport({ id: admin.id, email: admin.email, locale: admin.locale, plan: admin.plan }, periode);
  console.log(`creat=${r?.created} status=${r?.status} fets=${r?.fets} (esperat: status=OK fets=1)`);
  const row = await db.monthlyReport.findUnique({ where: { userId_period: { userId: admin.id, period: periode } } });
  const s = parseInformeSummary(row?.summaryJson ?? null);
  if (!s) throw new Error("summaryJson perdut");
  console.log("resum executiu amb fets:");
  s.resumExecutiu.forEach((l) => console.log(`    – ${l}`));
  console.log(`fet[0]: ${s.fets[0]?.kind} @ ${s.fets[0]?.label}: ${s.fets[0]?.detail}`);
  const bytes = await buildMonthlyReportPdf(s);
  writeFileSync("/tmp/qa_d5_informe_fets.pdf", bytes);
  console.log(`PDF amb fets: ${(bytes.length / 1024).toFixed(1)} KB → /tmp/qa_d5_informe_fets.pdf`);

  // restauració: torna la fila al seu notifiedAt real (gener) i regenera
  await db.priceAlertLog.updateMany({
    where: { userId: admin.id, entityKey: "MUNI:080193", kind: "PRICE", period: "2025" },
    data: { notifiedAt: new Date("2027-01-01T03:15:00Z") },
  });
  await db.monthlyReport.deleteMany({ where: { userId: admin.id, period: periode } });
  await db.userNotification.deleteMany({ where: { userId: admin.id, kind: "INFORME", idempotencyKey: { contains: `:${periode}` } } });
  await db.emailLog.deleteMany({ where: { userId: admin.id, type: "INFORME", idempotencyKey: `informe:${admin.id}:${periode}` } });
  const r2 = await ensureMonthlyReport({ id: admin.id, email: admin.email, locale: admin.locale, plan: admin.plan }, periode);
  console.log(`restaurat: status=${r2?.status} fets=${r2?.fets} (esperat: SENSE_NOVETATS fets=0)`);
}

main()
  .catch((e) => { console.error("QA D5 FASE 2 FALLAT:", e); process.exit(1); })
  .finally(() => db.$disconnect());
