import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/security";
import { observatoriLimitsForPlan } from "@/lib/plans";
import { periodeInforme } from "@/lib/observatori-informe";
import { ensureMonthlyReport, type EnsureResult } from "@/lib/observatori-generate";

/**
 * GET /api/cron/observatori-informes — D5: passada MENSUAL de generació de
 * l'informe personalitzat (PRD §8).
 *
 * Cadència (mateixa convenció que el resum mensual de preferits del cron
 * d'e-mails): els dies 1-3 de cada mes genera l'informe del mes TANCAT per a
 * cada usuari Pro verificat amb alguna cosa vigilada (zones o vivendes — un
 * usuari sense res vigilat no rep farciment). Auth: CRON_SECRET com a Bearer
 * (patró de la resta de crons); sense secret configurat, rate-limit anti-abús.
 *
 * ?force=1 (només amb secret) salta la guàrdia de dies: per a proves i
 * recuperacions manuals — la idempotència @@unique([userId, period]) fa que
 * reexecutar no dupliqui res.
 *
 * ⚠️ Pla Hobby de Vercel (limitació anotada a l'informe F1): només corre un
 * nombre limitat de crons dels definits al vercel.json. Aquesta passada és una
 * OPTIMITZACIÓ, no una dependència: la generació PERESA de
 * /api/observatori/informes cobreix el mateix resultat si el cron no corre.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const url = new URL(req.url);
  const force = url.searchParams.get("force") === "1" && Boolean(secret);
  if (secret) {
    const auth = req.headers.get("authorization") ?? "";
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
  } else {
    const rl = await rateLimit(`cron:${clientIp(req)}`, 10, 60_000);
    if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });
  }

  const now = new Date();
  const day = now.getUTCDate();
  if (!force && day > 3) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "OUT_OF_WINDOW",
      message: "La passada mensual corre els dies 1-3 (força amb ?force=1 + CRON_SECRET per a proves)",
    });
  }

  const periode = periodeInforme(now);
  const summary = {
    periode,
    usersEligibles: 0,
    generats: 0, // informes NOUS creats aquesta passada
    existents: 0, // ja hi eren (idempotència — reexecutar no duplica)
    senseRes: 0, // res vigilat: cap informe (regla PRD: cap farciment)
    errors: 0,
    notificats: [] as EnsureResult[],
  };

  try {
    // usuaris PRO verificats i actius (el gating per features.observatori es
    // torna a comprovar PER USUARI: l'admin el pot desactivar al pla)
    const users = await db.user.findMany({
      where: { active: true, emailVerifiedAt: { not: null }, plan: "PRO" },
      select: { id: true, email: true, locale: true, plan: true },
      take: 1000,
    });
    for (const u of users) {
      const limits = await observatoriLimitsForPlan("PRO");
      if (!limits.allowed) break; // observatori desactivat al pla: passada nul·la
      summary.usersEligibles++;
      try {
        const r = await ensureMonthlyReport(u, periode);
        if (r === null) {
          summary.senseRes++;
          continue;
        }
        if (r.created) {
          summary.generats++;
          summary.notificats.push(r);
        } else {
          summary.existents++;
        }
      } catch {
        summary.errors++; // un usuari fallit no bloqueja la passada
      }
    }
  } catch (e) {
    console.error("cron observatori-informes: passada fallada", e);
    return NextResponse.json({ ok: false, error: "CRON_FAILED", ...summary }, { status: 500 });
  }

  return NextResponse.json({ ok: true, force, ...summary });
}
