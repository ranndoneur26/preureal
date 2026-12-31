import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { observatoriLimitsForPlan } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/security";
import { normalizeRefcat, normalizeAlias, type ObsVivenda } from "@/lib/observatori";
import { fetchParcelByRefcat } from "@/lib/icgc";

/**
 * /api/observatori/vivendes — vivendes i edificis vigilats del hub (PRD §6).
 *
 * Les vivendes SÓN els Favorite "BUILDING:<id>" que ja existien (estrella del
 * mapa); el hub hi afegeix, sense duplicar res:
 *
 *  GET    ?— llista enriquida: Building (refcat, adreça/illa RTT, any) +
 *         Municipality (nom, preu vigent + període + font, tensió) + alias
 *         (Favorite.label, editable) + data d'incorporació. La fitxa separa
 *         visualment el DADA DE L'IMMOBLE dels indicadors MUNICIPALS (PRD §6:
 *         cap font oficial publica preu individual d'edifici — mai simular).
 *  POST   ?{ buildingId } o { refcat } — afegeix una vivenda:
 *         - buildingId: edifici conegut (flux del mapa);
 *         - refcat: mateixa cerca que /api/lookup-refcat (prefix RC14 contra
 *           la BD d'edificis RTT). Si la parcel·la existeix a l'ICGC però
 *           l'edifici no és a la cartografia RTT cachejada, es respon 404 amb
 *           coordenades + enllaç al mapa: NO s'inventa cap Building (regla
 *           del PRD; documentat a la limitació del informe F1).
 *         Límit: features.obsVivendesMax del pla (D3 pendent; default PRD 10),
 *         comprovat AQUÍ al servidor, mai només al client (PRD §10).
 *  PATCH  { entityKey, label } — alias editable de la vivenda (Favorite.label:
 *         el camp que ja existia; cap migració nova).
 *  DELETE ?key=BUILDING:<id> — elimina el favorit (where amb userId, PRD §12).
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

/** Llista enriquida (compartida per GET i POST per tornar l'estat nou). */
async function llista(userId: string): Promise<ObsVivenda[]> {
  const favorites = await db.favorite.findMany({
    where: { userId, entityKey: { startsWith: "BUILDING:" } },
    orderBy: { createdAt: "desc" },
    take: 50, // matalàs d'higiene per sobre del màxim del pla (10 amb D3 pendent)
    select: { entityKey: true, buildingId: true, label: true, createdAt: true },
  });
  const buildingIds = favorites
    .map((f) => f.buildingId)
    .filter((b): b is string => Boolean(b));
  const buildings = buildingIds.length
    ? await db.building.findMany({
        where: { id: { in: buildingIds } },
        select: {
          id: true, refcat: true, nom: true, municipalityCode: true,
          yearBuilt: true, centroidLat: true, centroidLng: true,
        },
      })
    : [];
  const bMap = new Map(buildings.map((b) => [b.id, b]));
  const munCodes = [...new Set(buildings.map((b) => b.municipalityCode).filter(Boolean))] as string[];
  const muns = munCodes.length
    ? await db.municipality.findMany({
        where: { code: { in: munCodes } },
        select: {
          code: true, name: true, comarca: true,
          rentLatest: true, rentPeriod: true, rentSource: true, isTense: true,
        },
      })
    : [];
  const munMap = new Map(muns.map((m) => [m.code, m]));

  return favorites.map((f) => {
    const b = f.buildingId ? bMap.get(f.buildingId) : undefined;
    const m = b?.municipalityCode ? munMap.get(b.municipalityCode) : undefined;
    return {
      entityKey: f.entityKey,
      buildingId: f.buildingId || "",
      alias: f.label,
      incorporada: f.createdAt.toISOString(),
      refcat: b?.refcat ?? null,
      adreca: b?.nom ?? null,
      anyConstruccio: b?.yearBuilt ?? null,
      municipi: m
        ? {
            code: m.code, name: m.name, comarca: m.comarca,
            rentLatest: m.rentLatest, rentPeriod: m.rentPeriod,
            rentSource: m.rentSource, isTense: m.isTense,
          }
        : null,
    };
  });
}

export async function GET() {
  const g = await gate();
  if (g.err) return g.err;
  const vivendes = await llista(g.user!.id);
  return NextResponse.json({ vivendes, limits: { vivendesMax: g.limits!.vivendesMax } });
}

export async function POST(req: Request) {
  const g = await gate();
  if (g.err) return g.err;
  const user = g.user!;
  const limits = g.limits!;
  const ip = clientIp(req);
  const rl = await rateLimit(`obs-vivendes:${user.id}:${ip}`, 20, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

  // Resol l'edifici: per id conegut O per referència catastral (prefix RC14,
  // exactament la mateixa cerca que /api/lookup-refcat).
  let buildingId: string | null = typeof body?.buildingId === "string" ? body.buildingId.slice(0, 40) : null;
  let refcatErr: { parcelLat: number; parcelLng: number } | null = null;
  if (!buildingId && body?.refcat !== undefined) {
    const rc = normalizeRefcat(body.refcat);
    if (!rc.ok) return NextResponse.json({ error: "BAD_REFCAT" }, { status: 400 });
    const found = await db.building.findFirst({
      where: { refcat: { startsWith: rc.rc14 } },
      select: { id: true },
    });
    if (found) buildingId = found.id;
    else {
      // La parcel·la existeix a l'ICGC però l'edifici no és a la cartografia
      // RTT cachejada → resposta honesta amb coordinades per obrir el mapa.
      // NO es crea cap Building inventat (regla del PRD).
      const parcel = await fetchParcelByRefcat(rc.refcat);
      refcatErr = parcel ? { parcelLat: parcel.centroidLat, parcelLng: parcel.centroidLng } : null;
    }
  }
  if (!buildingId) {
    return NextResponse.json(
      refcatErr
        ? {
            error: "REFCAT_NO_RTT",
            message:
              "La parcel·la existeix però l'edifici no és a la cartografia RTT carregada: obre'l al mapa (zoom 16+) i desa'l amb l'estrella.",
            parcelLat: refcatErr.parcelLat,
            parcelLng: refcatErr.parcelLng,
          }
        : { error: "NOT_FOUND", message: "Referència catastral o edifici no trobat." },
      { status: 404 }
    );
  }

  // Límit del pla, al servidor (PRD §10). Upsert amable: si ja el tenia, no
  // compta com a nova plaça ni dona error.
  const entityKey = `BUILDING:${buildingId}`;
  const existing = await db.favorite.findUnique({
    where: { userId_entityKey: { userId: user.id, entityKey } },
    select: { id: true },
  });
  if (!existing) {
    const count = await db.favorite.count({
      where: { userId: user.id, entityKey: { startsWith: "BUILDING:" } },
    });
    if (count >= limits.vivendesMax) {
      return NextResponse.json(
        { error: "OBS_VIVENDES_LIMIT", limit: limits.vivendesMax },
        { status: 400 }
      );
    }
  }

  const building = await db.building.findUnique({
    where: { id: buildingId },
    select: { refcat: true, municipalityCode: true },
  });
  if (!building) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  await db.favorite.upsert({
    where: { userId_entityKey: { userId: user.id, entityKey } },
    create: {
      userId: user.id,
      entityKey,
      buildingId,
      municipalityCode: building.municipalityCode,
      label: building.refcat || null, // alias inicial = refcat (editable amb PATCH)
    },
    update: {},
  });

  return NextResponse.json({ vivendes: await llista(user.id), limits: { vivendesMax: limits.vivendesMax } });
}

export async function PATCH(req: Request) {
  const g = await gate();
  if (g.err) return g.err;
  const user = g.user!;
  const rl = await rateLimit(`obs-alias:${user.id}`, 30, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const entityKey = typeof body?.entityKey === "string" ? body.entityKey.slice(0, 80) : "";
  if (!entityKey.startsWith("BUILDING:")) {
    return NextResponse.json({ error: "BAD_INPUT" }, { status: 400 });
  }
  const alias = normalizeAlias(body?.label);
  if (!alias.ok) return NextResponse.json({ error: "BAD_INPUT" }, { status: 400 });

  // where amb userId: l'alias d'una vivenda només el toca el seu propietari.
  const upd = await db.favorite.updateMany({
    where: { userId: user.id, entityKey },
    data: { label: alias.label },
  });
  if (upd.count === 0) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ ok: true, label: alias.label });
}

export async function DELETE(req: Request) {
  const g = await gate();
  if (g.err) return g.err;
  const key = new URL(req.url).searchParams.get("key") || "";
  if (!key.startsWith("BUILDING:") || key.length > 80) {
    return NextResponse.json({ error: "BAD_INPUT" }, { status: 400 });
  }
  const del = await db.favorite.deleteMany({ where: { userId: g.user!.id, entityKey: key } });
  if (del.count === 0) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
