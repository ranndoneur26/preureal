import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { planAllows, normalizePlan } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import {
  yieldCalc,
  variationPct,
  effectiveRent,
  buildCompareRow,
  parseSimuladorBody,
  EXAMPLE,
  MAX_COMPARE,
  type CompareRow,
} from "@/lib/simulador-inversio";

/**
 * POST /api/simulador — v92 Simulador d'inversió inmobiliària (mòdul PRO).
 *
 * Dues maneres d'obtenir la renta (la resta és aritmètica pura del client amb
 * la MATEIXA funció yieldCalc, així el que es veu és el que es cobra):
 *  - Mode MANUAL: l'usuari introdueix la renta mensual estimada (cas de la
 *    mostra, dades hipotètiques — cap crida fa falta, però la ruta ho admet
 *    per tenir UNA sola font de càlcul).
 *  - Mode MUNICIPAL: sense renta manual, amb municipalityCode — la renta és
 *    la REGISTRADA oficialment (fiances Incasòl; si el municipi no publica
 *    mostra, referència de comarca marcada com a estimació; si res, 422
 *    honest, com la valoració).
 *  - Comparativa (compareCodes, fins a MAX_COMPARE): la MATEIXA inversió de
 *    l'usuari amb la renta oficial de cada municipi → files amb yield de
 *    referència, ordenades per yield neta. Municipis sense dada: fila amb
 *    rent null (mai zeros inventats).
 *
 * Gating server-side complet (PRD del pla): sessió + correu verificat + flag
 * simuladorInversio (Pro Agents; editable des de l'admin via PlanSetting).
 *
 * BASE DE DADES: NOMÉS LECTURES de Municipality. Cap escriptura (restricció
 * de l'encàrrec): cap Event, cap quota (el càlcul és aritmètica pura i barata,
 * amb rate-limit per usuari), cap emmagatzematge de simulacions.
 */

const MUNI_SELECT = {
  code: true,
  name: true,
  comarca: true,
  province: true,
  rentLatest: true,
  rentPeriod: true,
  rentPrevYear: true,
  rentPrevPeriod: true,
  contractsLatest: true,
  comarcaRefLatest: true,
  comarcaRefPeriod: true,
  rentSource: true,
  isTense: true,
} as const;

export async function POST(req: Request) {
  let user;
  try {
    user = await requireVerifiedUser();
  } catch (e) {
    if (isEmailNotVerifiedError(e)) {
      return NextResponse.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 403 });
    }
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const rl = await rateLimit(`simulador:${user.id}`, 30, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const plan = normalizePlan(user.plan);
  if (!(await planAllows(plan, "simuladorInversio"))) {
    return NextResponse.json({ error: "PLAN_REQUIRED", plan: "PRO" }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "BAD_JSON", message: "El cos de la petició no és JSON vàlid." }, { status: 400 });
  }
  const parsed = parseSimuladorBody(raw);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, message: parsed.message }, { status: 400 });
  }
  const body = parsed.value;

  // ---- municipi principal (mode oficial): renta registrada ----
  let municipality: {
    code: string;
    name: string;
    comarca: string | null;
    province: string | null;
    rent: number | null;
    rentPeriod: string | null;
    isComarcaRef: boolean;
    variationPct: number | null;
    rentPrevPeriod: string | null;
    contracts: number | null;
    rentSource: string | null;
    isTense: boolean;
  } | null = null;
  let monthlyRent = body.monthlyRent;
  let rentMode: "MANUAL" | "MUNICIPAL" = "MANUAL";
  let rentIsComarcaRef = false;

  if (body.municipalityCode) {
    const mun = await db.municipality.findUnique({
      where: { code: body.municipalityCode },
      select: MUNI_SELECT,
    });
    if (!mun) return NextResponse.json({ error: "MUNICIPALITY_NOT_FOUND" }, { status: 404 });
    const [officialRent, isRef] = effectiveRent(mun);
    municipality = {
      code: mun.code,
      name: mun.name,
      comarca: mun.comarca,
      province: mun.province,
      rent: officialRent,
      rentPeriod: isRef ? mun.comarcaRefPeriod : mun.rentPeriod,
      isComarcaRef: isRef,
      variationPct: variationPct(mun.rentLatest, mun.rentPrevYear),
      rentPrevPeriod: mun.rentPrevPeriod,
      contracts: mun.contractsLatest,
      rentSource: mun.rentSource,
      isTense: Boolean(mun.isTense),
    };
    if (monthlyRent == null) {
      // mode oficial: la renta la mana la dada registrada
      if (officialRent == null) {
        return NextResponse.json(
          {
            error: "NO_DATA",
            message:
              "Aquest municipi no té cap dada oficial de renta registrada (ni fiança municipal ni referència de comarca): no es pot calcular la yield de referència sense inventar dades. Pots introduir la renta mensual a mà per simular igualment.",
          },
          { status: 422 },
        );
      }
      monthlyRent = officialRent;
      rentMode = "MUNICIPAL";
      rentIsComarcaRef = isRef;
    }
  }

  const calc = yieldCalc({
    purchasePrice: body.purchasePrice,
    monthlyRent: monthlyRent ?? 0,
    renovation: body.renovation,
    annualExpenses: body.annualExpenses,
  });

  // ---- comparativa: mateixa inversió, renta oficial de cada municipi ----
  let comparison: CompareRow[] | null = null;
  const compareSet = new Set(body.compareCodes);
  if (body.municipalityCode) compareSet.add(body.municipalityCode);
  if (compareSet.size > 0) {
    const codes = [...compareSet].slice(0, MAX_COMPARE);
    const rows = await db.municipality.findMany({
      where: { code: { in: codes } },
      select: MUNI_SELECT,
    });
    const byCode = new Map(rows.map((r) => [r.code, r]));
    comparison = codes
      .map((code) => {
        const mun = byCode.get(code);
        if (!mun) return null;
        return buildCompareRow(mun, {
          purchasePrice: body.purchasePrice,
          // la renta de cada municipi de la comparativa és SEMPRE l'oficial
          monthlyRent: 0,
          renovation: body.renovation,
          annualExpenses: body.annualExpenses,
        });
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => (b.netYieldPct ?? -1) - (a.netYieldPct ?? -1));
  }

  return NextResponse.json({
    calc,
    rent: {
      mode: rentMode,
      value: monthlyRent,
      isComarcaRef: rentIsComarcaRef,
    },
    municipality,
    comparison,
    example: EXAMPLE,
    generatedAt: new Date().toISOString(),
  });
}
