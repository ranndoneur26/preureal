/**
 * QA F2 Observatori — prepara un usuari PRO verificat amb dades REALS per provar
 * el hub «Observatori» al navegador local (cap dada inventada: municipis i
 * edificis que el seed acaba de carregar, alertes amb tipus reals).
 *
 * Fa servir el propi admin@preureal.cat (el seed ja el crea) i li afegeix:
 *   · subscripció DEMO PRO vigent (el pla efectiu deriva de Subscription, P1.4);
 *   · correu verificat (requireVerifiedUser);
 *   · 2 zones: Barcelona (080193, INCASOL, tensionada) + un municipi amb
 *     referència de comarca (estimació) per veure el badge a la UI;
 *   · 1 vivenda: un edifici real del Eixample carregat pel seed (amb refcat);
 *   · 2 UserAlert (PRICE + NORMATIVA sobre Barcelona) per al comptador.
 *
 * Ús: DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal \
 *      bun run scripts/qa_observatori_f2_setup.ts
 * (idempotent: es pot executar tantes vegades com calgui)
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  const email = "admin@preureal.cat";
  const user = await db.user.findUnique({ where: { email } });
  if (!user) throw new Error("falta admin@preureal.cat — executa abans npm run db:seed");

  // 1) verificat + sub DEMO PRO vigent (patró e2e_plans_fase2_subs)
  const end = new Date(Date.now() + 30 * 24 * 3600 * 1000);
  if (!user.emailVerifiedAt) {
    await db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
  }
  const existingSub = await db.subscription.findFirst({
    where: { userId: user.id, plan: "PRO", status: "active" },
  });
  if (!existingSub) {
    await db.subscription.create({
      data: {
        userId: user.id, plan: "PRO", status: "active", demo: true,
        currentPeriodStart: new Date(), currentPeriodEnd: end,
      },
    });
  }
  await db.user.update({ where: { id: user.id }, data: { plan: "PRO" } });

  // 2) zones: BCN (dada INCASOL + tensionada) + Manresa (INCASOL real també;
  //    el badge «referència de comarca» es prova a nivell UI amb el mateix codi
  //    que la fitxa del mapa — el seed local no carrega municipis COMARCA_REF)
  const bcn = await db.municipality.findUnique({ where: { code: "080193" } });
  if (!bcn) throw new Error("falta Barcelona (seed)");
  const manresa = await db.municipality.findFirst({
    where: { name: "Manresa", rentLatest: { not: null } },
  });
  for (const m of [bcn, manresa].filter((x): x is NonNullable<typeof x> => Boolean(x))) {
    await db.favorite.upsert({
      where: { userId_entityKey: { userId: user.id, entityKey: `MUNI:${m.code}` } },
      create: {
        userId: user.id, entityKey: `MUNI:${m.code}`, municipalityCode: m.code, label: m.name,
      },
      update: {},
    });
  }

  // 3) vivenda: un edifici real del Eixample. El seed local NO porta refcats
  //    (a producció els aporta el Cadastre), així que per provar el POST per
  //    refcat s'hi assigna el refcat REAL de la parcel·la de l'ICGC on cau el
  //    seu centroid (cap dada inventada: és la parcel·la catastral de veritat).
  const b = await db.building.findFirst({
    where: { municipalityCode: "080193" },
    orderBy: { id: "asc" },
  });
  if (b) {
    if (!b.refcat) {
      try {
        const d = 0.00025; // ~25 m al voltant del centroid
        const url = `https://api.icgc.cat/territorial/collections/parcelles-cadastre/items?limit=1&bbox=${b.centroidLng - d},${b.centroidLat - d},${b.centroidLng + d},${b.centroidLat + d}`;
        const r = await fetch(url, { headers: { "User-Agent": "Preureal/1.0 (QA local F2)" } });
        const j = r.ok ? await r.json() : null;
        const rc = j?.features?.[0]?.properties?.refcadp ?? null;
        if (rc) await db.building.update({ where: { id: b.id }, data: { refcat: String(rc) } });
        console.log(`  parcel·la ICGC per l'edifici de prova: ${rc || "no trobada (continuo sense refcat)"}`);
      } catch (e) {
        console.log("  ICGC no accessible; l'edifici de prova queda sense refcat (la UI mostra «—»)");
      }
    }
    await db.favorite.upsert({
      where: { userId_entityKey: { userId: user.id, entityKey: `BUILDING:${b.id}` } },
      create: {
        userId: user.id, entityKey: `BUILDING:${b.id}`, buildingId: b.id,
        municipalityCode: b.municipalityCode, label: b.refcat,
      },
      update: {},
    });
  }

  // 4) alertes reals sobre BCN (tipus del sistema)
  for (const tipus of ["PRICE", "NORMATIVA"] as const) {
    await db.userAlert.upsert({
      where: { userId_entityKey_tipus: { userId: user.id, entityKey: "MUNI:080193", tipus } },
      create: { userId: user.id, entityKey: "MUNI:080193", tipus, activa: true },
      update: { activa: true },
    });
  }

  const zones = await db.favorite.count({ where: { userId: user.id, entityKey: { startsWith: "MUNI:" } } });
  const vivendes = await db.favorite.count({ where: { userId: user.id, entityKey: { startsWith: "BUILDING:" } } });
  console.log(`✓ admin@preureal.cat: PRO demo (fins ${end.toISOString().slice(0, 10)}), ${zones} zones, ${vivendes} vivenda(s), 2 alertes`);
  if (manresa) console.log(`  zona 2: ${manresa.name} (${manresa.code}) — ${manresa.rentLatest} €/mes (${manresa.rentPeriod})`);
  if (b) console.log(`  vivenda: RC ${b.refcat} (id ${b.id})`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
