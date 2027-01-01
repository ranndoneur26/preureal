/**
 * QA D5 (Observatori) — comprovació E2E contra la BD local:
 *  · estat de municipis/usuaris/favorits/logs;
 *  · genera l'informe del mes tancat per a l'admin (via ensureMonthlyReport,
 *    el MATEIX codi que la ruta i el cron fan servir) i en valida el contingut;
 *  · verifica notificació in-app + correu a l'outbox (sandbox «logged»);
 *  · regenera el PDF des del summaryJson i en comprova la mida.
 *
 * Ús: DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal \
 *      bun run scripts/qa_observatori_d5_check.ts
 */
import { PrismaClient } from "@prisma/client";
import { parseInformeSummary, periodeInforme, periodeLabel } from "../src/lib/observatori-informe";
import { ensureMonthlyReport } from "../src/lib/observatori-generate";
import { buildMonthlyReportPdf } from "../src/lib/observatori-report";
import { writeFileSync } from "node:fs";

const db = new PrismaClient();

async function main() {
  const munis = await db.municipality.count();
  const ambRent = await db.municipality.count({ where: { rentLatest: { not: null } } });
  const admin = await db.user.findUnique({ where: { email: "admin@preureal.cat" } });
  console.log(`municipis: ${munis} (amb lloguer: ${ambRent}) · admin: ${admin ? admin.email + " pla " + admin.plan : "FALTA"}`);
  if (!admin) throw new Error("falta admin — executa el seed");

  const favs = await db.favorite.count({ where: { userId: admin.id } });
  const fets = await db.priceAlertLog.count({ where: { userId: admin.id } });
  console.log(`favorits de l'admin: ${favs} · fets històrics (PriceAlertLog): ${fets}`);

  const periode = periodeInforme(new Date());
  console.log(`\n── generant informe ${periode} (mes tancat) per ${admin.email} ──`);
  const r = await ensureMonthlyReport(
    { id: admin.id, email: admin.email, locale: admin.locale, plan: admin.plan },
    periode
  );
  if (!r) {
    console.log("CAP INFORME: l'usuari no vigila res (res esperat si no hi ha favorits)");
  } else {
    console.log(`creat=${r.created} status=${r.status} zones=${r.zones} vivendes=${r.vivendes} fets=${r.fets}`);
  }

  const row = await db.monthlyReport.findUnique({
    where: { userId_period: { userId: admin.id, period: periode } },
  });
  if (row) {
    const s = parseInformeSummary(row.summaryJson);
    console.log(`\nsummaryJson vàlid: ${s ? "SÍ" : "NO"}`);
    if (s) {
      console.log(`· títol: ${periodeLabel(s.periode, s.locale)} · lloguerMitja: ${s.lloguerMitja}`);
      console.log(`· resum executiu:`);
      s.resumExecutiu.forEach((l) => console.log(`    – ${l}`));
      console.log(`· zones: ${s.zones.map((z) => `${z.name} (${z.rentLatest ?? "—"}€, ${z.isTense ? "tensada" : "no tensada"})`).join(" · ")}`);
      console.log(`· fets: ${s.fets.map((f) => `${f.kind}@${f.label}`).join(" · ") || "cap"} · anterior: ${s.anterior ? s.anterior.periode : "cap"}`);
      const bytes = await buildMonthlyReportPdf(s);
      writeFileSync("/tmp/qa_d5_informe.pdf", bytes);
      console.log(`\nPDF regenerat: ${(bytes.length / 1024).toFixed(1)} KB → /tmp/qa_d5_informe.pdf`);
    }
  }

  const notif = await db.userNotification.findFirst({
    where: { userId: admin.id, kind: "INFORME" },
    orderBy: { createdAt: "desc" },
  });
  console.log(`\nnotificació INFORME: ${notif ? `ok (${notif.idempotencyKey}) url=${notif.url}` : "CAP (error si s'esperava)"}`);
  const mail = await db.emailLog.findFirst({
    where: { userId: admin.id, type: "INFORME" },
    orderBy: { createdAt: "desc" },
  });
  console.log(`correu outbox: ${mail ? `ok (${mail.status}) key=${mail.idempotencyKey}` : "CAP"}`);

  // idempotència: reexecutar no duplica res
  const r2 = await ensureMonthlyReport(
    { id: admin.id, email: admin.email, locale: admin.locale, plan: admin.plan },
    periode
  );
  const total = await db.monthlyReport.count({ where: { userId: admin.id, period: periode } });
  console.log(`\nreexecució: creat=${r2?.created} · files totals per ${periode}: ${total} (ha de ser 1)`);
}

main()
  .catch((e) => { console.error("QA D5 FALLAT:", e); process.exit(1); })
  .finally(() => db.$disconnect());
