/**
 * v93 — Detector d'Oportunitats de Captació: capa de dades i recàlcul.
 *
 * Contracte d'arquitectura (patró indicators-data.ts / rental-share.ts):
 *  - El motor (oportunitat-ioc.ts) és PUR; AQUEST fitxer és l'única capa que
 *    toca Prisma. Tota lectura és SET-BASED per lots (947 municipis d'un cop,
 *    mai N+1) i tota escriptura és del recàlcul (admin/cron/script), MAI d'una
 *    visita: el radar, el ranking, la fitxa, el comparador i el PDF sempre
 *    llegeixen OpportunityScore precàlculat (amb cached() + coalescing).
 *  - Recàlcul idempotent: upsert per (municipalityCode, period,
 *    methodologyVersion). ImportRun traça cada execució (source
 *    OPPORTUNITY_SCORES) amb files creades/actualitzades.
 *  - La config viva és OpportunityConfig (1 fila activa). Si no existeix, el
 *    default del CODI mana (IOC_DEFAULT_CONFIG) — mateixa transició suau del
 *    flag simuladorInversio de v92.
 *
 * Fonts llegides (totes oficials, ja importades pels crons existents):
 *  - Municipality: preus/fiances, contractes, tensió, referències de comarca.
 *  - StatObservation INE_ATLAS_RENTA · RENTA_NETA_MEDIA_HOGAR (MUNI): renda
 *    neta per llar (Atlas INE).
 *  - StatObservation INCASOL_FIANZES_FLUX · INCASOL_CONTRACTES_PERIODE (MUNI):
 *    sèrie anual de contractes 2007–2025 (D2 aprovada).
 *  - StatObservation IDESCAT_POB · POB_TOTAL (MUNI): padró (població + creixement
 *    a 5 anys EXACTES, mateixa semàntica que demografia.ts).
 *  - RentalShareObservation C2021: % i recompte de vivendes principals en
 *    lloguer (Cens 2021, Idescat censh — 615 municipis).
 * Cap nova ingesta, cap escriptura en fonts aliens.
 */
import { db } from "@/lib/db";
import { cached } from "@/lib/cache";
import {
  computeIocAll,
  validateIocConfig,
  IOC_DEFAULT_CONFIG,
  IOC_METHODOLOGY_VERSION,
  yearOfPeriod,
  type IocConfig,
  type IocMuniInput,
  type IocMuniResult,
} from "@/lib/oportunitat-ioc";

// ── Config viva ──────────────────────────────────────────────────────────────

function parseConfigRow(row: {
  weights: string;
  thresholds: string;
  minConfidence: number;
  minCoverage: number;
  minContracts: number;
  methodologyVersion: string;
}): IocConfig | null {
  try {
    const w = JSON.parse(row.weights) as Record<string, unknown>;
    const th = JSON.parse(row.thresholds) as { alta?: unknown; mitjana?: unknown };
    const cfg: IocConfig = {
      weights: {
        A: Number(w.A),
        B: Number(w.B),
        C: Number(w.C),
        D: Number(w.D),
        E: Number(w.E),
        F: Number(w.F),
      },
      thresholds: { alta: Number(th.alta), mitjana: Number(th.mitjana) },
      minConfidence: row.minConfidence,
      minCoverage: row.minCoverage,
      minContracts: row.minContracts,
    };
    return validateIocConfig(cfg).ok ? cfg : null;
  } catch {
    return null;
  }
}

/** Config activa de la BD; si no n'hi ha (o és invàlida), mana el default del codi. */
export async function getOpportunityConfig(): Promise<IocConfig> {
  const rows = await db.opportunityConfig.findMany({
    where: { active: true },
    orderBy: { updatedAt: "desc" },
    take: 1,
  });
  const row = rows[0];
  if (!row) return { ...IOC_DEFAULT_CONFIG };
  return parseConfigRow(row) ?? { ...IOC_DEFAULT_CONFIG };
}

// ── Muntatge de l'entrada del motor (lectures per lots) ───────────────────────

const MUNI_SELECT = {
  code: true,
  name: true,
  comarca: true,
  province: true,
  lat: true,
  lng: true,
  rentLatest: true,
  rentPeriod: true,
  rentPrevYear: true,
  rentPrevPeriod: true,
  rentHistory: true,
  rentSource: true,
  comarcaRefLatest: true,
  comarcaRefPeriod: true,
  contractsLatest: true,
  isTense: true,
  tenseList: true,
} as const;

type MuniRow = {
  [K in keyof typeof MUNI_SELECT]: unknown;
} & {
  code: string;
  name: string;
  comarca: string | null;
  province: string | null;
  lat: number;
  lng: number;
  rentLatest: number | null;
  rentPeriod: string | null;
  rentPrevYear: number | null;
  rentPrevPeriod: string | null;
  rentHistory: string | null;
  rentSource: string | null;
  comarcaRefLatest: number | null;
  comarcaRefPeriod: string | null;
  contractsLatest: number | null;
  isTense: boolean;
  tenseList: string | null;
};

/** Creixement del padró a 5 anys EXACTES (semàntica de demografia.ts). */
function growth5y(series: Array<{ period: string; value: number }>): number | null {
  const pts = series
    .filter((p) => /^\d{4}$/.test(p.period) && Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => Number(a.period) - Number(b.period));
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  const target = String(Number(last.period) - 5);
  const past = pts.find((p) => p.period === target);
  if (!past || past.value <= 0) return null;
  return Math.round(((last.value - past.value) / past.value) * 1000) / 10;
}

/**
 * Llegeix TOTES les fonts d'una vegada i munta l'entrada del motor per als 947
 * municipis. Set-based: 4 consultes d'StatObservation/RentalShareObservation +
 * 1 de Municipality, mai N+1. PURA respecte al motor: només dona dades.
 */
export async function buildIocInputs(): Promise<IocMuniInput[]> {
  const [munis, renta, flux, pob, cens] = await Promise.all([
    db.municipality.findMany({ select: MUNI_SELECT, orderBy: { code: "asc" } }) as Promise<MuniRow[]>,
    db.statObservation.findMany({
      where: { variable: "RENTA_NETA_MEDIA_HOGAR", geoLevel: "MUNI" },
      select: { municipalityCode: true, period: true, value: true },
    }),
    db.statObservation.findMany({
      where: { variable: "INCASOL_CONTRACTES_PERIODE", geoLevel: "MUNI" },
      select: { municipalityCode: true, period: true, value: true },
      orderBy: { period: "asc" },
    }),
    db.statObservation.findMany({
      where: { variable: "POB_TOTAL", geoLevel: "MUNI" },
      select: { municipalityCode: true, period: true, value: true },
      orderBy: { period: "asc" },
    }),
    db.rentalShareObservation.findMany({
      where: { censusRentalPercentage: { not: null } },
      select: {
        municipalityCode: true,
        referenceKey: true,
        censusRentalPercentage: true,
        censusMainRental: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  // renda per llar: darrer període per municipi
  const rentaByMuni = new Map<string, { value: number; period: string }>();
  for (const r of renta) {
    if (!r.municipalityCode) continue;
    const cur = rentaByMuni.get(r.municipalityCode);
    if (!cur || Number(r.period) > Number(cur.period)) {
      rentaByMuni.set(r.municipalityCode, { value: r.value, period: r.period });
    }
  }

  // sèrie de flux per municipi (anys asc)
  const fluxByMuni = new Map<string, Array<{ year: string; value: number }>>();
  for (const f of flux) {
    if (!f.municipalityCode) continue;
    const arr = fluxByMuni.get(f.municipalityCode) ?? [];
    arr.push({ year: f.period, value: f.value });
    fluxByMuni.set(f.municipalityCode, arr);
  }

  // padró: població darrera + creixement 5 anys exactes
  const pobByMuni = new Map<string, Array<{ period: string; value: number }>>();
  for (const p of pob) {
    if (!p.municipalityCode) continue;
    const arr = pobByMuni.get(p.municipalityCode) ?? [];
    arr.push({ period: p.period, value: p.value });
    pobByMuni.set(p.municipalityCode, arr);
  }

  // cens 2021: primera fila amb % (ordenada per updatedAt desc; C2021 o composta)
  const censByMuni = new Map<string, { pct: number | null; mainRental: number | null }>();
  for (const c of cens) {
    if (!censByMuni.has(c.municipalityCode)) {
      censByMuni.set(c.municipalityCode, {
        pct: c.censusRentalPercentage,
        mainRental: c.censusMainRental,
      });
    }
  }

  return munis.map((m): IocMuniInput => {
    let rentHistory: Record<string, number> | null = null;
    if (m.rentHistory) {
      try {
        const parsed = JSON.parse(m.rentHistory) as Record<string, number>;
        rentHistory = parsed && typeof parsed === "object" ? parsed : null;
      } catch {
        rentHistory = null;
      }
    }
    const pobSerie = pobByMuni.get(m.code) ?? [];
    const renta = rentaByMuni.get(m.code) ?? null;
    const cens = censByMuni.get(m.code) ?? null;
    const flujo = fluxByMuni.get(m.code) ?? null;
    // El model Municipality NO té columna contractsPeriod: el període dels
    // contractes vigents és l'últim any del flux (mateixa publicació Incasòl
    // — municipis_anual_contractes), o null si no hi ha sèrie.
    const contractsPeriod = flujo && flujo.length ? flujo[flujo.length - 1].year : null;
    return {
      code: m.code,
      comarca: m.comarca,
      province: m.province,
      rentLatest: m.rentLatest,
      rentPeriod: m.rentPeriod,
      rentPrevYear: m.rentPrevYear,
      rentPrevPeriod: m.rentPrevPeriod,
      rentHistory,
      rentSource: m.rentSource,
      comarcaRefLatest: m.comarcaRefLatest,
      comarcaRefPeriod: m.comarcaRefPeriod,
      contractsLatest: m.contractsLatest,
      contractsPeriod,
      population: pobSerie.length ? (pobSerie[pobSerie.length - 1]?.value ?? null) : null,
      flujo,
      isTense: Boolean(m.isTense),
      tenseList: m.tenseList,
      censusRentalPercentage: cens?.pct ?? null,
      populationGrowth5y: growth5y(pobSerie),
      rentaHogar: renta?.value ?? null,
      rentaHogarPeriod: renta?.period ?? null,
      censusMainRental: cens?.mainRental ?? null,
    };
  });
}

// ── Recàlcul (idempotent, traçat a ImportRun) ────────────────────────────────

export interface RecalcSummary {
  runId: string | null;
  period: string;
  total: number;
  created: number;
  updated: number;
  withIoc: number;
  withBand: number;
  byStatus: Record<string, number>;
  status: "OK" | "PARTIAL" | "ERROR";
  error?: string;
}

/**
 * Recalcula l'IOC dels 947 municipis i fa upsert idempotent a
 * OpportunityScore. Període = any vigent màxim de les fiances (o any en curs).
 * Traça ImportRun (source OPPORTUNITY_SCORES). Els errors d'escriptura es
 * compten però no aturen el lot (PARTIAL).
 */
export async function recalcOpportunityScores(actorId?: string | null): Promise<RecalcSummary> {
  const inputs = await buildIocInputs();
  const cfg = await getOpportunityConfig();
  // any de referència: màxim any de període INCASOL (fallback: any en curs)
  let now = new Date().getFullYear();
  const maxIncSolYear = inputs.reduce<number>((mx, m) => {
    const y = m.rentSource === "INCASOL" ? Number(yearOfPeriod(m.rentPeriod)) : NaN;
    return Number.isFinite(y) && y > mx ? y : mx;
  }, 0);
  if (maxIncSolYear > 0) now = maxIncSolYear;
  const period = String(now);

  const results = computeIocAll(inputs, cfg, now);

  const run = await db.importRun.create({
    data: {
      source: "OPPORTUNITY_SCORES",
      status: "OK",
      rowsTotal: results.length,
      createdBy: actorId ?? null,
    },
  });

  let created = 0;
  let updated = 0;
  let writeErrors = 0;
  const byStatus: Record<string, number> = {};
  let withIoc = 0;
  let withBand = 0;

  const CHUNK = 100;
  for (let i = 0; i < results.length; i += CHUNK) {
    const chunk = results.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map(async (r) => {
        byStatus[r.dataStatus] = (byStatus[r.dataStatus] ?? 0) + 1;
        if (r.ioc != null) withIoc++;
        if (r.band != null) withBand++;
        const data = {
          municipalityCode: r.code,
          period,
          ioc: r.ioc,
          iocA: r.iocA,
          iocB: r.iocB,
          iocC: r.iocC,
          iocD: r.iocD,
          iocE: r.iocE,
          iocF: r.iocF,
          weightsUsed: JSON.stringify(r.weightsUsed),
          coverageW: r.coverageW,
          confidence: r.confidence,
          dataStatus: r.dataStatus,
          band: r.band,
          resultJson: JSON.stringify(r),
          methodologyVersion: IOC_METHODOLOGY_VERSION,
          runId: run.id,
          updatedAt: new Date(),
        };
        try {
          const existing = await db.opportunityScore.findUnique({
            where: {
              municipalityCode_period_methodologyVersion: {
                municipalityCode: r.code,
                period,
                methodologyVersion: IOC_METHODOLOGY_VERSION,
              },
            },
            select: { id: true },
          });
          if (existing) {
            await db.opportunityScore.update({ where: { id: existing.id }, data });
            updated++;
          } else {
            await db.opportunityScore.create({ data });
            created++;
          }
        } catch {
          writeErrors++;
        }
      }),
    );
  }

  const status: "OK" | "PARTIAL" | "ERROR" = writeErrors === 0 ? "OK" : writeErrors < results.length ? "PARTIAL" : "ERROR";
  await db.importRun.update({
    where: { id: run.id },
    data: {
      status,
      created,
      updated,
      skipped: writeErrors,
      error: writeErrors > 0 ? `${writeErrors} escriptures fallides` : null,
    },
  });
  // el ranking cachejat ha de reflectir el nou període
  const { cacheClear } = await import("@/lib/cache");
  cacheClear("oportunitats:");

  return {
    runId: run.id,
    period,
    total: results.length,
    created,
    updated,
    withIoc,
    withBand,
    byStatus,
    status,
    error: writeErrors > 0 ? `${writeErrors} escriptures fallides` : undefined,
  };
}

// ── Lectures per a la UI/rutes (sempre del precàlcul, cachejades) ────────────

export interface OpportunityRankingRow {
  code: string;
  name: string;
  comarca: string | null;
  province: string | null;
  lat: number;
  lng: number;
  ioc: number | null;
  confidence: number;
  dataStatus: string;
  band: string | null;
  rentEffective: number | null;
  rentIsComarcaRef: boolean;
  rentPeriod: string | null;
  contracts: number | null;
  isTense: boolean;
  iocA: number | null;
  iocB: number | null;
  iocC: number | null;
  iocD: number | null;
  iocE: number | null;
  iocF: number | null;
  signals: IocMuniResult["signals"];
}

function parseResultJson(s: string): Partial<IocMuniResult> {
  try {
    return JSON.parse(s) as Partial<IocMuniResult>;
  } catch {
    return {};
  }
}

/** Darrer període disponible a OpportunityScore. */
export async function getLatestOpportunityPeriod(): Promise<string | null> {
  const rows = await db.opportunityScore.findMany({
    distinct: ["period"],
    orderBy: { period: "desc" },
    take: 1,
    select: { period: true },
  });
  return rows[0]?.period ?? null;
}

/**
 * Ranking complet del darrer període (unió amb Municipality per al mapa i la
 * taula). Cachejat 5 minuts amb coalescing; després del recàlcul es buida.
 */
export async function getOpportunityRanking(): Promise<OpportunityRankingRow[]> {
  return cached("oportunitats:ranking", 5 * 60_000, async () => {
    const period = await getLatestOpportunityPeriod();
    if (!period) return [];
    const scores = await db.opportunityScore.findMany({
      where: { period, methodologyVersion: IOC_METHODOLOGY_VERSION },
      select: {
        municipalityCode: true,
        ioc: true,
        iocA: true,
        iocB: true,
        iocC: true,
        iocD: true,
        iocE: true,
        iocF: true,
        confidence: true,
        dataStatus: true,
        band: true,
        resultJson: true,
      },
    });
    const munis = await db.municipality.findMany({
      select: {
        code: true,
        name: true,
        comarca: true,
        province: true,
        lat: true,
        lng: true,
        rentLatest: true,
        rentPeriod: true,
        comarcaRefLatest: true,
        contractsLatest: true,
        isTense: true,
      },
    });
    const muniByCode = new Map(munis.map((m) => [m.code, m]));
    const rows: OpportunityRankingRow[] = [];
    for (const s of scores) {
      const m = muniByCode.get(s.municipalityCode);
      if (!m) continue;
      const rj = parseResultJson(s.resultJson);
      rows.push({
        code: s.municipalityCode,
        name: m.name,
        comarca: m.comarca,
        province: m.province,
        lat: m.lat,
        lng: m.lng,
        ioc: s.ioc,
        confidence: s.confidence,
        dataStatus: s.dataStatus,
        band: s.band,
        rentEffective: rj.meta?.rentEffective ?? (m.rentLatest ?? m.comarcaRefLatest ?? null),
        rentIsComarcaRef: rj.meta?.rentIsComarcaRef ?? (m.rentLatest == null && m.comarcaRefLatest != null),
        rentPeriod: m.rentPeriod,
        contracts: m.contractsLatest,
        isTense: Boolean(m.isTense),
        iocA: s.iocA,
        iocB: s.iocB,
        iocC: s.iocC,
        iocD: s.iocD,
        iocE: s.iocE,
        iocF: s.iocF,
        signals: rj.signals ?? [],
      });
    }
    return rows;
  });
}

/** Resum públic per al teaser (cap dada de pagament: només comptadors). */
export async function getOpportunityTeaser(): Promise<{
  period: string | null;
  total: number;
  withIoc: number;
  withBand: number;
  byBand: Record<string, number>;
  lastRun: { status: string; createdAt: string } | null;
}> {
  return cached("oportunitats:teaser", 10 * 60_000, async () => {
    const period = await getLatestOpportunityPeriod();
    if (!period) {
      return { period: null, total: 0, withIoc: 0, withBand: 0, byBand: {}, lastRun: null };
    }
    const [total, grouped, lastRun] = await Promise.all([
      db.opportunityScore.count({ where: { period, methodologyVersion: IOC_METHODOLOGY_VERSION } }),
      db.opportunityScore.groupBy({
        by: ["band"],
        where: { period, methodologyVersion: IOC_METHODOLOGY_VERSION },
        _count: { _all: true },
      }),
      db.importRun.findFirst({
        where: { source: "OPPORTUNITY_SCORES" },
        orderBy: { createdAt: "desc" },
        select: { status: true, createdAt: true },
      }),
    ]);
    const byBand: Record<string, number> = {};
    let withBand = 0;
    for (const g of grouped) {
      const key = g.band ?? "SENSE_BANDA";
      byBand[key] = g._count._all;
      if (g.band != null) withBand += g._count._all;
    }
    return {
      period,
      total,
      withIoc: total,
      withBand,
      byBand,
      lastRun: lastRun ? { status: lastRun.status, createdAt: lastRun.createdAt.toISOString() } : null,
    };
  });
}

/** Fitxa completa d'un municipi (resultat sencer del motor + context municipal). */
export async function getOpportunityDetail(
  code: string,
): Promise<{
  muni: {
    code: string;
    name: string;
    comarca: string | null;
    province: string | null;
    lat: number;
    lng: number;
    slug: string | null;
    rentLatest: number | null;
    rentPeriod: string | null;
    comarcaRefLatest: number | null;
    contractsLatest: number | null;
    isTense: boolean;
    tenseList: string | null;
  } | null;
  score: (IocMuniResult & { period: string; computedAt: string; methodologyVersion: string }) | null;
}> {
  const codeSafe = String(code || "").slice(0, 10);
  const muni = await db.municipality.findUnique({
    where: { code: codeSafe },
    select: {
      code: true,
      name: true,
      comarca: true,
      province: true,
      lat: true,
      lng: true,
      slug: true,
      rentLatest: true,
      rentPeriod: true,
      comarcaRefLatest: true,
      contractsLatest: true,
      isTense: true,
      tenseList: true,
    },
  });
  if (!muni) return { muni: null, score: null };
  const period = await getLatestOpportunityPeriod();
  if (!period) return { muni, score: null };
  const row = await db.opportunityScore.findUnique({
    where: {
      municipalityCode_period_methodologyVersion: {
        municipalityCode: codeSafe,
        period,
        methodologyVersion: IOC_METHODOLOGY_VERSION,
      },
    },
  });
  if (!row) return { muni, score: null };
  const rj = parseResultJson(row.resultJson) as IocMuniResult & { code: string };
  return {
    muni,
    score: {
      ...rj,
      code: codeSafe,
      period: row.period,
      computedAt: row.updatedAt.toISOString(),
      methodologyVersion: row.methodologyVersion,
    },
  };
}

/**
 * Comparador: fitxes de fins a `max` municipis (topall imposat per la ruta amb
 * PLANS.PRO.comparatorMax, mai confiar en el client).
 */
export async function getOpportunityComparison(codes: string[]): Promise<
  Array<NonNullable<Awaited<ReturnType<typeof getOpportunityDetail>>>["score"] & { muniName: string }>
> {
  const period = await getLatestOpportunityPeriod();
  if (!period || codes.length === 0) return [];
  const rows = await db.opportunityScore.findMany({
    where: {
      period,
      methodologyVersion: IOC_METHODOLOGY_VERSION,
      municipalityCode: { in: codes },
    },
  });
  const munis = await db.municipality.findMany({
    where: { code: { in: rows.map((r) => r.municipalityCode) } },
    select: { code: true, name: true },
  });
  const nameByCode = new Map(munis.map((m) => [m.code, m.name]));
  const byCode = new Map(rows.map((r) => [r.municipalityCode, r]));
  const out: Array<NonNullable<Awaited<ReturnType<typeof getOpportunityDetail>>>["score"] & { muniName: string }> = [];
  for (const c of codes) {
    const row = byCode.get(c);
    if (!row) continue;
    const rj = parseResultJson(row.resultJson) as IocMuniResult & { code: string };
    out.push({
      ...rj,
      code: c,
      period: row.period,
      computedAt: row.updatedAt.toISOString(),
      methodologyVersion: row.methodologyVersion,
      muniName: nameByCode.get(c) ?? c,
    });
  }
  return out;
}

/** Estadístiques per a l'admin: cobertura per estat i darrers runs. */
export async function getOpportunityAdminStats(): Promise<{
  period: string | null;
  byStatus: Array<{ dataStatus: string; count: number }>;
  byBand: Array<{ band: string | null; count: number }>;
  lastRuns: Array<{ id: string; status: string; rowsTotal: number; created: number; updated: number; error: string | null; createdAt: string }>;
}> {
  const period = await getLatestOpportunityPeriod();
  if (!period) {
    return { period: null, byStatus: [], byBand: [], lastRuns: [] };
  }
  const [byStatus, byBand, lastRuns] = await Promise.all([
    db.opportunityScore.groupBy({
      by: ["dataStatus"],
      where: { period, methodologyVersion: IOC_METHODOLOGY_VERSION },
      _count: { _all: true },
    }),
    db.opportunityScore.groupBy({
      by: ["band"],
      where: { period, methodologyVersion: IOC_METHODOLOGY_VERSION },
      _count: { _all: true },
    }),
    db.importRun.findMany({
      where: { source: "OPPORTUNITY_SCORES" },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, status: true, rowsTotal: true, created: true, updated: true, error: true, createdAt: true },
    }),
  ]);
  return {
    period,
    byStatus: byStatus.map((g) => ({ dataStatus: g.dataStatus, count: g._count._all })),
    byBand: byBand.map((g) => ({ band: g.band, count: g._count._all })),
    lastRuns: lastRuns.map((r) => ({
      id: r.id,
      status: r.status,
      rowsTotal: r.rowsTotal,
      created: r.created,
      updated: r.updated,
      error: r.error,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}
