/**
 * v92 — Simulador d'inversió inmobiliària (mòdul PRO).
 *
 * Motor PUR de càlcul de rendibilitat d'un inversor inmobiliari, amb les
 * funcions exactes de la mostra aprovada per Marc (muestra.jpg):
 *
 *   - Inversió total    = preu de compra + inversió en reforma
 *   - Yield bruta (%)   = (renta mensual × 12) / inversió total × 100
 *   - Yield neta (%)    = (renta anual − despeses anuals) / inversió total × 100
 *
 * Comprovació contra la mostra (exacta): 180.000 € + 10.000 € de reforma =
 * 190.000 € d'inversió; 950 € × 12 = 11.400 €/any → bruta 6,00 %;
 * (11.400 − 1.800) = 9.600 € → neta 5,05 %. La neta NOMÉS resta les despeses
 * anuals introduïdes per l'usuari: NO inclou impostos, finançament, vacant
 * ni altres costos (declarat sempre a la UI, mai presentat com a valoració).
 *
 * Arxiu 100% pur (sense db, sense fetch, sense React): l'importen la vista
 * (recàlcul instant mentre s'escriu, igual que la mostra) i la ruta
 * /api/simulador (mode municipi amb la renta oficial registrada + comparativa).
 * CAP escriptura a la base de dades (restricció de l'encàrrec): el mòdul només
 * LLEGEIX Municipality des de la ruta.
 */

/** L'exemple interactiu de la mostra: valors per defecte del botó «Restableix». */
export const EXAMPLE = {
  purchasePrice: 180000,
  monthlyRent: 950,
  annualExpenses: 1800,
  renovation: 10000,
} as const;

/** Límits de sanificació (euros): prou amples per a qualsevol cas real i
 *  impossibles per a esquemes d'overflow; errors clars a la UI, mai NaN. */
export const LIMITS = {
  purchasePrice: { min: 1, max: 100_000_000 },
  monthlyRent: { min: 1, max: 100_000 },
  renovation: { min: 0, max: 10_000_000 },
  annualExpenses: { min: 0, max: 1_000_000 },
} as const;

/** Màxim de municipis de la comparativa (mateix topall que el comparador PRO:
 *  comparatorMax 6). La comparativa usa la MATEIXA inversió de l'usuari. */
export const MAX_COMPARE = 6;

export interface SimuladorInput {
  /** Preu de compra de l'inmueble (€). */
  purchasePrice: number;
  /** Renta mensual estimada (€/mes). */
  monthlyRent: number;
  /** Despeses anuals (€/any): IBI, comunitat, assegurança… les que introdueixi l'usuari. */
  annualExpenses: number;
  /** Inversió en reforma (€) — s'afegeix al capital invertit. */
  renovation: number;
}

export interface SimuladorResult {
  /** Capital total invertit: compra + reforma (€). */
  totalInvestment: number;
  /** Renta anual (renta mensual × 12) (€/any). */
  annualRent: number;
  /** Renda neta anual després de les despeses introduïdes (€/any). */
  annualNetIncome: number;
  /** Yield bruta (%): renta anual / inversió total. */
  grossYieldPct: number;
  /** Yield neta (%): (renta anual − despeses) / inversió total. */
  netYieldPct: number;
}

/** Càlcul central del simulador. PURA: mai llança, arrodoneix els percentatges
 *  a 2 decimals (6,00 % / 5,05 % com a la mostra) i els imports a l'euro.
 *  Precondició: entrada ja sanejada (vegeu parseSimuladorBody); si un valor
 *  no és finit es tracta com a 0 (defensiu, per al recàlcul instant del client). */
export function yieldCalc(input: SimuladorInput): SimuladorResult {
  const n = (v: number): number => (Number.isFinite(v) ? v : 0);
  const purchasePrice = Math.max(0, n(input.purchasePrice));
  const monthlyRent = Math.max(0, n(input.monthlyRent));
  const renovation = Math.max(0, n(input.renovation));
  const annualExpenses = Math.max(0, n(input.annualExpenses));

  const totalInvestment = purchasePrice + renovation;
  const annualRent = monthlyRent * 12;
  const annualNetIncome = annualRent - annualExpenses;

  const gross = totalInvestment > 0 ? (annualRent / totalInvestment) * 100 : 0;
  const net = totalInvestment > 0 ? (annualNetIncome / totalInvestment) * 100 : 0;

  return {
    totalInvestment: Math.round(totalInvestment),
    annualRent: Math.round(annualRent),
    annualNetIncome: Math.round(annualNetIncome),
    grossYieldPct: Math.round(gross * 100) / 100,
    netYieldPct: Math.round(net * 100) / 100,
  };
}

/** Variació interanual de la renta registrada (%): +3,2 puja, −1,4 baixa.
 *  NULL si manca la dada de l'any anterior (mai una variació inventada).
 *  PURA: la mateixa fórmula que la fitxa del mapa (trend de MapView). */
export function variationPct(rentLatest: number | null, rentPrevYear: number | null): number | null {
  if (
    rentLatest == null ||
    rentPrevYear == null ||
    !Number.isFinite(rentLatest) ||
    !Number.isFinite(rentPrevYear) ||
    rentPrevYear <= 0
  ) {
    return null;
  }
  return Math.round(((rentLatest - rentPrevYear) / rentPrevYear) * 1000) / 10;
}

// ── Sanificació del body de POST /api/simulador (pura, testable) ──────────────

export type RentMode = "MANUAL" | "MUNICIPAL";

export interface SimuladorBody {
  purchasePrice: number;
  renovation: number;
  annualExpenses: number;
  /** null en mode municipi: la renta la posa l'oficial registrada. */
  monthlyRent: number | null;
  /** Munici 6 dígits (mode oficial); null en mode manual pur. */
  municipalityCode: string | null;
  /** Fins a MAX_COMPARE codis per a la comparativa (la UI n'envia d'extras). */
  compareCodes: string[];
}

export type ParsedSimuladorBody =
  | { ok: true; value: SimuladorBody }
  | { ok: false; error: string; message: string };

const MESSAGES = {
  BAD_JSON: "El cos de la petició no és JSON vàlid.",
  NO_MODE: "Cal introduir una renta mensual o triar un municipi.",
  BAD_PRICE: "El preu de compra ha de ser un número entre 1 i 100.000.000 €.",
  BAD_RENT: "La renta mensual ha de ser un número entre 1 i 100.000 €.",
  BAD_RENOV: "La inversió en reforma ha de ser entre 0 i 10.000.000 €.",
  BAD_EXPENSES: "Les despeses anuals han de ser entre 0 i 1.000.000 €.",
  BAD_MUNI: "municipalityCode ha de ser el codi INE/Gencat de 6 dígits.",
  BAD_COMPARE: "compareCodes admet fins a 6 codis de municipi de 6 dígits.",
} as const;

/** Llegeix el body JSON brut i el converteix en entrada segura.
 *  PURA: rep un unknown i torna o bé valor sanejat o bé error amb missatge
 *  ca (la ruta el tradueix/ca o es). Mai llança, mai confia en el client. */
export function parseSimuladorBody(raw: unknown): ParsedSimuladorBody {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "BAD_JSON", message: MESSAGES.BAD_JSON };
  }
  const body = raw as Record<string, unknown>;

  const num = (v: unknown): number | null => {
    const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
    return Number.isFinite(n) ? n : null;
  };

  const purchasePrice = num(body.purchasePrice);
  if (purchasePrice == null || purchasePrice < LIMITS.purchasePrice.min || purchasePrice > LIMITS.purchasePrice.max) {
    return { ok: false, error: "BAD_PRICE", message: MESSAGES.BAD_PRICE };
  }

  // mode: renta manual (opcional) i/o municipi (opcional); almenys un
  const monthlyRent = body.monthlyRent == null || body.monthlyRent === "" ? null : num(body.monthlyRent);
  if (monthlyRent != null && (monthlyRent < LIMITS.monthlyRent.min || monthlyRent > LIMITS.monthlyRent.max)) {
    return { ok: false, error: "BAD_RENT", message: MESSAGES.BAD_RENT };
  }
  const municipalityCodeRaw = typeof body.municipalityCode === "string" ? body.municipalityCode.trim() : "";
  const municipalityCode = /^\d{6}$/.test(municipalityCodeRaw) ? municipalityCodeRaw : null;
  if (municipalityCode === null && municipalityCodeRaw !== "") {
    return { ok: false, error: "BAD_MUNI", message: MESSAGES.BAD_MUNI };
  }
  if (monthlyRent == null && municipalityCode === null) {
    return { ok: false, error: "NO_MODE", message: MESSAGES.NO_MODE };
  }

  const renovation = body.renovation == null || body.renovation === "" ? 0 : num(body.renovation);
  if (renovation == null || renovation < LIMITS.renovation.min || renovation > LIMITS.renovation.max) {
    return { ok: false, error: "BAD_RENOV", message: MESSAGES.BAD_RENOV };
  }
  const annualExpenses = body.annualExpenses == null || body.annualExpenses === "" ? 0 : num(body.annualExpenses);
  if (annualExpenses == null || annualExpenses < LIMITS.annualExpenses.min || annualExpenses > LIMITS.annualExpenses.max) {
    return { ok: false, error: "BAD_EXPENSES", message: MESSAGES.BAD_EXPENSES };
  }

  // comparativa: array opcional de codis; dedup + topall MAX_COMPARE
  let compareCodes: string[] = [];
  const rawCodes = body.compareCodes;
  if (rawCodes != null) {
    if (!Array.isArray(rawCodes)) {
      return { ok: false, error: "BAD_COMPARE", message: MESSAGES.BAD_COMPARE };
    }
    const seen = new Set<string>();
    for (const c of rawCodes) {
      const s = typeof c === "string" ? c.trim() : "";
      if (s === "") continue;
      if (!/^\d{6}$/.test(s)) {
        return { ok: false, error: "BAD_MUNI", message: MESSAGES.BAD_MUNI };
      }
      seen.add(s);
    }
    compareCodes = [...seen].slice(0, MAX_COMPARE);
  }

  return {
    ok: true,
    value: { purchasePrice, renovation, annualExpenses, monthlyRent, municipalityCode, compareCodes },
  };
}

/** Fila de la comparativa: la MATEIXA inversió de l'usuari amb la renta
 *  OFICIAL de cada municipi. rent null = municipi sense dada oficial
 *  (fila honesta, la UI mostra «sense dada», mai un zero inventat). */
export interface CompareRow {
  code: string;
  name: string;
  comarca: string | null;
  /** Renta mensual oficial registrada (€/mes); null = sense dada. */
  rent: number | null;
  rentPeriod: string | null;
  /** true si la renta és referència de comarca (estimació marcada). */
  isComarcaRef: boolean;
  /** Variació interanual (%) o null. */
  variationPct: number | null;
  contracts: number | null;
  isTense: boolean;
  grossYieldPct: number | null;
  netYieldPct: number | null;
}

/** Camí pels camps de Municipality que el simulador necessita (lectura). */
export interface MuniRentShape {
  code: string;
  name: string;
  comarca: string | null;
  rentLatest: number | null;
  rentPeriod: string | null;
  rentPrevYear: number | null;
  comarcaRefLatest: number | null;
  comarcaRefPeriod: string | null;
  contractsLatest: number | null;
  isTense: boolean;
}

/** Renta efectiva d'un municipi: fiança municipal si n'hi ha; si no,
 *  referència de comarca marcada com a estimació (mateixa base honesta que
 *  la fitxa del mapa i el comparador). [rent, ésReferènciaDeComarca]. */
export function effectiveRent(mun: Pick<MuniRentShape, "rentLatest" | "comarcaRefLatest">): [number | null, boolean] {
  if (mun.rentLatest != null && Number.isFinite(mun.rentLatest) && mun.rentLatest > 0) {
    return [mun.rentLatest, false];
  }
  if (mun.comarcaRefLatest != null && Number.isFinite(mun.comarcaRefLatest) && mun.comarcaRefLatest > 0) {
    return [mun.comarcaRefLatest, true];
  }
  return [null, false];
}

/** Construeix una fila de comparativa a partir del municipi llegit i de la
 *  inversió de l'usuari. PURA. */
export function buildCompareRow(mun: MuniRentShape, input: SimuladorInput): CompareRow {
  const [rent, isComarcaRef] = effectiveRent(mun);
  const y = rent != null ? yieldCalc({ ...input, monthlyRent: rent }) : null;
  return {
    code: mun.code,
    name: mun.name,
    comarca: mun.comarca,
    rent,
    rentPeriod: isComarcaRef ? mun.comarcaRefPeriod : mun.rentPeriod,
    isComarcaRef,
    variationPct: variationPct(mun.rentLatest, mun.rentPrevYear),
    contracts: mun.contractsLatest,
    isTense: Boolean(mun.isTense),
    grossYieldPct: y ? y.grossYieldPct : null,
    netYieldPct: y ? y.netYieldPct : null,
  };
}
