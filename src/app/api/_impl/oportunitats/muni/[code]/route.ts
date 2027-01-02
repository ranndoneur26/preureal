import { NextResponse } from "next/server";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { planAllows, normalizePlan } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { getOpportunityDetail } from "@/lib/oportunitat-data";
import { IOC_SUB_META, SIGNAL_META, IOC_LETTER_LABELS } from "@/lib/oportunitat-ioc";

/**
 * GET /api/oportunitats/muni/[code] — fitxa completa d'un municipi (PRO).
 *
 * IOC + desglossament A–F traçable (valor raw, normalitzat, període i font de
 * cada sub-indicador), confiança visible, senyals explicables amb els seus
 * paràmetres i context municipal (preu vigent, contractes, tensió). Llegeix
 * SIEMPRE del precàlcul (OpportunityScore): cap càlcul per visita.
 *
 * Gate SERVER-SIDE: sessió + correu verificat + flag oportunitats.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  let user;
  try {
    user = await requireVerifiedUser();
  } catch (e) {
    if (isEmailNotVerifiedError(e)) {
      return NextResponse.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 403 });
    }
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const rl = await rateLimit(`oportunitats:${user.id}`, 60, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const plan = normalizePlan(user.plan);
  if (!(await planAllows(plan, "oportunitats"))) {
    return NextResponse.json({ error: "PLAN_REQUIRED", plan: "PRO" }, { status: 403 });
  }

  const { code } = await ctx.params;
  const detail = await getOpportunityDetail(code);
  if (!detail.muni) {
    return NextResponse.json({ error: "MUNICIPALITY_NOT_FOUND" }, { status: 404 });
  }
  if (!detail.score) {
    // el municipi existeix però el precàlcul encara no hi ha arribat (o no
    // té cap preu): 422 honest amb el context disponible, mai zeros inventats
    return NextResponse.json(
      { error: "NO_SCORE", muni: detail.muni },
      { status: 422 },
    );
  }
  return NextResponse.json({
    muni: detail.muni,
    score: detail.score,
    subMeta: IOC_SUB_META,
    signalMeta: SIGNAL_META,
    letterLabels: IOC_LETTER_LABELS,
    generatedAt: new Date().toISOString(),
  });
}
