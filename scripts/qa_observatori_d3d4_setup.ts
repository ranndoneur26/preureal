/**
 * QA D3+D4 Observatori — prepara l'escenari complet per provar al navegador:
 *
 * D3 (límits 10/10/5):
 *  · ompla les zones del PRO fins a 10/10 (municipis REALS amb dada, mai inventats);
 *  · usuari premium@preureal.cat amb 11 zones (red line: el favorit publicat
 *    Premium és IL·LIMITAT — cap topall sense features.observatori).
 *
 * D4 (canal in-app):
 *  · baselines de PriceAlertLog que el cron detectarà com a CANVI REAL:
 *    - PRICE sobre BCN amb període "2024" (el vigent és 2025 → avança) ;
 *    - TENSE sobre BCN amb estat 0 (BCN ÉS tensionada → canvi d'estat);
 *  · neteja les notificacions/treball previ de l'admin perquè el QA sigui
 *    repetible (idempotent), mantenint zones/vivendes/alertes del F2 setup.
 *
 * Ús: DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal \
 *      bun run scripts/qa_observatori_d3d4_setup.ts
 */
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();

async function main() {
  const email = "admin@preureal.cat";
  const user = await db.user.findUnique({ where: { email } });
  if (!user) throw new Error("falta admin@preureal.cat — executa abans qa_observatori_f2_setup.ts");

  // ── D3: zones fins a 10/10 amb municipis reals amb dada ──
  const ja = await db.favorite.findMany({
    where: { userId: user.id, entityKey: { startsWith: "MUNI:" } },
    select: { municipalityCode: true },
  });
  // Set<string> estricte (municipalityCode és String? a Favorite): filter(Boolean)
  // no estreny el tipus per TS i el client Prisma regenerat exigeix string[] a notIn.
  const tenen = new Set(ja.flatMap((f) => (f.municipalityCode !== null ? [f.municipalityCode] : [])));
  const falta = 10 - ja.length;
  if (falta > 0) {
    const mes = await db.municipality.findMany({
      where: { code: { notIn: [...tenen] }, rentLatest: { not: null } },
      orderBy: { code: "asc" },
      take: falta,
      select: { code: true, name: true },
    });
    for (const m of mes) {
      await db.favorite.upsert({
        where: { userId_entityKey: { userId: user.id, entityKey: `MUNI:${m.code}` } },
        create: { userId: user.id, entityKey: `MUNI:${m.code}`, municipalityCode: m.code, label: m.name },
        update: {},
      });
    }
    console.log(`  zones afegides: ${mes.map((m) => m.name).join(", ")}`);
  }

  // ── D4: baselines perquè el cron detecti canvis REALS (repetible) ──
  await db.userNotification.deleteMany({ where: { userId: user.id } });
  await db.priceAlertLog.deleteMany({ where: { userId: user.id, entityKey: "MUNI:080193", kind: { in: ["PRICE", "TENSE"] } } });
  const avui = new Date().toISOString().slice(0, 10);
  await db.emailLog.deleteMany({ where: { userId: user.id, type: "ALERT", idempotencyKey: `alertes:${user.id}:${avui}` } });
  // el F2 setup deixa PRICE+NORMATIVA; el D4 prova també TENSE (canvi d'estat)
  await db.userAlert.upsert({
    where: { userId_entityKey_tipus: { userId: user.id, entityKey: "MUNI:080193", tipus: "TENSE" } },
    create: { userId: user.id, entityKey: "MUNI:080193", tipus: "TENSE", activa: true },
    update: { activa: true },
  });

  const bcn = await db.municipality.findUnique({ where: { code: "080193" }, select: { rentPeriod: true, rentLatest: true } });
  if (!bcn?.rentPeriod) throw new Error("BCN sense rentPeriod — executa el seed");
  // PRICE: el període previ és "un any menys" que el vigent → el cron hi veu un avançament real
  const prevPeriod = String(Number(bcn.rentPeriod.slice(0, 4)) - 1) + bcn.rentPeriod.slice(4);
  await db.priceAlertLog.create({
    data: { userId: user.id, entityKey: "MUNI:080193", kind: "PRICE", period: prevPeriod, newValue: (bcn.rentLatest ?? 1000) * 0.95 },
  });
  // TENSE: estat previ 0 (no tensionada) i BCN ÉS tensionada → el cron hi veu un canvi d'estat real
  await db.priceAlertLog.create({
    data: { userId: user.id, entityKey: "MUNI:080193", kind: "TENSE", period: "DOGC 19-10-2026#0", newValue: 0 },
  });
  console.log(`  baselines D4: PRICE ${prevPeriod} → ${bcn.rentPeriod} · TENSE 0 → 1 (BCN tensionada)`);

  // ── D3 red line: PREMIUM amb 11 zones (favorits publicats il·limitats) ──
  const bcrypt = (await import("bcryptjs")).default;
  let prem = await db.user.findUnique({ where: { email: "premium@preureal.cat" } });
  if (!prem) {
    prem = await db.user.create({
      data: { email: "premium@preureal.cat", passwordHash: bcrypt.hashSync("provapremium1", 10), emailVerifiedAt: new Date(), plan: "PREMIUM" },
    });
  } else {
    await db.user.update({ where: { id: prem.id }, data: { emailVerifiedAt: new Date(), plan: "PREMIUM" } });
  }
  await db.subscription.deleteMany({ where: { userId: prem.id, plan: "PREMIUM", demo: true } });
  await db.subscription.create({
    data: { userId: prem.id, plan: "PREMIUM", status: "active", demo: true, currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000) },
  });
  const munis11 = await db.municipality.findMany({ where: { rentLatest: { not: null } }, orderBy: { code: "asc" }, take: 12, select: { code: true, name: true } });
  for (const m of munis11.slice(0, 11)) {
    await db.favorite.upsert({
      where: { userId_entityKey: { userId: prem.id, entityKey: `MUNI:${m.code}` } },
      create: { userId: prem.id, entityKey: `MUNI:${m.code}`, municipalityCode: m.code, label: m.name },
      update: {},
    });
  }
  console.log(`  premium@preureal.cat: PREMIUM demo amb ${Math.min(11, munis11.length)} zones (il·limitat, red line D3)`);

  const zones = await db.favorite.count({ where: { userId: user.id, entityKey: { startsWith: "MUNI:" } } });
  const premZones = await db.favorite.count({ where: { userId: prem.id, entityKey: { startsWith: "MUNI:" } } });
  console.log(`✓ admin PRO: ${zones}/10 zones · premium: ${premZones} zones · baselines sembrades`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
