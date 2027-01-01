import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { observatoriLimitsForPlan } from "@/lib/plans";
import { OBS_DATA_SOURCES } from "@/lib/observatori";

/**
 * GET /api/observatori — Observatori Personal del Lloguer (F2, D1+D2).
 *
 * Resum del hub «Observatori» del panell (PRD §3): tot el que la targeta
 * superior necessita, en UNA sola resposta:
 *  - counts: zones vigilades (Favorite MUNI), vivendes (Favorite BUILDING),
 *    alertes actives (UserAlert) i notificacions in-app no llegides
 *    (UserNotification — la taula nova D2; F4 hi escriurà, avui 0 per definició,
 *    mai un valor inventat);
 *  - limits: zonesMax / vivendesMax del pla (claus NOVES de
 *    PlanSetting.features, editables des de l'admin sense desplegar);
 *  - ultimesDades: darrera importació de mercat (ImportRun: Incasòl/INE) —
 *    la data honesta de «quan es van actualitzar les dades»;
 *  - ultimInforme: darrer MonthlyReport de l'usuari (taula nova D2; F5 el
 *    generarà — null fins llavors, mai farciment).
 *
 * Gating server-side complet (PRD §10/§12): sessió + correu verificat +
 * features.observatori del pla (Pro). 403 PLAN_REQUIRED amb el pla exigit,
 * mateix patró que /api/favorites i /api/alertes.
 */
export async function GET() {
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

  const [zones, vivendes, alertesActives, notificacionsNoLlegides, ultimRun, ultimInforme] =
    await Promise.all([
      db.favorite.count({ where: { userId: user.id, entityKey: { startsWith: "MUNI:" } } }),
      db.favorite.count({ where: { userId: user.id, entityKey: { startsWith: "BUILDING:" } } }),
      db.userAlert.count({ where: { userId: user.id, activa: true } }),
      db.userNotification.count({ where: { userId: user.id, readAt: null } }),
      db.importRun.findFirst({
        where: { source: { in: [...OBS_DATA_SOURCES] }, status: { in: ["OK", "PARTIAL"] } },
        orderBy: { createdAt: "desc" },
        select: { source: true, status: true, createdAt: true },
      }),
      db.monthlyReport.findFirst({
        where: { userId: user.id },
        orderBy: { period: "desc" },
        select: { period: true, status: true, createdAt: true },
      }),
    ]);

  return NextResponse.json({
    // D3 confirmada (10/10/5): els tres límits arriben a la UI perquè el hub
    // pugui pintar «X/10» i anunciar el màxim de municipis comparables (F3).
    limits: { zonesMax: limits.zonesMax, vivendesMax: limits.vivendesMax, comparacioMax: limits.comparacioMax },
    counts: { zones, vivendes, alertesActives, notificacionsNoLlegides },
    // null quan encara no n'hi ha: la UI mostra «—» (mai cap data inventada).
    ultimesDades: ultimRun,
    ultimInforme,
  });
}
