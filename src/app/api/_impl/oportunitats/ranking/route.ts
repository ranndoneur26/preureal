import { NextResponse } from "next/server";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { planAllows, normalizePlan } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { getOpportunityRanking, getLatestOpportunityPeriod } from "@/lib/oportunitat-data";
import { IOC_METHODOLOGY, IOC_SUB_META, SIGNAL_META } from "@/lib/oportunitat-ioc";

/**
 * GET /api/oportunitats/ranking — llista completa del darrer període (PRO).
 *
 * Una sola lectura cachejada (cached 5 min + coalescing) sobre
 * OpportunityScore (precàlcul): res es calcula per visita. Serveix el radar
 * (cercles lat/lng + IOC + banda), la taula amb filtres (província/comarca/
 * estat/banda, ordenació IOC/confiança) i les fitxes ràpides del comparador.
 *
 * Gate SERVER-SIDE complet: sessió + correu verificat + flag oportunitats
 * (Pro Agents; editable des de l'admin via PlanSetting — patró v92).
 */
export async function GET(req: Request) {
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

  const [period, rows] = await Promise.all([getLatestOpportunityPeriod(), getOpportunityRanking()]);
  const url = new URL(req.url);
  const fresh = url.searchParams.get("fresh") === "1";
  const body = {
    period,
    count: rows.length,
    rows,
    subMeta: IOC_SUB_META,
    signalMeta: SIGNAL_META,
    generatedAt: new Date().toISOString(),
  };
  // fresh=1 evita el cau HTTP intermediari (el cau d'app continua manant)
  return NextResponse.json(body, {
    headers: fresh ? { "Cache-Control": "no-store" } : { "Cache-Control": "private, max-age=120" },
  });
}
