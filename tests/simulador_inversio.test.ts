/**
 * v92 — Simulador d'inversió inmobiliaria (mòdul PRO).
 * Tests del contracte: càlcul pur + sanificació + rutes amb mocks + cablejament.
 *
 *  S1 — yieldCalc(): l'exemple EXACTE de la mostra aprovada (180.000/950/
 *       1.800/10.000 → 6,00 % bruta / 5,05 % neta sobre inversió total
 *       190.000 = compra + reforma) i casos límit (arrodoniments, zeros).
 *  S2 — variationPct(): variació interanual honesta (null si manca dada).
 *  S3 — parseSimuladorBody(): sanificació pura del body (modes, rangs,
 *       compareCodes amb dedup i topall).
 *  S4 — effectiveRent()/buildCompareRow(): fiança municipal → referència
 *       de comarca marcada → fila sense dada (mai zeros inventats).
 *  S5 — flags i publicació: PLANS.simuladorInversio (PRO sí, FREE no),
 *       DIFF_LABELS, bullets i FAQ ca/es, matriu de plans/pàgina.
 *  S6 — rutes amb mocks: 401/403/400/404/422/200 modes manual i municipi,
 *       comparativa ordenada per yield neta amb rendes oficials.
 *  S7 — cablejament: AppShell (ruta + menú + peu), dispatcher registrat,
 *       sitemap, i CAP escriptura a la BD des de la ruta (restricció Marc).
 */
import { describe, expect, mock, test, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";

// ── mòduls PURS (reals, sense mocks) ────────────────────────────────────────
import {
  yieldCalc,
  variationPct,
  parseSimuladorBody,
  effectiveRent,
  buildCompareRow,
  EXAMPLE,
  MAX_COMPARE,
} from "../src/lib/simulador-inversio";
import { PLANS } from "../src/lib/plans";
import { DIFF_LABELS } from "../src/lib/plan-change";
import { STRINGS } from "../src/lib/i18n";

const readSrc = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── S1 — el càlcul de la mostra ─────────────────────────────────────────────

describe("S1 — yieldCalc(): l'exemple de la mostra és exacte", () => {
  test("mostra aprovada: 180.000 + 10.000 reforma, 950 €/mes, 1.800 €/any → 6,00 % / 5,05 %", () => {
    const r = yieldCalc({
      purchasePrice: EXAMPLE.purchasePrice,
      monthlyRent: EXAMPLE.monthlyRent,
      annualExpenses: EXAMPLE.annualExpenses,
      renovation: EXAMPLE.renovation,
    });
    expect(r.totalInvestment).toBe(190000); // compra + reforma
    expect(r.annualRent).toBe(11400); // 950 × 12
    expect(r.annualNetIncome).toBe(9600); // 11.400 − 1.800
    expect(r.grossYieldPct).toBe(6); // 11.400/190.000 = 6,00 % exacte
    expect(r.netYieldPct).toBe(5.05); // (5.0526… arrodonit a 2 decimals
  });

  test("sense reforma: la inversió és només el preu de compra", () => {
    const r = yieldCalc({ purchasePrice: 100000, monthlyRent: 500, renovation: 0, annualExpenses: 0 });
    expect(r.totalInvestment).toBe(100000);
    expect(r.grossYieldPct).toBe(6); // 6.000/100.000
    expect(r.netYieldPct).toBe(6); // sense despeses, neta == bruta
  });

  test("arrodoniment a 2 decimals (mai més precisió que la pantalla)", () => {
    const r = yieldCalc({ purchasePrice: 333333, monthlyRent: 777, renovation: 0, annualExpenses: 111 });
    // 9.324/333.333 = 2,7972… → 2,80
    expect(r.grossYieldPct).toBe(2.8);
    // (9.324−111)/333.333 = 2,7639… → 2,76
    expect(r.netYieldPct).toBe(2.76);
  });

  test("defensiu: valors no finits es tracten com a 0 (mai NaN a la UI)", () => {
    const r = yieldCalc({ purchasePrice: NaN, monthlyRent: Infinity, renovation: -5, annualExpenses: NaN });
    expect(Number.isFinite(r.totalInvestment)).toBe(true);
    expect(r.grossYieldPct).toBe(0);
    expect(r.netYieldPct).toBe(0);
  });

  test("inversió 0 → yields 0 (mai divisió per zero)", () => {
    const r = yieldCalc({ purchasePrice: 0, monthlyRent: 950, renovation: 0, annualExpenses: 1800 });
    expect(r.grossYieldPct).toBe(0);
    expect(r.netYieldPct).toBe(0);
  });
});

// ── S2 — variació interanual ────────────────────────────────────────────────

describe("S2 — variationPct(): honesta", () => {
  test("pujada i baixada amb 1 decimal", () => {
    expect(variationPct(585, 566)).toBe(3.4); // Manresa real: +3,4 %
    expect(variationPct(950, 1000)).toBe(-5);
  });
  test("null si manca qualsevol dada o l'anterior no és positiva", () => {
    expect(variationPct(null, 566)).toBeNull();
    expect(variationPct(585, null)).toBeNull();
    expect(variationPct(585, 0)).toBeNull();
  });
});

// ── S3 — sanificació del body ───────────────────────────────────────────────

describe("S3 — parseSimuladorBody(): modes i rangs", () => {
  const manual = { purchasePrice: 180000, monthlyRent: 950, renovation: 10000, annualExpenses: 1800 };
  test("mode MANUAL vàlid (la resta de camps opcional → 0)", () => {
    const p = parseSimuladorBody({ ...manual });
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.value.monthlyRent).toBe(950);
      expect(p.value.municipalityCode).toBeNull();
      expect(p.value.renovation).toBe(10000);
      expect(p.value.compareCodes).toEqual([]);
    }
  });
  test("mode MUNICIPAL: sense renta manual, amb codi", () => {
    const p = parseSimuladorBody({ purchasePrice: 180000, municipalityCode: "081366" });
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.value.monthlyRent).toBeNull();
      expect(p.value.municipalityCode).toBe("081366");
    }
  });
  test("cap dels dos modes → NO_MODE (400 clar)", () => {
    const p = parseSimuladorBody({ purchasePrice: 180000 });
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.error).toBe("NO_MODE");
  });
  test("preu absent o fora de rang → BAD_PRICE", () => {
    for (const bad of [undefined, 0, -1, 100_000_001, "abc"]) {
      const p = parseSimuladorBody({ ...manual, purchasePrice: bad });
      expect(p.ok).toBe(false);
      if (!p.ok) expect(p.error).toBe("BAD_PRICE");
    }
  });
  test("renta fora de rang → BAD_RENT", () => {
    const p = parseSimuladorBody({ ...manual, monthlyRent: 200000 });
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.error).toBe("BAD_RENT");
  });
  test("codi de municipi malament → BAD_MUNI (no pas 404 silenciós)", () => {
    const p = parseSimuladorBody({ purchasePrice: 180000, municipalityCode: "0813" });
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.error).toBe("BAD_MUNI");
  });
  test("compareCodes: dedup, topall MAX_COMPARE i codis invàlids rebutjats", () => {
    const codes = ["081366", "080193", "081366", "170792", "250197", "430300", "431193"];
    const p = parseSimuladorBody({ ...manual, compareCodes: codes });
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.value.compareCodes.length).toBe(MAX_COMPARE);
      expect(new Set(p.value.compareCodes).size).toBe(MAX_COMPARE); // dedup
    }
    const bad = parseSimuladorBody({ ...manual, compareCodes: ["0801"] });
    expect(bad.ok).toBe(false);
  });
  test("body no objecte → BAD_JSON", () => {
    for (const bad of [null, "x", [], 42]) {
      expect(parseSimuladorBody(bad).ok).toBe(false);
    }
  });
  test("renovació i despeses per defecte 0 i amb rangs propis", () => {
    const p = parseSimuladorBody({ purchasePrice: 100000, monthlyRent: 500 });
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.value.renovation).toBe(0);
      expect(p.value.annualExpenses).toBe(0);
    }
    const badR = parseSimuladorBody({ purchasePrice: 100000, monthlyRent: 500, renovation: -1 });
    expect(badR.ok).toBe(false);
    const badE = parseSimuladorBody({ purchasePrice: 100000, monthlyRent: 500, annualExpenses: 2_000_000 });
    expect(badE.ok).toBe(false);
  });
});

// ── S4 — renta efectiva i files de comparativa ──────────────────────────────

describe("S4 — effectiveRent()/buildCompareRow()", () => {
  const manresa = {
    code: "081366",
    name: "Manresa",
    comarca: "Bages",
    rentLatest: 585,
    rentPeriod: "2025",
    rentPrevYear: 566,
    comarcaRefLatest: null,
    comarcaRefPeriod: null,
    contractsLatest: 1500,
    isTense: false,
  };
  test("fiança municipal primer; si no, referència de comarca marcada", () => {
    expect(effectiveRent(manresa)).toEqual([585, false]);
    expect(effectiveRent({ ...manresa, rentLatest: null, comarcaRefLatest: 610 })).toEqual([610, true]);
    expect(effectiveRent({ ...manresa, rentLatest: null, comarcaRefLatest: null })).toEqual([null, false]);
  });
  test("fila de comparativa: yield amb la renta OFICIAL i la inversió de l'usuari", () => {
    const row = buildCompareRow(manresa, { purchasePrice: 180000, monthlyRent: 0, renovation: 10000, annualExpenses: 1800 });
    expect(row.name).toBe("Manresa");
    expect(row.rent).toBe(585);
    expect(row.isComarcaRef).toBe(false);
    expect(row.variationPct).toBe(3.4);
    expect(row.grossYieldPct).toBe(3.69); // (585×12)/190.000
    expect(row.netYieldPct).toBe(2.75); // (7.020−1.800)/190.000
  });
  test("municipi sense dada → fila honesta amb nulls (mai zeros inventats)", () => {
    const row = buildCompareRow(
      { ...manresa, name: "Bausen", rentLatest: null, rentPrevYear: null, comarcaRefLatest: null, contractsLatest: null },
      { purchasePrice: 180000, monthlyRent: 0, renovation: 0, annualExpenses: 0 },
    );
    expect(row.rent).toBeNull();
    expect(row.grossYieldPct).toBeNull();
    expect(row.netYieldPct).toBeNull();
  });
});

// ── S5 — flags i publicació ─────────────────────────────────────────────────

describe("S5 — flag del pla i publicació ca/es", () => {
  test("PLANS: simuladorInversio és exclusiu de PRO (patró additiu, la BD el pot afinar)", () => {
    expect(PLANS.PRO.features.simuladorInversio).toBe(true);
    expect(PLANS.FREE.features.simuladorInversio).toBe(false);
  });
  test("DIFF_LABELS: el canvi de pla mostra el mòdul en ca i es", () => {
    expect(DIFF_LABELS.simuladorInversio[0]).toContain("Simulador d'inversió");
    expect(DIFF_LABELS.simuladorInversio[1]).toContain("Simulador de inversión");
  });
  test("targeta de Pro: bullet del simulador a les dues llengües (13 feats)", () => {
    expect(STRINGS.ca.plans.pro.feats.some((f) => f.includes("Simulador d'inversió inmobiliària"))).toBe(true);
    expect(STRINGS.es.plans.pro.feats.some((f) => f.includes("Simulador de inversión inmobiliaria"))).toBe(true);
    expect(STRINGS.ca.plans.pro.feats.length).toBe(STRINGS.es.plans.pro.feats.length);
  });
  test("FAQ honesta: el simulador declara el que NO inclou (impostos/finançament/vacant)", () => {
    const ca = STRINGS.ca.plans.faq.map((f) => f.q + f.a).join(" ");
    const es = STRINGS.es.plans.faq.map((f) => f.q + f.a).join(" ");
    expect(ca).toContain("yield bruta");
    expect(ca).toContain("no inclou impostos, finançament ni vacant");
    expect(es).toContain("no incluye impuestos, financiación ni vacante");
  });
  test("landing: pàgina indexable amb metadata pròpia", () => {
    const page = readSrc("../src/app/simulador/page.tsx");
    expect(page).toContain("HashBridge");
    expect(page).toContain('to="/#/simulador"');
    expect(page).toContain("index: true");
  });
});

// ── S6 — rutes amb mocks (patró audit_v23: un procés per fitxer) ─────────────

// municipis fixture: Manresa (fiança), Barcelona (fiança), Girona (ref comarca
// — en realitat té, aquí aïllem el camí de fallback), Bausen (sense dada).
const MUNIS: Record<string, Record<string, unknown>> = {
  "081366": { code: "081366", name: "Manresa", comarca: "Bages", province: "Barcelona", rentLatest: 585, rentPeriod: "2025", rentPrevYear: 566, rentPrevPeriod: "2024", contractsLatest: 1500, comarcaRefLatest: null, comarcaRefPeriod: null, rentSource: "INCASOL", isTense: false },
  "080193": { code: "080193", name: "Barcelona", comarca: "Barcelonès", province: "Barcelona", rentLatest: 1020, rentPeriod: "2025", rentPrevYear: 990, rentPrevPeriod: "2024", contractsLatest: 25000, comarcaRefLatest: null, comarcaRefPeriod: null, rentSource: "INCASOL", isTense: true },
  "170792": { code: "170792", name: "Girona", comarca: "Gironès", province: "Girona", rentLatest: null, rentPeriod: null, rentPrevYear: null, rentPrevPeriod: null, contractsLatest: null, comarcaRefLatest: 610, comarcaRefPeriod: "2025", rentSource: "COMARCA_REF", isTense: false },
  "250197": { code: "250197", name: "Bausen", comarca: "Ar Vielha e Mijaran", province: "Lleida", rentLatest: null, rentPeriod: null, rentPrevYear: null, rentPrevPeriod: null, contractsLatest: null, comarcaRefLatest: null, comarcaRefPeriod: null, rentSource: "SENSE_DADA", isTense: false },
};

const state = {
  authUser: null as { id: string; plan: string; emailVerifiedAt: Date | null } | null,
  planAllowsImpl: (_p: string, _f: string) => boolean,
};

mock.module("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) =>
      new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { "content-type": "application/json" },
      }),
  },
}));

mock.module("@/lib/db", () => ({
  db: {
    municipality: {
      findUnique: async ({ where }: { where: { code: string } }) => MUNIS[where.code] ?? null,
      findMany: async ({ where }: { where: { code: { in: string[] } } }) =>
        where.code.in.map((c) => MUNIS[c]).filter((m) => m != null),
    },
  },
}));

mock.module("@/lib/auth", () => ({
  requireVerifiedUser: async () => {
    if (!state.authUser) throw new Error("UNAUTHENTICATED");
    if (!state.authUser.emailVerifiedAt) throw new Error("EMAIL_NOT_VERIFIED");
    return state.authUser;
  },
  isEmailNotVerifiedError: (e: unknown) => e instanceof Error && e.message === "EMAIL_NOT_VERIFIED",
}));

mock.module("@/lib/rate-limit", () => ({ rateLimit: async () => ({ ok: true }) }));

mock.module("@/lib/plans", () => ({
  planAllows: async (p: string, f: string) => state.planAllowsImpl(p, f),
  normalizePlan: (v: string | null | undefined) => (v === "PRO" || v === "PREMIUM" ? "PRO" : "FREE"),
}));

const { POST } = await import("../src/app/api/_impl/simulador/route");

const jsonOf = async (r: Response) => await r.json();

function req(body: unknown): Request {
  return new Request("http://x/api/simulador", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  state.authUser = { id: "u1", plan: "PRO", emailVerifiedAt: new Date() };
  state.planAllowsImpl = () => true;
});

describe("S6 — POST /api/simulador (gating + modes + comparativa)", () => {
  test("sense sessió → 401 UNAUTHENTICATED", async () => {
    state.authUser = null;
    const res = await POST(req({ purchasePrice: 180000, monthlyRent: 950 }));
    expect(res.status).toBe(401);
    expect((await jsonOf(res)).error).toBe("UNAUTHENTICATED");
  });

  test("correu sense verificar → 403 EMAIL_NOT_VERIFIED", async () => {
    state.authUser = { id: "u1", plan: "PRO", emailVerifiedAt: null };
    const res = await POST(req({ purchasePrice: 180000, monthlyRent: 950 }));
    expect(res.status).toBe(403);
    expect((await jsonOf(res)).error).toBe("EMAIL_NOT_VERIFIED");
  });

  test("pla FREE (flag desactivat) → 403 PLAN_REQUIRED amb plan PRO", async () => {
    state.planAllowsImpl = (_p, f) => f !== "simuladorInversio";
    const res = await POST(req({ purchasePrice: 180000, monthlyRent: 950 }));
    expect(res.status).toBe(403);
    const d = await jsonOf(res);
    expect(d.error).toBe("PLAN_REQUIRED");
    expect(d.plan).toBe("PRO");
  });

  test("PREMIUM llegit (transició v91) → normalitzat a PRO i deixa passar", async () => {
    state.authUser = { id: "u1", plan: "PREMIUM", emailVerifiedAt: new Date() };
    state.planAllowsImpl = (p) => p === "PRO";
    const res = await POST(req({ purchasePrice: 100000, monthlyRent: 500 }));
    expect(res.status).toBe(200);
  });

  test("body invàlid → 400 amb error i missatge", async () => {
    // ordre de validació: el preu primer (BAD_PRICE abans que el mode)
    const res = await POST(req({ purchasePrice: 0 }));
    expect(res.status).toBe(400);
    expect((await jsonOf(res)).error).toBe("BAD_PRICE");
    // sense renta ni municipi però amb preu vàlid → NO_MODE
    const res2 = await POST(req({ purchasePrice: 100000, renovation: 5 }));
    expect(res2.status).toBe(400);
    expect((await jsonOf(res2)).error).toBe("NO_MODE");
  });

  test("mode MANUAL: càlcul exacte de la mostra i rent.mode=MANUAL", async () => {
    const res = await POST(
      req({ purchasePrice: 180000, monthlyRent: 950, renovation: 10000, annualExpenses: 1800 }),
    );
    expect(res.status).toBe(200);
    const d = await jsonOf(res);
    expect(d.calc.grossYieldPct).toBe(6);
    expect(d.calc.netYieldPct).toBe(5.05);
    expect(d.rent.mode).toBe("MANUAL");
    expect(d.rent.value).toBe(950);
    expect(d.municipality).toBeNull();
    expect(d.comparison).toBeNull();
  });

  test("mode MUNICIPAL (Manresa): renta oficial 585, període, variació i contracts", async () => {
    const res = await POST(
      req({ purchasePrice: 180000, municipalityCode: "081366", renovation: 10000, annualExpenses: 1800 }),
    );
    expect(res.status).toBe(200);
    const d = await jsonOf(res);
    expect(d.rent.mode).toBe("MUNICIPAL");
    expect(d.rent.value).toBe(585);
    expect(d.rent.isComarcaRef).toBe(false);
    expect(d.municipality.name).toBe("Manresa");
    expect(d.municipality.rentPeriod).toBe("2025");
    expect(d.municipality.variationPct).toBe(3.4);
    expect(d.municipality.contracts).toBe(1500);
    // yield de referència amb la renta REGISTRADA: (585×12)/190.000
    expect(d.calc.grossYieldPct).toBe(3.69);
    expect(d.calc.netYieldPct).toBe(2.75);
  });

  test("mode MUNICIPAL amb referència de comarca: marcada com a estimació", async () => {
    const res = await POST(req({ purchasePrice: 180000, municipalityCode: "170792" }));
    expect(res.status).toBe(200);
    const d = await jsonOf(res);
    expect(d.rent.value).toBe(610);
    expect(d.rent.isComarcaRef).toBe(true);
    expect(d.municipality.rentPeriod).toBe("2025");
  });

  test("municipi sense cap dada oficial → 422 NO_DATA honest (mai inventat)", async () => {
    const res = await POST(req({ purchasePrice: 180000, municipalityCode: "250197" }));
    expect(res.status).toBe(422);
    const d = await jsonOf(res);
    expect(d.error).toBe("NO_DATA");
    expect(d.message).toContain("sense inventar dades");
  });

  test("municipi inexistent → 404", async () => {
    const res = await POST(req({ purchasePrice: 180000, municipalityCode: "999999" }));
    expect(res.status).toBe(404);
  });

  test("comparativa: mateixa inversió, renta oficial de cada municipi, ordenada per yield neta", async () => {
    const res = await POST(
      req({
        purchasePrice: 180000,
        municipalityCode: "081366",
        renovation: 10000,
        annualExpenses: 1800,
        compareCodes: ["080193", "170792", "250197"],
      }),
    );
    expect(res.status).toBe(200);
    const d = await jsonOf(res);
    expect(Array.isArray(d.comparison)).toBe(true);
    // 4 municipis: el principal + 3; els sense dada queden com a fila honesta
    expect(d.comparison.length).toBe(4);
    // Barcelona (1020 €/mes) té la yield més alta; Bausen, sense dada, l'última
    expect(d.comparison[0].name).toBe("Barcelona");
    const bausen = d.comparison.find((r: { name: string }) => r.name === "Bausen");
    expect(bausen.rent).toBeNull();
    expect(bausen.netYieldPct).toBeNull();
    // ordenat per yield neta descendent (nulls al final)
    const withData = d.comparison.filter((r: { netYieldPct: number | null }) => r.netYieldPct != null);
    for (let i = 1; i < withData.length; i++) {
      expect(withData[i - 1].netYieldPct).toBeGreaterThanOrEqual(withData[i].netYieldPct);
    }
    // Manresa usa l'OFICIAL (585), no la renta manual (absent aquí)
    const manresa = d.comparison.find((r: { name: string }) => r.name === "Manresa");
    expect(manresa.rent).toBe(585);
  });

  test("renta manual + municipi: la manual mana al càlcul (la comparativa segueix oficial)", async () => {
    const res = await POST(
      req({ purchasePrice: 180000, municipalityCode: "081366", monthlyRent: 700 }),
    );
    const d = await jsonOf(res);
    expect(d.rent.mode).toBe("MANUAL");
    expect(d.rent.value).toBe(700);
    expect(d.municipality.name).toBe("Manresa"); // el context segueix arribant
    // 8.400/180.000 = 4,67
    expect(d.calc.grossYieldPct).toBe(4.67);
  });
});

// ── S7 — cablejament i CAP escriptura a la BD ───────────────────────────────

describe("S7 — cablejament (UI, dispatcher, sitemap) i zero escriptures", () => {
  test("AppShell: ruta + menú + peu (Simulador com a mòdul de primera classe)", () => {
    const src = readSrc("../src/components/AppShell.tsx");
    expect(src).toContain('view === "/simulador"');
    expect(src).toContain('link("/simulador", "Simulador")');
    expect(src).toContain('footLink("/simulador"');
  });

  test("SimuladorView: candau PRO + la MATEIXA funció pura del servidor", () => {
    const src = readSrc("../src/components/views/SimuladorView.tsx");
    expect(src).toContain("hasProAgentsAccess");
    expect(src).toContain("yieldCalc");
    expect(src).toContain('"/api/simulador"');
    expect(src).toContain("Restableix");
  });

  test("dispatcher: /api/simulador registrat (check_repo de drift cobert també aquí)", () => {
    const src = readSrc("../src/app/api/[[...path]]/route.ts");
    expect(src).toContain('from "../_impl/simulador/route"');
    expect(src).toContain('{ seg: ["simulador"], h: h_simulador }');
  });

  test("sitemap: /simulador indexable", () => {
    const src = readSrc("../src/app/sitemap.ts");
    expect(src).toContain("/simulador");
  });

  test("RESTRICCIÓ de Marc: la ruta NO escriu res a la BD (cap event, cap quota, cap emmagatzematge)", () => {
    const src = readSrc("../src/app/api/_impl/simulador/route.ts");
    expect(src).not.toContain("db.event");
    expect(src).not.toContain("recordUsage");
    expect(src).not.toContain("subscriptionUsage");
    expect(src).not.toContain(".create(");
    expect(src).not.toContain(".update(");
    expect(src).not.toContain(".updateMany(");
    expect(src).not.toContain(".deleteMany(");
  });
});
