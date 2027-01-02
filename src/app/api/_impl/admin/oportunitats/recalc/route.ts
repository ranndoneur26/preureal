import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { recalcOpportunityScores } from "@/lib/oportunitat-data";

export const maxDuration = 60;

/**
 * POST /api/admin/oportunitats/recalc — recàlcul general de l'IOC (ADMIN).
 *
 * Dos modes d'autorització (mateixa convenció que /api/cron/*):
 *  - sessió ADMIN (botó del panel)
 *  - Authorization: Bearer $CRON_SECRET (if CRON_SECRET està definit) per al
 *    refresh programat (scripts/update_all.sh o un cron de Vercel).
 *
 * Idempotent: upsert per (municipi, període, metodologia); ImportRun traça
 * l'execució; el cau del ranking s'esborra perquè la següent lectura vegi les
 * dades noves. Res destructiu: les files de períodes anteriors es conserven.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  let actorId: string | null = null;
  if (secret && auth === `Bearer ${secret}`) {
    actorId = "system:cron";
  } else {
    try {
      const admin = await requireAdmin();
      actorId = admin.id;
    } catch {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
  }
  const rl = await rateLimit(`oportunitats-recalc:${actorId}`, 2, 10 * 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const summary = await recalcOpportunityScores(actorId);
  if (summary.status === "ERROR") {
    return NextResponse.json({ error: "RECALC_FAILED", summary }, { status: 500 });
  }
  return NextResponse.json({ ok: true, summary });
}
