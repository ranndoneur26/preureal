/**
 * Observatori Personal del Lloguer — helpers purs (F2, D1+D2 aprovades).
 *
 * Res d'això toca BD: és 100% pur i testable sense base de dades (mateix
 * patró que lib/indicators o historialAccess), perquè els tests de límits
 * de la F2 corrin aïllats. Les rutes API (src/app/api/_impl/observatori/*)
 * hi deleguen la validació d'entrada perquè regles i missatges siguin UNA
 * sola font de veritat ca/es.
 *
 * Regles del PRD que aquí es fixen:
 *  - les vivendes es guarden per referència catastral (format espanyol:
 *    14 caràcters principals + sufix opcional, mateixa regexp que
 *    /api/lookup-refcat) o directament per id d'edifici RTT conegut;
 *  - els períodes de l'informe mensual són "YYYY-MM" UTC (mateixa convenció
 *    que SubscriptionUsage.usageMonth);
 *  - les fonts que alimenten el «última actualització de dades» del hub són
 *    només les de mercat + INE (mai fonts d'entorn urbà: no confonen).
 */

/** Referència catastral: 7 dígits + 2 lletres + sufix (14 principals) o
 *  variant alfanumèrica de 14-20 (mateixa validació que lookup-refcat). */
export function normalizeRefcat(raw: unknown): { ok: true; refcat: string; rc14: string } | { ok: false } {
  if (typeof raw !== "string") return { ok: false };
  const s = raw.replace(/\s+/g, "").toUpperCase().slice(0, 20);
  if (!/^[0-9]{7}[A-Z][A-Z0-9]{5,7}$/.test(s) && !/^[0-9A-Z]{14,20}$/.test(s)) return { ok: false };
  return { ok: true, refcat: s, rc14: s.slice(0, 14) };
}

/** Alias/etiqueta d'una vivenda (Favorite.label): text lliure 1-120 caràcters,
 *  sense tallar enmig de res perquè ja ve sanititzat pel client. */
export function normalizeAlias(raw: unknown): { ok: true; label: string | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, label: null }; // esborrar alias
  if (typeof raw !== "string") return { ok: false };
  const s = raw.trim().slice(0, 120);
  if (s.length === 0) return { ok: true, label: null };
  return { ok: true, label: s };
}

/** Període mensual "YYYY-MM" (UTC) — el mateix format que monthKey() de
 *  subscription.ts i que MonthlyReport.period. Ex: 2027-01-31T23:59Z → "2027-01". */
export function monthlyPeriod(d: Date = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Fonts d'ImportRun que compten com a «dades de mercat» per al hub (preus,
 *  fiances, INE). Les fonts d'entorn urbà (energia, transport...) i les
 *  demogràfiques no hi entren: el resum del hub parla del que vigila
 *  l'usuari (preu del lloguer i marc normatiu), no de tot el sistema. */
export const OBS_DATA_SOURCES = [
  "INCASOL_MUNICIPIS", // renda mitjana municipal (fiances)
  "RENTAL_SHARE_FLUX", // flux de contractes amb fiança (cron mensual)
  "RENTAL_SHARE_ADMIN", // importació manual des de l'admin
  "INE_IPVA", // índex de preus de lloguer
  "INE_ATLAS_RENTA", // renda de les llars (esforç econòmic)
] as const;

/** Títol curt ca/es per a una font ImportRun al hub (mai la cadena crua). */
export function dataSourceLabel(source: string, locale: "ca" | "es"): string {
  const map: Record<string, [string, string]> = {
    INCASOL_MUNICIPIS: ["Fiances Incasòl (renda municipal)", "Fianzas Incasol (renta municipal)"],
    RENTAL_SHARE_FLUX: ["Flux de contractes amb fiança", "Flujo de contratos con fianza"],
    RENTAL_SHARE_ADMIN: ["Importació manual (admin)", "Importación manual (admin)"],
    INE_IPVA: ["IPVA (INE)", "IPVA (INE)"],
    INE_ATLAS_RENTA: ["Atlas de renda (INE)", "Atlas de renta (INE)"],
  };
  const m = map[source];
  return m ? m[locale === "es" ? 1 : 0] : source;
}

/** Estat d'una vivenda guardada ( Favorite BUILDING + Building + Municipality )
 *  tal com la torna GET /api/observatori/vivendes — la forma la defineix aquí
 *  perquè UI i tests comparteixin exactament el mateix contracte. */
export interface ObsVivenda {
  entityKey: string;
  buildingId: string;
  alias: string | null;
  incorporada: string; // Favorite.createdAt (ISO)
  refcat: string | null;
  adreca: string | null; // Building.nom (adreça/illa de l'RTT)
  anyConstruccio: number | null;
  municipi: {
    code: string;
    name: string;
    comarca: string | null;
    rentLatest: number | null;
    rentPeriod: string | null;
    rentSource: string | null;
    isTense: boolean;
  } | null;
}

// ── D4 (canal in-app) — notificacions UserNotification ───────────────────────
//
// El cron /api/cron/alertes escriu una UserNotification per cada FET detectat
// (el mateix fet que el correu: una detecció, una notificació, mai dobles), amb
// idempotencyKey únic per usuari+entitat+tipus+període disparador. El payload
// guarda el text en la llengua de l'usuari EN el moment de la detecció (com un
// correu: és un fet històric), i la lectura el torna amb fallback segur.

/** Tipus de notificació in-app (mateixa convenció que UserNotification.kind). */
export type ObsNotifKind = "PRICE" | "TENSE" | "NORMATIVA" | "DADES" | "INFORME";

export const OBS_NOTIF_KINDS: ObsNotifKind[] = ["PRICE", "TENSE", "NORMATIVA", "DADES", "INFORME"];

/** Títol curt ca/es per tipus de notificació (una sola font de veritat). */
export function notifTitle(kind: string, locale: "ca" | "es"): string {
  const map: Record<string, [string, string]> = {
    PRICE: ["Canvi de preu oficial", "Cambio de precio oficial"],
    TENSE: ["Zona de mercat tensionada", "Zona de mercado tensionado"],
    NORMATIVA: ["Normativa actualitzada", "Normativa actualizada"],
    DADES: ["Dades de mercat actualitzades", "Datos de mercado actualizados"],
    INFORME: ["Informe mensual a punt", "Informe mensual listo"],
  };
  const m = map[kind];
  return m ? m[locale === "es" ? 1 : 0] : kind;
}

/** Clau d'idempotència d'una notificació in-app: usuari + entitat + tipus +
 *  període DISPARADOR (el mateix període del PriceAlertLog que va generar el
 *  fet). Reexecutar el cron no duplica res (P2002 capturat); el mateix fet
 *  amb altre període sí que és una notificació nova, com és correcte. */
export function notificationIdempotencyKey(
  userId: string,
  entityKey: string,
  kind: string,
  triggerPeriod: string
): string {
  return `obsnotif:${userId}:${entityKey}:${kind}:${triggerPeriod}`;
}

/** Payload llegit amb fallback segur: JSON.parse tolerat, mai llança, i si el
 *  payload no té títol/detall útils torna el fallback (mateix criteri que la
 *  lectura del summaryJson de MonthlyReport farà a F5). */
export function parseNotificationPayload(
  raw: string | null | undefined,
  fallbackTitle = ""
): { title: string; detail: string | null } {
  try {
    const p = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    const title =
      typeof p?.title === "string" && p.title.trim().length > 0 ? p.title : fallbackTitle;
    const detail = typeof p?.detail === "string" ? p.detail : null;
    return { title, detail };
  } catch {
    return { title: fallbackTitle, detail: null };
  }
}

/** Notificació tal com la torna GET /api/observatori/notificacions — el shape
 *  el defineix aquí perquè UI i tests comparteixin el contracte (patró
 *  ObsVivenda). readAt/createdAt en ISO; url és un path INTERI de l'app
 *  (sense «/#», llest per navigate()). */
export interface ObsNotificacio {
  id: string;
  entityKey: string;
  kind: string;
  title: string;
  detail: string | null;
  url: string | null;
  readAt: string | null;
  createdAt: string;
}
