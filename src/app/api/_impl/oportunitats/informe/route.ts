import { NextResponse } from "next/server";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { planAllows, normalizePlan, planName, pdfLimitForPlan, getPlanSettings } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { recordUsage, monthKey, USAGE_TYPES, pdfUsageKey } from "@/lib/subscription";
import { maskEmail } from "@/lib/report-data";
import { getOpportunityDetail, getOpportunityComparison, getLatestOpportunityPeriod } from "@/lib/oportunitat-data";
import {
  buildOportunitatPdf,
  buildOportunitatComparacioPdf,
} from "@/lib/oportunitat-report";

/**
 * GET /api/oportunitats/informe?mun=CODE — informe PDF de la FITXA d'un
 * municipi (v93, mòdul PRO). GET ?codes=a,b,c — informe de COMPARACIÓ (fins
 * al comparatorMax del pla, 6 a PRO).
 *
 * El PDF es regenera sota demanda (res s'emmagatzema) amb el motor pur
 * oportunitat-report.ts sobre l'identitat de pdf-report.ts. Dades: SIEMPRE del
 * precàlcul OpportunityScore (cap càlcul per visita).
 *
 * Gating SERVER-SIDE: sessió verificada + flag oportunitats (Pro Agents) +
 * QUOTA PDF_REPORT del pla (informes DISTINCTS del mes: la mateixa entitat no
 * consumeix quota nova — pdfUsageKey «oportunitat»). 402 quan s'exhaureix.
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
  const rl = await rateLimit(`pdf-oportunitats:${user.id}`, 10, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const plan = normalizePlan(user.plan);
  if (!(await planAllows(plan, "oportunitats"))) {
    return NextResponse.json({ error: "PLAN_REQUIRED", plan: "PRO" }, { status: 403 });
  }

  const url = new URL(req.url);
  const munCode = url.searchParams.get("mun");
  const codesParam = url.searchParams.get("codes");
  const locale = url.searchParams.get("locale") === "es" ? "es" : "ca";

  if (!munCode && !codesParam) {
    return NextResponse.json({ error: "BAD_INPUT", message: "Cal ?mun=CODE o ?codes=a,b,c" }, { status: 400 });
  }

  // ---- quota d'informes DISTINCTS del mes (abans de generar res) ----
  const pdfLimit = await pdfLimitForPlan(plan);
  let pdfUsed = 0;
  if (pdfLimit >= 0) {
    pdfUsed = await (await import("@/lib/db")).db.subscriptionUsage.count({
      where: {
        userId: user.id,
        usageType: { startsWith: USAGE_TYPES.PDF_REPORT },
        usageMonth: monthKey(),
      },
    });
    if (pdfUsed >= pdfLimit) {
      return NextResponse.json(
        { error: "QUOTA_EXCEEDED", quota: { used: pdfUsed, limit: pdfLimit }, plan },
        { status: 402 },
      );
    }
  }

  let bytes: Uint8Array;
  let fname: string;
  let usageKey: string;

  if (munCode) {
    if (!/^\d{6}$/.test(munCode)) {
      return NextResponse.json({ error: "BAD_MUNI" }, { status: 400 });
    }
    const detail = await getOpportunityDetail(munCode);
    if (!detail.muni || !detail.score) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    bytes = await buildOportunitatPdf({
      locale,
      muni: {
        code: detail.muni.code,
        name: detail.muni.name,
        comarca: detail.muni.comarca,
        province: detail.muni.province,
      },
      score: detail.score,
      subscriberMasked: maskEmail(user.email),
      planLabel: planName(plan, locale),
    });
    fname = `preureal_oportunitat_${detail.muni.name.replace(/[^\p{L}\p{N}]+/gu, "_")}.pdf`;
    usageKey = pdfUsageKey("oportunitat", munCode);
  } else {
    const codes = (codesParam ?? "")
      .split(",")
      .map((c) => c.trim())
      .filter((c) => /^\d{6}$/.test(c));
    if (codes.length < 2) {
      return NextResponse.json({ error: "MIN_2" }, { status: 400 });
    }
    // topall del pla aplicat AL SERVIDOR (comparatorMax: PRO 6)
    const settings = await getPlanSettings();
    const max = settings[plan].comparatorMax;
    const limited = codes.slice(0, max);
    const rows = await getOpportunityComparison(limited);
    if (rows.length === 0) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    const period = (await getLatestOpportunityPeriod()) ?? "";
    const withIoc = rows.filter((r) => r.ioc != null);
    withIoc.sort((a, b) => (b.ioc ?? -1) - (a.ioc ?? -1));
    let conclusio: { topName: string; ioc: number | null; gaps: Array<{ letter: string; pct: number }> } | null = null;
    if (withIoc.length > 0) {
      const top = withIoc[0];
      const gaps: Array<{ letter: string; pct: number }> = [];
      for (const letter of ["A", "B", "C", "D", "E", "F"] as const) {
        const topV = (top as unknown as Record<string, number | null>)[`ioc${letter}`] ?? null;
        if (topV == null) continue;
        const others = withIoc
          .filter((r) => r.code !== top.code)
          .map((r) => (r as unknown as Record<string, number | null>)[`ioc${letter}`] ?? null)
          .filter((v): v is number => v != null);
        if (others.length === 0) continue;
        gaps.push({ letter, pct: Math.round((topV - others.reduce((s, x) => s + x, 0) / others.length) * 10) / 10 });
      }
      gaps.sort((a, b) => b.pct - a.pct);
      conclusio = {
        topName: (top as unknown as { muniName: string }).muniName,
        ioc: top.ioc,
        gaps: gaps.slice(0, 3),
      };
    }
    bytes = await buildOportunitatComparacioPdf({
      locale,
      period,
      rows: rows.map((r) => ({ muniName: (r as unknown as { muniName: string }).muniName, score: r })),
      conclusio,
      subscriberMasked: maskEmail(user.email),
      planLabel: planName(plan, locale),
    });
    fname = `preureal_oportunitats_comparacio.pdf`;
    usageKey = pdfUsageKey("oportunitat", `comparativa:${limited.join("+")}`);
  }

  // quota després de generar (una petició fallida no compta)
  await recordUsage(user.id, usageKey);
  await (await import("@/lib/db")).db.event
    .create({
      data: {
        type: "PDF_DOWNLOADED",
        userId: user.id,
        meta: JSON.stringify({ mun: munCode, codes: codesParam ?? null, plan, usageKey }),
      },
    })
    .catch(() => {});

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fname}"`,
    },
  });
}
