/**
 * FASE 0 — AUDITORÍA «Detector de Oportunidades de Captación por Municipio»
 *
 * Sondeig de COBERTURA REAL de dades al PG local del sandbox (snapshot real
 * de producció amb els 947 municipis). NOMÉS SELECT: cap escriptura.
 *
 * Executar:
 *   DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal \
 *   bun scripts/auditoria_fase0_detector_pg.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function pct(n: number, d: number): string {
  if (!d) return "0 %";
  return `${Math.round((n / d) * 1000) / 10} %`;
}

async function main() {
  const total = await db.municipality.count();
  console.log(`\n=== Municipality (total ${total}) ===`);

  // 1. Cobertura per rentSource
  const bySource = await db.municipality.groupBy({ by: ["rentSource"], _count: { _all: true } });
  console.log("\n[rentSource]");
  for (const r of bySource) console.log(`  ${r.rentSource ?? "NULL"}: ${r._count._all}`);

  // 2. rentLatest / rentPrevYear / rentHistory / contractsLatest / comarcaRef
  const [withRent, withPrev, withHistory, withContracts, withComarcaRef, withBoundary, withSlug, ineCode] =
    await Promise.all([
      db.municipality.count({ where: { rentLatest: { not: null } } }),
      db.municipality.count({ where: { rentPrevYear: { not: null } } }),
      db.municipality.count({ where: { rentHistory: { not: null } } }),
      db.municipality.count({ where: { contractsLatest: { not: null } } }),
      db.municipality.count({ where: { comarcaRefLatest: { not: null } } }),
      db.municipality.count({ where: { boundary: { not: null } } }),
      db.municipality.count({ where: { slug: { not: null } } }),
      db.municipality.count({ where: { ineCode: { not: null } } }),
    ]);
  console.log("\n[cobertura Municipality]");
  console.log(`  rentLatest:      ${withRent} (${pct(withRent, total)})`);
  console.log(`  rentPrevYear:   ${withPrev} (${pct(withPrev, total)})`);
  console.log(`  rentHistory:    ${withHistory} (${pct(withHistory, total)})`);
  console.log(`  contractsLatest:${withContracts} (${pct(withContracts, total)})`);
  console.log(`  comarcaRef:     ${withComarcaRef} (${pct(withComarcaRef, total)})`);
  console.log(`  boundary (GeoJSON): ${withBoundary} (${pct(withBoundary, total)})`);
  console.log(`  slug:           ${withSlug} (${pct(withSlug, total)})`);
  console.log(`  ineCode:        ${ineCode} (${pct(ineCode, total)})`);

  // 3. Periods vigents
  const byPeriod = await db.municipality.groupBy({ by: ["rentPeriod"], _count: { _all: true }, orderBy: { rentPeriod: "asc" } });
  console.log("\n[rentPeriod vigent]");
  for (const r of byPeriod) console.log(`  ${r.rentPeriod ?? "NULL"}: ${r._count._all}`);
  const byPrevPeriod = await db.municipality.groupBy({ by: ["rentPrevPeriod"], _count: { _all: true }, orderBy: { rentPrevPeriod: "asc" } });
  console.log("[rentPrevPeriod]");
  for (const r of byPrevPeriod.slice(0, 8)) console.log(`  ${r.rentPrevPeriod ?? "NULL"}: ${r._count._all}`);

  // 4. Tensió
  const [tense, tenseA, tenseC] = await Promise.all([
    db.municipality.count({ where: { isTense: true } }),
    db.municipality.count({ where: { tenseList: "A" } }),
    db.municipality.count({ where: { tenseList: "C" } }),
  ]);
  console.log(`\n[tensió] isTense=${tense} · llista A=${tenseA} · llista C=${tenseC}`);

  // 5. Perfil de rentHistory: municipis amb >=2 punts (per evolució) i salts
  const histRows = await db.municipality.findMany({
    select: { code: true, rentHistory: true },
    where: { rentHistory: { not: null } },
  });
  let h2 = 0, h5 = 0, h10 = 0, hMax = 0;
  for (const r of histRows) {
    try {
      const h = JSON.parse(r.rentHistory!);
      const n = Object.keys(h).length;
      if (n >= 2) h2++;
      if (n >= 5) h5++;
      if (n >= 10) h10++;
      if (n > hMax) hMax = n;
    } catch {}
  }
  console.log(`\n[rentHistory profunditat] >=2 anys: ${h2} · >=5: ${h5} · >=10: ${h10} · màxim: ${hMax}`);

  // 6. Building (parc / fiances per edifici)
  const [buildings, bWithMuni, bWithRent, bWithYear, bWithRefcat] = await Promise.all([
    db.building.count(),
    db.building.count({ where: { municipalityCode: { not: null } } }),
    db.building.count({ where: { avgRentEurMonth: { not: null } } }),
    db.building.count({ where: { yearBuilt: { not: null } } }),
    db.building.count({ where: { refcat: { not: null } } }),
  ]);
  const bSources = await db.building.groupBy({ by: ["source"], _count: { _all: true } });
  console.log(`\n[Building] total=${buildings} · amb municipi=${bWithMuni} · avgRent=${bWithRent} (${pct(bWithRent, buildings)}) · yearBuilt=${bWithYear} (${pct(bWithYear, buildings)}) · refcat=${bWithRefcat}`);
  for (const s of bSources) console.log(`  source ${s.source}: ${s._count._all}`);
  // municipis DISTINCT amb edificis amb renta
  const bMunis = await db.building.findMany({
    where: { avgRentEurMonth: { not: null }, municipalityCode: { not: null } },
    distinct: ["municipalityCode"],
    select: { municipalityCode: true },
  });
  console.log(`  municipis amb edificis avgRent: ${bMunis.length}`);

  // 7. StatObservation (INE)
  const [fonts, perVarGeo] = await Promise.all([
    db.dataSource.findMany(),
    db.statObservation.groupBy({ by: ["sourceId", "variable", "geoLevel"], _count: { _all: true } }),
  ]);
  const codeById = new Map(fonts.map((f) => [f.id, f.code]));
  console.log(`\n[DataSource] ${fonts.length} fonts:`);
  for (const f of fonts) console.log(`  ${f.code} (${f.institution}) unitat=${f.unit} periode=${f.periodicity} actualitzat=${f.updatedAt.toISOString().slice(0, 10)}`);
  console.log(`\n[StatObservation] ${perVarGeo.reduce((a, g) => a + g._count._all, 0)} observacions:`);

  for (const g of perVarGeo) {
    const srcCode = codeById.get(g.sourceId) || g.sourceId;
    console.log(`  ${srcCode} · ${g.variable} · ${g.geoLevel}: ${g._count._all}`);
  }
  // períodes disponibles per variable clau
  const perVar = await db.statObservation.groupBy({ by: ["variable", "period"], _count: { _all: true }, orderBy: { period: "asc" } });
  const byVar = new Map<string, string[]>();
  for (const r of perVar) {
    if (!byVar.has(r.variable)) byVar.set(r.variable, []);
    byVar.get(r.variable)!.push(`${r.period}(${r._count._all})`);
  }
  console.log("\n[períodes per variable]");
  for (const [v, ps] of byVar) console.log(`  ${v}: ${ps.join(", ")}`);
  // municipis amb IPVA / renda
  const [ipvaMunis, rendaMunis] = await Promise.all([
    db.statObservation.findMany({ where: { variable: "IPVA_INDICE", geoLevel: "MUNI" }, distinct: ["geoCode"], select: { geoCode: true } }),
    db.statObservation.findMany({ where: { variable: "RENTA_NETA_MEDIA_HOGAR", geoLevel: "MUNI" }, distinct: ["geoCode"], select: { geoCode: true } }),
  ]);
  console.log(`\n[municipis INE] IPVA=${ipvaMunis.length} · renda llar=${rendaMunis.length}`);

  // 8. RentalShareObservation
  const [rsTotal, rsStatus, rsMunis] = await Promise.all([
    db.rentalShareObservation.count(),
    db.rentalShareObservation.groupBy({ by: ["dataStatus"], _count: { _all: true } }),
    db.rentalShareObservation.findMany({ distinct: ["municipalityCode"], select: { municipalityCode: true } }),
  ]);
  console.log(`\n[RentalShareObservation] files=${rsTotal} · municipis DISTINCT=${rsMunis.length}`);
  for (const s of rsStatus) console.log(`  dataStatus ${s.dataStatus}: ${s._count._all}`);
  const rsRef = await db.rentalShareObservation.groupBy({ by: ["referenceKey"], _count: { _all: true } });
  for (const r of rsRef) console.log(`  referenceKey ${r.referenceKey}: ${r._count._all}`);
  const rsMeth = await db.rentalShareObservation.groupBy({ by: ["methodologyVersion"], _count: { _all: true } });
  for (const m of rsMeth) console.log(`  methodologyVersion ${m.methodologyVersion}: ${m._count._all}`);

  // 9. ImportRun (fresca de fonts)
  const runs = await db.importRun.findMany({ orderBy: { createdAt: "desc" }, take: 25, select: { source: true, status: true, rowsTotal: true, createdAt: true } });
  console.log("\n[ImportRun últimes 25]");
  for (const r of runs) console.log(`  ${r.source} · ${r.status} · rows=${r.rowsTotal} · ${r.createdAt.toISOString().slice(0, 10)}`);

  // 10. Municipis SENSE cobertura suficient per classificar:
  //     ni INCASOL ni COMARCA_REF (SENSE_DADA o rentLatest null)
  const noData = await db.municipality.count({
    where: { OR: [{ rentSource: "SENSE_DADA" }, { rentSource: null }, { rentLatest: null, comarcaRefLatest: null }] },
  });
  const onlyComarca = await db.municipality.count({ where: { rentSource: "COMARCA_REF" } });
  console.log(`\n[classificabilitat] INCASOL directe=${total - noData - onlyComarca > 0 ? total - onlyComarca - noData : "?"} · només ref comarca=${onlyComarca} · sense dada=${noData}`);
  // composició: quantes comarques i províncies
  const [comarques, provs] = await Promise.all([
    db.municipality.groupBy({ by: ["comarca"], _count: { _all: true } }),
    db.municipality.groupBy({ by: ["province"], _count: { _all: true } }),
  ]);
  console.log(`\n[territori] comarques=${comarques.length} · províncies=${provs.length}`);
  for (const p of provs) console.log(`  ${p.province}: ${p._count._all}`);
  const comNull = comarques.find((c) => c.comarca === null);
  console.log(`  municipis sense comarca: ${comNull?._count._all ?? 0}`);

  // 11. contractsLatest: distribució (volum mínim)
  const cRows = await db.municipality.findMany({
    where: { contractsLatest: { not: null } },
    select: { contractsLatest: true },
    orderBy: { contractsLatest: "asc" },
  });
  const vals = cRows.map((r) => r.contractsLatest!).filter((v) => v > 0);
  if (vals.length > 0) {
    const q = (p: number) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))];
    console.log(`\n[contractsLatest] n=${vals.length} · P25=${q(0.25)} · mediana=${q(0.5)} · P75=${q(0.75)} · màxim=${vals[vals.length - 1]} · <10 contractes=${vals.filter((v) => v < 10).length} · <30=${vals.filter((v) => v < 30).length}`);
  }

  // 12. Favorites/alertes existents (integració Observatori)
  const [favsMuni, alerts, notifs] = await Promise.all([
    db.favorite.count({ where: { entityKey: { startsWith: "MUNI:" } } }),
    db.userAlert.count(),
    db.userNotification.count(),
  ]);
  console.log(`\n[Observatori avui] favorites MUNI=${favsMuni} · UserAlert=${alerts} · UserNotification=${notifs}`);

  // 13. PlanSetting vigent
  const ps = await db.planSetting.findMany();
  console.log("\n[PlanSetting]");
  for (const p of ps) console.log(`  ${p.plan} · quota=${p.quotaMonth} · preu=${p.priceEur} · features=${(p.features ?? "").slice(0, 220)}…`);
}

main()
  .catch((e) => {
    console.error("FATAL", e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
