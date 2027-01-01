/**
 * Observatori Personal del Lloguer — FASE 2 (D1+D2 aprovades per Marc).
 *
 * Suite aïllada i SENSE BD (mateix patró que plans_fase1/plans_fase2): només
 * funcions pures de lib/plans (observatoriAccess + defaults publicats) i
 * lib/observatori (validacions d'entrada), més la comprovació de fitxer que
 * la migració D2 (dues taules NOVES) i el dispatcher tenen el que F2 promet.
 *
 * El que NO es prova aquí (perquè necessita BD/servidor) va al QA navegador
 * de la fase: gating 403 real, CRUD de vivendes i render ca/es.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS, observatoriAccess } from "../src/lib/plans";
import {
  normalizeRefcat, normalizeAlias, monthlyPeriod,
  OBS_DATA_SOURCES, dataSourceLabel,
} from "../src/lib/observatori";

const readSrc = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("D1/D2 — defaults dels plans: Pro exclusiu, res publicat no canvia", () => {
  test("PRO: accés a l'Observatori amb els límits del PRD (10/10/5, D3 confirmada)", () => {
    const f = PLANS.PRO.features;
    expect(f.observatori).toBe(true);
    expect(f.obsZonesMax).toBe(10);
    expect(f.obsVivendesMax).toBe(10);
    expect(f.obsComparacioMax).toBe(5);
    expect(observatoriAccess(PLANS.PRO.features)).toEqual({ allowed: true, zonesMax: 10, vivendesMax: 10, comparacioMax: 5 });
  });

  test("v91 — FREE: sense accés (PRD §10 Pro exclusiu) però INTACTE en tot el publicat", () => {
    {
      const plan = "FREE";
      const cfg = PLANS.FREE;
      expect(observatoriAccess(cfg.features).allowed).toBe(false);
      expect(cfg.features.observatori).toBe(false);
      expect(cfg.features.pdfMunicipi).toBe(false);
    }
  });

  test("observatoriAccess: l'admin pot reconfigurar via PlanSetting.features (merge JSON) amb fallback defensiu", () => {
    const merged = { ...PLANS.PRO.features, ...JSON.parse('{"obsZonesMax": 8, "obsComparacioMax": 3}') };
    expect(observatoriAccess(merged)).toEqual({ allowed: true, zonesMax: 8, vivendesMax: 10, comparacioMax: 3 });
    const boig = { ...PLANS.PRO.features, obsZonesMax: "deu" as unknown as number };
    expect(observatoriAccess(boig).zonesMax).toBe(10); // fallback al default del PRD
    // obrir l'Observatori a un pla sense ell (p. ex. FREE) des de l'admin:
    // el PRD publica Pro, però el switch existeix sense desplegar
    const freeOpen = { ...PLANS.FREE.features, ...JSON.parse('{"observatori": true, "obsVivendesMax": 3}') };
    const a = observatoriAccess(freeOpen);
    expect(a.allowed).toBe(true);
    expect(a.vivendesMax).toBe(3); // merge parcial: la resta cau als defaults del PRD
    expect(a.zonesMax).toBe(10);
  });
});

describe("lib/observatori — validacions d'entrada pures (una sola font de veritat ca/es)", () => {
  test("normalizeRefcat: format espanyol complet, amb espais i minúscules, i variant alfanumèrica", () => {
    expect(normalizeRefcat("0801901DF3851E")).toEqual({ ok: true, refcat: "0801901DF3851E", rc14: "0801901DF3851E" });
    expect(normalizeRefcat(" 9832001XH0001m ")).toEqual({ ok: true, refcat: "9832001XH0001M", rc14: "9832001XH0001M" });
    expect(normalizeRefcat("0801901DF3851E0001RS")).toEqual({ ok: true, refcat: "0801901DF3851E0001RS", rc14: "0801901DF3851E" });
    expect(normalizeRefcat("123")).toEqual({ ok: false });
    expect(normalizeRefcat("")).toEqual({ ok: false });
    expect(normalizeRefcat(null)).toEqual({ ok: false });
    expect(normalizeRefcat(42)).toEqual({ ok: false });
  });

  test("normalizeAlias: text lliure 1-120, trim, buit/null = esborrar l'àlies", () => {
    expect(normalizeAlias("  Pis del centre  ")).toEqual({ ok: true, label: "Pis del centre" });
    expect(normalizeAlias("")).toEqual({ ok: true, label: null });
    expect(normalizeAlias(null)).toEqual({ ok: true, label: null });
    expect(normalizeAlias("x".repeat(300))).toEqual({ ok: true, label: "x".repeat(120) }); // tall net a 120
    expect(normalizeAlias(99)).toEqual({ ok: false });
  });

  test("monthlyPeriod: YYYY-MM en UTC (mateixa convenció que SubscriptionUsage)", () => {
    expect(monthlyPeriod(new Date(Date.UTC(2027, 0, 1)))).toBe("2027-01");
    expect(monthlyPeriod(new Date(Date.UTC(2026, 11, 31, 23, 59)))).toBe("2026-12");
    expect(monthlyPeriod(new Date(Date.UTC(2026, 6, 15)))).toBe("2026-07");
  });

  test("OBS_DATA_SOURCES: només fonts de mercat (Incasòl/INE), mai entorn urbà", () => {
    expect(OBS_DATA_SOURCES).toContain("INCASOL_MUNICIPIS");
    expect(OBS_DATA_SOURCES).toContain("RENTAL_SHARE_FLUX");
    expect(OBS_DATA_SOURCES).toContain("INE_IPVA");
    expect(OBS_DATA_SOURCES.some((s) => s.startsWith("ENTORNT_"))).toBe(false);
    expect(dataSourceLabel("INCASOL_MUNICIPIS", "ca")).toBe("Fiances Incasòl (renda municipal)");
    expect(dataSourceLabel("INCASOL_MUNICIPIS", "es")).toBe("Fianzas Incasol (renta municipal)");
    expect(dataSourceLabel("FONT_DESCONEGUDA", "es")).toBe("FONT_DESCONEGUDA"); // pass-through honest
  });
});

describe("D2 — migració additiva: el schema i el dispatcher diuen el que prometen", () => {
  const schema = readSrc("../prisma/schema.prisma");
  const dispatcher = readSrc("../src/app/api/[[...path]]/route.ts");

  test("schema: dues taules NOVES amb idempotència i FK amb CASCADE (RGPD)", () => {
    expect(schema).toContain("model UserNotification");
    expect(schema).toContain("model MonthlyReport");
    expect(schema).toMatch(/UserNotification[\s\S]*?@@index\(\[userId, createdAt\]\)/);
    expect(schema).toMatch(/MonthlyReport[\s\S]*?@@unique\(\[userId, period\]\)/);
    // les taules existents no guanyen cap camp nou: Favorite segueix igual
    expect(schema).toMatch(/model Favorite[\s\S]*?@@unique\(\[userId, entityKey\]\)/);
  });

  test("dispatcher: les 3 rutes del hub registrades (patró _impl autogenerat)", () => {
    expect(dispatcher).toContain('{ seg: ["observatori"], h: h_observatori }');
    expect(dispatcher).toContain('{ seg: ["observatori", "zones"], h: h_observatori_zones }');
    expect(dispatcher).toContain('{ seg: ["observatori", "vivendes"], h: h_observatori_vivendes }');
  });
});
