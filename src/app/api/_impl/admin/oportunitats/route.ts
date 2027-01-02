import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getOpportunityConfig, getOpportunityAdminStats } from "@/lib/oportunitat-data";
import { validateIocConfig, IOC_DEFAULT_CONFIG, IOC_METHODOLOGY_VERSION } from "@/lib/oportunitat-ioc";

/**
 * GET /api/admin/oportunitats — config viva + estadístiques del módul (ADMIN).
 *
 * PUT /api/admin/oportunitats — actualitza la config (pesos A–F que HAN de
 * sumar 100, llindars de bandes, mínims de confiança/coberta/contractes).
 * Canvis AUDITATS a AuditLog i NO retroactius: cada OpportunityScore conserva
 * els pesos amb els què es va calcular (weightsUsed + methodologyVersion);
 * la config nova s'aplica al PROPER recàlcul.
 */
export async function GET() {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const [config, stats] = await Promise.all([getOpportunityConfig(), getOpportunityAdminStats()]);
  return NextResponse.json({
    config,
    configIsDefault: JSON.stringify(config) === JSON.stringify(IOC_DEFAULT_CONFIG),
    stats,
    methodologyVersion: IOC_METHODOLOGY_VERSION,
  });
}

export async function PUT(req: Request) {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "BAD_JSON" }, { status: 400 });
  }
  const body = raw as {
    weights?: Record<string, unknown>;
    thresholds?: { alta?: unknown; mitjana?: unknown };
    minConfidence?: unknown;
    minCoverage?: unknown;
    minContracts?: unknown;
  };
  if (body == null || typeof body !== "object" || body.weights == null || body.thresholds == null) {
    return NextResponse.json(
      { error: "BAD_BODY", message: "Cal weights {A..F} i thresholds {alta, mitjana}." },
      { status: 400 },
    );
  }
  const num = (v: unknown): number => {
    const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
    return Number.isFinite(n) ? n : NaN;
  };
  const cfg = {
    weights: {
      A: num(body.weights?.A),
      B: num(body.weights?.B),
      C: num(body.weights?.C),
      D: num(body.weights?.D),
      E: num(body.weights?.E),
      F: num(body.weights?.F),
    },
    thresholds: { alta: num(body.thresholds?.alta), mitjana: num(body.thresholds?.mitjana) },
    minConfidence: num(body.minConfidence ?? 0.5),
    minCoverage: num(body.minCoverage ?? 75),
    minContracts: num(body.minContracts ?? 10),
  };
  const parsed = validateIocConfig(cfg);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  // desactiva les files anteriors i escriu la nova (1 fila activa)
  const before = await getOpportunityConfig();
  await db.opportunityConfig.updateMany({ data: { active: false }, where: { active: true } });
  const row = await db.opportunityConfig.create({
    data: {
      active: true,
      weights: JSON.stringify(cfg.weights),
      thresholds: JSON.stringify(cfg.thresholds),
      minConfidence: cfg.minConfidence,
      minCoverage: cfg.minCoverage,
      minContracts: Math.round(cfg.minContracts),
      methodologyVersion: IOC_METHODOLOGY_VERSION,
      updatedBy: admin.id,
    },
  });
  await db.auditLog.create({
    data: {
      actorId: admin.id,
      action: "OPPORTUNITY_CONFIG_CHANGE",
      target: row.id,
      meta: JSON.stringify({ before, after: cfg }),
    },
  });
  return NextResponse.json({ ok: true, config: cfg, id: row.id });
}
