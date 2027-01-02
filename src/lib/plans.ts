/** Definición de planes de Preureal — v91 UNIFICACIÓ: Free + Pro Agents (2 plans).
 *
 * FASE 1-3 del prompt maestro d'unificació (aprovat per Marc 2027-01-02):
 * el pla Premium desapareix com a modalitat comercial i de permisos; tot el
 * seu valor funcional ja era un subconjunt de Pro («Tot el de Premium» era el
 * primer bullet publicat de Pro). Queden EXACTAMENT dos plans:
 *
 *   FREE      — 3 consultes detallades/mes (conjuntes), comparador de 2,
 *               historial TTL 7 dies (decisió de Marc: es conserva tal qual,
 *               sense tope de 3 consultes), sense PDF/CSV/observatori.
 *   PRO       — «Pro Agents»: consultes il·limitades, comparador de 6,
 *               30 informes PDF/mes (municipi + edifici, pdfEdifici
 *               REACTIVAT per decisió de Marc), CSV, observatori 10/10/5,
 *               alertes, normativa completa, informe mensual (D5).
 *
 * TRANSICIÓ NORMALITZADA: el valor de dades «PREMIUM» pot seguir existint
 * (usuaris no migrats, files històriques de Subscription, PlanSetting
 * arxivat). normalizePlan() el tracta com a PRO a cada punt de lectura i la
 * migració 20270102120000 el converteix a la BD una sola vegada. Cap unió
 * de tipus torna a contenir "PREMIUM" fora d'aquesta normalització.
 */
import { db } from "@/lib/db";
import { VIGENT_STATUSES, PLAN_RANK, monthKey } from "@/lib/subscription";

export type PlanId = "FREE" | "PRO";

/** Normalització defensiva de plans llegits de dades externes (User.plan,
 *  Subscription.plan, tokens JWT antics, payloads de checkout antics).
 *  «PREMIUM» → «PRO»: decisió del prompt maestro d'unificació — un usuari o
 *  fila antiga de Premium mai perd accés (el seu valor funcional era un
 *  subconjunt de Pro) ni cap codi el deixa caure a FREE. PURA i testable. */
export function normalizePlan(v: string | null | undefined): PlanId {
  return v === "PRO" || v === "PREMIUM" ? "PRO" : "FREE";
}

/** Valors per defecte (font de veritat si la BD no té cap fila a PlanSetting).
 *  priceEur és el PREU DE LLISTA del nou Pro Agents; a producció la fila
 *  PlanSetting vigent (24,99) continua manant fins que el propietari hi
 *  escriuria el nou — l'import COBRAT sempre surt del price ID de Stripe. */
export const PLANS: Record<
  PlanId,
  {
    quotaMonth: number; // -1 = il·limitades
    priceEur: number;
    comparatorMax: number; // v25: entitats màximes per comparació (gratuït 2, pagament 6)
    stripePriceEnv?: "STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID";
    features: {
      comparador: boolean;
      exportCsv: boolean;
      historial: boolean;
      preferits: boolean;
      pdfMunicipi: boolean;
      pdfEdifici: boolean;
      // Fase 4 — indicadors de fonts oficials (INE + mercat registrat):
      //  - referenciaAmpliada: banda completa P25/mediana/P75 + posició del preu
      //  - indicadorsTerritorials: IPVA, renda Atlas, esforç econòmic i deltas
      //  - comparadorAvancat: columnes avançades del comparador (banda + esforç)
      // Configurables des de l'admin via PlanSetting.features (JSON fusionat
      // sobre aquests defaults; cache 30 s) — recalibrar no requereix desplegar.
      referenciaAmpliada: boolean;
      indicadorsTerritorials: boolean;
      comparadorAvancat: boolean;
      // Fase 6 — quota pròpia d'informes PDF/mes (nombre dins del JSON de
      // features: PlanSetting la pot retocar des de l'admin sense desplegar;
      // -1 = il·limitats). No es comprova amb planAllows() (booleà) sinó amb
      // pdfLimitForPlan().
      pdfMonth: number;
      // Noves funcionalitats 2026-11 (F1-F4) — flags additius amb el mateix
      // patró: l'admin els pot retocar via PlanSetting.features sense desplegar.
      //  - evolucioTemporal: gràfic interactiu de sèries (fitxa + comparador)
      //  - comparativaTerritorial: barres muni/comarca/província (fitxa)
      //  - valoracio: motor de valoració de renta (formulari del panell)
      //  - valoracionsMonth: quota pròpia/mes (com pdfMonth; -1 = il·limitades)
      evolucioTemporal: boolean;
      comparativaTerritorial: boolean;
      valoracio: boolean;
      valoracionsMonth: number;
      // FASE 1 (plans migració progressiva) — historial de consultes amb TTL
      // per pla: 7 dies al Gratuït (decisió de Marc v91: es manté), 0 = sense
      // historial (upsell, comportament vigent), -1 = il·limitat (pla amb
      // features.historial actiu). L'admin el pot retocar via PlanSetting
      // (merge JSON sobre aquests defaults) sense desplegar.
      historialTtlDies: number;
      // FASE 2 (plans migració progressiva) — 2 flags nous de Premium (Pro els
      // hereda: «Tot el de Premium» publicat), amb el mateix patró additiu:
      //  - normativaCompleta: mòdul normatiu consolidat per municipi
      //    (índex de referència vigent, IRAV, gran tenedor/SERPAVI, LAU) via
      //    /api/normativa/[code] — fonts oficials citades amb període.
      //  - alertes: alertes de preu/normativa per municipi configurades per
      //    l'usuari (UserAlert + cron diari /api/cron/alertes).
      normativaCompleta: boolean;
      alertes: boolean;
      // Observatori Personal del Lloguer (F2; D3 CONFIRMADA per Marc amb el PRD) —
      // PRD §10:
      //  - observatori: accés al hub «Observatori» del panell (Pro exclusiu).
      //  - obsZonesMax / obsVivendesMax / obsComparacioMax: límits del PRD
      //    confirmats a D3 (10 zones / 10 vivendes / 5 municipis de comparació
      //    del seguiment) — claus numèriques configurables des de l'admin,
      //    mateix patró que pdfMonth/valoracionsMonth. Els endpoints
      //    /api/observatori/* i, des de D3, /api/favorites (POST) els apliquen
      //    ALTAVEGADA per als plans amb features.observatori; la funcionalitat
      //    publicada de favorits (il·limitada) queda INTACTA.
      observatori: boolean;
      obsZonesMax: number;
      obsVivendesMax: number;
      obsComparacioMax: number;
      // v91 (unificació, P8 de l'auditoria) — comparacions desades del
      // comparador (SavedComparison) com a exclusivitat de Pro: cap pla
      // gratuït pot desar-les. Gate a POST /api/comparisons; les ja desades
      // es conserven sempre (DATA_NOTE: les dades no s'esborren mai).
      comparacionsGuardades: boolean;
      // v92 — Simulador d'inversió inmobiliària (mòdul PRO, mostra aprovada per
      // Marc): yield bruta i neta sobre dades hipotètiques o sobre la renta
      // REGISTRADA del municipi triat (fiances Incasòl), amb comparativa per
      // municipis. Gate server-side a POST /api/simulador (cap escriptura a
      // la BD: la quota no cal, el càlcul és aritmètica pura). Mateix patró
      // additiu: l'admin el pot retocar via PlanSetting.features sense desplegar.
      simuladorInversio: boolean;
      // v93 — Detector d'Oportunitats de Captació per Municipi (mòdul PRO):
      // índex IOC 0–100 amb radar/ranking/fitxa/comparador i PDF. Gate
      // server-side a TOTES les rutes de dades (/api/oportunitats/*); el teaser
      // públic (què és + metodologia) no consumeix flag. Mateix patró additiu:
      // l'admin el pot retocar via PlanSetting.features sense desplegar.
      oportunitats: boolean;
    };
  }
> = {
  FREE: {
    quotaMonth: 3,
    priceEur: 0,
    comparatorMax: 2,
    features: { comparador: true, exportCsv: false, historial: false, preferits: false, pdfMunicipi: false, pdfEdifici: false, referenciaAmpliada: false, indicadorsTerritorials: false, comparadorAvancat: false, pdfMonth: 0, evolucioTemporal: false, comparativaTerritorial: false, valoracio: false, valoracionsMonth: 0, historialTtlDies: 7, normativaCompleta: false, alertes: false, observatori: false, obsZonesMax: 0, obsVivendesMax: 0, obsComparacioMax: 0, comparacionsGuardades: false, simuladorInversio: false, oportunitats: false },
  },
  // v91 — Pro Agents (2 plans). Defaults del codi: preu de llista nou
  // (29,90 mensual / 299 anual, constants de llista a subscription.ts) i
  // pdfEdifici REACTIVAT (decisió explícita de Marc: «reactivar PDFedifici»).
  // La BD (PlanSetting) continua sent la font de veritat dels límits; la
  // migració 20270102120000 realinea la fila PRO de producció (pdfEdifici
  // false→true) i els usuaris Premium es converteixen a PRO amb auditoria.
  PRO: {
    quotaMonth: -1,
    priceEur: 29.9,
    comparatorMax: 6,
    stripePriceEnv: "STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID",
    features: { comparador: true, exportCsv: true, historial: true, preferits: true, pdfMunicipi: true, pdfEdifici: true, referenciaAmpliada: true, indicadorsTerritorials: true, comparadorAvancat: true, pdfMonth: 30, evolucioTemporal: true, comparativaTerritorial: true, valoracio: true, valoracionsMonth: -1, historialTtlDies: -1, normativaCompleta: true, alertes: true, observatori: true, obsZonesMax: 10, obsVivendesMax: 10, obsComparacioMax: 5, comparacionsGuardades: true, simuladorInversio: true, oportunitats: true },
  },
};

export type EffectivePlan = {
  quotaMonth: number;
  priceEur: number;
  comparatorMax: number;
  features: (typeof PLANS)["FREE"]["features"];
};

type Cache = { at: number; data: Record<PlanId, EffectivePlan> };
let settingsCache: Cache | null = null;
const CACHE_MS = 30_000; // l'admin veu els canvis com a molt tard en 30 s

/** Configuració efectiva dels plans: BD (PlanSetting) amb fallback als defaults.
 *  v91: la fila PREMIUM de PlanSetting (si existeix) queda ARXIVADA —
 *  inabastable per l'app de 2 plans, es conserva com a registre històric. */
export async function getPlanSettings(): Promise<Record<PlanId, EffectivePlan>> {
  if (settingsCache && Date.now() - settingsCache.at < CACHE_MS) return settingsCache.data;
  const out: Record<PlanId, EffectivePlan> = {
    FREE: { ...PLANS.FREE, features: { ...PLANS.FREE.features } },
    PRO: { ...PLANS.PRO, features: { ...PLANS.PRO.features } },
  };
  try {
    const rows = await db.planSetting.findMany();
    for (const row of rows) {
      if (row.plan in out) {
        const id = row.plan as PlanId;
        out[id].quotaMonth = row.quotaMonth;
        out[id].priceEur = row.priceEur;
        if (row.features) {
          try {
            out[id].features = { ...out[id].features, ...JSON.parse(row.features) };
          } catch {}
        }
      }
    }
    settingsCache = { at: Date.now(), data: out };
  } catch (e) {
    console.error("getPlanSettings: BD no disponible, s'usen els defaults", e);
  }
  return out;
}

export function invalidatePlanCache() {
  settingsCache = null;
}

export function planName(plan: PlanId, locale: "ca" | "es"): string {
  const names: Record<PlanId, [string, string]> = {
    FREE: ["Gratuït", "Gratuito"],
    PRO: ["Pro Agents", "Pro Agents"],
  };
  return names[plan][locale === "es" ? 1 : 0];
}

/** true si el usuario tiene la consulta gratuita disponible este mes.
 *  v31: cuenta SubscriptionUsage DETAIL_QUERY — la MISMA fuente atómica que
 *  consumeDetailQuery() aplica en /api/lookup — para que la cifra mostrada
 *  en /api/auth/me (PanelView, MapView) coincida SIEMPRE con la aplicación
 *  real. Antes contaba SearchLog: borrando historial la quota "se reiniciaba"
 *  en pantalla pero no en la aplicación (y viceversa). */
export async function canConsult(
  userId: string,
  plan: PlanId
): Promise<{ ok: boolean; used: number; limit: number }> {
  const limit = (await getPlanSettings())[plan].quotaMonth;
  if (limit < 0) return { ok: true, used: 0, limit: -1 };
  const used = await db.subscriptionUsage.count({
    where: { userId, usageType: "DETAIL_QUERY", usageMonth: monthKey() },
  });
  return { ok: used < limit, used, limit };
}

/** Comprova una feature del pla contra la configuració efectiva. */
export async function planAllows(plan: PlanId, feature: keyof EffectivePlan["features"]): Promise<boolean> {
  const s = await getPlanSettings();
  return Boolean(s[plan]?.features[feature]);
}

/** Fase 6 — quota d'informes PDF/mes del pla (features.pdfMonth, -1 = il·limitats).
 *  Fallback defensiu al default del pla si l'admin hi ha posat un no-numèric.
 *  v91 (P2): la quota compta INFORMES DISTINTS del mes (claus
 *  PDF_REPORT:<entitat>), mai descàrregues repetides de la mateixa entitat. */
export async function pdfLimitForPlan(plan: PlanId): Promise<number> {
  const s = await getPlanSettings();
  const v = s[plan]?.features.pdfMonth;
  if (Number.isFinite(v)) return v as number;
  return PLANS[plan].features.pdfMonth;
}

/** FASE 1 (plans migració progressiva) — accés a l'historial de consultes segons
 *  els features efectius del pla:
 *   - full: historial complet sense límit de temps (features.historial actiu:
 *     Pro de sempre i, des de la FASE 2, l'antic Premium — «historial
 *     il·limitat» era un dels 4 punts «Nou» del pla).
 *   - ttlDies: dies que es guarden les consultes quan full=false (Gratuït = 7;
 *     0 = sense historial → upsell, comportament vigent intacte).
 *  Pura i sense BD: testable directament (plans_fase1). */
export function historialAccess(features: EffectivePlan["features"]): {
  full: boolean;
  ttlDies: number;
} {
  if (Boolean(features.historial)) return { full: true, ttlDies: -1 };
  const ttl = Number(features.historialTtlDies);
  return { full: false, ttlDies: Number.isFinite(ttl) && ttl > 0 ? Math.floor(ttl) : 0 };
}

/** Data de retallada del TTL de l'historial (null = sense retallada: full o
 *  sense historial). Mai llança: TTL no finit o <= 0 → null. */
export function historialCutoff(now: Date, ttlDies: number): Date | null {
  if (!Number.isFinite(ttlDies) || ttlDies <= 0) return null;
  return new Date(now.getTime() - ttlDies * 24 * 60 * 60 * 1000);
}

/** Noves funcionalitats — quota de valoracions/mes (features.valoracionsMonth).
 *  Mateix patró que pdfLimitForPlan: -1 = il·limitades, fallback defensiu. */
export async function valuationLimitForPlan(plan: PlanId): Promise<number> {
  const s = await getPlanSettings();
  const v = s[plan]?.features.valoracionsMonth;
  if (Number.isFinite(v)) return v as number;
  return PLANS[plan].features.valoracionsMonth;
}

/** Observatori Personal del Lloguer (F2, D1+D2; D3 confirmada 10/10/5) — accés
 *  i límits del pla a partir dels features EFECTIUS (BD PlanSetting > defaults).
 *  PURA i sense BD: rep el mateix shape que getPlanSettings() torna, perquè els
 *  tests puguin comprovar-la sense BD (mateix patró que historialAccess).
 *  - allowed=false quan features.observatori és fals (Gratuït avui;
 *    PRD §10: Pro exclusiu — l'admin ho pot canviar via PlanSetting).
 *  - zonesMax/vivendesMax/comparacioMax amb fallback defensiu als defaults del
 *    pla si l'admin hi ha posat un no-numèric (mateix patró que pdfLimitForPlan).
 *  D3 CONFIRMADA: defaults del PRD (10 zones / 10 vivendes / 5 municipis de
 *  comparació); des de D3 /api/favorites POST també els aplica als plans amb
 *  observatori, mentre el favorit publicat (il·limitat) queda intacte. */
export function observatoriAccess(
  features: EffectivePlan["features"]
): { allowed: boolean; zonesMax: number; vivendesMax: number; comparacioMax: number } {
  if (!Boolean(features.observatori)) return { allowed: false, zonesMax: 0, vivendesMax: 0, comparacioMax: 0 };
  const num = (v: unknown, fallback: number) =>
    Number.isFinite(v) && Number(v) > 0 ? Math.floor(Number(v)) : fallback;
  return {
    allowed: true,
    zonesMax: num(features.obsZonesMax, PLANS.PRO.features.obsZonesMax),
    vivendesMax: num(features.obsVivendesMax, PLANS.PRO.features.obsVivendesMax),
    comparacioMax: num(features.obsComparacioMax, PLANS.PRO.features.obsComparacioMax),
  };
}

/** Versió async per a les rutes API: llegeix la configuració efectiva (amb
 *  caché de 30 s) i hi aplica observatoriAccess(). */
export async function observatoriLimitsForPlan(
  plan: PlanId
): Promise<{ allowed: boolean; zonesMax: number; vivendesMax: number; comparacioMax: number }> {
  const s = await getPlanSettings();
  return observatoriAccess(s[plan]?.features ?? PLANS[plan].features);
}

// v31: PLAN_RANK vive en subscription.ts (fuente única importada aquí arriba)

// Cau de sincronització per usuari (P1.4): evita martellejar la BD a cada petició
const planSyncAt = new Map<string, number>();
const PLAN_SYNC_MS = 60_000;

/**
 * P1.4 — Sincronitza el pla de l'usuari amb les seves subscripcions VIGENTS:
 *  1) expira les subscripcions "active" el període de les quals ja ha acabat
 *     (caducitat automàtica dels 30 dies DEMO o del període Stripe, sense
 *     dependre del botó de cancel·lar ni de cap cron);
 *  2) el pla efectiu és el MÉS ALT de les subscripcions encara actives
 *     (mai queden subscripcions antigues "actives" decidint el pla).
 *
 * v91: Subscription.plan és un camp d'AUDITORIA en text lliure — les files
 * històriques poden dir "PREMIUM" i es llegeixen com a PRO (normalizePlan,
 * transició documentada de la unificació; les renovacions ja escriuran PRO
 * perquè planFromPriceId el deriva així).
 *
 * Auto-curatiu: es crida des de requireUser() dels usuaris de pagament, des
 * dels webhooks de Stripe i des del flux DEMO. Mai llança: si la BD falla
 * retorna null i el caller manté el pla actual.
 */
export async function syncUserPlan(
  userId: string,
  opts?: { force?: boolean }
): Promise<PlanId | null> {
  try {
    if (!opts?.force) {
      const last = planSyncAt.get(userId);
      if (last && Date.now() - last < PLAN_SYNC_MS) return null; // sincronitzat fa poc
    }
    planSyncAt.set(userId, Date.now());

    const now = new Date();
    // v23: expira TAMBIÉ "trialing" (abans es quedava actiu per sempre quan el
    // període de prova vençia sense conversió) i "past_due" amb el període
    // vençut (la gràcia només dura mentre el període pagat/pendent estigui viu).
    await db.subscription.updateMany({
      where: {
        userId,
        status: { in: ["active", "trialing", "past_due"] },
        currentPeriodEnd: { lt: now },
      },
      data: { status: "expired" },
    });
    // v23: "past_due" = gràcia de pagament (l'usuari manté l'accés mentre
    // Stripe reintenta el cobrament; vegeu VIGENT_STATUSES a subscription.ts)
    const vigents = await db.subscription.findMany({
      where: { userId, status: { in: [...VIGENT_STATUSES] } },
      select: { plan: true },
    });
    let plan: PlanId = "FREE";
    for (const s of vigents) {
      const p = normalizePlan(s.plan);
      if (PLAN_RANK[p] > PLAN_RANK[plan]) plan = p;
    }
    const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true } });
    if (user && normalizePlan(user.plan) !== plan) {
      await db.user.update({ where: { id: userId }, data: { plan } });
    }
    return plan;
  } catch (e) {
    console.error("syncUserPlan", e);
    return null;
  }
}
