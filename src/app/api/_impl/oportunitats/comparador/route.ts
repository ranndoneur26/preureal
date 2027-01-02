import { NextResponse } from "next/server";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { planAllows, normalizePlan, getPlanSettings } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { getOpportunityComparison } from "@/lib/oportunitat-data";
import { IOC_SUB_META, SIGNAL_META, IOC_LETTER_LABELS } from "@/lib/oportunitat-ioc";

/**
 * POST /api/oportunitats/comparador — comparació de fins a 6 municipis (PRO).
 *
 * Body: { codes: ["080193", ...] }. El topall el mana el SERVIDOR amb
 * PLANS.PRO.comparatorMax (6; font única del repo — mai un número del client).
 * Retorna les fitxes completes (IOC, desglossament, confiança, senyals) més
 * una CONCLUSIÓ basada en dades: el municipi amb més IOC i què el diferencia
 * (mai promeses de rendibilitat). Gate SERVER-SIDE + rate-limit.
 */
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
  const rl = await rateLimit(`oportunitats:${user.id}`, 30, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const plan = normalizePlan(user.plan);
  if (!(await planAllows(plan, "oportunitats"))) {
    return NextResponse.json({ error: "PLAN_REQUIRED", plan: "PRO" }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json(
      { error: "BAD_JSON", message: "El cos de la petició no és JSON vàlid." },
      { status: 400 },
    );
  }
  const body = raw as { codes?: unknown };
  if (body == null || typeof body !== "object" || !Array.isArray(body.codes)) {
    return NextResponse.json(
      { error: "BAD_CODES", message: "Cal passar codes: llista de codis de municipi de 6 dígits." },
      { status: 400 },
    );
  }
  const seen = new Set<string>();
  for (const c of body.codes) {
    const s = typeof c === "string" ? c.trim() : "";
    if (s === "") continue;
    if (!/^\d{6}$/.test(s)) {
      return NextResponse.json(
        { error: "BAD_CODES", message: "Els codis de municipi han de ser de 6 dígits." },
        { status: 400 },
      );
    }
    seen.add(s);
  }
  if (seen.size < 2) {
    return NextResponse.json(
      { error: "MIN_2", message: "Cal comparar com a mínim 2 municipis." },
      { status: 400 },
    );
  }

  // topall del pla aplicat AL SERVIDOR (comparatorMax: FREE 2 / PRO 6)
  const settings = await getPlanSettings();
  const max = settings[plan].comparatorMax;
  const codes = [...seen].slice(0, max);

  const rows = await getOpportunityComparison(codes);
  const withIoc = rows.filter((r) => r.ioc != null);
  rows.sort((a, b) => (b.ioc ?? -1) - (a.ioc ?? -1));

  // conclusió basada en dades: qui mana i per què (lletres amb més bretxa),
  // sense promeses — i sempre recordant la confiança de cada una
  let conclusio: {
    topCode: string;
    topName: string;
    ioc: number | null;
    confianca: number;
    gaps: Array<{ letter: "A" | "B" | "C" | "D" | "E" | "F"; pct: number }>;
    capDada: number;
  } | null = null;
  if (withIoc.length > 0) {
    const top = withIoc[0];
    const gaps: Array<{ letter: "A" | "B" | "C" | "D" | "E" | "F"; pct: number }> = [];
    for (const letter of ["A", "B", "C", "D", "E", "F"] as const) {
      const vals = withIoc.map((r) => ({
        code: r.code,
        v: (r as unknown as Record<string, number | null>)[`ioc${letter}`] ?? null,
      }));
      const topV = (vals.find((v) => v.code === top.code)?.v) ?? null;
      if (topV == null) continue;
      const others = vals.filter((v) => v.code !== top.code && v.v != null).map((v) => (v.v as number));
      if (others.length === 0) continue;
      const avgOthers = others.reduce((s, x) => s + x, 0) / others.length;
      gaps.push({ letter, pct: Math.round((topV - avgOthers) * 10) / 10 });
    }
    gaps.sort((a, b) => b.pct - a.pct);
    conclusio = {
      topCode: top.code,
      topName: (top as unknown as { muniName: string }).muniName,
      ioc: top.ioc,
      confianca: top.confidence,
      gaps: gaps.slice(0, 3),
      capDada: rows.length - withIoc.length,
    };
  }

  return NextResponse.json({
    max,
    count: rows.length,
    rows,
    conclusio,
    subMeta: IOC_SUB_META,
    signalMeta: SIGNAL_META,
    letterLabels: IOC_LETTER_LABELS,
    generatedAt: new Date().toISOString(),
  });
}
