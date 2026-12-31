import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { observatoriLimitsForPlan } from "@/lib/plans";

/**
 * GET /api/observatori/zones — «Les meves zones vigilades» del hub (PRD §3).
 *
 * Les zones són els Favorite "MUNI:<code>" que JA EXISTEIXEN (estrella del mapa,
 * funcionalitat Premium viva — aquí no es dupliquen, es LLEGEIXEN igual que
 * /api/favorites però enriquides amb el que la targeta del hub necessita:
 *  - municipi: nom, comarca, slug (enllaç públic /lloguer/[slug]), preu
 *    vigent + període + font (rentSource: "INCASOL" | "COMARCA_REF" |
 *    "SENSE_DADA" — la UI marca la referència de comarca com a estimació,
 *    exactament com fa la fitxa del mapa) i zona tensionada;
 *  - alertesActives: quantes UserAlert (PRICE|TENSE|NORMATIVA) vigila aquesta
 *    zona — una sola query groupBy, mai N queries.
 * F3 hi afegirà variacions entre períodes comparables i mini-sèries; F2 només
 * mostra el que ja és cert avui (regla del PRD: cap dada inventada).
 *
 * DELETE /api/observatori/zones?key=MUNI:080193 — elimina la zona (mateix
 * efecte que esborrar el preferit: ÉS el mateix Favorite; where sempre amb
 * userId → aïllament entre usuaris, PRD §12).
 */
async function gate() {
  let user;
  try {
    user = await requireVerifiedUser();
  } catch (e) {
    if (isEmailNotVerifiedError(e)) {
      return { err: NextResponse.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 403 }) };
    }
    return { err: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  }
  const plan = (user.plan as "FREE" | "PREMIUM" | "PRO") || "FREE";
  const limits = await observatoriLimitsForPlan(plan);
  if (!limits.allowed) {
    return { err: NextResponse.json({ error: "PLAN_REQUIRED", plan: "PRO" }, { status: 403 }) };
  }
  return { user, limits };
}

export async function GET() {
  const g = await gate();
  if (g.err) return g.err;

  const favorites = await db.favorite.findMany({
    where: { userId: g.user!.id, entityKey: { startsWith: "MUNI:" } },
    orderBy: { createdAt: "desc" },
    take: 50, // límit d'higiene: el màxim del pla és 10 (D3); 50 és el matalàs
    select: {
      entityKey: true,
      municipalityCode: true,
      label: true,
      createdAt: true,
      alertPct: true,
    },
  });

  const codes = favorites
    .map((f) => f.municipalityCode)
    .filter((c): c is string => Boolean(c));
  const muns = codes.length
    ? await db.municipality.findMany({
        where: { code: { in: codes } },
        select: {
          code: true, name: true, comarca: true, slug: true,
          rentLatest: true, rentPeriod: true, rentSource: true, isTense: true, tenseList: true,
          contractsLatest: true,
        },
      })
    : [];
  const alertesPerZona = await db.userAlert.groupBy({
    by: ["entityKey"],
    where: { userId: g.user!.id, activa: true, entityKey: { startsWith: "MUNI:" } },
    _count: { _all: true },
  });
  const munMap = new Map(muns.map((m) => [m.code, m]));
  const alertMap = new Map(alertesPerZona.map((a) => [a.entityKey, a._count._all]));

  const zones = favorites.map((f) => {
    const m = f.municipalityCode ? munMap.get(f.municipalityCode) : undefined;
    return {
      entityKey: f.entityKey,
      incorporada: f.createdAt, // data de vigilància (PRD §3)
      municipi: m
        ? {
            code: m.code,
            name: m.name,
            comarca: m.comarca,
            slug: m.slug,
            isTense: m.isTense,
            tenseList: m.tenseList,
            rentLatest: m.rentLatest,
            rentPeriod: m.rentPeriod,
            rentSource: m.rentSource,
            contractsLatest: m.contractsLatest,
          }
        : null, // municipi desaparegut de la BD (p. ex. fusió municipal): honest
      alertesActives: alertMap.get(f.entityKey) ?? 0,
      alertPct: f.alertPct, // llindar del favorit v37 (el manté la pestanya Preferits)
    };
  });

  return NextResponse.json({ zones, limits: { zonesMax: g.limits!.zonesMax } });
}

export async function DELETE(req: Request) {
  const g = await gate();
  if (g.err) return g.err;
  const key = new URL(req.url).searchParams.get("key") || "";
  if (!key.startsWith("MUNI:") || key.length > 80) {
    return NextResponse.json({ error: "BAD_INPUT" }, { status: 400 });
  }
  // where amb userId: mai es toca el favorit d'un altre usuari (PRD §12).
  const del = await db.favorite.deleteMany({ where: { userId: g.user!.id, entityKey: key } });
  if (del.count === 0) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
