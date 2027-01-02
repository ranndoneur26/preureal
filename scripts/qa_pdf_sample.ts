import { db } from "../src/lib/db";
import { buildOportunitatPdf } from "../src/lib/oportunitat-report";
import * as fs from "node:fs";
async function main() {
  const row = await db.opportunityScore.findUnique({
    where: { municipalityCode_period_methodologyVersion: { municipalityCode: "081136", period: "2025", methodologyVersion: "1.0" } },
  });
  if (!row) throw new Error("sense dades — executa recalc primer");
  const r = JSON.parse(row.resultJson);
  const muni = await db.municipality.findUnique({ where: { code: "081136" }, select: { code: true, name: true, comarca: true, province: true } });
  const bytes = await buildOportunitatPdf({
    locale: "ca",
    muni: { code: muni!.code, name: muni!.name, comarca: muni!.comarca, province: muni!.province },
    score: { ...r, period: row.period, methodologyVersion: row.methodologyVersion, computedAt: row.updatedAt.toISOString() },
    subscriberMasked: "qa***@preureal.cat",
    planLabel: "Pro Agents",
  });
  fs.mkdirSync("/tmp/render", { recursive: true });
  fs.writeFileSync("/home/z/my-project/download/preureal_oportunitat_manresa_PROVA.pdf", Buffer.from(bytes));
  console.log("PDF escrit:", bytes.length, "bytes");
  process.exit(0);
}
main();
