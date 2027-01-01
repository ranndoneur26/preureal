/**
 * Observatori Personal del Lloguer — D5: l'INFORME MENSUAL PERSONALITZAT, part PURA.
 *
 * Res d'això toca BD: el montatge de dades viu a lib/observatori-generate.ts
 * (importat només per les rutes API), mentre que aquí viu TOTA la lògica de
 * períodes, seccions A-F del PRD, estat SENSE_NOVETATS i la comparació amb
 * l'informe anterior — perquè els tests (tests/observatori_d5.test.ts) corrin
 * aïllats sense base de dades (mateix patró que lib/observatori.ts).
 *
 * Regles del PRD que aquí es fixen (§8):
 *  - un informe per usuari i mes TANCAT: el període és "YYYY-MM" (UTC) del mes
 *    que ha acabat, generat els dies 1-3 del mes següent (mateixa convenció que
 *    el resum mensual de preferits del cron d'e-mails) o peresa al primer
 *    accés com a xarxa de seguretat (idempotent: @@unique([userId, period]));
 *  - si no hi ha novetats, l'informe HO DIU expressament (status SENSE_NOVETATS):
 *    cap farciment inventat — el PRD ho prohibeix;
 *  - els municipis es comparen per REFERÈNCIES ESTADÍSTIQUES (preu vigent i
 *    variació anual), mai «més barat = millor oportunitat»;
 *  - cada dada cita la font i el període; sense dada oficial s'hi posa «—».
 */

// ── Períodes ─────────────────────────────────────────────────────────────────

const MESOS_CA = [
  "gener", "febrer", "març", "abril", "maig", "juny",
  "juliol", "agost", "setembre", "octubre", "novembre", "desembre",
] as const;
const MESOS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
] as const;

/** Període vàlid "YYYY-MM" (12 > MM >= 1)? */
export function esPeriode(p: unknown): p is string {
  return typeof p === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
}

/** Darrer mes TANCAT en "YYYY-MM" UTC: l'informe del 2027-01-15 és el de
 *  "2026-12". Dia 1 de qualsevol mes → el mes anterior (ja tancat de fet). */
export function periodeInforme(d: Date = new Date()): string {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth(); // 0-based: 0 = gener
  return m === 0 ? `${y - 1}-12` : `${y}-${String(m).padStart(2, "0")}`;
}

/** Límits UTC del període: [inici, fi). "2026-12" → [1-dec, 1-gen). */
export function periodeBounds(p: string): { start: Date; end: Date } {
  const y = Number(p.slice(0, 4));
  const m = Number(p.slice(5, 7)); // 1-based
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
}

/** Període immediatament anterior ("2026-01" → "2025-12"). */
export function periodePrev(p: string): string {
  const y = Number(p.slice(0, 4));
  const m = Number(p.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Títol del mes en llengua de l'usuari: "desembre de 2026" / "diciembre de 2026". */
export function periodeLabel(p: string, locale: "ca" | "es"): string {
  const m = Number(p.slice(5, 7));
  const y = p.slice(0, 4);
  const nom = locale === "es" ? MESOS_ES[m - 1] : MESOS_CA[m - 1];
  return `${nom} ${locale === "es" ? "de" : "de"} ${y}`;
}

/** Data ISO → «1 de gener de 2027» (peus de pàgina i portades). */
export function dataText(iso: string, locale: "ca" | "es"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const nom = locale === "es" ? MESOS_ES[d.getUTCMonth()] : MESOS_CA[d.getUTCMonth()];
  return `${d.getUTCDate()} ${locale === "es" ? "de" : "de"} ${nom} ${locale === "es" ? "de" : "de"} ${d.getUTCFullYear()}`;
}

// ── Entrada crua (la reuni la fa observatori-generate.ts contra la BD) ───────

export interface InformeZona {
  code: string;
  name: string;
  comarca: string | null;
  /** Preu vigent (fiances Incasòl) — null = sense dada oficial. */
  rentLatest: number | null;
  rentPeriod: string | null;
  rentSource: string | null; // INCASOL | COMARCA_REF | SENSE_DADA
  rentPrevYear: number | null;
  isTense: boolean;
  contractsLatest: number | null;
  incorporada: string; // ISO (Favorite.createdAt)
}

export interface InformeVivenda {
  alias: string | null;
  refcat: string | null;
  adreca: string | null;
  anyConstruccio: number | null;
  municipi: string | null;
  municipiRent: number | null;
  municipiPeriode: string | null;
  municipiTense: boolean | null;
}

/** Un FET detectat dins del període (PriceAlertLog del cron d'alertes: el mateix
 *  fet que va generar el correu i la notificació in-app — mai es reinterpreta). */
export interface InformeFet {
  kind: string; // PRICE | TENSE | NORMATIVA
  entityKey: string;
  municipi: string | null;
  period: string | null;
  prevValue: number | null;
  newValue: number | null;
  notifiedAt: string;
}

/** Resum de l'INFORME ANTERIOR (n'extreu generate del summaryJson previ). */
export interface InformeAnterior {
  periode: string;
  zones: number;
  vivendes: number;
  fets: number;
  lloguerMitja: number | null;
}

export interface InformeInput {
  periode: string;
  locale: "ca" | "es";
  generat: string; // ISO
  maskEmail: string;
  planLabel: string;
  zones: InformeZona[];
  vivendes: InformeVivenda[];
  fets: InformeFet[];
  anterior: InformeAnterior | null;
}

// ── Resum estructurat (el que viu a MonthlyReport.summaryJson) ───────────────

export interface ObsInformeSummary {
  v: 1;
  periode: string;
  locale: "ca" | "es";
  generat: string;
  maskEmail: string;
  planLabel: string;
  status: "OK" | "SENSE_NOVETATS";
  comptadors: { zones: number; vivendes: number; fets: number };
  /** Mitjana SIMPLE dels preus vigents disponibles de les zones (referència
   *  estadística descriptiva; no és cap índex ponderat oficial). */
  lloguerMitja: number | null;
  resumExecutiu: string[];
  fets: Array<{ kind: string; label: string; detail: string }>;
  zones: Array<{
    code: string;
    name: string;
    comarca: string | null;
    rentLatest: number | null;
    rentPeriod: string | null;
    rentSource: string | null;
    isTense: boolean;
    varAnualPct: number | null;
    contractsLatest: number | null;
  }>;
  vivendes: InformeVivenda[];
  anterior: InformeAnterior | null;
}

const fmtEur = (n: number) =>
  n.toLocaleString("ca-ES", { maximumFractionDigits: 0 }) + " €/mes";
const fmtPct = (n: number) =>
  `${n >= 0 ? "+" : ""}${n.toLocaleString("ca-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`;

/** Text d'un fet en la llengua de l'informe (mateix fet que D4 va notificar:
 *  una detecció, un text — no es reinterpreta ni s'amplia). */
export function fetDetail(f: InformeFet, locale: "ca" | "es"): { label: string; detail: string } {
  const label = f.municipi || f.entityKey.replace(/^MUNI:/, "");
  if (f.kind === "PRICE") {
    const now = f.newValue != null ? `${f.newValue.toFixed(0)} €/mes` : "sense valor publicat";
    const prev = f.prevValue != null ? `${f.prevValue.toFixed(0)} €/mes` : null;
    return {
      label,
      detail:
        locale === "ca"
          ? `Preu oficial nou: ${now}${prev ? ` (abans ${prev})` : ""} · període ${f.period || "—"} (fiances Incasòl)`
          : `Precio oficial nuevo: ${now}${prev ? ` (antes ${prev})` : ""} · período ${f.period || "—"} (fianzas Incasol)`,
    };
  }
  if (f.kind === "TENSE") {
    const entrada = (f.newValue ?? 0) === 1;
    return {
      label,
      detail:
        locale === "ca"
          ? entrada
            ? "Ara és àrea de mercat residencial tensat: els nous contractes poden quedar limitats per l'índex de referència (DOGC)"
            : "Ha deixat de ser àrea de mercat residencial tensat (DOGC)"
          : entrada
            ? "Ahora es área de mercado residencial tensionado: los nuevos contratos pueden quedar limitados por el índice de referencia (DOGC)"
            : "Ha dejado de ser área de mercado residencial tensionado (DOGC)",
    };
  }
  return {
    label,
    detail:
      locale === "ca"
        ? "Normativa vigent actualitzada: IRAV (INE) o resolucions d'àrees tensades (DOGC) han canviat — revisa el mòdul normatiu al panell"
        : "Normativa vigente actualizada: IRAV (INE) o resoluciones de áreas tensadas (DOGC) han cambiado — revisa el módulo normativo en el panel",
  };
}

/** Contrucció PURA del resum (seccions A-F) a partir de l'entrada crua. */
export function buildInforme(raw: InformeInput): ObsInformeSummary {
  const ca = raw.locale !== "es";
  const zonesAmbPreu = raw.zones.filter((z) => z.rentLatest != null);
  const lloguerMitja =
    zonesAmbPreu.length > 0
      ? zonesAmbPreu.reduce((s, z) => s + (z.rentLatest as number), 0) / zonesAmbPreu.length
      : null;

  const fets = raw.fets.map((f) => {
    const d = fetDetail(f, raw.locale);
    return { kind: f.kind, label: d.label, detail: d.detail };
  });

  const resumExecutiu: string[] = [];
  if (raw.zones.length === 0 && raw.vivendes.length === 0) {
    resumExecutiu.push(
      ca
        ? "Aquest mes no vigiles cap zona ni cap vivenda: l'informe no té res a seguir."
        : "Este mes no vigilas ninguna zona ni ninguna vivienda: el informe no tiene nada que seguir."
    );
  } else if (fets.length === 0) {
    resumExecutiu.push(
      ca
        ? "Aquest mes el seguiment diari NO ha detectat cap novetat a les teves zones (preu oficial, zona tensionada o normativa). Sense farciment: això és tot el que ha passat."
        : "Este mes el seguimiento diario NO ha detectado ninguna novedad en tus zonas (precio oficial, zona tensionada o normativa). Sin relleno: esto es todo lo que ha pasado."
    );
  } else {
    const nPrice = fets.filter((f) => f.kind === "PRICE").length;
    const nTense = fets.filter((f) => f.kind === "TENSE").length;
    const nNorm = fets.filter((f) => f.kind === "NORMATIVA").length;
    const parts: string[] = [];
    if (nPrice > 0) parts.push(ca ? `${nPrice} canvi${nPrice > 1 ? "s" : ""} de preu oficial` : `${nPrice} cambio${nPrice > 1 ? "s" : ""} de precio oficial`);
    if (nTense > 0) parts.push(ca ? `${nTense} canvi${nTense > 1 ? "s" : ""} de zona tensionada` : `${nTense} cambio${nTense > 1 ? "s" : ""} de zona tensionada`);
    if (nNorm > 0) parts.push(ca ? `${nNorm} canvi${nNorm > 1 ? "s" : ""} normatiu${nNorm > 1 ? "s" : ""}` : `${nNorm} cambio${nNorm > 1 ? "s" : ""} normativo${nNorm > 1 ? "s" : ""}`);
    resumExecutiu.push(
      ca
        ? `El seguiment diari ha detectat ${parts.join(", ")} a les teves zones.`
        : `El seguimiento diario ha detectado ${parts.join(", ")} en tus zonas.`
    );
  }
  if (lloguerMitja != null) {
    resumExecutiu.push(
      ca
        ? `Lloguer mitjà de les teves zones: ${fmtEur(lloguerMitja)} (mitjana simple dels preus vigents amb dada oficial).`
        : `Alquiler medio de tus zonas: ${fmtEur(lloguerMitja)} (media simple de los precios vigentes con dato oficial).`
    );
  }
  if (raw.anterior) {
    const dz = raw.zones.length !== raw.anterior.zones;
    const dv = raw.vivendes.length !== raw.anterior.vivendes;
    const dR =
      raw.anterior.lloguerMitja != null && lloguerMitja != null && raw.anterior.lloguerMitja > 0
        ? ((lloguerMitja - raw.anterior.lloguerMitja) / raw.anterior.lloguerMitja) * 100
        : null;
    const bits: string[] = [];
    if (dz) bits.push(`${raw.zones.length - raw.anterior.zones > 0 ? "+" : ""}${raw.zones.length - raw.anterior.zones} ${ca ? "zones" : "zonas"}`);
    if (dv) bits.push(`${raw.vivendes.length - raw.anterior.vivendes > 0 ? "+" : ""}${raw.vivendes.length - raw.anterior.vivendes} ${ca ? "vivendes" : "viviendas"}`);
    if (dR != null && Number.isFinite(dR)) bits.push(`${ca ? "lloguer mitjà" : "alquiler medio"} ${fmtPct(dR)}`);
    resumExecutiu.push(
      bits.length > 0
        ? ca
          ? `Respecte a l'informe de ${periodeLabel(raw.anterior.periode, "ca")}: ${bits.join(" · ")}.`
          : `Respecto al informe de ${periodeLabel(raw.anterior.periode, "es")}: ${bits.join(" · ")}.`
        : ca
          ? `Respecte a l'informe de ${periodeLabel(raw.anterior.periode, "ca")}: sense canvis en zones, vivendes ni preu mitjà.`
          : `Respecto al informe de ${periodeLabel(raw.anterior.periode, "es")}: sin cambios en zonas, viviendas ni precio medio.`
    );
  } else {
    resumExecutiu.push(
      ca ? "Aquest és el teu primer informe de l'Observatori." : "Este es tu primer informe del Observatorio."
    );
  }

  return {
    v: 1,
    periode: raw.periode,
    locale: raw.locale,
    generat: raw.generat,
    maskEmail: raw.maskEmail,
    planLabel: raw.planLabel,
    // SENSE_NOVETATS explícit (PRD §8): cap fet detectat al període.
    status: fets.length === 0 ? "SENSE_NOVETATS" : "OK",
    comptadors: { zones: raw.zones.length, vivendes: raw.vivendes.length, fets: fets.length },
    lloguerMitja: lloguerMitja != null ? Math.round(lloguerMitja * 10) / 10 : null,
    resumExecutiu,
    fets,
    zones: raw.zones.map((z) => {
      const varAnualPct =
        z.rentLatest != null && z.rentPrevYear != null && z.rentPrevYear > 0
          ? ((z.rentLatest - z.rentPrevYear) / z.rentPrevYear) * 100
          : null;
      return {
        code: z.code,
        name: z.name,
        comarca: z.comarca,
        rentLatest: z.rentLatest,
        rentPeriod: z.rentPeriod,
        rentSource: z.rentSource,
        isTense: z.isTense,
        varAnualPct: varAnualPct != null ? Math.round(varAnualPct * 10) / 10 : null,
        contractsLatest: z.contractsLatest,
      };
    }),
    vivendes: raw.vivendes,
    anterior: raw.anterior,
  };
}

/** Lectura segura del summaryJson (mai llança; null si no és un resum vàlid) —
 *  mateix criteri defensiu que parseNotificationPayload (D4). */
export function parseInformeSummary(raw: string | null | undefined): ObsInformeSummary | null {
  try {
    const p = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (!p || typeof p !== "object" || p.v !== 1 || typeof p.periode !== "string") return null;
    const s = p as unknown as ObsInformeSummary;
    if (!Array.isArray(s.zones) || !Array.isArray(s.fets) || !Array.isArray(s.resumExecutiu)) return null;
    return s;
  } catch {
    return null;
  }
}

/** Resum ANTERIOR extret d'un summaryJson previ (per a la comparació F). */
export function resumAnterior(s: ObsInformeSummary): InformeAnterior {
  return {
    periode: s.periode,
    zones: s.comptadors?.zones ?? s.zones.length,
    vivendes: s.comptadors?.vivendes ?? s.vivendes.length,
    fets: s.comptadors?.fets ?? s.fets.length,
    lloguerMitja: s.lloguerMitja ?? null,
  };
}
