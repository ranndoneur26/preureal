/**
 * FASE 2 (plans migració progressiva) — Premium: 4 punts «Nou» amb badge, mai
 * substituint res; realineació aprovada de PlanSetting amb el publicat.
 *
 *  P1 — plans.ts: defaults de Premium/Pro alineats (Valora v2 il·limitat,
 *       historial il·limitat, flags normativaCompleta/alertes, preus 8,99/24,99)
 *       i el Gratuït INTACTE (3 consultes, sense flags nous).
 *  P2 — i18n: els 4 bullets nous de Premium, simètrics ca/es + guardes
 *       lingüístiques (cero «vivenda», cero arrel «estima» al català).
 *  P3 — /api/normativa/[code]: gating Premium/Pro al servidor, fonts oficials
 *       citades (Incasòl, DOGC, INE/IRAV, SERPAVI/MIVAU) i transparència legal.
 *  P4 — /api/alertes + cron /api/cron/alertes: gating, límits, idempotència
 *       via PriceAlertLog, correu consolidat, auth CRON_SECRET, programa horari.
 *  P5 — migració 20261118130000: només PREMIUM/PRO (mai FREE), mai priceEur,
 *       quota publicada de PDFs preservada (pdfMonth 5), taula UserAlert,
 *       invers documentat. Schema.prisma amb model UserAlert.
 *  P6 — cablejament UI: badges «Nou» a la card Premium + enllaç al panell,
 *       pestanyes «Alertes»/«Normativa» amb candau FREE i deep-link saneezat.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { historialAccess, PLANS } from "../src/lib/plans";
import { STRINGS } from "../src/lib/i18n";

const readSrc = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("P1 — plans.ts v91: dos plans (Free + Pro Agents) alineats amb el publicat", () => {
  test("v91: Premium ja no existeix com a pla — PRO hereta TOT el seu valor", () => {
    expect(Object.keys(PLANS).sort()).toEqual(["FREE", "PRO"]);
    const f = PLANS.PRO.features;
    // l'antic valor de Premium, íntegre a Pro:
    expect(f.valoracionsMonth).toBe(-1); // Valora v2 il·limitat
    expect(f.historial).toBe(true);
    expect(f.historialTtlDies).toBe(-1); // historial il·limitat
    expect(f.normativaCompleta).toBe(true); // mòdul normatiu complet
    expect(f.alertes).toBe(true); // alertes de preu/normativa
    expect(f.referenciaAmpliada).toBe(true);
    expect(f.indicadorsTerritorials).toBe(true);
    expect(f.comparadorAvancat).toBe(true);
    expect(f.evolucioTemporal).toBe(true);
    expect(f.comparativaTerritorial).toBe(true);
    expect(f.preferits).toBe(true);
    expect(historialAccess(PLANS.PRO.features)).toEqual({ full: true, ttlDies: -1 });
  });

  test("PRO (Pro Agents): límits publicats — 30 PDFs/mes, comparador 6, CSV, pdfEdifici REACTIVAT", () => {
    const f = PLANS.PRO.features;
    expect(f.pdfMonth).toBe(30); // publicat: 30 PDFs/mes
    expect(f.pdfEdifici).toBe(true); // v91: reactivat per decisió de Marc
    expect(f.exportCsv).toBe(true); // publicat: CSV
    expect(f.comparacionsGuardades).toBe(true); // v91 P8: comparacions desades
    expect(PLANS.PRO.comparatorMax).toBe(6);
    expect(PLANS.PRO.quotaMonth).toBe(-1); // «Consultes il·limitades» publicat
    expect(PLANS.PRO.priceEur).toBe(29.9); // v91: llista nova Pro Agents (la BD pot mantenir la vigent)
    expect(PLANS.PRO.features.observatori).toBe(true); // 10/10/5 (D3)
  });

  test("Gratuït INTACTE (decisió de Marc v91: historial 7 dies): ni Valora, ni normatiu complet, ni alertes", () => {
    expect(PLANS.FREE.quotaMonth).toBe(3); // 3 consultes detallades/mes publicades
    const f = PLANS.FREE.features;
    expect(f.valoracionsMonth).toBe(0);
    expect(f.historialTtlDies).toBe(7); // v91: es manté tal qual (Marc)
    expect(f.normativaCompleta).toBe(false);
    expect(f.alertes).toBe(false);
    expect(f.comparacionsGuardades).toBe(false); // P8: desat només a Pro
    expect(PLANS.FREE.priceEur).toBe(0);
  });
});

describe("P2 — i18n v91: card de Pro Agents (ca/es simètrics, valor de Premium integrat)", () => {
  const ca = STRINGS.ca.plans.pro.feats;
  const es = STRINGS.es.plans.pro.feats;

  test("14 bullets a les dues llengües (Pro Agents publicat; v92: +simulador · v93: +detector d'oportunitats)", () => {
    expect(ca.length).toBe(14);
    expect(es.length).toBe(14);
  });

  test("l'antic valor de Premium hi és íntegre (unificació: res no es perd)", () => {
    const joinCa = ca.join(" | ");
    expect(joinCa).toContain("Banda de referència P25–P75 i posició del teu preu");
    expect(joinCa).toContain("Indicadors oficials INE: IPVA, renda i esforç econòmic");
    expect(joinCa).toContain("Valora v2 il·limitat");
    expect(joinCa).toContain("Mòdul normatiu complet: índex de referència vigent, IRAV, gran tenedor i SERPAVI");
    expect(joinCa).toContain("Alertes de preu i normativa per municipi");
    expect(joinCa).toContain("Historial il·limitat");
    const joinEs = es.join(" | ");
    expect(joinEs).toContain("Banda de referencia P25–P75 y posición de tu precio");
    expect(joinEs).toContain("Indicadores oficiales INE: IPVA, renta y esfuerzo económico");
    expect(joinEs).toContain("Valora v2 ilimitado");
    expect(joinEs).toContain("Módulo normativo completo: índice de referencia vigente, IRAV, gran tenedor y SERPAVI");
    expect(joinEs).toContain("Alertas de precio y normativa por municipio");
    expect(joinEs).toContain("Historial ilimitado");
  });

  test("l'exclusiu de Pro també hi és: CSV, 30 PDFs (municipi i edifici), observatori, comparacions desades", () => {
    const joinCa = ca.join(" | ");
    expect(joinCa).toContain("Exportació CSV");
    expect(joinCa).toContain("30 informes PDF professionals al mes: municipi i edifici");
    expect(joinCa).toContain("Observatori Personal");
    expect(joinCa).toContain("comparacions desades");
  });

  test("guardes lingüístiques: cero «vivenda» i cero arrel «estima» al català publicat", () => {
    for (const t of ca) {
      expect(t.toLowerCase()).not.toContain("vivenda");
      expect(t.toLowerCase()).not.toContain("estima");
    }
  });

  test("v91: cap clau «premium» a l'i18n (la card ha desaparegut, no s'amaga)", () => {
    expect(Object.keys(STRINGS.ca.plans)).not.toContain("premium");
    expect(Object.keys(STRINGS.es.plans)).not.toContain("premium");
    expect(Object.keys(STRINGS.ca.plans.pro)).not.toContain("featsNou");
  });

  test("modalitats i IVA presents (P7): mensual/anual, estalvi anual, nota +IVA", () => {
    for (const loc of ["ca", "es"] as const) {
      const p = (STRINGS as any)[loc].plans;
      expect(p.modalitats.mensual).toBeTruthy();
      expect(p.modalitats.anual).toBeTruthy();
      expect(p.modalitats.anualEconomia).toBeTruthy();
      expect(p.modalitats.canvi).toBeTruthy();
      expect(p.ivaNote).toBeTruthy();
    }
  });
});

describe("P3 — /api/normativa/[code]: mòdul normatiu complet (Nou Premium)", () => {
  const route = readSrc("../src/app/api/_impl/normativa/[code]/route.ts");

  test("gating server-side complet: auth + verificació + planAllows(normativaCompleta)", () => {
    expect(route).toContain("requireVerifiedUser");
    expect(route).toContain("planAllows(plan, \"normativaCompleta\")");
    expect(route).toContain("PLAN_REQUIRED");
    expect(route).toContain('plan: "PRO"'); // v91: el 403 diu el pla mínim PRO
    expect(route).not.toContain('plan: "PREMIUM"');
  });

  test("fonts oficials citades amb període (principi de traceabilitat)", () => {
    expect(route).toContain("Incasòl");
    expect(route).toContain("habitatge.gencat.cat");
    expect(route).toContain("NORM_FACTS.tenseResolutions"); // DOGC 19-10-2026 i 3-7-2024
    expect(route).toContain("tensePublicacio"); // v69: data DOGC per llista (A/B/C)
    expect(route).toContain("NORM_FACTS.iravLatestPct"); // INE
    expect(route).toContain("SERPAVI_URL"); // MIVAU
    expect(route).toContain("granTenedorSource");
    expect(route).toContain("estimaci"); // ref. de comarca mai presentada com a municipal
  });

  test("transparència legal intacta: orientació estadística, mai taxació", () => {
    expect(route).toContain("ORIENTATION_DISCLAIMER"); // la fórmula legal viu a analitza.ts
    expect(readSrc("../src/lib/analitza.ts")).toContain("no és una taxació oficial");
    expect(route).toContain("estadístic i orientatiu"); // nota SERPAVI
    expect(route).toContain("consultedAt");
  });

  test("registrat al dispatcher (101 rutes)", () => {
    const dispatcher = readSrc("../src/app/api/[[...path]]/route.ts");
    expect(dispatcher).toContain("_impl/normativa/[code]/route");
  });
});

describe("P4 — /api/alertes + cron /api/cron/alertes (Nou Premium)", () => {
  const route = readSrc("../src/app/api/_impl/alertes/route.ts");
  const cron = readSrc("../src/app/api/_impl/cron/alertes/route.ts");
  const mail = readSrc("../src/lib/mail.ts");
  const vercel = readSrc("../vercel.json");

  test("alertes: gating Premium/Pro + tipus fixos + límit d'higiene + esborrat propi", () => {
    expect(route).toContain("planAllows(plan, \"alertes\")");
    expect(route).toContain("PLAN_REQUIRED");
    expect(route).toContain('"PRICE"');
    expect(route).toContain('"TENSE"');
    expect(route).toContain('"NORMATIVA"');
    expect(route).toContain("MAX_ALERTES_ACTIVES");
    // DELETE sempre amb scope del propietari (mai fileres d'altres)
    expect(route).toContain("deleteMany({ where: { id, userId: user.id } })");
  });

  test("cron: auth CRON_SECRET, només plans de pagament, primera passada només ANCLA", () => {
    expect(cron).toContain("CRON_SECRET");
    expect(cron).toContain('plan: { in: ["PREMIUM", "PRO"] }');
    expect(cron).toContain("ancla"); // baselines sense avisos (mateix contracte v60)
    expect(cron).toContain("ultimaComprovacio");
    // les alertes FREE NO s'esborren: el cron les omet (pausa, no destructiu)
    expect(cron).not.toContain("userAlert.deleteMany");
  });

  test("cron: idempotència via PriceAlertLog (PRICE/TENSE/NORMATIVA) — mai doble avís", () => {
    expect(cron).toContain('kind: "PRICE"');
    expect(cron).toContain('kind: "TENSE"');
    expect(cron).toContain('kind: "NORMATIVA"');
    expect(cron).toContain("priceAlertLog.findFirst");
    // dedup amb el flux de preferits v37/v60 (mateixa taula, unique constraint)
    expect(cron).toContain('idempotencyKey: `alertes:${u.id}:${dayKey}`');
  });

  test("correu consolidat ca/es amb la fórmula legal («no és una taxació»)", () => {
    expect(mail).toContain("export function alertaMail");
    expect(mail).toContain("export interface AlertaEntry");
    expect(mail).toContain("no és una taxació");
    expect(mail).toContain("no es una tasación");
    expect(mail).toContain("panell → Alertes");
  });

  test("vercel.json programa el cron diari abans del resum de les 04:00", () => {
    expect(vercel).toContain("/api/cron/alertes");
    expect(vercel).toContain("15 3 * * *");
    const idxAlertes = vercel.indexOf("/api/cron/alertes");
    const idxEmails = vercel.indexOf("/api/cron/emails");
    expect(idxAlertes).toBeGreaterThan(-1);
    expect(idxEmails).toBeGreaterThan(-1);
  });
});

describe("P5 — migració 20261118130000 + model UserAlert", () => {
  const migration = readSrc("../prisma/migrations/20261118130000_plans_fase2_premium/migration.sql");
  const schema = readSrc("../prisma/schema.prisma");

  test("taula UserAlert creada (model §5 «alertes_usuari», decisió FASE 0)", () => {
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "UserAlert"');
    expect(migration).toContain("UserAlert_userId_entityKey_tipus_key");
    expect(schema).toContain("model UserAlert");
    expect(schema).toContain("@@unique([userId, entityKey, tipus])");
    expect(schema).toContain("ultimaComprovacio");
  });

  test("només toca PREMIUM i PRO (mai FREE — red line: el Gratuït queda intacte)", () => {
    expect(migration).toContain("WHERE \"plan\" = 'PREMIUM'");
    expect(migration).toContain("WHERE \"plan\" = 'PRO'");
    expect(migration).not.toContain("WHERE \"plan\" = 'FREE'");
  });

  test("mai toca el preu (red line 1) i els límits publicats es PRESERVEN (red line 4)", () => {
    expect(migration).not.toContain('SET "priceEur"');
    expect(migration).toContain('"pdfMonth": 5'); // Premium 5 PDFs/mes publicat
    expect(migration).toContain('"quotaMonth" = -1'); // «Consultes il·limitades» publicat (aprovat)
    expect(migration).toContain('"historialTtlDies": -1');
    expect(migration).toContain('"valoracionsMonth": -1');
    expect(migration).toContain('"normativaCompleta": true');
    expect(migration).toContain('"alertes": true');
    expect(migration).not.toContain('"pdfMonth": 30'); // el 30 de Pro es queda al seu lloc
  });

  test("merge jsonb additiu + idempotent + invers documentat", () => {
    expect(migration).toContain("::jsonb)::text"); // mateix patró FASE 1
    expect(migration).toContain("Invers documentat");
    expect(migration).toContain('DROP TABLE "UserAlert"');
    expect(migration).toContain("- 'normativaCompleta' - 'alertes'");
  });
});

describe("P6 — cablejament UI v91: 2 targetes, modalitats i pestanyes", () => {
  const pricing = readSrc("../src/components/views/PricingView.tsx");
  const panel = readSrc("../src/components/views/PanelView.tsx");

  test("PricingView v91: dues targetes, selector mensual/anual, FAQ i +IVA (cap card Premium)", () => {
    expect(pricing).toContain("md:grid-cols-2");
    expect(pricing).not.toContain("t.plans.premium");
    expect(pricing).not.toContain('checkout("PREMIUM")');
    expect(pricing).toContain('plan: "PRO"');
    expect(pricing).toContain("interval");
    expect(pricing).toContain("t.plans.faq");
    expect(pricing).toContain("ivaNote");
    expect(pricing).toContain("modalitats");
  });

  test("PanelView v91: canvi de modalitat PRO_YEAR/PRO_MONTH amb prorrateig", () => {
    expect(panel).toContain("PRO_YEAR");
    expect(panel).toContain("PRO_MONTH");
    expect(panel).toContain('changePlan("PRO", "year")');
    expect(panel).toContain('changePlan("PRO", "month")');
    expect(panel).toContain("billingInterval");
  });

  test("PanelView: pestanyes «Alertes» i «Normativa» amb candau per al Gratuït", () => {
    expect(panel).toContain('["alertes"');
    expect(panel).toContain('["normativa"');
    expect(panel).toContain('id === "alertes" || id === "normativa"');
    expect(panel).toContain('id === "preferits"'); // candau v5 intacte
    expect(panel).toContain('/api/alertes');
    expect(panel).toContain('/api/normativa/');
  });

  test("PanelView: deep-link /panell?tab=alertes saneezat contra pestanyes conegudes", () => {
    expect(panel).toContain('new URLSearchParams(hq).get("tab")');
    expect(panel).toContain('"alertes", "normativa"');
  });

  test("upsells del Gratuït: mai llista buida que confon (mateix patró v5)", () => {
    expect(panel).toContain("alertsLocked");
    expect(panel).toContain("PLAN_REQUIRED");
  });
});
