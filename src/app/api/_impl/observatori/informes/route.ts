import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { observatoriLimitsForPlan } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { parseInformeSummary, periodeInforme, esPeriode } from "@/lib/observatori-informe";
import { ensureMonthlyReport } from "@/lib/observatori-generate";
import { buildMonthlyReportPdf } from "@/lib/observatori-report";

/**
 * GET /api/observatori/informes — D5: l'INFORME MENSUAL PERSONALITZAT.
 *
 * Tres usos (mateixa ruta, patró de /api/reports/pdf amb query params):
 *  1. sense params → històric de MonthlyReport (periode, status, createdAt i
 *     comptadors) + GENERACIÓ PERESA: si encara no existeix l'informe del
 *     darrer mes TANCAT, es genera ara (idempotent @@unique([userId, period])).
 *     És la xarxa de seguretat si el cron mensual no corre al pla Hobby: la
 *     funcionalitat NO depèn del cron (decisió D5).
 *  2. ?periode=YYYY-MM&format=pdf → el PDF de l'informe, REGENERAT sota demanda
 *     des del summaryJson immutable (mai bytes emmagatzemats). Només informes
 *     PROPIS: where userId (aïllament entre usuaris, PRD §12).
 *
 * Gating server-side complet: sessió + correu verificat + features.observatori
 * (Pro). 403 PLAN_REQUIRED amb el pla exigit, mateix patró que la resta del
 * hub de l'Observatori.
 */
export async function GET(req: Request) {
  let user;
  try {
    user = await requireVerifiedUser(); // P1.3: funcionalitat principal
  } catch (e) {
    if (isEmailNotVerifiedError(e)) {
      return NextResponse.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 403 });
    }
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const plan = (user.plan as "FREE" | "PREMIUM" | "PRO") || "FREE";
  const limits = await observatoriLimitsForPlan(plan);
  if (!limits.allowed) {
    return NextResponse.json({ error: "PLAN_REQUIRED", plan: "PRO" }, { status: 403 });
  }

  const url = new URL(req.url);
  const periode = url.searchParams.get("periode");
  const format = url.searchParams.get("format");

  // ── PDF d'un informe propi (regenerat sota demanda) ──
  if (format === "pdf") {
    if (!esPeriode(periode)) {
      return NextResponse.json({ error: "BAD_INPUT" }, { status: 400 });
    }
    const rl = await rateLimit(`obsinformepdf:${user.id}`, 10, 60_000);
    if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });
    const row = await db.monthlyReport.findUnique({
      where: { userId_period: { userId: user.id, period: periode } },
    });
    if (!row) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const summary = parseInformeSummary(row.summaryJson);
    if (!summary) {
      // summaryJson malmès/llegat: honest, mai un PDF farcit amb inventades
      return NextResponse.json({ error: "SUMMARY_UNAVAILABLE" }, { status: 410 });
    }
    const bytes = await buildMonthlyReportPdf(summary);
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="preureal_observatori_${periode}.pdf"`,
      },
    });
  }

  // ── Històric + generació peresa del darrer mes tancat ──
  const actual = periodeInforme(new Date());
  let lazyError: string | null = null;
  try {
    await ensureMonthlyReport(
      { id: user.id, email: user.email, locale: user.locale, plan },
      actual
    );
  } catch {
    // la peresa NO pot trencar el llistat (p. ex. BD en lectura): es mostra el
    // que hi hagi i la UI cita l'estat real
    lazyError = actual;
  }

  const rows = await db.monthlyReport.findMany({
    where: { userId: user.id },
    orderBy: { period: "desc" },
    take: 24, // dos anys d'històric
    select: { period: true, status: true, createdAt: true, summaryJson: true },
  });
  const informes = rows.map((r) => {
    const s = parseInformeSummary(r.summaryJson);
    return {
      periode: r.period,
      status: r.status === "SENSE_NOVETATS" ? "SENSE_NOVETATS" : "OK",
      creat: r.createdAt,
      // comptadors del resum (0 si el JSON llegat no els té — mai inventats)
      zones: s?.comptadors?.zones ?? 0,
      vivendes: s?.comptadors?.vivendes ?? 0,
      fets: s?.comptadors?.fets ?? 0,
      lloguerMitja: s?.lloguerMitja ?? null,
    };
  });

  return NextResponse.json({ actual, informes, lazyError });
}
