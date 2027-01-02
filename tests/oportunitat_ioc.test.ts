/**
 * v93 — Detector d'Oportunitats de Captació per Municipi (mòdul PRO).
 * Tests del motor PUR (FASE 1): sub-càlculs, percentils, redistribució de
 * pesos, confiança/bandes honestes, senyals i invariants sobre les 947 dades
 * REALS del seed (data/municipalities.json — fiances Incasòl + DOGC).
 *
 *  O1 — sub-càlculs purs: interannualPct, robustTrendPct (forats sense
 *        interpolació), contractsPerK, flujoGrowth3y (finestra 3+3 i volum
 *        mínim 18), medianOf, yearOfPeriod.
 *  O2 — validateIocConfig: pesos que han de sumar 100, llindars coherents.
 *  O3 — computeIocAll: invariants (IOC 0–100, pesos efectius que sumen 100,
 *        confiança 0–1, determinisme).
 *  O4 — honestitat: sense preu no hi ha IOC; COMARCA_REF → estimació marcada
 *        + confiança penalitzada; volum baix sense rescat multianual → sense
 *        banda; redistribució proporcional quan falten lletres senceres.
 *  O5 — senyals: codis i params correctes per patrons coneguts.
 *  O6 — lot REAL complet: distribució d'estats i bandes coherents amb
 *        l'auditoria de FASE 0 (cap muni SENSE_DADA, COMARCA_REF 254).
 */
import { describe, expect, test, mock, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";

import {
  computeIocAll,
  interannualPct,
  robustTrendPct,
  contractsPerK,
  flujoGrowth3y,
  medianOf,
  yearOfPeriod,
  validateIocConfig,
  IOC_DEFAULT_CONFIG,
  IOC_LETTERS,
  SIGNAL_META,
  type IocMuniInput,
} from "../src/lib/oportunitat-ioc";
// S7 els necessita REALS: import estàtic (com simulador_inversio S5 — el
// binding pre-mock es conserva; mock.module només afecta imports posteriors)
import { PLANS } from "../src/lib/plans";
import { DIFF_LABELS } from "../src/lib/plan-change";
// S7 els necessita REALS: importació estàtica a dalt (com simulador_inversio
// S5 — el binding pre-mock es conserva; mock.module només afecta imports tardans)
import { PLANS } from "../src/lib/plans";
import { DIFF_LABELS } from "../src/lib/plan-change";
// S7 els necessita REALS: importació estàtica a dalt (com simulador_inversio
// S5 — el binding pre-mock es conserva; mock.module només afecta imports tardans)
import { PLANS } from "../src/lib/plans";
import { DIFF_LABELS } from "../src/lib/plan-change";

// ── Fixtures: un mini-lot sintètic controlat (província única) ───────────────

function muniFixture(over: Partial<IocMuniInput> = {}): IocMuniInput {
  return {
    code: "080000",
    comarca: "Barcelonès",
    province: "Barcelona",
    rentLatest: 900,
    rentPeriod: "2025",
    rentPrevYear: 850,
    rentPrevPeriod: "2024",
    rentHistory: { 2020: 800, 2021: 820, 2022: 840, 2023: 850, 2024: 850, 2025: 900 },
    rentSource: "INCASOL",
    comarcaRefLatest: null,
    comarcaRefPeriod: null,
    contractsLatest: 120,
    contractsPeriod: "2025",
    population: 20000,
    flujo: null,
    isTense: false,
    tenseList: null,
    censusRentalPercentage: 20,
    populationGrowth5y: 3,
    rentaHogar: 32000,
    rentaHogarPeriod: "2024",
    censusMainRental: 3000,
    ...over,
  };
}

/** Lot de 10 municipis amb les dades completes (provincia única ≥8). */
function fullLot(): IocMuniInput[] {
  return Array.from({ length: 10 }, (_, i) =>
    muniFixture({
      code: `0800${i.toString().padStart(2, "0")}`,
      rentLatest: 800 + i * 20,
      rentPrevYear: 750 + i * 19,
      rentHistory: {
        2020: 700 + i * 15,
        2021: 720 + i * 15,
        2022: 740 + i * 15,
        2023: 745 + i * 15,
        2024: 750 + i * 15,
        2025: 800 + i * 20,
      },
      contractsLatest: 20 + i * 30,
      population: 15000 + i * 2000,
      censusRentalPercentage: 15 + i * 1.5,
      populationGrowth5y: -2 + i * 0.8,
      rentaHogar: 25000 + i * 1500,
      censusMainRental: 1500 + i * 800,
      flujo: [2020, 2021, 2022, 2023, 2024, 2025].map((y) => ({ year: String(y), value: 15 + i * 4 + (y - 2020) })),
    }),
  );
}

// ── O1 — sub-càlculs purs ────────────────────────────────────────────────────

describe("O1 — sub-càlculs purs", () => {
  test("interannualPct: (900−850)/850 = +5,9 %; null honest si manca dada", () => {
    expect(interannualPct(900, 850)).toBe(5.9);
    expect(interannualPct(null, 850)).toBeNull();
    expect(interannualPct(900, null)).toBeNull();
    expect(interannualPct(900, 0)).toBeNull(); // mai divisió per zero
  });

  test("robustTrendPct: mediana dels canvis anuals consecutius; els forats NO s'interpolen", () => {
    // canvis: 2021→22 +2,5 % · 2022→23 +2,44 % · 2023→24 +2,4 % → mediana ~2,44
    const t = robustTrendPct({ 2020: 800, 2021: 800, 2022: 820, 2023: 840, 2024: 860 });
    expect(t).not.toBeNull();
    expect((t as number) > 2 && (t as number) < 2.6).toBe(true);
    // forat 2020→2022 (2 anys): NO compta com a parell, només els consecutius
    const gap = robustTrendPct({ 2020: 800, 2022: 840, 2023: 900, 2024: 930, 2025: 960 });
    expect(gap).not.toBeNull();
    // menys de 3 parells consecutius → null (sèrie insuficient)
    expect(robustTrendPct({ 2020: 800, 2021: 820, 2022: 840 })).toBeNull();
    expect(robustTrendPct(null)).toBeNull();
  });

  test("contractsPerK: 120 contractes / 20.000 hab = 6 per 1.000", () => {
    expect(contractsPerK(120, 20000)).toBe(6);
    expect(contractsPerK(120, 0)).toBeNull();
    expect(contractsPerK(null, 20000)).toBeNull();
  });

  test("flujoGrowth3y: finestra 3+3, volum mínim 18 i null si no arriba", () => {
    const g = flujoGrowth3y([
      { year: "2020", value: 30 },
      { year: "2021", value: 30 },
      { year: "2022", value: 30 },
      { year: "2023", value: 33 },
      { year: "2024", value: 36 },
      { year: "2025", value: 39 },
    ]);
    expect(g).toBe(20); // (33+36+39)/(30+30+30) − 1 = +20 %
    // total finestra 12 < 18 → null (municipi diminut: soroll)
    expect(flujoGrowth3y([
      { year: "2020", value: 2 },
      { year: "2021", value: 2 },
      { year: "2022", value: 2 },
      { year: "2023", value: 2 },
      { year: "2024", value: 2 },
      { year: "2025", value: 2 },
    ])).toBeNull();
    expect(flujoGrowth3y([{ year: "2024", value: 100 }])).toBeNull(); // <6 punts
    expect(flujoGrowth3y(null)).toBeNull();
  });

  test("medianOf i yearOfPeriod: utils del repo", () => {
    expect(medianOf([3, 1, 2])).toBe(2);
    expect(medianOf([1, 2, 3, 4])).toBe(2.5);
    expect(medianOf([])).toBeNull();
    expect(medianOf([null, undefined, 0])).toBeNull(); // 0 no és preu vàlid
    expect(yearOfPeriod("2025")).toBe("2025");
    expect(yearOfPeriod("2026 I trim.")).toBe("2026");
    expect(yearOfPeriod(null)).toBeNull();
  });
});

// ── O2 — validació de la config ─────────────────────────────────────────────

describe("O2 — validateIocConfig", () => {
  test("la config per defecte és vàlida i els pesos sumen 100", () => {
    expect(validateIocConfig(IOC_DEFAULT_CONFIG).ok).toBe(true);
    const sum = IOC_LETTERS.reduce((s, l) => s + IOC_DEFAULT_CONFIG.weights[l], 0);
    expect(sum).toBe(100);
  });

  test("pesos que no sumen 100 → error (gate de l'admin)", () => {
    const bad = { ...IOC_DEFAULT_CONFIG, weights: { A: 30, B: 25, C: 15, D: 15, E: 10, F: 10 } };
    expect(validateIocConfig(bad)).toEqual({ ok: false, error: "WEIGHTS_MUST_SUM_100" });
  });

  test("llindars incoherents (alta ≤ mitjana) → error", () => {
    const bad = { ...IOC_DEFAULT_CONFIG, thresholds: { alta: 40, mitjana: 45 } };
    expect(validateIocConfig(bad)).toEqual({ ok: false, error: "THRESHOLDS_INVALID" });
    const bad2 = { ...IOC_DEFAULT_CONFIG, minConfidence: 1.5 };
    expect(validateIocConfig(bad2)).toEqual({ ok: false, error: "MIN_CONFIDENCE_INVALID" });
  });
});

// ── O3 — invariants del motor ───────────────────────────────────────────────

describe("O3 — computeIocAll: invariants", () => {
  const lot = fullLot();
  const res = computeIocAll(lot);

  test("IOC dins [0,100], confiança dins [0,1], pesos efectius que sumen 100", () => {
    for (const r of res) {
      expect(r.ioc).not.toBeNull();
      expect((r.ioc as number)).toBeGreaterThanOrEqual(0);
      expect((r.ioc as number)).toBeLessThanOrEqual(100);
      expect(r.confidence).toBeGreaterThanOrEqual(0);
      expect(r.confidence).toBeLessThanOrEqual(1);
      const wsum = Math.round(IOC_LETTERS.reduce((s, l) => s + r.weightsUsed[l], 0));
      expect(wsum).toBe(100);
      expect(r.coverageW).toBe(100); // lot complet: totes les lletres
      expect(r.dataStatus).toBe("OK");
      expect(r.band).not.toBeNull();
    }
  });

  test("determinisme: mateixa entrada → sortida idèntica", () => {
    const again = computeIocAll(lot);
    expect(JSON.stringify(again)).toBe(JSON.stringify(res));
  });

  test("monotonicitat: el municipi amb més activitat té B més alt", () => {
    const byCode = new Map(res.map((r) => [r.code, r]));
    const low = byCode.get("080000") as { iocB: number };
    const high = byCode.get("080009") as { iocB: number };
    expect(high.iocB).toBeGreaterThan(low.iocB);
  });

  test("desglossament traçable: 12 sub-indicadors amb rawValue i period", () => {
    const r = res[0];
    expect(r.subs.length).toBe(12);
    expect(r.subs.map((s) => s.code)).toEqual(["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "D1", "D2", "E1", "F1"]);
    for (const s of r.subs) {
      expect(s.available).toBe(true);
      expect(s.normalized).not.toBeNull();
      expect(s.normalized).toBeGreaterThanOrEqual(0);
      expect(s.normalized).toBeLessThanOrEqual(100);
    }
  });
});

// ── O4 — honestitat de dades ────────────────────────────────────────────────

describe("O4 — honestitat: nulls, estimacions i bandes", () => {
  test("sense cap preu (SENSE_DADA): IOC null i NO_DATA, mai zeros inventats", () => {
    const lot = fullLot().map((m, i) =>
      i === 0
        ? muniFixture({
            code: "080000",
            rentLatest: null,
            rentPrevYear: null,
            rentHistory: null,
            rentSource: "SENSE_DADA",
            comarcaRefLatest: null,
          })
        : m,
    );
    const r = computeIocAll(lot).find((x) => x.code === "080000") as { ioc: number | null; dataStatus: string };
    expect(r.ioc).toBeNull();
    expect(r.dataStatus).toBe("NO_DATA");
  });

  test("COMARCA_REF: IOC amb marca d'estimació, confiança penalitzada (0,75 de frescor)", () => {
    const lot = fullLot().map((m, i) =>
      i === 1
        ? muniFixture({
            code: "080001",
            rentLatest: null,
            rentPrevYear: null,
            rentHistory: null,
            rentSource: "COMARCA_REF",
            comarcaRefLatest: 850,
            comarcaRefPeriod: "2025",
          })
        : m,
    );
    const r = computeIocAll(lot).find((x) => x.code === "080001") as {
      ioc: number | null;
      dataStatus: string;
      confidence: number;
      meta: { rentIsComarcaRef: boolean; rentEffective: number | null };
    };
    expect(r.ioc).not.toBeNull();
    expect(r.dataStatus).toBe("ESTIMACIO_COMARCA");
    expect(r.meta.rentIsComarcaRef).toBe(true);
    expect(r.meta.rentEffective).toBe(850);
    expect(r.confidence).toBeLessThanOrEqual(0.75); // frescor màxim de la ref. (0,75 × coberta 0,75 × volum 1,0 = 0,56)
    // la banda pot existir: 0,56 ≥ 0,5 i coberta 75 ≥ 75 (A cau per manca de sèrie municipal, no pesa)
    expect(r.confidence).toBeGreaterThanOrEqual(0.5);
    expect(r.band).not.toBeNull();
  });

  test("COMARCA_REF + pocs contractes: sense banda i estat d'insuficiència", () => {
    const lot = fullLot().map((m, i) =>
      i === 2
        ? muniFixture({
            code: "080002",
            rentLatest: null,
            rentPrevYear: null,
            rentHistory: null,
            rentSource: "COMARCA_REF",
            comarcaRefLatest: 800,
            comarcaRefPeriod: "2025",
            contractsLatest: 4,
            flujo: null,
          })
        : m,
    );
    const r = computeIocAll(lot).find((x) => x.code === "080002") as {
      ioc: number | null;
      band: string | null;
      confidence: number;
      dataStatus: string;
    };
    expect(r.ioc).not.toBeNull(); // l'IOC es publica (hi ha preu de referència)
    expect(r.band).toBeNull(); // però SENSE banda: 0,75×0,45 < 0,5
    expect(r.confidence).toBeLessThan(0.5);
    expect(r.dataStatus).toBe("ESTIMACIO_COMARCA");
  });

  test("preu no actualitzat (≤2022): estat PREU_NO_ACTUALITZAT i frescor 0,7", () => {
    const lot = fullLot().map((m, i) =>
      i === 3
        ? muniFixture({
            code: "080003",
            rentPeriod: "2021",
            rentPrevPeriod: "2020",
            rentHistory: { 2019: 700, 2020: 710, 2021: 720 },
          })
        : m,
    );
    const r = computeIocAll(lot).find((x) => x.code === "080003") as {
      ioc: number | null;
      dataStatus: string;
      confidence: number;
    };
    expect(r.ioc).not.toBeNull();
    expect(r.dataStatus).toBe("PREU_NO_ACTUALITZAT");
    expect(r.confidence).toBeLessThan(0.9);
  });

  test("redistribució: sense cap lletra A ni F, els pesos efectius sumen 100 sobre B/C/D/E", () => {
    const lot = fullLot().map((m, i) =>
      i === 4
        ? muniFixture({
            code: "080004",
            rentLatest: null,
            rentPrevYear: null,
            rentHistory: null,
            rentSource: "SENSE_DADA",
            comarcaRefLatest: null,
            censusMainRental: null,
            // B, C, D, E continuen disponibles
          })
        : m,
    );
    const r = computeIocAll(lot).find((x) => x.code === "080004") as {
      ioc: number | null;
      weightsUsed: Record<string, number>;
      coverageW: number;
      iocA: number | null;
      iocF: number | null;
    };
    expect(r.ioc).toBeNull(); // sense preu res (encara que B/C/D/E hi siguin)
    expect(r.iocA).toBeNull();
    expect(r.iocF).toBeNull();
    expect(r.coverageW).toBe(65); // B+C+D+E = 25+15+15+10 (A i F sense dada)
    expect(Math.round(r.weightsUsed.B + r.weightsUsed.C + r.weightsUsed.D + r.weightsUsed.E)).toBe(100); // redistribuïts
  });

  test("amb preu de comarca i A/F caiguts: pesos redistribuïts i IOC calculable", () => {
    const lot = fullLot().map((m, i) =>
      i === 5
        ? muniFixture({
            code: "080005",
            rentLatest: null,
            rentPrevYear: null,
            rentHistory: null,
            rentSource: "COMARCA_REF",
            comarcaRefLatest: 860,
            comarcaRefPeriod: "2025",
            censusMainRental: null, // F cau
          })
        : m,
    );
    const r = computeIocAll(lot).find((x) => x.code === "080005") as {
      ioc: number | null;
      weightsUsed: Record<string, number>;
      coverageW: number;
      iocF: number | null;
    };
    expect(r.ioc).not.toBeNull();
    expect(r.iocF).toBeNull();
    expect(r.weightsUsed.F).toBe(0);
    expect(Math.round(r.weightsUsed.B + r.weightsUsed.C + r.weightsUsed.D + r.weightsUsed.E)).toBe(100);
    expect(r.coverageW).toBe(65); // 100 − 25 (A, ref. comarca sense sèrie) − 10 (F)
  });

  test("rescat multianual: <10 contractes però finestra 3+3 amb volum → confiança superior a sense rescat", () => {
    const base = muniFixture({
      code: "080006",
      contractsLatest: 6, // < 10
      flujo: [2020, 2021, 2022, 2023, 2024, 2025].map((y) => ({ year: String(y), value: 12 + (y - 2020) })),
    });
    const noRescat = muniFixture({ code: "080006", contractsLatest: 6, flujo: null });
    const withLot = computeIocAll([base, ...fullLot().slice(0, 9)]);
    const withoutLot = computeIocAll([noRescat, ...fullLot().slice(0, 9)]);
    const c1 = (withLot.find((x) => x.code === "080006") as { confidence: number }).confidence;
    const c2 = (withoutLot.find((x) => x.code === "080006") as { confidence: number }).confidence;
    expect(c1).toBeGreaterThan(c2); // el rescat multianual aixeca la confiança
  });
});

// ── O5 — senyals explicables ────────────────────────────────────────────────

describe("O5 — senyals", () => {
  test("municipi tens → MUNI_TENSAT amb la llista; no tens → MUNI_NO_TENSAT", () => {
    const lot = fullLot().map((m, i) => (i === 0 ? muniFixture({ code: "080000", isTense: true, tenseList: "C" }) : m));
    const res = computeIocAll(lot);
    const tens = res.find((x) => x.code === "080000");
    const noTens = res.find((x) => x.code === "080001");
    expect(tens?.signals.some((s) => s.code === "MUNI_TENSAT" && s.params.llista === "C")).toBe(true);
    expect(noTens?.signals.some((s) => s.code === "MUNI_NO_TENSAT")).toBe(true);
  });

  test("pujada de preu ≥3 % → PREU_PUJA amb el percentatge", () => {
    const res = computeIocAll(fullLot());
    expect(res[0].signals.some((s) => s.code === "PREU_PUJA" && typeof s.params.pct === "number")).toBe(true);
  });

  test("sense banda → senyal DADES_LIMITADES amb el motiu", () => {
    const lot = fullLot().map((m, i) =>
      i === 2
        ? muniFixture({
            code: "080002",
            rentLatest: null,
            rentSource: "COMARCA_REF",
            comarcaRefLatest: 800,
            rentPrevYear: null,
            rentHistory: null,
            contractsLatest: 3,
            flujo: null,
          })
        : m,
    );
    const r = computeIocAll(lot).find((x) => x.code === "080002");
    const sig = r?.signals.find((s) => s.code === "DADES_LIMITADES");
    expect(sig).toBeDefined();
    expect(sig?.params.motiu).toBe("ESTIMACIO_COMARCA");
  });

  test("totes les senyals tenen meta ca/es registrada (cap codi orfe al render)", () => {
    const res = computeIocAll(fullLot());
    for (const r of res) {
      for (const s of r.signals) {
        expect(SIGNAL_META[s.code]).toBeDefined();
      }
    }
  });
});

// ── O6 — lot REAL complet (947 municipis del seed) ───────────────────────────

describe("O6 — invariants sobre les dades reals del seed", () => {
  interface SeedMuni {
    code: string;
    comarca?: string | null;
    province?: string | null;
    rentLatest?: number | null;
    rentPeriod?: string | null;
    rentPrevYear?: number | null;
    rentPrevPeriod?: string | null;
    rentHistory?: Record<string, number> | null;
    rentSource?: string | null;
    contractsLatest?: number | null;
    contractsPeriod?: string | null;
    isTense?: boolean;
    tenseList?: string | null;
  }
  const seed = JSON.parse(
    readFileSync(new URL("../data/municipalities.json", import.meta.url), "utf8"),
  ) as SeedMuni[];

  const lot: IocMuniInput[] = seed.map((m) => ({
    code: m.code,
    comarca: m.comarca ?? null,
    province: m.province ?? null,
    rentLatest: m.rentLatest ?? null,
    rentPeriod: m.rentPeriod ?? null,
    rentPrevYear: m.rentPrevYear ?? null,
    rentPrevPeriod: m.rentPrevPeriod ?? null,
    rentHistory: m.rentHistory ?? null,
    rentSource: m.rentSource ?? null,
    comarcaRefLatest: null, // s'omple a sota amb la metodologia del seed (vegeu sota)
    comarcaRefPeriod: null,
    contractsLatest: m.contractsLatest ?? null,
    contractsPeriod: m.contractsPeriod ?? null,
    population: null,
    flujo: null,
    isTense: Boolean(m.isTense),
    tenseList: m.tenseList ?? null,
    censusRentalPercentage: null,
    populationGrowth5y: null,
    rentaHogar: null,
    rentaHogarPeriod: null,
    censusMainRental: null,
  }));

  // El JSON del seed NO porta comarcaRefLatest (la BD sí: la calcula seed.ts
  // — schema Municipality: «mitjana ponderada pel nº de contractes dels
  // municipis de la comarca EL MATEIX ANY, mai dada inventada»). La repliquem
  // AQUÍ amb la mateixa metodologia per exercitar la via COMARCA_REF completa.
  const byComarca2025 = new Map<string, Array<{ rent: number; w: number }>>();
  for (const m of lot) {
    if (m.rentSource === "INCASOL" && m.rentLatest != null && m.rentPeriod === "2025") {
      const k = m.comarca ?? "Ø";
      const arr = byComarca2025.get(k) ?? [];
      arr.push({ rent: m.rentLatest, w: m.contractsLatest ?? 1 });
      byComarca2025.set(k, arr);
    }
  }
  for (const m of lot) {
    if (m.rentSource === "COMARCA_REF") {
      const arr = byComarca2025.get(m.comarca ?? "Ø");
      if (arr && arr.length > 0) {
        const wSum = arr.reduce((s, x) => s + x.w, 0);
        m.comarcaRefLatest = wSum > 0 ? arr.reduce((s, x) => s + x.rent * x.w, 0) / wSum : null;
        m.comarcaRefPeriod = "2025";
      }
    }
  }

  const res = computeIocAll(lot);

  test("els 947 munis es processen i cap IOC fora de rang", () => {
    expect(res.length).toBe(947);
    for (const r of res) {
      if (r.ioc != null) {
        expect(r.ioc).toBeGreaterThanOrEqual(0);
        expect(r.ioc).toBeLessThanOrEqual(100);
      }
    }
  });

  test("cap municipi sense preu (audit FASE 0: SENSE_DADA = 0 amb la ref. de comarca del seed)", () => {
    const noData = res.filter((r) => r.dataStatus === "NO_DATA");
    expect(noData.length).toBe(0); // tots tenen fiança o ref. de comarca del mateix any
    const estimacio = res.filter((r) => r.dataStatus === "ESTIMACIO_COMARCA");
    expect(estimacio.length).toBe(254); // audit FASE 0 §1.1
  });

  test("els percentils provincials són coherents: dins d'una província els extrems queden als extrems", () => {
    const provMap = new Map(seed.map((m) => [m.code, m.province ?? "Ø"]));
    const bc = res.find((r) => r.code === "080193"); // Barcelona
    expect(bc).toBeDefined();
    expect(provMap.get("080193")).toBe("Barcelona");
    expect(bc?.iocB).not.toBeNull();
    if (bc?.iocB != null) expect(bc.iocB).toBeGreaterThanOrEqual(90); // volum màxim provincial
  });

  test("bandes: cap muni amb banda sense confiança suficient (gate coherent)", () => {
    for (const r of res) {
      if (r.band != null) {
        expect(r.confidence).toBeGreaterThanOrEqual(IOC_DEFAULT_CONFIG.minConfidence);
        expect(r.coverageW).toBeGreaterThanOrEqual(IOC_DEFAULT_CONFIG.minCoverage);
      }
    }
  });

  test("estats dominants coherents amb l'auditoria: PREU_NO_ACTUALITZAT (>0), VOLUM_BAIX (>200), OK (>0)", () => {
    const counts = res.reduce<Record<string, number>>((acc, r) => {
      acc[r.dataStatus] = (acc[r.dataStatus] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts["PREU_NO_ACTUALITZAT"]).toBeGreaterThan(0); // 77 esperats
    expect((counts["VOLUM_BAIX"] ?? 0) + (counts["DADES_INSUFICIENTS"] ?? 0)).toBeGreaterThan(150); // 182 verificats: ~246 INCASOL <10 contractes − 64 amb preu vell (PREU_NO_ACTUALITZAT)
    expect(counts["ESTIMACIO_COMARCA"]).toBe(254);
    expect(counts["OK"]).toBeGreaterThan(0);
  });
});

// ── S6 — RUTES /api/oportunitats/* (gating server-side + contracte) ───────────
//
// Mocks del mateix estil que simulador_inversio.test.ts S6: auth/plans/
// rate-limit/db substituïts; el motor IOC i el generador PDF són REALS (purs).

const state: {
  authUser: { id: string; email: string; plan: string; role?: string; emailVerifiedAt: Date | null } | null;
  planAllowsImpl: (p: string, f: string) => boolean;
  rankingRows: Array<Record<string, unknown>>;
  detail: { muni: Record<string, unknown> | null; score: Record<string, unknown> | null };
  comparisonRows: Array<Record<string, unknown>>;
  comparatorMax: number;
  pdfLimit: number;
  pdfUsed: number;
  recalcCalls: number;
  lastComparisonCodes: string[] | null;
  configWritten: Array<Record<string, unknown>>;
} = {
  authUser: { id: "u1", email: "u1@example.com", plan: "PRO", emailVerifiedAt: new Date() },
  planAllowsImpl: () => true,
  rankingRows: [],
  detail: { muni: null, score: null },
  comparisonRows: [],
  comparatorMax: 6,
  pdfLimit: 30,
  pdfUsed: 0,
  recalcCalls: 0,
  lastComparisonCodes: null,
  configWritten: [],
};

mock.module("@/lib/db", () => ({
  db: {
    opportunityConfig: {
      findMany: async () => [],
      updateMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.configWritten.push(data);
        return { id: "cfg_new", ...data };
      },
    },
    opportunityScore: {
      findUnique: async () => null,
      findMany: async () => [],
      create: async () => ({}),
      update: async () => ({}),
      count: async () => 0,
      groupBy: async () => [],
    },
    subscriptionUsage: {
      count: async () => state.pdfUsed,
      upsert: async () => ({}),
    },
    event: { create: async () => ({}) },
    auditLog: { create: async () => ({}) },
    importRun: { create: async () => ({ id: "run1" }), update: async () => ({}) },
  },
}));

mock.module("@/lib/auth", () => ({
  requireVerifiedUser: async () => {
    if (!state.authUser) throw new Error("UNAUTHENTICATED");
    if (!state.authUser.emailVerifiedAt) throw new Error("EMAIL_NOT_VERIFIED");
    return state.authUser;
  },
  requireAdmin: async () => {
    if (!state.authUser || state.authUser.role !== "ADMIN") throw new Error("FORBIDDEN");
    return { ...state.authUser, id: "admin1" };
  },
  isEmailNotVerifiedError: (e: unknown) => e instanceof Error && e.message === "EMAIL_NOT_VERIFIED",
}));

mock.module("@/lib/rate-limit", () => ({ rateLimit: async () => ({ ok: true }) }));

mock.module("@/lib/plans", () => ({
  planAllows: async (p: string, f: string) => state.planAllowsImpl(p, f),
  normalizePlan: (v: string | null | undefined) => (v === "PRO" || v === "PREMIUM" ? "PRO" : "FREE"),
  planName: (p: string) => (p === "PRO" ? "Pro Agents" : "Gratuït"),
  getPlanSettings: async () => ({
    FREE: { comparatorMax: 2 },
    PRO: { comparatorMax: state.comparatorMax },
  }),
  pdfLimitForPlan: async () => state.pdfLimit,
}));

mock.module("@/lib/subscription", () => ({
  recordUsage: async () => 1,
  monthKey: () => "2027-01",
  USAGE_TYPES: { PDF_REPORT: "PDF_REPORT" },
  pdfUsageKey: (kind: string, code: string) => `PDF_REPORT:${kind}:${code}`,
}));

mock.module("@/lib/report-data", () => ({
  maskEmail: (e: string) => (e ? e.replace(/(.{2}).+(@.+)/, "$1***$2") : "u***@x"),
}));

mock.module("@/lib/oportunitat-data", () => ({
  getOpportunityConfig: async () => ({ ...IOC_DEFAULT_CONFIG }),
  getLatestOpportunityPeriod: async () => "2025",
  getOpportunityRanking: async () => state.rankingRows,
  getOpportunityTeaser: async () => ({
    period: "2025",
    total: 947,
    withIoc: 947,
    withBand: 573,
    byBand: { ALTA: 140, MITJANA: 288, BAIXA: 19 },
    lastRun: null,
  }),
  getOpportunityDetail: async (code: string) => {
    if (state.detail.muni && (state.detail.muni as { code: string }).code !== code) {
      return { muni: null, score: null };
    }
    return { muni: state.detail.muni, score: state.detail.score };
  },
  getOpportunityComparison: async (codes: string[]) => {
    state.lastComparisonCodes = codes;
    return state.comparisonRows.filter((r) => codes.includes(String(r.code)));
  },
  getOpportunityAdminStats: async () => ({
    period: "2025",
    byStatus: [],
    byBand: [],
    lastRuns: [],
  }),
  recalcOpportunityScores: async (actor?: string) => {
    state.recalcCalls++;
    return {
      runId: "run1",
      period: "2025",
      total: 947,
      created: 947,
      updated: 0,
      withIoc: 947,
      withBand: 573,
      byStatus: { OK: 573 },
      status: "OK",
      actor,
    };
  },
}));

const { GET: GETRanking } = await import("../src/app/api/_impl/oportunitats/ranking/route");
const { GET: GETMuni } = await import("../src/app/api/_impl/oportunitats/muni/[code]/route");
const { POST: POSTComparador } = await import("../src/app/api/_impl/oportunitats/comparador/route");
const { GET: GETTeaser } = await import("../src/app/api/_impl/oportunitats/route");

const jsonOf = async (r: Response): Promise<Record<string, unknown>> => (await r.json()) as Record<string, unknown>;

function detailFixture(): { muni: Record<string, unknown>; score: Record<string, unknown> } {
  return {
    muni: {
      code: "081136",
      name: "Manresa",
      comarca: "Bages",
      province: "Barcelona",
      slug: "manresa",
      rentLatest: 584.7,
      rentPeriod: "2025",
      contractsLatest: 1468,
      isTense: true,
      tenseList: "A",
    },
    score: {
      code: "081136",
      ioc: 68.2,
      iocA: 46.8,
      iocB: 86.7,
      iocC: 99.3,
      iocD: 51.3,
      iocE: 25,
      iocF: 97,
      weightsUsed: { A: 25, B: 25, C: 15, D: 15, E: 10, F: 10 },
      coverageW: 100,
      confidence: 1,
      dataStatus: "OK",
      band: "ALTA",
      signals: [{ code: "MUNI_TENSAT", params: { llista: "A" } }],
      subs: [],
      meta: { comarcaMedian: 552, provinceMedian: 741.4, contractsPerK: 17.9, flujoGrowth3y: -7.6, rentEffective: 584.7, rentIsComarcaRef: false },
      period: "2025",
      computedAt: new Date().toISOString(),
      methodologyVersion: "1.0",
    },
  };
}

describe("S6 — rutes /api/oportunitats/* (gating server-side complet)", () => {
  beforeEach(() => {
    state.authUser = { id: "u1", email: "u1@example.com", plan: "PRO", emailVerifiedAt: new Date() };
    state.planAllowsImpl = () => true;
    state.detail = detailFixture();
    state.rankingRows = [];
    state.comparisonRows = [];
    state.comparatorMax = 6;
    state.pdfUsed = 0;
  });

  test("ranking: sense sessió → 401; FREE → 403 PLAN_REQUIRED (cap dada de pagament)", async () => {
    state.authUser = null;
    let res = await GETRanking(new Request("http://x/api/oportunitats/ranking"));
    expect(res.status).toBe(401);
    state.authUser = { id: "u1", email: "u1@example.com", plan: "FREE", emailVerifiedAt: new Date() };
    state.planAllowsImpl = (_p, f) => f !== "oportunitats";
    res = await GETRanking(new Request("http://x/api/oportunitats/ranking"));
    expect(res.status).toBe(403);
    const d = await jsonOf(res);
    expect(d.error).toBe("PLAN_REQUIRED");
    expect(d.plan).toBe("PRO");
  });

  test("ranking: PRO → 200 amb rows, subMeta i signalMeta (el gate és del SERVIDOR)", async () => {
    state.rankingRows = [
      { code: "081136", name: "Manresa", ioc: 68.2, confidence: 1, dataStatus: "OK", band: "ALTA" },
    ];
    const res = await GETRanking(new Request("http://x/api/oportunitats/ranking"));
    expect(res.status).toBe(200);
    const d = await jsonOf(res);
    expect(d.period).toBe("2025");
    expect(Array.isArray(d.rows)).toBe(true);
    expect((d.rows as Array<Record<string, unknown>>).length).toBe(1);
    expect((d.subMeta as Record<string, unknown>).A1).toBeDefined();
    expect((d.signalMeta as Record<string, unknown>).MUNI_TENSAT).toBeDefined();
  });

  test("teaser públic: 200 SENSE sessió, cap IOC per municipi (només comptadors)", async () => {
    const res = await GETTeaser();
    expect(res.status).toBe(200);
    const d = await jsonOf(res);
    expect(d.requiresPlan).toBe("PRO");
    expect((d.teaser as Record<string, unknown>).total).toBe(947);
    // cap llista de municipis al teaser
    expect(d.rows).toBeUndefined();
    expect(d.ranking).toBeUndefined();
  });

  test("fitxa: PRO → 200 amb score complet; municipi inexistent → 404; sense càlcul → 422", async () => {
    let res = await GETMuni(new Request("http://x/api/oportunitats/muni/081136"), { params: Promise.resolve({ code: "081136" }) });
    expect(res.status).toBe(200);
    let d = await jsonOf(res);
    expect((d.score as Record<string, unknown>).ioc).toBe(68.2);
    expect((d.muni as Record<string, unknown>).name).toBe("Manresa");
    // inexistent
    state.detail = { muni: null, score: null };
    res = await GETMuni(new Request("http://x/api/oportunitats/muni/999999"), { params: Promise.resolve({ code: "999999" }) });
    expect(res.status).toBe(404);
    // existeix però sense score
    state.detail = { muni: { code: "999999", name: "X" }, score: null };
    res = await GETMuni(new Request("http://x/api/oportunitats/muni/999999"), { params: Promise.resolve({ code: "999999" }) });
    expect(res.status).toBe(422);
    expect((await jsonOf(res)).error).toBe("NO_SCORE");
  });

  test("comparador: FREE → 403; body invàlid → 400; MIN_2; topall comparatorMax del SERVIDOR", async () => {
    state.planAllowsImpl = (_p, f) => f !== "oportunitats";
    let res = await POSTComparador(
      new Request("http://x/api/oportunitats/comparador", { method: "POST", body: JSON.stringify({ codes: ["081136"] }) }),
    );
    expect(res.status).toBe(403);
    state.planAllowsImpl = () => true;
    // body no JSON
    res = await POSTComparador(new Request("http://x", { method: "POST", body: "no json" }));
    expect(res.status).toBe(400);
    expect((await jsonOf(res)).error).toBe("BAD_JSON");
    // sense codes
    res = await POSTComparador(
      new Request("http://x", { method: "POST", body: JSON.stringify({}) }),
    );
    expect(res.status).toBe(400);
    expect((await jsonOf(res)).error).toBe("BAD_CODES");
    // 1 sol muni → MIN_2
    res = await POSTComparador(
      new Request("http://x", { method: "POST", body: JSON.stringify({ codes: ["081136"] }) }),
    );
    expect(res.status).toBe(400);
    expect((await jsonOf(res)).error).toBe("MIN_2");
    // 8 codis → topall 6 del pla (comparatorMax mana el SERVIDOR, no el client)
    state.comparisonRows = ["081136", "080193", "170003", "250018", "430099", "431331", "082824", "251214"].map((c) => ({
      code: c,
      muniName: `M${c}`,
      ioc: 50,
      confidence: 0.9,
      band: "MITJANA",
    }));
    res = await POSTComparador(
      new Request("http://x", { method: "POST", body: JSON.stringify({ codes: ["081136", "080193", "170003", "250018", "430099", "431331", "082824", "251214"] }) }),
    );
    expect(res.status).toBe(200);
    const d = await jsonOf(res);
    expect(d.max).toBe(6);
    expect(state.lastComparisonCodes?.length).toBe(6);
  });

  test("informe PDF: PRO + quota → 200 amb %PDF i quota registrada; quota exhaurida → 402", async () => {
    const { GET: GETInforme } = await import("../src/app/api/_impl/oportunitats/informe/route");
    state.pdfLimit = 30;
    state.pdfUsed = 29;
    state.detail = detailFixture();
    let res = await GETInforme(new Request("http://x/api/oportunitats/informe?mun=081136"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 4).toString("ascii")).toBe("%PDF");
    // quota exhaurida → 402 abans de generar
    state.pdfUsed = 30;
    res = await GETInforme(new Request("http://x/api/oportunitats/informe?mun=081136"));
    expect(res.status).toBe(402);
    expect((await jsonOf(res)).error).toBe("QUOTA_EXCEEDED");
    // sense paràmetres → 400
    res = await GETInforme(new Request("http://x/api/oportunitats/informe"));
    expect(res.status).toBe(400);
  });

  test("informe PDF de COMPARACIÓ (codes): 200 amb %PDF i clau de quota comparativa", async () => {
    const { GET: GETInforme } = await import("../src/app/api/_impl/oportunitats/informe/route");
    state.pdfUsed = 0;
    state.comparisonRows = [
      { code: "081136", muniName: "Manresa", ioc: 68.2, confidence: 1, band: "ALTA" },
      { code: "080193", muniName: "Barcelona", ioc: 62.1, confidence: 1, band: "ALTA" },
    ];
    const res = await GETInforme(new Request("http://x/api/oportunitats/informe?codes=081136,080193&locale=es"));
    expect(res.status).toBe(200);
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 4).toString("ascii")).toBe("%PDF");
  });

  test("admin PUT: pesos que no sumen 100 → 400 WEIGHTS_MUST_SUM_100; vàlid → 200 ok", async () => {
    const { GET: GETAdmin, PUT: PUTAdmin } = await import("../src/app/api/_impl/admin/oportunitats/route");
    state.authUser = { id: "admin1", email: "a@x.com", plan: "PRO", role: "ADMIN", emailVerifiedAt: new Date() };
    let res = await PUTAdmin(
      new Request("http://x/api/admin/oportunitats", {
        method: "PUT",
        body: JSON.stringify({
          weights: { A: 30, B: 25, C: 15, D: 15, E: 10, F: 10 },
          thresholds: { alta: 65, mitjana: 45 },
        }),
      }),
    );
    expect(res.status).toBe(400);
    expect((await jsonOf(res)).error).toBe("WEIGHTS_MUST_SUM_100");
    res = await PUTAdmin(
      new Request("http://x/api/admin/oportunitats", {
        method: "PUT",
        body: JSON.stringify({
          weights: { A: 25, B: 25, C: 15, D: 15, E: 10, F: 10 },
          thresholds: { alta: 65, mitjana: 45 },
          minConfidence: 0.5,
          minCoverage: 75,
          minContracts: 10,
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect((await jsonOf(res)).ok).toBe(true);
    expect(state.configWritten.length).toBe(1); // una fila nova activa
    // GET admin amb sessió admin → 200 amb config
    res = await GETAdmin();
    expect(res.status).toBe(200);
  });

  test("admin GET sense rol ADMIN → 403 FORBIDDEN", async () => {
    const { GET: GETAdmin } = await import("../src/app/api/_impl/admin/oportunitats/route");
    state.authUser = { id: "u1", email: "u1@example.com", plan: "PRO", role: "USER", emailVerifiedAt: new Date() };
    const res = await GETAdmin();
    expect(res.status).toBe(403);
  });

  test("recalc: admin → 200 amb resum; usuari normal sense secret → 403", async () => {
    const { POST: POSTRecalc } = await import("../src/app/api/_impl/admin/oportunitats/recalc/route");
    delete process.env.CRON_SECRET;
    state.authUser = { id: "u1", email: "u1@example.com", plan: "PRO", role: "USER", emailVerifiedAt: new Date() };
    let res = await POSTRecalc(new Request("http://x", { method: "POST" }));
    expect(res.status).toBe(403);
    state.authUser = { id: "admin1", email: "a@x.com", plan: "PRO", role: "ADMIN", emailVerifiedAt: new Date() };
    res = await POSTRecalc(new Request("http://x", { method: "POST" }));
    expect(res.status).toBe(200);
    const d = await jsonOf(res);
    expect((d.summary as Record<string, unknown>).total).toBe(947);
    expect(state.recalcCalls).toBe(1);
  });
});

// ── S7 — cablejament (hub, dispatcher, sitemap, migració, cron) ─────────────

describe("S7 — cablejament i integració del mòdul", () => {
  test("AppShell: ruta #/oportunitats + menú (desktop i mòbil) + peu Producte", () => {
    const src = readFileSync(new URL("../src/components/AppShell.tsx", import.meta.url), "utf8");
    expect(src).toContain('view === "/oportunitats"');
    expect(src).toContain('link("/oportunitats"');
    expect(src).toContain('footLink("/oportunitats"');
    // el menú continua sent PLA: cap submenu
    expect(src).not.toContain('subMenu');
  });

  test("OportunitatsView: candau PRO + 5 pestanyes del hub + cap càlcul al client", () => {
    const src = readFileSync(new URL("../src/components/views/OportunitatsView.tsx", import.meta.url), "utf8");
    expect(src).toContain("hasProAgentsAccess");
    expect(src).toContain('"/api/oportunitats/ranking"');
    expect(src).toContain("/api/oportunitats/muni/");
    expect(src).toContain('"/api/oportunitats/comparador"');
    // el client NO recalcula l'IOC (només formata el que mana el servidor)
    expect(src).not.toContain("computeIocAll");
  });

  test("dispatcher: totes les rutes _impl del mòdul registrades (gate de drift)", () => {
    const src = readFileSync(new URL("../src/app/api/[[...path]]/route.ts", import.meta.url), "utf8");
    expect(src).toContain('_impl/oportunitats/route"');
    expect(src).toContain('_impl/oportunitats/ranking/route"');
    expect(src).toContain('_impl/oportunitats/muni/[code]/route"');
    expect(src).toContain('_impl/oportunitats/comparador/route"');
    expect(src).toContain('_impl/oportunitats/informe/route"');
    expect(src).toContain('_impl/admin/oportunitats/route"');
    expect(src).toContain('_impl/admin/oportunitats/recalc/route"');
  });

  test("cap Serverless Function nova: vercel.json amb els mateixos 8 crons (cap de nou)", () => {
    const src = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
    const n = (src.match(/"path"/g) ?? []).length;
    expect(n).toBe(8); // els crons existents; l'IOC va al pas 4 del cron rental-share
  });

  test("cron rental-share: pas 4 IOC amb try/catch que mai tomba el cron", () => {
    const src = readFileSync(new URL("../src/app/api/_impl/cron/rental-share/route.ts", import.meta.url), "utf8");
    expect(src).toContain("recalcOpportunityScores");
    expect(src).toContain("steps.ioc");
  });

  test("migració ADDITIVA amb capçalera obligatòria i cap DROP/ALTER", () => {
    const sql = readFileSync(
      new URL("../prisma/migrations/20270102140000_detector_oportunitats_ioc/migration.sql", import.meta.url),
      "utf8",
    );
    expect(sql).toContain("Migració ADDITIVA");
    expect(sql).toContain("CREATE TABLE \"OpportunityScore\"");
    expect(sql).toContain("CREATE TABLE \"OpportunityConfig\"");
    // cap sentència destructiva (s'ignoren les línies de comentari --)
    const statements = sql.split("\n").filter((l) => !l.trim().startsWith("--"));
    for (const st of statements) {
      expect(st.toUpperCase()).not.toContain("DROP ");
      expect(st.toUpperCase()).not.toMatch(/\bALTER\b/);
    }
  });

  test("update_all.sh enganxat al recàlcul IOC (pas 5)", () => {
    const src = readFileSync(new URL("../scripts/update_all.sh", import.meta.url), "utf8");
    expect(src).toContain("recalc_oportunitats");
  });

  test("plans: flag oportunitats (PRO true, FREE false) + etiqueta del diff", () => {
    expect(PLANS.PRO.features.oportunitats).toBe(true);
    expect(PLANS.FREE.features.oportunitats).toBe(false);
    expect(DIFF_LABELS.oportunitats[0]).toContain("Oportunitats");
  });

  test("sitemap: /oportunitats indexable + pàgina fina amb HashBridge", () => {
    const sm = readFileSync(new URL("../src/app/sitemap.ts", import.meta.url), "utf8");
    expect(sm).toContain("/oportunitats");
    const page = readFileSync(new URL("../src/app/oportunitats/page.tsx", import.meta.url), "utf8");
    expect(page).toContain('HashBridge to="/#/oportunitats"');
  });

  test("CI: la matriu inclou oportunitat_ioc (un procés per fitxer)", () => {
    const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    expect(ci).toContain("oportunitat_ioc");
  });

  test("les rutes de LECTURA no escriuen res a la BD (cap event/quota per visita)", () => {
    const ranking = readFileSync(new URL("../src/app/api/_impl/oportunitats/ranking/route.ts", import.meta.url), "utf8");
    const muni = readFileSync(new URL("../src/app/api/_impl/oportunitats/muni/[code]/route.ts", import.meta.url), "utf8");
    for (const src of [ranking, muni]) {
      expect(src).not.toContain("recordUsage");
      expect(src).not.toContain("subscriptionUsage");
      expect(src).not.toContain(".create(");
      expect(src).not.toContain(".update(");
    }
  });
});
