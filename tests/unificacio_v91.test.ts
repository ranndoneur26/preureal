/**
 * v91 — UNIFICACIÓ DE PLANS: Free + Pro Agents (desaparició de Premium).
 * Tests del contracte de la unificació (tots PURS o de lectura de font, sense BD).
 *
 *  U1 — normalizePlan(): «PREMIUM» es llegeix com a PRO a CADA punt de dades
 *       (transició documentada: mai ningú cau a FREE, cap client antic es trenca).
 *  U2 — planFromPriceId(): TOTS els price IDs (nous, vigents i històrics) → PRO.
 *       R3 de l'auditoria: la renovació d'un Premium migrat NUNCA el degrada.
 *  U3 — checkoutPriceForInterval(): modalitats del checkout amb fallback.
 *  U4 — typeToPlanId / PLAN_RANK / SubscriptionState: dues categories, cap isPremium.
 *  U5 — pdfUsageKey() (P2): clau per entitat — la descàrrega repetida no consumeix quota.
 *  U6 — subscriptionMrrEur() (R5/P6): MRR per suscripció, mai sobreestimat.
 *  U7 — welcomeMail(): benvinguda sense Premium, amb el preu de Pro Agents.
 *  U8 — migració 20270102120000: dades (no esquema), amb auditoria i rollback.
 *  U9 — cablejament de rutes: checkout, change (month⇄year), webhook, plans
 *       públic, reports/pdf (dedup P2), comparisons (gate P8), admin.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { normalizePlan, PLANS, planName, type PlanId } from "../src/lib/plans";
import {
  PLAN_RANK,
  planFromPriceId,
  checkoutPriceForInterval,
  typeToPlanId,
  pdfUsageKey,
  subscriptionMrrEur,
  PRO_AGENTS_LIST_MONTHLY_EUR,
  PRO_AGENTS_LIST_ANNUAL_EUR,
} from "../src/lib/subscription";
import { welcomeMail } from "../src/lib/mail";
import { STRINGS } from "../src/lib/i18n";

const readSrc = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("U1 — normalizePlan(): transició defensiva PREMIUM→PRO", () => {
  test("«PREMIUM» i «PRO» → PRO (mai FREE, mai pèrdua d'accés)", () => {
    expect(normalizePlan("PREMIUM")).toBe("PRO");
    expect(normalizePlan("PRO")).toBe("PRO");
  });
  test("«FREE» i qualsevol valor desconegut → FREE", () => {
    expect(normalizePlan("FREE")).toBe("FREE");
    expect(normalizePlan("")).toBe("FREE");
    expect(normalizePlan(null)).toBe("FREE");
    expect(normalizePlan("premium")).toBe("FREE"); // mai calid el valor comercial antic
    expect(normalizePlan("XX")).toBe("FREE");
  });
  test("dos plans i un sol nom comercial: «Pro Agents» ca=es", () => {
    expect(Object.keys(PLANS).sort()).toEqual(["FREE", "PRO"]);
    expect(planName("PRO", "ca")).toBe("Pro Agents");
    expect(planName("PRO", "es")).toBe("Pro Agents");
    expect(planName("FREE", "ca")).toBe("Gratuït");
  });
});

describe("U2 — planFromPriceId(): tots els price IDs deriven PRO (R3)", () => {
  const ENV = {
    STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID: "price_monthly_new",
    STRIPE_PRO_AGENTS_ANNUAL_PRICE_ID: "price_annual_new",
    STRIPE_PRO_AGENTS_PRICE_ID: "price_pro_current",
    STRIPE_PRICE_PRO: "price_pro_legacy",
    STRIPE_PREMIUM_PRICE_ID: "price_premium",
    STRIPE_PRICE_PREMIUM: "price_premium_legacy",
  } as NodeJS.ProcessEnv;
  test("els 6 price IDs coneguts (nous + vigents + històrics) → PRO", () => {
    for (const id of Object.values(ENV)) {
      expect(planFromPriceId(id as string, ENV)).toBe("PRO");
    }
  });
  test("preu desconegut o absent → null (mai un pla inventat)", () => {
    expect(planFromPriceId("price_alien", ENV)).toBeNull();
    expect(planFromPriceId(null, ENV)).toBeNull();
    expect(planFromPriceId("", ENV)).toBeNull();
  });
  test("sense cap variable d'entorn res es deriva (producció abans de Stripe nou)", () => {
    expect(planFromPriceId("price_pro_current", {})).toBeNull();
  });
});

describe("U3 — checkoutPriceForInterval(): modalitats amb fallback", () => {
  test("month: el NOU si està configurat (29,90)", () => {
    const r = checkoutPriceForInterval("month", { STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID: "price_new" } as NodeJS.ProcessEnv);
    expect(r).toEqual({ priceId: "price_new", source: "NEW" });
  });
  test("month: fallback al VIGENT (24,99) mentre el propietari no creï el nou", () => {
    const r = checkoutPriceForInterval("month", { STRIPE_PRO_AGENTS_PRICE_ID: "price_current" } as NodeJS.ProcessEnv);
    expect(r).toEqual({ priceId: "price_current", source: "CURRENT" });
    const r2 = checkoutPriceForInterval("month", { STRIPE_PRICE_PRO: "price_legacy" } as NodeJS.ProcessEnv);
    expect(r2).toEqual({ priceId: "price_legacy", source: "CURRENT" });
  });
  test("month sense cap price → null (PRICE_NOT_CONFIGURED honest)", () => {
    expect(checkoutPriceForInterval("month", {})).toBeNull();
  });
  test("year: NOMÉS el nou (l'anual no existia abans: cap fallback)", () => {
    expect(checkoutPriceForInterval("year", {})).toBeNull();
    expect(checkoutPriceForInterval("year", { STRIPE_PRO_AGENTS_PRICE_ID: "price_current" } as NodeJS.ProcessEnv)).toBeNull();
    const r = checkoutPriceForInterval("year", { STRIPE_PRO_AGENTS_ANNUAL_PRICE_ID: "price_year" } as NodeJS.ProcessEnv);
    expect(r).toEqual({ priceId: "price_year", source: "NEW" });
  });
  test("constants de llista aprovades: 29,90 mensual i 299 anual", () => {
    expect(PRO_AGENTS_LIST_MONTHLY_EUR).toBe(29.9);
    expect(PRO_AGENTS_LIST_ANNUAL_EUR).toBe(299);
  });
});

describe("U4 — categories i estat de suscripció sense Premium", () => {
  test("PLAN_RANK: dos nivells, cap clau PREMIUM", () => {
    expect(Object.keys(PLAN_RANK).sort()).toEqual(["FREE", "PRO"]);
    expect(PLAN_RANK.FREE).toBeLessThan(PLAN_RANK.PRO);
  });
  test("typeToPlanId: «premium» es normalitza a PRO (cap client antic trencat)", () => {
    expect(typeToPlanId("premium")).toBe("PRO");
    expect(typeToPlanId("pro_agents")).toBe("PRO");
    expect(typeToPlanId("pro")).toBe("PRO");
    expect(typeToPlanId("free")).toBeNull();
  });
  test("subscription.ts: cap camp isPremium/hasPremiumAccess a l'estat (audit F1)", () => {
    const src = readSrc("../src/lib/subscription.ts");
    expect(src).not.toContain("isPremium");
    expect(src).not.toContain("hasPremiumAccess");
    expect(src).toContain("billingInterval");
  });
  test("use-user-plan.ts: el hook reflecteix les dues categories", () => {
    const src = readSrc("../src/hooks/use-user-plan.ts");
    // (els comentaris poden documentar la transició: el contracte és que cap
    // CAMP isPremium/hasPremiumAccess existeixi a la interfície ni a l'estat)
    expect(src).not.toContain("isPremium:");
    expect(src).not.toContain("hasPremiumAccess:");
    expect(src).toContain('planType: "free" | "pro_agents"');
  });
});

describe("U5 — pdfUsageKey() (P2): quota per INFORMES DISTINTS", () => {
  test("clau per municipi i per edifici, prefix PDF_REPORT", () => {
    expect(pdfUsageKey("municipi", "080193")).toBe("PDF_REPORT:municipi:080193");
    expect(pdfUsageKey("edifici", "b123")).toBe("PDF_REPORT:edifici:b123");
  });
  test("dos codis diferents → dues claus (informes distints)", () => {
    expect(pdfUsageKey("municipi", "080193")).not.toBe(pdfUsageKey("municipi", "081136"));
    expect(pdfUsageKey("municipi", "080193")).not.toBe(pdfUsageKey("edifici", "080193"));
  });
  test("codi llarg es trunca (higiene, mai claus infinites)", () => {
    expect(pdfUsageKey("municipi", "x".repeat(100)).length).toBe("PDF_REPORT:municipi:".length + 64);
  });
  test("ruta /api/reports/pdf: compte per files PDF_REPORT* + clau per entitat + 403 PRO", () => {
    const src = readSrc("../src/app/api/_impl/reports/pdf/route.ts");
    expect(src).toContain("startsWith: USAGE_TYPES.PDF_REPORT");
    expect(src).toContain('pdfUsageKey("edifici"');
    expect(src).toContain('pdfUsageKey("municipi"');
    expect(src).toContain('plan: "PRO"');
    expect(src).not.toContain('plan: "PREMIUM"');
  });
});

describe("U6 — subscriptionMrrEur() (R5+P6): MRR per suscripció", () => {
  const ENV = {
    STRIPE_PRO_AGENTS_PRICE_ID: "price_2499",
    STRIPE_PREMIUM_PRICE_ID: "price_899",
    STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID: "price_2990",
    STRIPE_PRO_AGENTS_ANNUAL_PRICE_ID: "price_29900",
  } as NodeJS.ProcessEnv;
  test("suscriptor de sempre (24,99) NO es sobreestima amb el llista nou", () => {
    expect(subscriptionMrrEur("price_2499", "month", 29.9, ENV)).toBe(24.99);
  });
  test("Premium migrat (8,99) segueix comptant el seu import real", () => {
    expect(subscriptionMrrEur("price_899", "month", 29.9, ENV)).toBe(8.99);
  });
  test("nous: mensual 29,90 i anual 299/12 ≈ 24,92", () => {
    expect(subscriptionMrrEur("price_2990", "month", 24.99, ENV)).toBe(29.9);
    expect(subscriptionMrrEur("price_29900", "year", 24.99, ENV)).toBe(24.92);
  });
  test("price desconegut (ADMIN_GRANT) → fallback al preu de llista del pla", () => {
    expect(subscriptionMrrEur("ADMIN_GRANT", "month", 24.99, ENV)).toBe(24.99);
    expect(subscriptionMrrEur(null, null, 24.99, ENV)).toBe(24.99);
  });
  test("admin/stats: desglossament per modalitat i diagnòstic legacyPremium", () => {
    const src = readSrc("../src/app/api/_impl/admin/stats/route.ts");
    expect(src).toContain("subscriptionMrrEur");
    expect(src).toContain("mrrByInterval");
    expect(src).toContain("legacyPremium");
    expect(src).not.toContain("plans.premium");
  });
});

describe("U7 — welcomeMail(): sense Premium, amb Pro Agents i el preu del servidor", () => {
  test("ca: benvinguda amb «Pro Agents» i el preu efectiu passat per paràmetre", () => {
    const m = welcomeMail("Marc", "ca", 24.99);
    expect(m.html).toContain("Pro Agents");
    expect(m.html).toContain("24,99");
    expect(m.html).not.toContain("Premium");
  });
  test("es: simetria sense Premium", () => {
    const m = welcomeMail(null, "es", 29.9);
    expect(m.html).toContain("Pro Agents");
    expect(m.html).toContain("29,90");
    expect(m.html).not.toContain("plan Premium");
  });
  test("registre: el preu del correu ve de la config efectiva PRO (mai PREMIUM)", () => {
    const src = readSrc("../src/app/api/_impl/auth/register/route.ts");
    expect(src).toContain("welcomeMail(name, locale, planSettings.PRO.priceEur)");
    expect(src).not.toContain("planSettings.PREMIUM");
  });
});

describe("U8 — migració 20270102120000 (dades, no esquema, reversible)", () => {
  const migration = readSrc("../prisma/migrations/20270102120000_plans_v91_unificacio_free_pro_agents/migration.sql");
  test("Estrategia B: UPDATE User PREMIUM→PRO (única sentència de dades sobre usuaris)", () => {
    expect(migration).toContain("UPDATE \"User\" SET \"plan\" = 'PRO' WHERE \"plan\" = 'PREMIUM'");
  });
  test("auditoria amb IDs capturats ABANS del canvi (reversibilitat real)", () => {
    expect(migration).toContain("'migration-v91-unificacio-plans'");
    expect(migration).toContain("'PLAN_MIGRATION'");
    expect(migration).toContain("json_agg");
    expect(migration).toContain("WHERE NOT EXISTS");
  });
  test("reactivació de pdfEdifici per a PRO (decisió de Marc)", () => {
    expect(migration).toContain("'{\"pdfEdifici\": true}'");
    expect(migration).toContain("WHERE \"plan\" = 'PRO'");
  });
  test("cap DDL, cap toc a Subscription ni a priceEur (red lines del prompt)", () => {
    expect(migration).not.toContain("ALTER TABLE");
    expect(migration).not.toContain("CREATE TABLE");
    expect(migration).not.toContain("DROP TABLE");
    expect(migration).not.toContain('UPDATE "Subscription"');
    expect(migration).not.toContain("SET \"priceEur\"");
  });
  test("rollback documentat que només toca els IDs capturats", () => {
    expect(migration).toContain("ROLLBACK documentado");
    expect(migration).toContain("jsonb_array_elements_text"); // tipus jsonb correcte (verificat contra PG real al QA)
  });
});

describe("U9 — cablejament de rutes i plans públics", () => {
  test("checkout: només PRO + interval, normalització de target PREMIUM amb event", () => {
    const src = readSrc("../src/app/api/_impl/stripe/checkout/route.ts");
    expect(src).toContain("checkoutPriceForInterval");
    expect(src).toContain('valid: ["PRO"]');
    expect(src).toContain("CHECKOUT_PREMIUM_NORMALIZED");
    expect(src).toContain('body?.interval === "year"');
    expect(src).toContain('metadata: { userId: user.id, plan: "PRO", interval }');
  });
  test("change: PRO-month ⇄ PRO-year amb prorrateig; FREE com abans", () => {
    const src = readSrc("../src/app/api/_impl/subscription/change/route.ts");
    expect(src).toContain("checkoutPriceForInterval(interval)");
    expect(src).toContain("STRIPE_PRORATED_MODALITY");
    expect(src).toContain('valid: ["PRO", "FREE"]');
    expect(src).toContain('if (target === "PREMIUM") target = "PRO"'); // normalització transició
    expect(src).toContain('body?.interval === "year"');
  });
  test("webhook: qualsevol checkout de subscripció és PRO; derivació per price completa", () => {
    const src = readSrc("../src/app/api/stripe/webhook/route.ts");
    expect(src).toContain('const plan = "PRO";');
    expect(src).toContain('plan: derivedPlan ?? "PRO"');
  });
  test("plans públic: dos plans + modalitats amb preus coherents al checkout", () => {
    const src = readSrc("../src/app/api/_impl/plans/route.ts");
    expect(src).toContain('const ids: PlanId[] = ["FREE", "PRO"];');
    expect(src).toContain("proAgents");
    expect(src).toContain("PRO_AGENTS_LIST_MONTHLY_EUR");
    expect(src).toContain("PRO_AGENTS_LIST_ANNUAL_EUR");
    expect(src).not.toContain('"PREMIUM"');
  });
  test("comparisons (P8): POST amb gate comparacionsGuardades + 403 PRO", () => {
    const src = readSrc("../src/app/api/_impl/comparisons/route.ts");
    expect(src).toContain('planAllows(plan, "comparacionsGuardades")');
    expect(src).toContain("PLAN_REQUIRED");
    expect(src).toContain('plan: "PRO"');
  });
  test("admin/users: assignació i filtre només FREE|PRO", () => {
    const src = readSrc("../src/app/api/_impl/admin/users/route.ts");
    expect(src).toContain('["FREE", "PRO"].includes(plan)');
    expect(src).not.toContain('"FREE", "PREMIUM", "PRO"');
  });
  test("admin/plan-settings: editor de DOS plans (fila PREMIUM arxivada)", () => {
    const src = readSrc("../src/app/api/_impl/admin/plan-settings/route.ts");
    expect(src).toContain('for (const planId of ["FREE", "PRO"] as const)');
    expect(src).not.toContain('"FREE", "PREMIUM", "PRO"');
  });
  test("crons: filtre de transició inclusiu (PREMIUM+PRO documentat, R4)", () => {
    const alertes = readSrc("../src/app/api/_impl/cron/alertes/route.ts");
    const emails = readSrc("../src/app/api/_impl/cron/emails/route.ts");
    expect(alertes).toContain('plan: { in: ["PREMIUM", "PRO"] }');
    expect(emails).toContain('plan: { in: ["PREMIUM", "PRO"] }');
    expect(alertes).toContain("TRANSICIÓ inclusiu");
  });
  test("syncUserPlan: llegeix Subscription.plan amb normalizePlan (transició)", () => {
    const src = readSrc("../src/lib/plans.ts");
    expect(src).toContain("const p = normalizePlan(s.plan);");
  });
  test("i18n: FAQ declara P4 (PDF valoració/comparatiu) i P1 (umbrales) com a PENDENTS, mai simulats", () => {
    const caFaq = (STRINGS as any).ca.plans.faq.map((f: { q: string; a: string }) => f.a).join(" ");
    const esFaq = (STRINGS as any).es.plans.faq.map((f: { q: string; a: string }) => f.a).join(" ");
    expect(caFaq).toContain("millora pendent");
    expect(esFaq).toContain("mejora pendiente");
    expect(caFaq).toContain("DISTINCTS");
    expect(esFaq).toContain("DISTINTOS");
  });
});

describe("U10 — FREE manté el comportament aprovat per Marc", () => {
  test("historial TTL 7 dies SENSE tope de 3 consultes (decisió 2027-01-02)", () => {
    expect(PLANS.FREE.features.historialTtlDies).toBe(7);
    expect(PLANS.FREE.quotaMonth).toBe(3); // consultes/mes (P3: contabilització conjunta intacta)
  });
  test("cap ruta nova ni cron nou (arquitectura del dispatcher intacta)", () => {
    const dispatcher = readSrc("../src/app/api/[[...path]]/route.ts");
    expect(dispatcher).not.toContain("unificacio");
    expect(dispatcher).toContain("_impl/plans/route");
  });
});
