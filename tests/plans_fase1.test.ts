/**
 * FASE 1 (plans migració progressiva) → v91 UNIFICACIÓ: Gratuït i Pro Agents.
 *
 *  P1 — historialAccess(): gate pur per pla (full / ttlDies). El Gratuït
 *       manté TTL 7 dies PER DECISIÓ DE MARC (v91: «la Fase Free mantener
 *       7 dias» — sense tope de 3 consultes); PRO el manté il·limitat.
 *  P2 — historialCutoff(): data de retallada del TTL (mai llança).
 *  P3 — i18n v91: dos plans publicats (Gratuït + Pro Agents), simetria
 *       ca/es, cap clau «premium» comercial, FAQ present i honesta.
 *  P4 — cablejament: API history amb finestra TTL al servidor, cron de purga
 *       RGPD, vercel.json, migració SQL additiva (només FREE), UI (enllaç a
 *       l'eina Consulta, pestanya historial desblocada al Gratuït).
 *  P5 — guardes lingüístiques dels textos nous (cero «vivenda», cero «estima»).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { historialAccess, historialCutoff, PLANS } from "../src/lib/plans";
import { STRINGS } from "../src/lib/i18n";

const readSrc = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const PLANS_FREE_FEATURES = PLANS.FREE.features;
const PLANS_PRO_FEATURES = PLANS.PRO.features;

describe("P1 — historialAccess(): gate pur del TTL de l'historial", () => {
  test("Gratuït: 7 dies (Nou de la FASE 1)", () => {
    expect(historialAccess({ ...PLANS_FREE_FEATURES })).toEqual({
      full: false,
      ttlDies: 7,
    });
  });

  test("Pro (default de codi): historial complet, sense límit de temps", () => {
    expect(historialAccess(PLANS_PRO_FEATURES)).toEqual({ full: true, ttlDies: -1 });
  });

  test("plan sense historial (config hipotètica): upsell intacte", () => {
    // mateix contracte que sempre: sense features.historial no hi ha historial
    // (la funció continua sent conservadora per a qualsevol config que no el
    // tingui — p. ex. un PlanSetting personalitzat de l'admin).
    const sense: Record<string, unknown> = {
      comparador: true,
      exportCsv: false,
      historial: false,
      pdfMonth: false,
      valoracionsMonth: 5,
    };
    expect(historialAccess(sense as never)).toEqual({ full: false, ttlDies: 0 });
  });

  test("TTL no finit, negatiu o zero mai activa la finestra", () => {
    for (const ttl of [0, -1, -7, NaN]) {
      expect(historialAccess({ historial: false, historialTtlDies: ttl } as never)).toEqual({
        full: false,
        ttlDies: 0,
      });
    }
  });

  test("TTL fraccionari es retalla a dies sencers", () => {
    expect(historialAccess({ historial: false, historialTtlDies: 7.9 } as never).ttlDies).toBe(7);
  });
});

describe("P2 — historialCutoff(): retallada del TTL", () => {
  const now = new Date("2026-11-18T10:00:00.000Z");
  test("7 dies → exactament ara − 7 dies", () => {
    expect(historialCutoff(now, 7)?.toISOString()).toBe("2026-11-11T10:00:00.000Z");
  });
  test("ttl 0 o negatiu → sense retallada (null)", () => {
    expect(historialCutoff(now, 0)).toBeNull();
    expect(historialCutoff(now, -1)).toBeNull();
  });
});

describe("P3 — i18n v91: Gratuït publicat (ca/es simètrics)", () => {
  const ca = STRINGS.ca.plans.free.feats;
  const es = STRINGS.es.plans.free.feats;

  test("8 bullets a les dues llengües (publicats de la FASE 1, conservats a v91)", () => {
    expect(ca.length).toBe(8);
    expect(es.length).toBe(8);
  });

  test("els textos publicats es conserven (prefix exacte; v91 afegeix els 947 municipis al mapa)", () => {
    expect(ca[0]).toContain("Mapa de tota Catalunya");
    expect(es[0]).toContain("Mapa de toda Cataluña");
    // el bullet de les 3 consultes conserva el literal original
    expect(ca[1]!.startsWith("Fins a 3 consultes detallades cada mes")).toBe(true);
    expect(es[1]!.startsWith("Hasta 3 consultas detalladas cada mes")).toBe(true);
    expect(ca[2]).toBe("Preu mitjà real per municipi");
    expect(ca[3]).toBe("Marcador d'àrea tensada");
    expect(ca[4]).toBe("Comparador fins a 2 municipis");
    expect(es[4]).toBe("Comparador hasta 2 municipios");
  });

  test("subtexto del bullet 3 consultes: eina Consulta (A–D) + Anàlisi (4 gràfics)", () => {
    expect(ca[1]).toContain("Consulta (A–D)");
    expect(ca[1]).toContain("4 gràfics");
    expect(es[1]).toContain("Consulta (A–D)");
    expect(es[1]).toContain("4 gráficos");
  });

  test("els 3 punts de la FASE 1 es conserven", () => {
    expect(ca[5]).toBe("Checklist pre-firma e informe imprimible bàsic (blocs A–D)");
    expect(es[5]).toBe("Checklist pre-firma e informe imprimible básico (bloques A–D)");
    // DECISIÓ DE MARC v91: l'historial del Gratuït manté els 7 dies (sense tope de 3)
    expect(ca[6]).toBe("Historial de consultes guardat 7 dies");
    expect(es[6]).toBe("Historial de consultas guardado 7 días");
    expect(ca[7]).toBe("Sense targeta: registre només amb e-mail");
    expect(es[7]).toBe("Sin tarjeta: registro solo con e-mail");
  });

  test("v91: cap clau «premium» comercial a l'i18n; featsNou buits (res no és «nou» ara)", () => {
    for (const loc of ["ca", "es"] as const) {
      expect(Object.keys((STRINGS as any)[loc].plans)).not.toContain("premium");
      expect((STRINGS as any)[loc].plans.free.featsNou).toEqual([]);
      expect(Object.keys((STRINGS as any)[loc].plans.pro)).not.toContain("featsNou");
    }
  });

  test("v91: FAQ present a ca/es amb les 9 preguntes (P4/P1 declarats com a pendents, mai simulats; v92: +simulador · v93: +detector d'oportunitats)", () => {
    for (const loc of ["ca", "es"] as const) {
      const faq = (STRINGS as any)[loc].plans.faq;
      expect(Array.isArray(faq)).toBe(true);
      expect(faq.length).toBe(9);
      for (const f of faq) {
        expect(typeof f.q).toBe("string");
        expect(typeof f.a).toBe("string");
      }
    }
    // dedup de PDF (P2) i preus sense canvi forçat explícits a la FAQ
    const caFaq = (STRINGS as any).ca.plans.faq.map((f: { q: string; a: string }) => f.q + " " + f.a).join(" ");
    expect(caFaq).toContain("informes DISTINCTS");
    expect(caFaq).toContain("sense acceptar-ho");
  });
});

describe("P4 — cablejament FASE 1 (API + cron + migració + UI)", () => {
  const history = readSrc("../src/app/api/_impl/history/route.ts");
  const cron = readSrc("../src/app/api/_impl/cron/history-ttl/route.ts");
  const vercel = readSrc("../vercel.json");
  const migration = readSrc(
    "../prisma/migrations/20261118120000_plans_fase1_historial_ttl/migration.sql"
  );
  const panel = readSrc("../src/components/views/PanelView.tsx");
  const pricing = readSrc("../src/components/views/PricingView.tsx");
  const plans = readSrc("../src/lib/plans.ts");

  test("API history: finestra TTL AL SERVIDOR + mateix 403 per als plans sense historial", () => {
    expect(history).toContain("historialAccess");
    expect(history).toContain("historialCutoff");
    expect(history).toContain("PLAN_REQUIRED");
    expect(history).toContain("windowDies");
    expect(history).toContain('kind: "DETAIL"');
  });

  test("cron de purga RGPD: només FREE + DETAIL, auth CRON_SECRET, idempotent", () => {
    expect(cron).toContain("CRON_SECRET");
    expect(cron).toContain('kind: "DETAIL"');
    expect(cron).toContain('plan: "FREE"');
    expect(cron).toContain("deleteMany");
    expect(cron).not.toContain('plan: "PREMIUM"');
    expect(cron).not.toContain('plan: "PRO"');
  });

  test("vercel.json programa el cron diari (abans del resum de les 04:00)", () => {
    expect(vercel).toContain("/api/cron/history-ttl");
    expect(vercel).toContain("50 3 * * *");
  });

  test("migració SQL additiva: només toca la fila FREE, mai Premium/Pro", () => {
    expect(migration).toContain("historialTtlDies");
    expect(migration).not.toContain("WHERE \"plan\" = 'PREMIUM'");
    expect(migration).not.toContain("WHERE \"plan\" = 'PRO'");
    expect(migration).toContain("WHERE \"plan\" = 'FREE'");
    // l'invers documentat (rollback) hi és
    expect(migration).toContain("- 'historialTtlDies'");
  });

  test("plans.ts: defaults amb TTL 7 (FREE, decisió de Marc v91) i -1 (PRO) i helpers exportats", () => {
    expect(plans).toContain("historialTtlDies: 7");
    expect(plans).toContain("historialTtlDies: -1");
    expect(plans).not.toContain("historialTtlDies: 0");
    expect(plans).toContain("export function historialAccess");
    expect(plans).toContain("export function historialCutoff");
  });

  test("UI v91: enllaç a l'eina Consulta + pestanya historial desblocada + 2 targetes", () => {
    expect(pricing).toContain('to: "/analitza"');
    expect(pricing).toContain("md:grid-cols-2");
    expect(pricing).not.toContain("PREMIUM");
    // el nom «Pro Agents» ve de l'i18n (única font del nom publicat)
    expect(STRINGS.ca.plans.pro.name).toBe("Pro Agents");
    expect(STRINGS.es.plans.pro.name).toBe("Pro Agents");
    expect(pricing).toContain("t.plans.faq");
    expect(panel).not.toContain('(id === "historial" || id === "preferits")');
    // FASE 2: el candau FREE s'estén a «alertes» i «normativa»; «preferits»
    // continua blocat (mateixa condició, ara composta).
    expect(panel).toContain('id === "preferits") || (id === "alertes" || id === "normativa")) && u.plan === "FREE"');
  });
});

describe("P5 — guardes lingüístiques dels textos nous de la FASE 1", () => {
  const nous = [...STRINGS.ca.plans.free.feats.slice(5), ...STRINGS.es.plans.free.feats.slice(5)];
  test("cero «vivenda» i cero arrel «estima» als textos nous", () => {
    for (const t of nous) {
      expect(t.toLowerCase()).not.toContain("vivenda");
      expect(t.toLowerCase()).not.toContain("estima");
    }
  });
});
