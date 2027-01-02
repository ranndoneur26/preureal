/**
 * v93 — Detector d'Oportunitats de Captació per Municipi (mòdul PRO).
 *
 * Motor PUR de l'índex IOC (Índex d'Oportunitat de Captació, 0–100): la
 * intel·ligència comercial per a agents inmobiliaris «Pro Agents». Què mesura:
 * en quins municipis hi ha més indicis OBJECTIUS i verificables (fonts
 * oficials amb període) d'activitat de mercat, dinàmica de preus, tensió,
 * demanda estructural, context normatiu i parc de lloguer on un agent
 * professional pot trobar encàrrecs de gestió/captació.
 *
 * Arquitectura (patró v92 simulador-inversio.ts + indicators.ts):
 *  - Aquest fitxer és 100% PUR: cap BD, cap xarxa, cap React. Rep les dades
 *    ja llegides (oportunitat-data.ts) i retorna resultes complets. La UI,
 *    les rutes i el PDF mai no recalcen res: llegeixen el precàlcul.
 *  - El càlcul és PER LOT (computeIocAll): les normalitzacions són relatives
 *    a la població de municipis (percentils per província), per això el punt
 *    d'entrada és l'array complet i no un municipi aïllat.
 *
 * Metodologia v1.0 (audit FASE 0 §2.1, decisions D1–D4 aprovades — «todas»):
 *
 *   A (25 %) Preu          — A1 momentum interanual (fiança vs any anterior,
 *                            percentil provincial) 0,4 · A2 tendència
 *                            multianual robusta (mediana dels canvis anuals
 *                            consecutius de rentHistory, finestra 5 parells)
 *                            0,4 · A3 bretxa davant la mediana de comarca del
 *                            MATEIX ANY (potencial de recuperació) 0,2.
 *   B (25 %) Activitat     — B1 taxa (contractes/1.000 hab) 0,4 · B2 volum
 *                            absolut relatiu (percentil) 0,3 · B3 evolució
 *                            del flux 2007–2025 (finestra 3+3 anys, StatObs.
 *                            INCASOL_CONTRACTES_PERIODE — D2 aprovada) 0,3.
 *   C (15 %) Tensió        — C1 municipi declarat tens (DOGC vigent) 0,6 ·
 *                            C2 pes del lloguer al parc (Cens 2021) 0,4.
 *   D (15 %) Demanda       — D1 creixement poblacional a 5 anys (padró
 *                            Idescat) 0,5 · D2 renda neta per llar (Atlas
 *                            INE, percentil provincial) 0,5.
 *   E (10 %) Contexte normatiu — E1 simplicitat del marc vigent: un municipi
 *                            declarat tens té el règim de límits de preu de
 *                            la LAU 2023 → menys favorable per al negoci;
 *                            sense declaració → marc general. IRAV i ajudes
 *                            al lloguer són TERRITORIALS (no discriminen per
 *                            municipi) i es mostren com a context, no puntuen.
 *   F (10 %) Parc          — F1 vivendes principals en lloguer (Cens 2021,
 *                            percentil provincial): més parc = més mandats
 *                            potencials.
 *
 *  Pesos i llindars són CONFIGURABLES (OpportunityConfig, admin) i mai
 *  retroactius: cada resultat congela la methodologyVersion i els pesos usats
 *  (weightsUsed). Amb components que falten, el pes es REDISTRIBUEIX
 *  proporcionalment (mai imputacions ni zeros inventats): la cobertura real
 *  queda reflectida a coverageW i a la confiança.
 *
 *  La CONFIANÇA (0–1) és separada de l'IOC i sempre visible: coberta de pesos
 *  × factor de volum (mostres de contractes; rescat multianual del flux) ×
 *  frescor del preu. Si no arriba al llindar, el municipi es publica SENSE
 *  banda (dataStatus n'explica el mot). Regla d'or del repo: cap dada
 *  inventada, cap interpolació, cap comparació entre anys diferents sense
 *  declarar-ho (la mediana de comarca sempre és de l'ANY VIGENT del municipi).
 */

// ── Tipus públics ────────────────────────────────────────────────────────────

/** Lletres del model IOC (audit FASE 0 §2.1, D1 aprovada). */
export type IocLetter = "A" | "B" | "C" | "D" | "E" | "F";

export const IOC_LETTERS: readonly IocLetter[] = ["A", "B", "C", "D", "E", "F"];

export const IOC_LETTER_LABELS: Record<IocLetter, { ca: string; es: string }> = {
  A: { ca: "Preu", es: "Precio" },
  B: { ca: "Activitat", es: "Actividad" },
  C: { ca: "Tensió", es: "Tensión" },
  D: { ca: "Demanda", es: "Demanda" },
  E: { ca: "Contexte normatiu", es: "Contexto normativo" },
  F: { ca: "Parc", es: "Parque" },
};

export type IocDataStatus =
  | "OK"
  | "ESTIMACIO_COMARCA"
  | "PREU_NO_ACTUALITZAT"
  | "VOLUM_BAIX"
  | "DADES_INSUFICIENTS"
  | "NO_DATA";

export type IocBand = "ALTA" | "MITJANA" | "BAIXA";

/** Configuració viva (OpportunityConfig): pesos, llindars i mínims. */
export interface IocConfig {
  weights: Record<IocLetter, number>; // sumen 100
  /** IOC ≥ alta → ALTA; ≥ mitjana → MITJANA; si no → BAIXA. */
  thresholds: { alta: number; mitjana: number };
  /** Confiança mínima per publicar banda (0–1). */
  minConfidence: number;
  /** Coberta de pesos mínima (%) per publicar banda. */
  minCoverage: number;
  /** Volum mínim de contractes vigents (control de mostres petites). */
  minContracts: number;
}

export const IOC_METHODOLOGY_VERSION = "1.0";

/** Config per defecte = la proposta de la FASE 0 aprovada per Marc. */
export const IOC_DEFAULT_CONFIG: IocConfig = {
  weights: { A: 25, B: 25, C: 15, D: 15, E: 10, F: 10 },
  thresholds: { alta: 65, mitjana: 45 },
  minConfidence: 0.5,
  minCoverage: 75,
  minContracts: 10,
};

/** Dades RAW per municipi que aporta la capa de lectura (oportunitat-data.ts).
 *  Tots els camps admeten null honest: el motor MAI imputa valors. */
export interface IocMuniInput {
  code: string; // 6 dígits (Gencat/ICGC)
  comarca: string | null;
  province: string | null;
  // — A: preu (fiança municipal; si no, referència de comarca marcada) —
  rentLatest: number | null; // €/mes (només INCASOL)
  rentPeriod: string | null; // "2025"
  rentPrevYear: number | null; // €/mes (any anterior municipal)
  rentPrevPeriod: string | null;
  rentHistory: Record<string, number> | null; // { "2008": 910.3, ... }
  rentSource: string | null; // INCASOL | COMARCA_REF | SENSE_DADA
  comarcaRefLatest: number | null; // €/mes — referència de comarca (estimació marcada)
  comarcaRefPeriod: string | null;
  // — B: activitat —
  contractsLatest: number | null; // contractes amb fiança del període vigent
  contractsPeriod: string | null;
  population: number | null; // darrer padró (hab.)
  flujo: Array<{ year: string; value: number }> | null; // sèrie anual 2007–2025 (StatObservation)
  // — C: tensió —
  isTense: boolean;
  tenseList: string | null; // "A" | "B" | "C" (resolució DOGC vigent)
  censusRentalPercentage: number | null; // % viv. principals en lloguer (Cens 2021)
  // — D: demanda estructural —
  populationGrowth5y: number | null; // % creixement padró a 5 anys
  rentaHogar: number | null; // €/any nets per llar (Atlas INE)
  rentaHogarPeriod: string | null; // "2024"
  // — F: parc —
  censusMainRental: number | null; // vivendes principals en lloguer (Cens 2021)
}

/** Un sub-indicador del desglossament traçable de la fitxa. */
export interface IocSubDetail {
  code: string; // "A1".."F1"
  rawValue: number | null; // valor observat en la seva unitat
  normalized: number | null; // 0–100 dins el grup de referència
  period: string | null;
  available: boolean;
}

export interface IocSignal {
  code: string; // PREU_PUJA, MUNI_TENSAT, ... (SIGNAL_META té les etiquetes ca/es)
  params: Record<string, number | string | null>;
}

export interface IocMuniResult {
  code: string;
  ioc: number | null; // 0–100 (null = sense cap preu: no es pot calcular)
  iocA: number | null;
  iocB: number | null;
  iocC: number | null;
  iocD: number | null;
  iocE: number | null;
  iocF: number | null;
  weightsUsed: Record<IocLetter, number>; // pesos efectius redistribuïts (sumen 100)
  coverageW: number; // % de pes amb dada (0–100)
  confidence: number; // 0–1
  dataStatus: IocDataStatus;
  band: IocBand | null; // null = sense banda (confiança/coberta insuficient)
  signals: IocSignal[];
  subs: IocSubDetail[]; // desglossament traçable A1..F1
  meta: {
    comarcaMedian: number | null; // mediana de comarca del MATEIX any (€/mes)
    provinceMedian: number | null; // mediana provincial del mateix any
    contractsPerK: number | null; // contractes/1.000 hab
    flujoGrowth3y: number | null; // % finestra 3+3 anys
    rentEffective: number | null; // fiança o ref. comarca usada
    rentIsComarcaRef: boolean;
  };
}

// ── Metadades dels sub-indicadors (UI, fitxa, PDF, procedència) ───────────────

export interface IocSubMeta {
  code: string;
  letter: IocLetter;
  label: { ca: string; es: string };
  formula: string;
  unit: string;
  source: { ca: string; es: string };
}

export const IOC_SUB_META: Record<string, IocSubMeta> = {
  A1: {
    code: "A1",
    letter: "A",
    label: { ca: "Momentum interanual del preu", es: "Momentum interanual del precio" },
    formula: "(fiança vigent − fiança any anterior) / any anterior × 100",
    unit: "%",
    source: { ca: "Fiances Incasòl (habitatge.gencat.cat)", es: "Fianzas Incasòl (habitatge.gencat.cat)" },
  },
  A2: {
    code: "A2",
    letter: "A",
    label: { ca: "Tendència multianual robusta", es: "Tendencia multianual robusta" },
    formula: "mediana dels canvis % anuals consecutius de la sèrie (finestra de 5 parells)",
    unit: "%",
    source: { ca: "Fiances Incasòl — sèrie històrica municipal", es: "Fianzas Incasòl — serie histórica municipal" },
  },
  A3: {
    code: "A3",
    letter: "A",
    label: { ca: "Posició davant la mediana de comarca", es: "Posición frente a la mediana de comarca" },
    formula: "(mediana de comarca del mateix any − fiança) / mediana × 100",
    unit: "%",
    source: { ca: "Càlcul Preureal sobre fiances Incasòl del mateix any", es: "Cálculo Preureal sobre fianzas Incasòl del mismo año" },
  },
  B1: {
    code: "B1",
    letter: "B",
    label: { ca: "Taxa d'activitat", es: "Tasa de actividad" },
    formula: "contractes del període / població × 1.000",
    unit: "contractes/1.000 hab",
    source: { ca: "Fiances Incasòl (contractes) + padró Idescat", es: "Fianzas Incasòl (contratos) + padrón Idescat" },
  },
  B2: {
    code: "B2",
    letter: "B",
    label: { ca: "Volum relatiu de contractes", es: "Volumen relativo de contratos" },
    formula: "percentil del nombre de contractes dins la província",
    unit: "percentil provincial",
    source: { ca: "Fiances Incasòl (contractes)", es: "Fianzas Incasòl (contratos)" },
  },
  B3: {
    code: "B3",
    letter: "B",
    label: { ca: "Evolució del flux de contractes", es: "Evolución del flujo de contratos" },
    formula: "(suma 3 darrers anys / suma 3 anys anteriors − 1) × 100",
    unit: "%",
    source: { ca: "Incasòl — flux anual de fiances (SODA qww9-bvhh)", es: "Incasòl — flujo anual de fianzas (SODA qww9-bvhh)" },
  },
  C1: {
    code: "C1",
    letter: "C",
    label: { ca: "Declaració d'àrea tensada vigent", es: "Declaración de área tensionada vigente" },
    formula: "municipi dins d'un llistat DOGC vigent (A/C 2026 o B 2024)",
    unit: "0 / 100",
    source: { ca: "Resolucions DOGC (àrees tensades)", es: "Resoluciones DOGC (áreas tensionadas)" },
  },
  C2: {
    code: "C2",
    letter: "C",
    label: { ca: "Pes del lloguer al parc", es: "Peso del alquiler en el parque" },
    formula: "percentil del % de vivendes principals en lloguer",
    unit: "percentil provincial",
    source: { ca: "Cens 2021 — tenència (Idescat)", es: "Censo 2021 — tenencia (Idescat)" },
  },
  D1: {
    code: "D1",
    letter: "D",
    label: { ca: "Creixement poblacional", es: "Crecimiento poblacional" },
    formula: "variació % del padró a 5 anys",
    unit: "%",
    source: { ca: "Padró Idescat", es: "Padrón Idescat" },
  },
  D2: {
    code: "D2",
    letter: "D",
    label: { ca: "Renda neta per llar", es: "Renta neta por hogar" },
    formula: "percentil provincial de la renda neta mitjana per llar",
    unit: "percentil provincial",
    source: { ca: "Atlas de renda (INE)", es: "Atlas de renta (INE)" },
  },
  E1: {
    code: "E1",
    letter: "E",
    label: { ca: "Marc normatiu municipal", es: "Marco normativo municipal" },
    formula: "sense declaració de tensió (règim general LAU) → 100; declarat tens → 25",
    unit: "0 / 25 / 100",
    source: { ca: "Resolucions DOGC (àrees tensades)", es: "Resoluciones DOGC (áreas tensionadas)" },
  },
  F1: {
    code: "F1",
    letter: "F",
    label: { ca: "Parc de lloguer (vivendes)", es: "Parque de alquiler (viviendas)" },
    formula: "percentil provincial de vivendes principals en lloguer (Cens 2021)",
    unit: "percentil provincial",
    source: { ca: "Cens 2021 — tenència (Idescat)", es: "Censo 2021 — tenencia (Idescat)" },
  },
};

/** Etiquetes de les senyals (bilingües; el motor només emet codis i params). */
export const SIGNAL_META: Record<string, { ca: string; es: string }> = {
  PREU_SOTA_MEDIANA: {
    ca: "Preu un {pct} % per sota de la mediana de la comarca ({any})",
    es: "Precio un {pct} % por debajo de la mediana de la comarca ({any})",
  },
  PREU_SOBRE_MEDIANA: {
    ca: "Preu un {pct} % per sobre de la mediana de la comarca ({any})",
    es: "Precio un {pct} % por encima de la mediana de la comarca ({any})",
  },
  PREU_PUJA: { ca: "Preu {pct} % interanual", es: "Precio {pct} % interanual" },
  TENDENCIA_MULTIANYAL: {
    ca: "Tendència multianual {pct} %/any (mediana robusta)",
    es: "Tendencia multianual {pct} %/año (mediana robusta)",
  },
  ACTIVITAT_ALTA: {
    ca: "Activitat {perK} contractes/1.000 hab (P{pct} de la província)",
    es: "Actividad {perK} contratos/1.000 hab (P{pct} de la provincia)",
  },
  ACTIVITAT_VOLUM: {
    ca: "{n} contractes amb fiança el {any}",
    es: "{n} contratos con fianza en {any}",
  },
  FLUX_CREIX: {
    ca: "Flux de contractes {pct} % (finestra 3 anys)",
    es: "Flujo de contratos {pct} % (ventana 3 años)",
  },
  MUNI_TENSAT: {
    ca: "Municipi declarat àrea tensada (llista {llista})",
    es: "Municipio declarado área tensionada (lista {llista})",
  },
  MUNI_NO_TENSAT: {
    ca: "Sense declaració d'àrea tensada (règim general)",
    es: "Sin declaración de área tensionada (régimen general)",
  },
  POBLACIO_CREIX: { ca: "Població {pct} % en 5 anys", es: "Población {pct} % en 5 años" },
  POBLACIO_PERD: { ca: "Població {pct} % en 5 anys", es: "Población {pct} % en 5 años" },
  RENDA_ALTA: {
    ca: "Renda per llar al P{pct} provincial",
    es: "Renta por hogar en el P{pct} provincial",
  },
  PARC_LLOGUER: {
    ca: "{n} vivendes principals en lloguer (Cens 2021)",
    es: "{n} viviendas principales en alquiler (Censo 2021)",
  },
  DADES_LIMITADES: {
    ca: "Evidència limitada ({motiu}): la banda no es publica",
    es: "Evidencia limitada ({motiu}): la banda no se publica",
  },
};

// ── Sub-pesos interns (dins cada lletra, sumen 1) ─────────────────────────────

const SUB_WEIGHTS: Record<IocLetter, Record<string, number>> = {
  A: { A1: 0.4, A2: 0.4, A3: 0.2 },
  B: { B1: 0.4, B2: 0.3, B3: 0.3 },
  C: { C1: 0.6, C2: 0.4 },
  D: { D1: 0.5, D2: 0.5 },
  E: { E1: 1 },
  F: { F1: 1 },
};

// ── Utilitats pures ─────────────────────────────────────────────────────────

function fin(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x);
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Any d'un període ("2025" | "2026 I trim." → "2025"/"2026"); null si res. */
export function yearOfPeriod(period: string | null | undefined): string | null {
  if (!period) return null;
  const m = /^(\d{4})/.exec(period.trim());
  return m ? m[1] : null;
}

/** Mediana clàssica (parell → mitjana dels centrals). Null si buit. PURA. */
export function medianOf(values: Array<number | null | undefined>): number | null {
  const clean = (values ?? []).filter((v): v is number => fin(v) && v > 0);
  if (clean.length === 0) return null;
  const s = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Percentil (0–100) d'un valor dins un array, amb empat promitjat.
 *  Grup d'1 element → 50 (un valor sol no pot extremar). PURA. */
function pctOf(value: number, arr: number[]): number {
  const n = arr.length;
  if (n === 0) return 50;
  const sorted = [...arr].sort((a, b) => a - b);
  let lo = 0;
  let eq = 0;
  for (const v of sorted) {
    if (v < value) lo++;
    else if (v === value) eq++;
  }
  if (lo + eq === 0) return 0;
  const rank = lo + (eq + 1) / 2; // rang promig 1-based
  return round1(((rank - 0.5) / n) * 100);
}

/**
 * Percentils per municipi dins el seu grup (provincia; fallback global si el
 * grup és massa petit, <8 valors). Retorna codi → percentil 0–100. PURA.
 */
function percentileWithinGroup(
  items: Array<{ code: string; province: string | null; value: number }>,
  minGroup = 8,
): Map<string, number> {
  const out = new Map<string, number>();
  if (items.length === 0) return out;
  const byProv = new Map<string, number[]>();
  const globalPool: number[] = [];
  for (const it of items) {
    globalPool.push(it.value);
    const k = it.province ?? "Ø";
    const arr = byProv.get(k) ?? [];
    arr.push(it.value);
    byProv.set(k, arr);
  }
  for (const it of items) {
    const arr = byProv.get(it.province ?? "Ø");
    out.set(it.code, arr && arr.length >= minGroup ? pctOf(it.value, arr) : pctOf(it.value, globalPool));
  }
  return out;
}

// ── Sub-càlculs A (preu) ─────────────────────────────────────────────────────

/** A1: variació interanual % (fiança vs any anterior). Null honest. */
export function interannualPct(latest: number | null, prev: number | null): number | null {
  if (!fin(latest) || !fin(prev) || prev <= 0 || latest <= 0) return null;
  return round1(((latest - prev) / prev) * 100);
}

/**
 * A2: mediana dels canvis % anuals CONSECUTIUS de la sèrie (màxim 5 parells
 * més recents; mínim 3 parells per ser robusta). Els anys amb forat NO
 * generen parell (mai s'interpola). Null si no hi ha prou sèrie.
 */
export function robustTrendPct(history: Record<string, number> | null): number | null {
  if (!history) return null;
  const points = Object.entries(history)
    .map(([y, v]) => ({ year: Number(y), value: v }))
    .filter((p) => Number.isInteger(p.year) && fin(p.value) && p.value > 0)
    .sort((a, b) => a.year - b.year);
  const changes: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (b.year - a.year === 1) changes.push(((b.value - a.value) / a.value) * 100);
  }
  if (changes.length < 3) return null;
  return round1(medianOf(changes.slice(-5)) ?? 0);
}

/** Marc de la mediana territorial del MATEIX ANY del municipi. */
interface TerritorialMedian {
  median: number | null;
  level: "COMARCA" | "PROVINCIA" | "CAT" | null;
}

/**
 * A3 (suport): mediana de comarca del MATEIX ANY sobre municipis INCASOL
 * (mai es barregen anys). Fallback: província del mateix any → Catalunya del
 * mateix any. El propi municipi queda EXCÓS de la seva mediana (es compara
 * amb els seus veins). Mínim de 2 veïns per publicar mediana.
 */
function territorialMedianSameYear(all: IocMuniInput[], muni: IocMuniInput): TerritorialMedian {
  const year = yearOfPeriod(muni.rentPeriod);
  if (!year) return { median: null, level: null };
  const sameYearIncSol = (m: IocMuniInput): m is IocMuniInput & { rentLatest: number } =>
    m.rentSource === "INCASOL" && fin(m.rentLatest) && m.rentLatest > 0 && yearOfPeriod(m.rentPeriod) === year;
  const medExclSelf = (list: IocMuniInput[]): number | null =>
    medianOf(list.filter((m) => m.code !== muni.code).map((m) => m.rentLatest));
  const comarcaList = all.filter((m) => sameYearIncSol(m) && m.comarca != null && m.comarca === muni.comarca);
  if (comarcaList.length >= 3) {
    const v = medExclSelf(comarcaList);
    if (v != null) return { median: v, level: "COMARCA" };
  }
  const provList = all.filter((m) => sameYearIncSol(m) && m.province != null && m.province === muni.province);
  if (provList.length >= 3) {
    const v = medExclSelf(provList);
    if (v != null) return { median: v, level: "PROVINCIA" };
  }
  const catList = all.filter(sameYearIncSol);
  if (catList.length >= 3) {
    const v = medExclSelf(catList);
    if (v != null) return { median: v, level: "CAT" };
  }
  return { median: null, level: null };
}

// ── Sub-càlculs B (activitat) ───────────────────────────────────────────────

/** B1: contractes per 1.000 habitants (taxa). Null si manca la població. */
export function contractsPerK(contracts: number | null, population: number | null): number | null {
  if (!fin(contracts) || !fin(population) || population <= 0 || contracts < 0) return null;
  return round2((contracts / population) * 1000);
}

/** Total de contractes de la finestra 3+3 anys (per al rescat de confiança). */
function flujoWindowTotal(pts: Array<{ year: string; value: number }>): number | null {
  if (pts.length < 6) return null;
  return pts.slice(-6).reduce((s, p) => s + p.value, 0);
}

/**
 * B3: evolució del flux en finestra 3+3 anys (darrers 6 punts anuals de la
 * sèrie SODA). Volum mínim agregat de 18 contractes a la finestra per no
 * fer percentils de soroll en municipis diminuts. Null si no hi arriba.
 */
export function flujoGrowth3y(flujo: Array<{ year: string; value: number }> | null): number | null {
  if (!flujo || flujo.length < 6) return null;
  const pts = flujo
    .filter((p) => /^\d{4}$/.test(p.year) && fin(p.value) && p.value >= 0)
    .sort((a, b) => Number(a.year) - Number(b.year));
  if (pts.length < 6) return null;
  const last6 = pts.slice(-6);
  const recent = last6.slice(3).reduce((s, p) => s + p.value, 0);
  const prev = last6.slice(0, 3).reduce((s, p) => s + p.value, 0);
  if ((flujoWindowTotal(pts) ?? 0) < 18 || prev <= 0) return null;
  return round1(((recent - prev) / prev) * 100);
}

/** Finestra textual de la sèrie usada per B3 (traçabilitat). */
function flujoWindowLabel(flujo: Array<{ year: string; value: number }> | null): string | null {
  const pts = (flujo ?? []).filter((p) => /^\d{4}$/.test(p.year)).sort((a, b) => Number(a.year) - Number(b.year));
  if (pts.length < 6) return null;
  return `${pts[pts.length - 6].year}–${pts[pts.length - 1].year}`;
}

// ── Config: validació PURA (admin + tests) ──────────────────────────────────

export type ParsedIocConfig =
  | { ok: true; value: IocConfig }
  | { ok: false; error: string };

/** Valida una config viva: pesos que sumen 100, llindars coherents. */
export function validateIocConfig(cfg: IocConfig): ParsedIocConfig {
  const w = cfg.weights;
  const sum = IOC_LETTERS.reduce((s, l) => s + (fin(w[l]) ? w[l] : 0), 0);
  if (IOC_LETTERS.some((l) => !fin(w[l]) || w[l] < 0 || w[l] > 100)) {
    return { ok: false, error: "WEIGHT_OUT_OF_RANGE" };
  }
  if (Math.round(sum) !== 100) {
    return { ok: false, error: "WEIGHTS_MUST_SUM_100" };
  }
  if (
    !fin(cfg.thresholds.alta) ||
    !fin(cfg.thresholds.mitjana) ||
    cfg.thresholds.alta <= cfg.thresholds.mitjana ||
    cfg.thresholds.mitjana < 0 ||
    cfg.thresholds.alta > 100
  ) {
    return { ok: false, error: "THRESHOLDS_INVALID" };
  }
  if (!fin(cfg.minConfidence) || cfg.minConfidence < 0 || cfg.minConfidence > 1) {
    return { ok: false, error: "MIN_CONFIDENCE_INVALID" };
  }
  if (!fin(cfg.minCoverage) || cfg.minCoverage < 0 || cfg.minCoverage > 100) {
    return { ok: false, error: "MIN_COVERAGE_INVALID" };
  }
  if (!fin(cfg.minContracts) || cfg.minContracts < 0) {
    return { ok: false, error: "MIN_CONTRACTS_INVALID" };
  }
  return { ok: true, value: cfg };
}

// ── Factors de confiança ─────────────────────────────────────────────────────

/**
 * Factor de confiança per volum de mostres (0–1):
 *  - ≥3× el mínim (30 contractes) → 1 (mostres suficients)
 *  - entre el mínim i 3× → 0,85
 *  - per sota del mínim → rescat multianual (finestra 3+3 anys amb ≥30
 *    contractes i B3 disponible) → 0,7; si no → 0,45 (evidència fluixa)
 *  - sense dada de contractes → 0,65
 */
function volumeFactor(
  contracts: number | null,
  minContracts: number,
  flujo: Array<{ year: string; value: number }> | null,
): number {
  if (!fin(contracts) || contracts == null) return 0.65;
  if (contracts >= minContracts * 3) return 1;
  if (contracts >= minContracts) return 0.85;
  if (flujoGrowth3y(flujo) != null && (flujoWindowTotal((flujo ?? []).filter((p) => /^\d{4}$/.test(p.year)).sort((a, b) => Number(a.year) - Number(b.year))) ?? 0) >= 30) {
    return 0.7;
  }
  return 0.45;
}

/** Factor de confiança per frescor/font del preu (0–1). */
function freshnessFactor(muni: IocMuniInput, now: number): number {
  if (muni.rentSource === "COMARCA_REF") return 0.75;
  if (muni.rentSource !== "INCASOL") return 0.5;
  const y = yearOfPeriod(muni.rentPeriod);
  const yy = y ? Number(y) : null;
  if (yy == null) return 0.7;
  const age = now - yy;
  if (age <= 1) return 1;
  if (age <= 2) return 0.95;
  if (age <= 3) return 0.85;
  return 0.7;
}

// ── Motor central (PER LOT, PURA) ────────────────────────────────────────────

/**
 * Càlcul de l'IOC per al lot COMPLET de municipis (els percentils i les
 * medianes territorials són relatius a la població). PURA: mateixa entrada →
 * mateixa sortida, sense rellotge ni aleatorietat.
 * @param now any de referència per a la frescor del preu (ex. 2025).
 */
export function computeIocAll(
  inputs: IocMuniInput[],
  config: IocConfig = IOC_DEFAULT_CONFIG,
  now = 2025,
): IocMuniResult[] {
  const cfg = validateIocConfig(config).ok ? config : IOC_DEFAULT_CONFIG;

  // ---- Fase 1: valors RAW per sub-indicador ----
  interface Sub {
    raw: number | null;
    period: string | null;
  }
  const none = (): Sub => ({ raw: null, period: null });
  const rawA1 = new Map<string, Sub>();
  const rawA2 = new Map<string, Sub>();
  const rawA3 = new Map<string, Sub>();
  const rawB1 = new Map<string, Sub>();
  const rawB2 = new Map<string, Sub>();
  const rawB3 = new Map<string, Sub>();
  const rawC2 = new Map<string, Sub>();
  const rawD1 = new Map<string, Sub>();
  const rawD2 = new Map<string, Sub>();
  const rawF1 = new Map<string, Sub>();
  const medians = new Map<string, TerritorialMedian>();

  for (const m of inputs) {
    const year = yearOfPeriod(m.rentPeriod);
    const isIncSol = m.rentSource === "INCASOL" && fin(m.rentLatest) && m.rentLatest > 0;

    // A1 — momentum interanual (només INCASOL: la ref. comarca no té sèrie municipal pròpia)
    rawA1.set(m.code, {
      raw: isIncSol ? interannualPct(m.rentLatest, m.rentPrevYear) : null,
      period: isIncSol ? `${m.rentPrevPeriod ?? "?"}→${m.rentPeriod ?? "?"}` : null,
    });

    // A2 — tendència multianual robusta
    const histYears = m.rentHistory
      ? Object.keys(m.rentHistory)
          .map(Number)
          .filter(Number.isFinite)
          .sort((a, b) => a - b)
      : [];
    rawA2.set(m.code, {
      raw: isIncSol ? robustTrendPct(m.rentHistory) : null,
      period: histYears.length ? `${histYears[0]}–${histYears[histYears.length - 1]}` : null,
    });

    // A3 — bretxa davant la mediana territorial del MATEIX ANY
    const med = isIncSol ? territorialMedianSameYear(inputs, m) : { median: null, level: null };
    medians.set(m.code, med);
    rawA3.set(m.code, {
      raw: isIncSol && med.median != null && med.median > 0 && m.rentLatest != null
        ? round1(((med.median - m.rentLatest) / med.median) * 100)
        : null,
      period: year,
    });

    // B1 — taxa d'activitat
    rawB1.set(m.code, { raw: contractsPerK(m.contractsLatest, m.population), period: m.contractsPeriod });

    // B2 — volum absolut
    rawB2.set(m.code, { raw: fin(m.contractsLatest) ? m.contractsLatest : null, period: m.contractsPeriod });

    // B3 — evolució del flux
    rawB3.set(m.code, { raw: flujoGrowth3y(m.flujo), period: flujoWindowLabel(m.flujo) });

    // C2 — pes del lloguer (Cens 2021)
    rawC2.set(m.code, { raw: fin(m.censusRentalPercentage) ? m.censusRentalPercentage : null, period: "2021" });

    // D1 — creixement poblacional
    rawD1.set(m.code, { raw: fin(m.populationGrowth5y) ? m.populationGrowth5y : null, period: "5 anys" });

    // D2 — renda per llar
    rawD2.set(m.code, {
      raw: fin(m.rentaHogar) && m.rentaHogar > 0 ? m.rentaHogar : null,
      period: m.rentaHogarPeriod,
    });

    // F1 — parc de lloguer
    rawF1.set(m.code, { raw: fin(m.censusMainRental) && m.censusMainRental >= 0 ? m.censusMainRental : null, period: "2021" });
  }

  // ---- Fase 2: percentils per província (fallback global <8) ----
  const provOf = new Map<string, string | null>(inputs.map((m) => [m.code, m.province]));
  const pool = (raw: Map<string, Sub>): Array<{ code: string; province: string | null; value: number }> => {
    const out: Array<{ code: string; province: string | null; value: number }> = [];
    for (const [code, sub] of raw) {
      if (sub.raw != null) out.push({ code, province: provOf.get(code) ?? null, value: sub.raw });
    }
    return out;
  };
  const pctA1 = percentileWithinGroup(pool(rawA1));
  const pctA2 = percentileWithinGroup(pool(rawA2));
  const pctA3 = percentileWithinGroup(pool(rawA3));
  const pctB1 = percentileWithinGroup(pool(rawB1));
  const pctB2 = percentileWithinGroup(pool(rawB2));
  const pctB3 = percentileWithinGroup(pool(rawB3));
  const pctC2 = percentileWithinGroup(pool(rawC2));
  const pctD1 = percentileWithinGroup(pool(rawD1));
  const pctD2 = percentileWithinGroup(pool(rawD2));
  const pctF1 = percentileWithinGroup(pool(rawF1));

  // ---- Fase 3: puntuació, confiança, estat i senyals per municipi ----
  const results: IocMuniResult[] = [];
  for (const m of inputs) {
    const year = yearOfPeriod(m.rentPeriod);
    const isIncSol = m.rentSource === "INCASOL" && fin(m.rentLatest) && m.rentLatest > 0;

    // renta efectiva: fiança municipal o referència de comarca marcada
    const rentEffective = isIncSol ? m.rentLatest : m.rentSource === "COMARCA_REF" && fin(m.comarcaRefLatest) && m.comarcaRefLatest > 0 ? m.comarcaRefLatest : null;
    const rentIsComarcaRef = rentEffective != null && !isIncSol;

    const subScores: Record<string, { raw: number | null; norm: number | null; period: string | null }> = {
      A1: { raw: rawA1.get(m.code)?.raw ?? null, norm: pctA1.get(m.code) ?? null, period: rawA1.get(m.code)?.period ?? null },
      A2: { raw: rawA2.get(m.code)?.raw ?? null, norm: pctA2.get(m.code) ?? null, period: rawA2.get(m.code)?.period ?? null },
      A3: { raw: rawA3.get(m.code)?.raw ?? null, norm: pctA3.get(m.code) ?? null, period: rawA3.get(m.code)?.period ?? null },
      B1: { raw: rawB1.get(m.code)?.raw ?? null, norm: pctB1.get(m.code) ?? null, period: rawB1.get(m.code)?.period ?? null },
      B2: { raw: rawB2.get(m.code)?.raw ?? null, norm: pctB2.get(m.code) ?? null, period: rawB2.get(m.code)?.period ?? null },
      B3: { raw: rawB3.get(m.code)?.raw ?? null, norm: pctB3.get(m.code) ?? null, period: rawB3.get(m.code)?.period ?? null },
      C1: { raw: m.isTense ? 1 : 0, norm: m.isTense ? 100 : 0, period: m.tenseList },
      C2: { raw: rawC2.get(m.code)?.raw ?? null, norm: pctC2.get(m.code) ?? null, period: "2021" },
      D1: { raw: rawD1.get(m.code)?.raw ?? null, norm: pctD1.get(m.code) ?? null, period: "5 anys" },
      D2: { raw: rawD2.get(m.code)?.raw ?? null, norm: pctD2.get(m.code) ?? null, period: rawD2.get(m.code)?.period ?? null },
      E1: { raw: m.isTense ? 1 : 0, norm: m.isTense ? 25 : 100, period: m.tenseList },
      F1: { raw: rawF1.get(m.code)?.raw ?? null, norm: pctF1.get(m.code) ?? null, period: "2021" },
    };

    // puntuació de lletra = sub-pesos redistribuïts entre els disponibles
    const letterScore = new Map<IocLetter, number>();
    for (const letter of IOC_LETTERS) {
      const subs = Object.keys(SUB_WEIGHTS[letter]);
      const avail = subs.filter((s) => subScores[s].norm != null);
      if (avail.length === 0) {
        letterScore.set(letter, NaN); // marca de lletra no disponible
        continue;
      }
      const totalSubW = avail.reduce((s, k) => s + SUB_WEIGHTS[letter][k], 0);
      letterScore.set(
        letter,
        round1(avail.reduce((s, k) => s + (SUB_WEIGHTS[letter][k] / totalSubW) * (subScores[k].norm as number), 0)),
      );
    }

    // pesos efectius entre LLETRES disponibles (redistribució proporcional)
    const availLetters = IOC_LETTERS.filter((l) => !Number.isNaN(letterScore.get(l) as number));
    const weightSum = availLetters.reduce((s, l) => s + cfg.weights[l], 0);
    const weightsUsed: Record<IocLetter, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 };
    for (const l of availLetters) weightsUsed[l] = weightSum > 0 ? round2((cfg.weights[l] / weightSum) * 100) : 0;

    const coverageW = round1(availLetters.reduce((s, l) => s + cfg.weights[l], 0));

    const ioc =
      rentEffective != null && availLetters.length > 0 && weightSum > 0
        ? round1(availLetters.reduce((s, l) => s + (cfg.weights[l] / weightSum) * (letterScore.get(l) as number), 0))
        : null;

    // ---- confiança (separada de l'IOC i sempre visible) ----
    const confidence = round2(
      Math.max(0, Math.min(1, (coverageW / 100) * volumeFactor(m.contractsLatest, cfg.minContracts, m.flujo) * freshnessFactor(m, now))),
    );

    // ---- estat de dades (mot dominant, per aquest ordre) + banda ----
    const publishable = confidence >= cfg.minConfidence && coverageW >= cfg.minCoverage;
    let dataStatus: IocDataStatus;
    if (rentEffective == null || ioc == null) {
      dataStatus = "NO_DATA";
    } else if (m.rentSource === "COMARCA_REF") {
      dataStatus = "ESTIMACIO_COMARCA";
    } else if (year != null && now - Number(year) >= 4) {
      dataStatus = "PREU_NO_ACTUALITZAT";
    } else if (m.contractsLatest != null && m.contractsLatest < cfg.minContracts && !publishable) {
      dataStatus = "VOLUM_BAIX";
    } else if (!publishable) {
      dataStatus = "DADES_INSUFICIENTS";
    } else {
      dataStatus = "OK";
    }

    const band: IocBand | null =
      ioc != null && publishable
        ? ioc >= cfg.thresholds.alta
          ? "ALTA"
          : ioc >= cfg.thresholds.mitjana
            ? "MITJANA"
            : "BAIXA"
        : null;

    // ---- senyals explicables (pures; la UI/PDF les tradueix) ----
    const signals: IocSignal[] = [];
    const med = medians.get(m.code) ?? { median: null, level: null };
    if (isIncSol && med.median != null && subScores.A3.raw != null && med.level === "COMARCA") {
      signals.push({
        // el pct es mostra en valor absolut: l'adreça la marca l'etiqueta
        code: subScores.A3.raw > 0 ? "PREU_SOTA_MEDIANA" : "PREU_SOBRE_MEDIANA",
        params: { pct: Math.abs(subScores.A3.raw), any: year },
      });
    }
    if (subScores.A1.raw != null && Math.abs(subScores.A1.raw) >= 3) {
      signals.push({ code: "PREU_PUJA", params: { pct: subScores.A1.raw } });
    }
    if (subScores.A2.raw != null && Math.abs(subScores.A2.raw) >= 1) {
      signals.push({ code: "TENDENCIA_MULTIANYAL", params: { pct: subScores.A2.raw } });
    }
    if (subScores.B1.raw != null && (pctB1.get(m.code) ?? 0) >= 85) {
      signals.push({ code: "ACTIVITAT_ALTA", params: { perK: subScores.B1.raw, pct: pctB1.get(m.code) ?? null } });
    }
    if (m.contractsLatest != null && m.contractsLatest >= 100) {
      signals.push({ code: "ACTIVITAT_VOLUM", params: { n: m.contractsLatest, any: m.contractsPeriod } });
    }
    if (subScores.B3.raw != null && Math.abs(subScores.B3.raw) >= 15) {
      signals.push({ code: "FLUX_CREIX", params: { pct: subScores.B3.raw } });
    }
    signals.push(
      m.isTense
        ? { code: "MUNI_TENSAT", params: { llista: m.tenseList } }
        : { code: "MUNI_NO_TENSAT", params: {} },
    );
    if (subScores.D1.raw != null && Math.abs(subScores.D1.raw) >= 2) {
      signals.push({
        code: subScores.D1.raw > 0 ? "POBLACIO_CREIX" : "POBLACIO_PERD",
        params: { pct: subScores.D1.raw },
      });
    }
    if ((pctD2.get(m.code) ?? 0) >= 75) {
      signals.push({ code: "RENDA_ALTA", params: { pct: pctD2.get(m.code) ?? null } });
    }
    if (m.censusMainRental != null && (pctF1.get(m.code) ?? 0) >= 75) {
      signals.push({ code: "PARC_LLOGUER", params: { n: m.censusMainRental } });
    }
    if (!publishable && ioc != null) {
      signals.push({ code: "DADES_LIMITADES", params: { motiu: dataStatus } });
    }

    // ---- desglossament traçable per la fitxa/PDF ----
    const subs: IocSubDetail[] = Object.keys(subScores).map((code) => ({
      code,
      rawValue: subScores[code].raw,
      normalized: subScores[code].norm,
      period: subScores[code].period,
      available: subScores[code].norm != null,
    }));

    const provList = inputs.filter(
      (x) =>
        x.rentSource === "INCASOL" &&
        fin(x.rentLatest) &&
        yearOfPeriod(x.rentPeriod) === year &&
        x.province != null &&
        x.province === m.province,
    );

    results.push({
      code: m.code,
      ioc,
      iocA: Number.isNaN(letterScore.get("A") as number) ? null : (letterScore.get("A") as number),
      iocB: Number.isNaN(letterScore.get("B") as number) ? null : (letterScore.get("B") as number),
      iocC: Number.isNaN(letterScore.get("C") as number) ? null : (letterScore.get("C") as number),
      iocD: Number.isNaN(letterScore.get("D") as number) ? null : (letterScore.get("D") as number),
      iocE: Number.isNaN(letterScore.get("E") as number) ? null : (letterScore.get("E") as number),
      iocF: Number.isNaN(letterScore.get("F") as number) ? null : (letterScore.get("F") as number),
      weightsUsed,
      coverageW,
      confidence,
      dataStatus,
      band,
      signals,
      subs,
      meta: {
        comarcaMedian: med.level === "COMARCA" ? med.median : null,
        provinceMedian:
          med.level === "PROVINCIA" ? med.median : medianOf(provList.filter((x) => x.code !== m.code).map((x) => x.rentLatest)),
        contractsPerK: subScores.B1.raw,
        flujoGrowth3y: subScores.B3.raw,
        rentEffective,
        rentIsComarcaRef,
      },
    });
  }

  return results;
}

// ── Textos de metodologia (fitxa, PDF, landing) ──────────────────────────────

export const IOC_METHODOLOGY: { ca: string; es: string } = {
  ca: "L'IOC (Índex d'Oportunitat de Captació, 0–100) combina sis indicadors amb fonts oficials: A Nivell i evolució del preu (25 %), B Activitat del mercat (25 %), C Tensió (15 %), D Demanda estructural (15 %), E Context normatiu (10 %) i F Parc immobiliari (10 %). Cada component es normalitza per percentil dins la província i els pesos es redistribueixen proporcionalment quan falta una dada: mai s'imputen valors ni s'interpola. La confiança (0–1) és independent de l'IOC i penalitza la manca de cobertura, el volum baix de contractes i el preu no actualitzat; sense confiança suficient el municipi es publica sense banda. És intel·ligència comercial amb dades verificables: NO és una promesa de rendibilitat ni una valoració.",
  es: "El IOC (Índice de Oportunidad de Captación, 0–100) combina seis indicadores con fuentes oficiales: A Nivel y evolución del precio (25 %), B Actividad del mercado (25 %), C Tensión (15 %), D Demanda estructural (15 %), E Contexto normativo (10 %) y F Parque inmobiliario (10 %). Cada componente se normaliza por percentil dentro de la provincia y los pesos se redistribuyen proporcionalmente cuando falta un dato: nunca se imputan valores ni se interpola. La confianza (0–1) es independiente del IOC y penaliza la falta de cobertura, el volumen bajo de contratos y el precio desactualizado; sin confianza suficiente el municipio se publica sin banda. Es inteligencia comercial con datos verificables: NO es una promesa de rentabilidad ni una valoración.",
};

/** Fonts utilitzades pel mòdul (procedència pública). */
export const IOC_FONTS: Array<{ code: string; name: { ca: string; es: string }; url: string }> = [
  { code: "INCASOL", name: { ca: "Fiances de lloguer Incasòl (Gencat)", es: "Fianzas de alquiler Incasòl (Gencat)" }, url: "https://habitatge.gencat.cat" },
  { code: "SODA_FLUX", name: { ca: "Incasòl — flux anual de fiances", es: "Incasòl — flujo anual de fianzas" }, url: "https://analisi.portal-sostenibilitat.cat" },
  { code: "DOGC_TENS", name: { ca: "Resolucions d'àrees tensades (DOGC)", es: "Resoluciones de áreas tensionadas (DOGC)" }, url: "https://dogc.gencat.cat" },
  { code: "IDESCAT_CENS", name: { ca: "Cens 2021 — tenència (Idescat)", es: "Censo 2021 — tenencia (Idescat)" }, url: "https://www.idescat.cat" },
  { code: "IDESCAT_PADRO", name: { ca: "Padró municipal (Idescat)", es: "Padrón municipal (Idescat)" }, url: "https://www.idescat.cat" },
  { code: "INE_ATLAS", name: { ca: "Atlas de renda (INE)", es: "Atlas de renta (INE)" }, url: "https://www.ine.es" },
];

/**
 * Tradueix una senyal a text (ca/es) substituint els {params} amb format local
 * (decimal amb coma, sagnat tipogràfic). PURA — la fan servir la vista i el PDF
 * perquè el text d'un mateix fet sigui IDÈNTIC a pantalla i a l'informe.
 */
export function renderSignalText(
  sig: { code: string; params: Record<string, number | string | null> },
  locale: "ca" | "es",
): string {
  const tpl = SIGNAL_META[sig.code]?.[locale] ?? sig.code;
  return tpl.replace(/\{(\w+)\}/g, (_m, k: string) => {
    const v = sig.params[k];
    if (v == null) return "—";
    if (typeof v === "number") {
      const s = Number.isInteger(v)
        ? v.toLocaleString(locale === "ca" ? "ca-ES" : "es-ES", { maximumFractionDigits: 0 })
        : v.toFixed(1).replace(".", ",");
      return s.replace("-", "−");
    }
    return String(v);
  });
}
