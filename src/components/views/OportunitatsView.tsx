"use client";

/**
 * v93 — Detector d'Oportunitats de Captació per Municipi (hub PRO, /#/oportunitats).
 *
 * Intel·ligència comercial per a agents: índex IOC 0–100 (preu 25 %, activitat
 * 25 %, tensió 15 %, demanda 15 %, normativa 10 %, parc 10 %) amb confiança
 * visible i separada de la puntuació. UNA sola entrada de menú + pestanyes
 * internes (patró hub de l'Observatori, menú pla intacte):
 *   RADAR     — mapa Leaflet amb cercles per IOC (D4: cercles + GeoJSON només
 *               a la fitxa del mapa existent; aquí cap fetch massiu ICGC).
 *   RANKING  — taula ordenable amb filtres (provincia, comarca, banda, estat).
 *   FITXA    — desglossament traçable A–F (valor, font, període), confiança,
 *               senyals explicables, botons Observatori (Favorite MUNI:*) i PDF.
 *   COMPARADOR — fins a 6 municipis (comparatorMax del servidor) amb conclusió
 *               basada en dades i desament a SavedComparison.
 *   GUARDATS — els municipis vigilats (Favorite MUNI:*) amb el seu IOC; les
 *               alertes es gestionen des de l'Observatori (cap duplicat).
 *
 * Gating (patró v92 SimuladorView): el client MAI decideix — totes les dades
 * surten de /api/oportunitats/* (gate server-side: sessió verificada + flag
 * oportunitats del pla Pro Agents). Per a FREE/anònim: presentació + teaser
 * públic de cobertura (GET /api/oportunitats) + CTA.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app-context";
import { useUserPlan } from "@/hooks/use-user-plan";
import { renderSignalText } from "@/lib/oportunitat-ioc";
import {
  Lock,
  Radar as RadarIcon,
  Trophy,
  FileText,
  Scale,
  Star,
  Search,
  X,
  Plus,
  Info,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  ShieldAlert,
  MapPin,
  Download,
  ExternalLink,
} from "lucide-react";

// ── Tipus de les respostes de l'API ─────────────────────────────────────────

interface RankRow {
  code: string;
  name: string;
  comarca: string | null;
  province: string | null;
  lat: number;
  lng: number;
  ioc: number | null;
  confidence: number;
  dataStatus: string;
  band: string | null;
  rentEffective: number | null;
  rentIsComarcaRef: boolean;
  rentPeriod: string | null;
  contracts: number | null;
  isTense: boolean;
  iocA: number | null;
  iocB: number | null;
  iocC: number | null;
  iocD: number | null;
  iocE: number | null;
  iocF: number | null;
  signals: Array<{ code: string; params: Record<string, number | string | null> }>;
}

interface SubMeta {
  [code: string]: {
    code: string;
    letter: string;
    label: { ca: string; es: string };
    formula: string;
    unit: string;
    source: { ca: string; es: string };
  };
}

type SubDetail = {
  code: string;
  rawValue: number | null;
  normalized: number | null;
  period: string | null;
  available: boolean;
};

interface ScoreDetail {
  code: string;
  ioc: number | null;
  iocA: number | null;
  iocB: number | null;
  iocC: number | null;
  iocD: number | null;
  iocE: number | null;
  iocF: number | null;
  weightsUsed: Record<string, number>;
  coverageW: number;
  confidence: number;
  dataStatus: string;
  band: string | null;
  signals: Array<{ code: string; params: Record<string, number | string | null> }>;
  subs: SubDetail[];
  meta: {
    comarcaMedian: number | null;
    provinceMedian: number | null;
    contractsPerK: number | null;
    flujoGrowth3y: number | null;
    rentEffective: number | null;
    rentIsComarcaRef: boolean;
  };
  period: string;
  computedAt: string;
  methodologyVersion: string;
}

interface TeaserResponse {
  teaser: {
    period: string | null;
    total: number;
    withIoc: number;
    withBand: number;
    byBand: Record<string, number>;
    lastRun: { status: string; createdAt: string } | null;
  };
  metodologia: { ca: string; es: string };
  fonts: Array<{ code: string; name: { ca: string; es: string }; url: string }>;
}

// ── Textos bilingües ─────────────────────────────────────────────────────────

const S = {
  ca: {
    titol: "Detector d'Oportunitats de Captació",
    intro:
      "On hi ha més indicis objectius (fonts oficials, amb període) per captar encàrrecs de lloguer: activitat, dinàmica de preus, tensió, demanda, marc normatiu i parc. Índex IOC 0–100 amb confiança visible.",
    tabRadar: "Radar",
    tabRanking: "Ranking",
    tabFitxa: "Fitxa",
    tabComparador: "Comparador",
    tabGuardats: "Guardats",
    metodologia: "Metodologia",
    fonts: "Fonts",
    disclaimer:
      "Intel·ligència comercial amb dades oficials verificables: NO és una promesa de rendibilitat ni una valoració. Cada indicador porta la seva font i el seu període.",
    paywall:
      "Amb Pro Agents: el radar d'oportunitats de captació de tots els municipis de Catalunya (índex IOC 0–100 amb confiança), ranking filtrable, fitxa traçable per indicador, comparador de fins a 6 municipis i informes PDF.",
    veurePlans: "Veure plans",
    carregant: "Carregant…",
    errorXarxa: "Error de xarxa. Torna-ho a provar.",
    error403: "El Detector d'Oportunitats és per al pla Pro Agents.",
    senseDades: "Encara no hi ha cap càlcul publicat.",
    // radar
    radarIntro: "Cercles per municipi: color = banda d'oportunitat, mida = IOC. Clic per obrir la fitxa.",
    llegenda: "Llegenda",
    bandaAlta: "Oportunitat alta",
    bandaMitjana: "Oportunitat mitjana",
    bandaBaixa: "Oportunitat baixa",
    senseBanda: "Sense banda (confiança insuficient)",
    filtreProvincia: "Provincia",
    filtreComarca: "Comarca",
    totes: "Totes",
    // ranking
    rankingIntro: "Ordenat per IOC. La confiança i l'estat de dades sempre visibles.",
    colMunicipi: "Municipi",
    colComarca: "Comarca",
    colIoc: "IOC",
    colConfianca: "Confiança",
    colBanda: "Banda",
    colPreu: "Preu",
    colContractes: "Contractes",
    buscar: "Cerca un municipi…",
    mostrarMes: "Mostrar-ne més",
    estimacio: "estimació (ref. comarca)",
    // fitxa
    fitxaBuida: "Cerca un municipi al ranking o al radar per obrir la seva fitxa.",
    confianca: "Confiança",
    coberta: "Coberta de dades",
    pesos: "Pesos efectius (redistribuïts)",
    desgloss: "Desglossament per indicador (A–F)",
    subIndicador: "Sub-indicador",
    subValor: "Valor",
    subNormalitzat: "Normalitzat",
    subPeriode: "Període",
    senyals: "Per què pot ser una oportunitat?",
    senseSenyals: "Sense senyals destacables amb les dades disponibles.",
    seguir: "Segueix a l'Observatori",
    deixat: "Ja el segueixes",
    informePdf: "Informe PDF",
    obrirMapa: "Obrir al mapa",
    tensat: "Municipi declarat àrea tensada",
    noTensat: "Sense declaració de tensió (règim general)",
    mediTensat: "mercat tensat",
    // comparador
    compIntro: "Fins a 6 municipis. La conclusió només compara dades verificables: cap promesa.",
    compConclusio: "Conclusió basada en dades",
    compBuida: "Afegeix municipis des del ranking o el cercador.",
    desar: "Desar comparació",
    comparacioDesada: "Comparació desada",
    afegeix: "Afegeix",
    // guardats
    guardatsIntro: "Els municipis que segueixes (Observatori), amb el seu IOC.",
    gestiona: "Gestiona alertes i preferits des de l'Observatori",
    anarObservatori: "Anar a l'Observatori",
    guardatsBuits: "Encara no segueixes cap municipi. Fes-ho des de la fitxa.",
    estat: {
      OK: "Dades completes",
      ESTIMACIO_COMARCA: "Preu de referència de comarca",
      PREU_NO_ACTUALITZAT: "Preu no actualitzat",
      VOLUM_BAIX: "Volum de mostres baix",
      DADES_INSUFICIENTS: "Evidència insuficient",
      NO_DATA: "Sense dades",
    },
  },
  es: {
    titol: "Detector de Oportunidades de Captación",
    intro:
      "Dónde hay más indicios objetivos (fuentes oficiales, con período) para captar encargos de alquiler: actividad, dinámica de precios, tensión, demanda, marco normativo y parque. Índice IOC 0–100 con confianza visible.",
    tabRadar: "Radar",
    tabRanking: "Ranking",
    tabFitxa: "Ficha",
    tabComparador: "Comparador",
    tabGuardats: "Guardados",
    metodologia: "Metodología",
    fonts: "Fuentes",
    disclaimer:
      "Inteligencia comercial con datos oficiales verificables: NO es una promesa de rentabilidad ni una valoración. Cada indicador lleva su fuente y su período.",
    paywall:
      "Con Pro Agents: el radar de oportunidades de captación de todos los municipios de Cataluña (índice IOC 0–100 con confianza), ranking filtrable, ficha trazable por indicador, comparador de hasta 6 municipios e informes PDF.",
    veurePlans: "Ver planes",
    carregant: "Cargando…",
    errorXarxa: "Error de red. Inténtalo de nuevo.",
    error403: "El Detector de Oportunidades es para el plan Pro Agents.",
    senseDades: "Todavía no hay ningún cálculo publicado.",
    radarIntro: "Círculos por municipio: color = banda de oportunidad, tamaño = IOC. Clic para abrir la ficha.",
    llegenda: "Leyenda",
    bandaAlta: "Oportunidad alta",
    bandaMitjana: "Oportunidad media",
    bandaBaixa: "Oportunidad baja",
    senseBanda: "Sin banda (confianza insuficiente)",
    filtreProvincia: "Provincia",
    filtreComarca: "Comarca",
    totes: "Todas",
    rankingIntro: "Ordenado por IOC. La confianza y el estado de datos siempre visibles.",
    colMunicipi: "Municipio",
    colComarca: "Comarca",
    colIoc: "IOC",
    colConfianca: "Confianza",
    colBanda: "Banda",
    colPreu: "Precio",
    colContractes: "Contratos",
    buscar: "Busca un municipio…",
    mostrarMes: "Mostrar más",
    estimacio: "estimación (ref. comarca)",
    fitxaBuida: "Busca un municipio en el ranking o el radar para abrir su ficha.",
    confianca: "Confianza",
    coberta: "Cobertura de datos",
    pesos: "Pesos efectivos (redistribuidos)",
    desgloss: "Desglose por indicador (A–F)",
    subIndicador: "Sub-indicador",
    subValor: "Valor",
    subNormalitzat: "Normalizado",
    subPeriode: "Período",
    senyals: "¿Por qué puede ser una oportunidad?",
    senseSenyals: "Sin señales destacables con los datos disponibles.",
    seguir: "Seguir en el Observatorio",
    deixat: "Ya lo sigues",
    informePdf: "Informe PDF",
    obrirMapa: "Abrir en el mapa",
    tensat: "Municipio declarado área tensionada",
    noTensat: "Sin declaración de tensión (régimen general)",
    mediTensat: "mercado tensionado",
    compIntro: "Hasta 6 municipios. La conclusión solo compara datos verificables: sin promesas.",
    compConclusio: "Conclusión basada en datos",
    compBuida: "Añade municipios desde el ranking o el buscador.",
    desar: "Guardar comparación",
    comparacioDesada: "Comparación guardada",
    afegeix: "Añadir",
    guardatsIntro: "Los municipios que sigues (Observatorio), con su IOC.",
    gestiona: "Gestiona alertas y favoritos desde el Observatorio",
    anarObservatori: "Ir al Observatorio",
    guardatsBuits: "Todavía no sigues ningún municipio. Hazlo desde la ficha.",
    estat: {
      OK: "Datos completos",
      ESTIMACIO_COMARCA: "Precio de referencia de comarca",
      PREU_NO_ACTUALITZAT: "Precio desactualizado",
      VOLUM_BAIX: "Volumen de muestras bajo",
      DADES_INSUFICIENTS: "Evidencia insuficiente",
      NO_DATA: "Sin datos",
    },
  },
} as const;

// ── Interfícies mínimes de Leaflet (import dinàmic al radar; mateix patró
//    que MapView però sense cap tipat estrany: el mínim que usem) ──────────

interface LeafletMap {
  remove: () => void;
}
interface LeafletLayer {
  clearLayers: () => void;
  addTo: (m: LeafletMap) => LeafletLayer;
  addLayer: (x: LeafletMarker) => LeafletLayer;
}
interface LeafletMarker {
  bindPopup: (html: string, o?: unknown) => LeafletMarker;
  on: (e: string, f: () => void) => LeafletMarker;
  addTo: (l: LeafletLayer) => LeafletMarker;
}

// ── Utils de format ─────────────────────────────────────────────────────────

const eur = (v: number, ca: boolean): string =>
  v.toLocaleString(ca ? "ca-ES" : "es-ES", { maximumFractionDigits: 0 }) + " €";
const num = (v: number, ca: boolean): string => v.toLocaleString(ca ? "ca-ES" : "es-ES", { maximumFractionDigits: 0 });
const pct1 = (v: number): string => `${v > 0 ? "+" : ""}${v.toFixed(1).replace(".", ",")} %`;
const num1 = (v: number): string => v.toFixed(1).replace(".", ",");

/** Color per banda (paleta del repo: verd/ambre/pedra de chart-palette + neutre). */
function bandColor(band: string | null): string {
  switch (band) {
    case "ALTA":
      return "#1e7a41";
    case "MITJANA":
      return "#9a6a1a";
    case "BAIXA":
      return "#6b6f68";
    default:
      return "#b8b3aa";
  }
}

/** Tradueix una senyal (SIGNAL_META del servidor) amb els seus params:
 *  el mateix text que el PDF (renderSignalText del motor). */
function renderSignal(
  sig: { code: string; params: Record<string, number | string | null> },
  _meta: Record<string, { ca: string; es: string }>,
  locale: "ca" | "es",
): string {
  return renderSignalText(sig, locale);
}

// ── Component principal ─────────────────────────────────────────────────────

type TabId = "radar" | "ranking" | "fitxa" | "comparador" | "guardats";

export default function OportunitatsView() {
  const { locale, navigate } = useApp();
  const ca = locale === "ca";
  const s = ca ? S.ca : S.es;
  const { hasProAgentsAccess, loading: planLoading } = useUserPlan();

  // ── estat del hub (pestanya + municipi actiu llegits del hash) ──
  const [tab, setTab] = useState<TabId>("radar");
  const [munCode, setMunCode] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      const hq = window.location.hash.split("?")[1] || "";
      const p = new URLSearchParams(hq);
      const t = p.get("tab");
      const m = p.get("mun");
      const valid: TabId[] = ["radar", "ranking", "fitxa", "comparador", "guardats"];
      const next = (t && valid.includes(t as TabId) ? t : "radar") as TabId;
      setTab((prev) => (prev === next && (m ?? null) === munCode ? prev : next));
      setMunCode((m && /^\d{6}$/.test(m) ? m : null) ?? null);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const goTab = useCallback((t: TabId, mun?: string | null) => {
    const q = new URLSearchParams();
    if (t !== "radar") q.set("tab", t);
    else if (mun) q.set("tab", t);
    if (mun) q.set("mun", mun);
    const qs = q.toString();
    window.location.hash = `/oportunitats${qs ? `?${qs}` : ""}`;
  }, []);

  const openFitxa = useCallback(
    (code: string) => {
      goTab("fitxa", code);
    },
    [goTab],
  );

  // ── dades del ranking (PRO): una sola càrrega compartida ──
  const [rows, setRows] = useState<RankRow[] | null>(null);
  const [period, setPeriod] = useState<string | null>(null);
  const [subMeta, setSubMeta] = useState<SubMeta | null>(null);
  const [signalMeta, setSignalMeta] = useState<Record<string, { ca: string; es: string }> | null>(null);
  const [rankError, setRankError] = useState<string | null>(null);

  useEffect(() => {
    // només carrega amb accés PRO confirmat pel servidor (el client no decideix)
    if (planLoading || !hasProAgentsAccess) return;
    const id = setTimeout(async () => {
      if (rows) return;
      try {
        const res = await fetch("/api/oportunitats/ranking");
        const d = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(d.rows)) {
          setRows(d.rows as RankRow[]);
          setPeriod(d.period ?? null);
          setSubMeta((d.subMeta as SubMeta) ?? null);
          setSignalMeta((d.signalMeta as Record<string, { ca: string; es: string }>) ?? null);
        } else if (res.status === 403) {
          setRankError(s.error403);
        } else {
          setRankError(s.errorXarxa);
        }
      } catch {
        setRankError(s.errorXarxa);
      }
    }, 0);
    return () => clearTimeout(id);
     
  }, [planLoading, hasProAgentsAccess]);

  // ── teaser públic (es mostra a la presentació FREE) ──
  const [teaser, setTeaser] = useState<TeaserResponse | null>(null);
  useEffect(() => {
    if (planLoading || hasProAgentsAccess) return;
    const id = setTimeout(async () => {
      try {
        const res = await fetch("/api/oportunitats");
        const d = await res.json();
        if (res.ok) setTeaser(d as TeaserResponse);
      } catch {
        /* silenciós: la presentació funciona sense teaser */
      }
    }, 0);
    return () => clearTimeout(id);
  }, [planLoading, hasProAgentsAccess]);

  const comarcas = useMemo(() => {
    if (!rows) return [];
    return [...new Set(rows.map((r) => r.comarca).filter((c): c is string => c != null))].sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const tabs: Array<[TabId, string]> = [
    ["radar", s.tabRadar],
    ["ranking", s.tabRanking],
    ["fitxa", s.tabFitxa],
    ["comparador", s.tabComparador],
    ["guardats", s.tabGuardats],
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 py-10 w-full">
      <div className="max-w-3xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-pine">{s.titol}</h1>
        <p className="mt-2 text-moss text-sm leading-relaxed">{s.intro}</p>
      </div>

      {planLoading ? null : !hasProAgentsAccess ? (
        /* ── Presentació FREE: què és + teaser de cobertura + CTA (cap dada PRO) ── */
        <>
          <div className="mt-8 rounded-xl border-2 border-pine p-5 bg-card space-y-4">
            <div className="flex items-start gap-3">
              <RadarIcon className="w-6 h-6 text-ember shrink-0 mt-1" />
              <div className="flex-1 space-y-3">
                <p className="text-sm text-moss leading-relaxed">{s.paywall}</p>
                {teaser?.teaser?.period != null && (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-sand p-2">
                      <div className="text-xl font-extrabold text-pine">{num(teaser.teaser.total, ca)}</div>
                      <div className="text-[10px] text-stone">{ca ? "municipis analitzats" : "municipios analizados"}</div>
                    </div>
                    <div className="rounded-lg bg-sand p-2">
                      <div className="text-xl font-extrabold text-pine">
                        {num(teaser.teaser.withBand, ca)}
                      </div>
                      <div className="text-[10px] text-stone">{ca ? "amb banda publicada" : "con banda publicada"}</div>
                    </div>
                    <div className="rounded-lg bg-sand p-2">
                      <div className="text-xl font-extrabold text-pine">{teaser.teaser.period}</div>
                      <div className="text-[10px] text-stone">{ca ? "període" : "período"}</div>
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-stone leading-relaxed">{s.disclaimer}</p>
                <button
                  onClick={() => navigate("/preus")}
                  className="px-4 py-2 rounded-lg bg-ember text-white text-sm font-bold hover:bg-ember2"
                >
                  {s.veurePlans}
                </button>
              </div>
            </div>
          </div>
          {teaser && (
            <details className="mt-4 rounded-xl border border-line bg-card p-4">
              <summary className="text-sm font-bold text-pine cursor-pointer">{s.metodologia}</summary>
              <p className="mt-2 text-xs text-moss leading-relaxed">{teaser.metodologia[locale]}</p>
              <p className="mt-2 text-[10px] font-semibold text-stone uppercase">{s.fonts}</p>
              <ul className="mt-1 space-y-0.5">
                {teaser.fonts.map((f) => (
                  <li key={f.code} className="text-xs text-stone">
                    · {f.name[locale]}{" "}
                    <a href={f.url} target="_blank" rel="noopener noreferrer" className="underline">
                      <ExternalLink className="w-3 h-3 inline" />
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <>
          {/* ── barres de pestanyes (patró hub) ── */}
          <div className="mt-6 flex flex-wrap gap-1.5">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                onClick={() => goTab(id, id === "fitxa" ? munCode : null)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  tab === id ? "bg-pine text-white" : "bg-card border border-line hover:bg-sand text-moss"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {rankError && (
            <div className="mt-4 rounded-lg border border-amberline2 bg-ambersoft2 p-3 text-sm text-amberdark">{rankError}</div>
          )}
          {rows === null && !rankError && <p className="mt-6 text-sm text-stone">{s.carregant}</p>}

          {rows != null && (
            <>
              {tab === "radar" && (
                <RadarTab
                  rows={rows}
                  comarcas={comarcas}
                  period={period}
                  openFitxa={openFitxa}
                />
              )}
              {tab === "ranking" && (
                <RankingTab
                  rows={rows}
                  comarcas={comarcas}
                  period={period}
                  openFitxa={openFitxa}
                />
              )}
              {tab === "fitxa" && (
                <FitxaTab
                  munCode={munCode}
                  subMeta={subMeta}
                  signalMeta={signalMeta}
                  rows={rows}
                  openFitxa={openFitxa}
                />
              )}
              {tab === "comparador" && (
                <ComparadorTab
                  rows={rows}
                  signalMeta={signalMeta}
                  openFitxa={openFitxa}
                />
              )}
              {tab === "guardats" && <GuardatsTab rows={rows} openFitxa={openFitxa} />}
            </>
          )}

          <details className="mt-6 rounded-xl border border-line bg-card p-4">
            <summary className="text-sm font-bold text-pine cursor-pointer">
              {s.metodologia} · IOC v{teaser ? "" : ""}
              {period ? `(${period})` : ""}
            </summary>
            <p className="mt-2 text-xs text-moss leading-relaxed">
              {ca
                ? "IOC 0–100 = A Preu 25 % · B Activitat 25 % · C Tensió 15 % · D Demanda 15 % · E Contexte normatiu 10 % · F Parc 10 %. Normalització per percentil provincial; redistribució proporcional de pesos quan falta una dada (mai s'imputen valors); la confiança penalitza manca de cobertura, poc volum de contractes i preu no actualitzat. Sense confiança suficient, el municipi es publica sense banda."
                : "IOC 0–100 = A Precio 25 % · B Actividad 25 % · C Tensión 15 % · D Demanda 15 % · E Contexto normativo 10 % · F Parque 10 %. Normalización por percentil provincial; redistribución proporcional de pesos cuando falta un dato (nunca se imputan valores); la confianza penaliza falta de cobertura, poco volumen de contratos y precio desactualizado. Sin confianza suficiente, el municipio se publica sin banda."}
            </p>
            <p className="mt-2 text-[11px] text-stone">{s.disclaimer}</p>
          </details>
        </>
      )}
    </div>
  );
}

// ── Pestanya RADAR: mapa amb cercles per IOC (D4) ───────────────────────────

function RadarTab({
  rows,
  comarcas,
  period,
  openFitxa,
}: {
  rows: RankRow[];
  comarcas: string[];
  period: string | null;
  openFitxa: (code: string) => void;
}) {
  const { locale } = useApp();
  const ca = locale === "ca";
  const s = ca ? S.ca : S.es;
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LeafletLayer | null>(null);
  const [province, setProvince] = useState<string>("");
  const [comarca, setComarca] = useState<string>("");

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (province === "" || r.province === province) && (comarca === "" || r.comarca === comarca) && r.ioc != null,
      ),
    [rows, province, comarca],
  );

  // pintat de cercles (dinàmic amb leaflet, mateixa base ICGC que el mapa)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")) as unknown as {
        map: (el: HTMLElement, o: Record<string, unknown>) => LeafletMap;
        tileLayer: (url: string, o: Record<string, unknown>) => { addTo: (m: LeafletMap) => void };
        layerGroup: () => LeafletLayer;
        circleMarker: (pos: [number, number], o: Record<string, unknown>) => LeafletMarker;
      };
      if (cancelled || !mapDivRef.current) return;
      if (!mapRef.current) {
        const map = L.map(mapDivRef.current, {
          center: [41.7, 1.8],
          zoom: 8,
          zoomControl: true,
          attributionControl: true,
        });
        mapRef.current = map;
        L.tileLayer(
          "https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/topografic-gris/MON3857NW/{z}/{x}/{y}.png",
          { attribution: 'Base: <a href="https://www.icgc.cat">ICGC</a> (CC-BY 4.0) · Dades: Incasòl · DOGC · Idescat · INE', maxZoom: 18 },
        ).addTo(map);
        const layer = L.layerGroup();
        layer.addTo(map);
        layerRef.current = layer;
      }
      const layer = layerRef.current;
      if (!layer) return;
      layer.clearLayers();
      for (const r of filtered) {
        const ioc = r.ioc as number;
        const color = bandColor(r.band);
        const marker = L.circleMarker([r.lat, r.lng], {
          radius: 4 + (ioc / 100) * 12,
          color,
          weight: r.confidence >= 0.75 ? 2 : 1,
          fillColor: color,
          fillOpacity: 0.55,
        });
        marker.bindPopup(
          `<div style="font-family:inherit"><b>${r.name}</b><br/>IOC <b>${num1(ioc)}</b> · ${
            r.band ?? "—"
          }<br/>${ca ? "confiança" : "confianza"} ${Math.round(r.confidence * 100)} %<br/>${
            r.rentEffective != null ? `${eur(r.rentEffective, ca)}/mes` : "—"
          }${r.rentIsComarcaRef ? ` (${ca ? "ref. comarca" : "ref. comarca"})` : ""}<br/><span style="font-size:10px;color:#6b6f68">${
            s.estat[r.dataStatus as keyof typeof s.estat] ?? r.dataStatus
          }</span></div>`,
        );
        marker.on("click", () => openFitxa(r.code));
        marker.addTo(layer);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [filtered, ca, openFitxa, s.estat]);

  // neteja del mapa en desmuntar
  useEffect(
    () => () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerRef.current = null;
      }
    },
    [],
  );

  return (
    <div className="mt-4">
      <p className="text-xs text-stone mb-2">{s.radarIntro}</p>
      <div className="flex flex-wrap gap-2 mb-3">
        <select
          value={province}
          onChange={(e) => setProvince(e.target.value)}
          className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm"
        >
          <option value="">{s.filtreProvincia}: {s.totes}</option>
          {[...new Set(rows.map((r) => r.province).filter((p): p is string => p != null))].sort().map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select
          value={comarca}
          onChange={(e) => setComarca(e.target.value)}
          className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm"
          disabled={comarcas.length === 0}
        >
          <option value="">{s.filtreComarca}: {s.totes}</option>
          {comarcas.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        {period && <span className="text-xs text-stone self-center">· {period}</span>}
      </div>
      <div className="relative rounded-xl overflow-hidden border border-line">
        <div ref={mapDivRef} className="h-[520px] w-full bg-cream" />
        <div className="absolute bottom-3 left-3 z-[500] rounded-lg bg-white/95 border border-line px-3 py-2 text-xs shadow-sm space-y-1">
          <div className="font-bold text-pine">{s.llegenda}</div>
          <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: bandColor("ALTA") }} />{s.bandaAlta}</div>
          <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: bandColor("MITJANA") }} />{s.bandaMitjana}</div>
          <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: bandColor("BAIXA") }} />{s.bandaBaixa}</div>
          <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full opacity-50" style={{ background: bandColor(null) }} />{s.senseBanda}</div>
        </div>
      </div>
    </div>
  );
}

// ── Pestanya RANKING: taula filtrable ────────────────────────────────────────

function RankingTab({
  rows,
  comarcas,
  period,
  openFitxa,
}: {
  rows: RankRow[];
  comarcas: string[];
  period: string | null;
  openFitxa: (code: string) => void;
}) {
  const { locale } = useApp();
  const ca = locale === "ca";
  const s = ca ? S.ca : S.es;
  const [province, setProvince] = useState("");
  const [comarca, setComarca] = useState("");
  const [banda, setBanda] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(60);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter(
        (r) =>
          (province === "" || r.province === province) &&
          (comarca === "" || r.comarca === comarca) &&
          (banda === "" ? true : banda === "SENSE" ? r.band == null : r.band === banda) &&
          (needle === "" || r.name.toLowerCase().includes(needle)) &&
          r.ioc != null,
      )
      .sort((a, b) => (b.ioc ?? -1) - (a.ioc ?? -1));
  }, [rows, province, comarca, banda, q]);

  const shown = filtered.slice(0, limit);

  const th = "px-2 py-1.5 text-left text-[10px] font-bold uppercase text-stone";
  const td = "px-2 py-1.5 text-xs";

  return (
    <div className="mt-4">
      <p className="text-xs text-stone mb-2">{s.rankingIntro}{period ? ` · ${period}` : ""}</p>
      <div className="flex flex-wrap gap-2 mb-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={s.buscar}
          className="rounded-lg border border-line bg-card px-3 py-1.5 text-sm w-52"
        />
        <select value={province} onChange={(e) => setProvince(e.target.value)} className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm">
          <option value="">{s.filtreProvincia}: {s.totes}</option>
          {[...new Set(rows.map((r) => r.province).filter((p): p is string => p != null))].sort().map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select value={comarca} onChange={(e) => setComarca(e.target.value)} className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm" disabled={comarcas.length === 0}>
          <option value="">{s.filtreComarca}: {s.totes}</option>
          {comarcas.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select value={banda} onChange={(e) => setBanda(e.target.value)} className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm">
          <option value="">{s.tabRanking}: {s.totes}</option>
          <option value="ALTA">{s.bandaAlta}</option>
          <option value="MITJANA">{s.bandaMitjana}</option>
          <option value="BAIXA">{s.bandaBaixa}</option>
          <option value="SENSE">{s.senseBanda}</option>
        </select>
        <span className="text-xs text-stone self-center">
          {num(filtered.length, ca)} {ca ? "municipis" : "municipios"}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-card">
        <table className="w-full">
          <thead className="border-b border-line bg-sand">
            <tr>
              <th className={th}>#</th>
              <th className={th}>{s.colMunicipi}</th>
              <th className={th}>{s.colComarca}</th>
              <th className={th}>{s.colIoc}</th>
              <th className={th}>{s.colBanda}</th>
              <th className={th}>{s.colConfianca}</th>
              <th className={th}>{s.colPreu}</th>
              <th className={th}>{s.colContractes}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((r, i) => (
              <tr key={r.code} className="hover:bg-sand cursor-pointer" onClick={() => openFitxa(r.code)}>
                <td className={`${td} text-stone`}>{i + 1}</td>
                <td className={td}>
                  <span className="font-semibold text-pine">{r.name}</span>
                  {r.isTense && <span className="ml-1 text-[10px] font-semibold text-amberdark" title={s.tensat}>Ⓣ</span>}
                </td>
                <td className={`${td} text-stone`}>{r.comarca ?? "—"}</td>
                <td className={`${td} font-bold`}>{r.ioc != null ? num1(r.ioc) : "—"}</td>
                <td className={td}>
                  <span
                    className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                    style={{ background: r.band ? bandColor(r.band) : "#b8b3aa" }}
                  >
                    {r.band ?? "—"}
                  </span>
                </td>
                <td className={td}>
                  <span className="inline-flex items-center gap-0.5">
                    {r.confidence >= 0.75 ? (
                      <ShieldCheck className="w-3 h-3 text-green2" />
                    ) : (
                      <ShieldAlert className="w-3 h-3 text-ember3" />
                    )}
                    {Math.round(r.confidence * 100)} %
                  </span>
                </td>
                <td className={td}>
                  {r.rentEffective != null ? (
                    <span>
                      {eur(r.rentEffective, ca)}
                      {r.rentIsComarcaRef && <span className="text-[10px] text-stone"> *</span>}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className={`${td} text-stone`}>{r.contracts != null ? num(r.contracts, ca) : "—"}</td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td className={`${td} text-center text-stone`} colSpan={8}>
                  {s.senseDades}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {filtered.length > shown.length && (
        <button
          onClick={() => setLimit((l) => l + 60)}
          className="mt-3 px-3 py-1.5 rounded-lg border border-line bg-card text-sm hover:bg-sand"
        >
          {s.mostrarMes} ({num(filtered.length - shown.length, ca)})
        </button>
      )}
      <p className="mt-2 text-[10px] text-stone">* {s.estat.ESTIMACIO_COMARCA}</p>
    </div>
  );
}

// ── Pestanya FITXA: desglossament traçable ────────────────────────────────────

function FitxaTab({
  munCode,
  subMeta,
  signalMeta,
  rows,
  openFitxa,
}: {
  munCode: string | null;
  subMeta: SubMeta | null;
  signalMeta: Record<string, { ca: string; es: string }> | null;
  rows: RankRow[];
  openFitxa: (code: string) => void;
}) {
  const { locale, navigate } = useApp();
  const ca = locale === "ca";
  const s = ca ? S.ca : S.es;
  const [detail, setDetail] = useState<{
    muni: { code: string; name: string; comarca: string | null; province: string | null; slug: string | null; rentLatest: number | null; rentPeriod: string | null; contractsLatest: number | null; isTense: boolean; tenseList: string | null };
    score: ScoreDetail;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFav, setIsFav] = useState(false);
  const [pdfMsg, setPdfMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!munCode) return;
    const id = setTimeout(async () => {
      setLoading(true);
      setError(null);
      setPdfMsg(null);
      try {
        const res = await fetch(`/api/oportunitats/muni/${munCode}`);
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.score) {
          setDetail({ muni: d.muni, score: d.score as ScoreDetail });
          // preferit? (Favorite MUNI:*)
          try {
            const f = await fetch("/api/favorites");
            if (f.ok) {
              const fd = await f.json();
              const list = Array.isArray(fd.favorites) ? fd.favorites : [];
              setIsFav(list.some((x: { entityKey?: string }) => x?.entityKey === `MUNI:${munCode}`));
            }
          } catch {
            /* no bloquejant */
          }
        } else if (res.status === 404) {
          setError(ca ? "Municipi no trobat." : "Municipio no encontrado.");
        } else if (res.status === 422) {
          setError(ca ? "Aquest municipi encara no té cap càlcul publicat." : "Este municipio todavía no tiene ningún cálculo publicado.");
        } else if (res.status === 403) {
          setError(s.error403);
        } else {
          setError(s.errorXarxa);
        }
      } catch {
        setError(s.errorXarxa);
      } finally {
        setLoading(false);
      }
    }, 0);
    return () => clearTimeout(id);
     
  }, [munCode]);

  const toggleFav = async () => {
    if (!detail) return;
    const key = `MUNI:${detail.muni.code}`;
    try {
      if (isFav) {
        await fetch(`/api/favorites?key=${encodeURIComponent(key)}`, { method: "DELETE" });
        setIsFav(false);
      } else {
        await fetch("/api/favorites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entityKey: key,
            municipalityCode: detail.muni.code,
            label: detail.muni.name,
          }),
        });
        setIsFav(true);
      }
    } catch {
      /* silenciós: no crític */
    }
  };

  const downloadPdf = async () => {
    if (!detail) return;
    setPdfMsg(s.carregant);
    try {
      const res = await fetch(`/api/oportunitats/informe?mun=${detail.muni.code}`);
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `preureal-oportunitat-${detail.muni.code}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        setPdfMsg(null);
      } else {
        setPdfMsg(res.status === 429 ? (ca ? "Quota de PDF del mes exhaurida." : "Cuota de PDF del mes agotada.") : s.errorXarxa);
      }
    } catch {
      setPdfMsg(s.errorXarxa);
    }
  };

  if (!munCode) {
    return <p className="mt-4 text-sm text-stone">{s.fitxaBuida}</p>;
  }
  if (loading) return <p className="mt-4 text-sm text-stone">{s.carregant}</p>;
  if (error) return <p className="mt-4 text-sm text-ember3">{error}</p>;
  if (!detail) return null;

  const sc = detail.score;
  const letters: Array<{ key: "A" | "B" | "C" | "D" | "E" | "F"; label: string; value: number | null; weight: number }> = [
    { key: "A", label: ca ? "Preu" : "Precio", value: sc.iocA, weight: sc.weightsUsed.A },
    { key: "B", label: ca ? "Activitat" : "Actividad", value: sc.iocB, weight: sc.weightsUsed.B },
    { key: "C", label: ca ? "Tensió" : "Tensión", value: sc.iocC, weight: sc.weightsUsed.C },
    { key: "D", label: ca ? "Demanda" : "Demanda", value: sc.iocD, weight: sc.weightsUsed.D },
    { key: "E", label: ca ? "Contexte normatiu" : "Contexto normativo", value: sc.iocE, weight: sc.weightsUsed.E },
    { key: "F", label: ca ? "Parc" : "Parque", value: sc.iocF, weight: sc.weightsUsed.F },
  ];

  return (
    <div className="mt-4 space-y-5">
      {/* capçalera de la fitxa */}
      <div className="rounded-xl border-2 border-pine bg-card p-4">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex-1 min-w-52">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-pine" />
              <h2 className="text-xl font-extrabold text-pine">{detail.muni.name}</h2>
              {detail.muni.isTense && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-ambersoft2 text-amberdark border border-amberline2">
                  {s.mediTensat}
                </span>
              )}
            </div>
            <p className="text-xs text-stone mt-0.5">
              {detail.muni.comarca ?? "—"} · {detail.muni.province ?? "—"} · {sc.period}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="px-2 py-1 rounded-lg bg-sand font-bold text-pine">
                IOC {sc.ioc != null ? num1(sc.ioc) : "—"}
              </span>
              <span
                className="px-2 py-1 rounded-lg text-white font-bold"
                style={{ background: sc.band ? bandColor(sc.band) : "#b8b3aa" }}
              >
                {sc.band ?? s.senseBanda}
              </span>
              <span className="px-2 py-1 rounded-lg border border-line">
                {s.confianca}: {Math.round(sc.confidence * 100)} %
              </span>
              <span className="px-2 py-1 rounded-lg border border-line">
                {s.coberta}: {Math.round(sc.coverageW)} %
              </span>
            </div>
            <p className="mt-2 text-xs text-stone">
              {s.estat[sc.dataStatus as keyof typeof s.estat] ?? sc.dataStatus} · v{sc.methodologyVersion} ·{" "}
              {new Date(sc.computedAt).toLocaleDateString(ca ? "ca-ES" : "es-ES")}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <button
              onClick={() => void toggleFav()}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                isFav ? "bg-pine text-white" : "border border-line bg-card hover:bg-sand"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFav ? "fill-white" : ""}`} />
              {isFav ? s.deixat : s.seguir}
            </button>
            <button
              onClick={() => void downloadPdf()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-card hover:bg-sand text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              {s.informePdf}
            </button>
            <button
              onClick={() => navigate(`/mapa?mun=${detail.muni.code}`)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-card hover:bg-sand text-xs font-bold"
            >
              <RadarIcon className="w-3.5 h-3.5" />
              {s.obrirMapa}
            </button>
            {detail.muni.slug && (
              <a
                href={`/lloguer/${detail.muni.slug}`}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-card hover:bg-sand text-xs font-bold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                /lloguer/{detail.muni.slug}
              </a>
            )}
          </div>
        </div>
        {pdfMsg && <p className="mt-2 text-xs text-ember3">{pdfMsg}</p>}
      </div>

      {/* senyals explicables */}
      <div className="rounded-xl border border-line bg-card p-4">
        <h3 className="text-sm font-bold text-pine flex items-center gap-1.5">
          <Info className="w-4 h-4 text-ember" />
          {s.senyals}
        </h3>
        {sc.signals.length === 0 ? (
          <p className="mt-2 text-xs text-stone">{s.senseSenyals}</p>
        ) : (
          <ul className="mt-2 grid md:grid-cols-2 gap-1.5">
            {sc.signals.map((sig, i) => (
              <li key={`${sig.code}-${i}`} className="flex items-start gap-1.5 text-xs text-moss">
                {sig.code === "PREU_PUJA" || sig.code === "POBLACIO_CREIX" || sig.code === "FLUX_CREIX" ? (
                  <TrendingUp className="w-3.5 h-3.5 text-green2 mt-0.5 shrink-0" />
                ) : sig.code === "MUNI_TENSAT" ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-ember3 mt-0.5 shrink-0" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-stone mt-0.5 shrink-0" />
                )}
                {renderSignal(sig, signalMeta ?? {}, locale)}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* desglossament A–F */}
      <div className="rounded-xl border border-line bg-card p-4">
        <h3 className="text-sm font-bold text-pine">{s.desgloss}</h3>
        <div className="mt-3 space-y-2">
          {letters.map((l) => (
            <div key={l.key} className="flex items-center gap-2">
              <span className="w-36 text-xs font-semibold text-moss shrink-0">
                {l.key} · {l.label}
              </span>
              <div className="flex-1 h-2.5 rounded-full bg-sand overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${l.value ?? 0}%`, background: bandColor(l.value != null && l.value >= 65 ? "ALTA" : l.value != null && l.value >= 45 ? "MITJANA" : "BAIXA") }}
                />
              </div>
              <span className="w-20 text-right text-xs">
                {l.value != null ? (
                  <span className="font-bold">{num1(l.value)}</span>
                ) : (
                  <span className="text-stone">—</span>
                )}
                <span className="text-stone text-[10px]"> ({l.weight} %)</span>
              </span>
            </div>
          ))}
        </div>

        {/* taula de sub-indicadors traçable */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-line">
              <tr className="text-left text-[10px] font-bold uppercase text-stone">
                <th className="px-2 py-1.5">{s.subIndicador}</th>
                <th className="px-2 py-1.5">{s.subValor}</th>
                <th className="px-2 py-1.5">{s.subNormalitzat}</th>
                <th className="px-2 py-1.5">{s.subPeriode}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sc.subs.map((sub) => (
                <tr key={sub.code} className="text-xs">
                  <td className="px-2 py-1.5">
                    <span className="font-semibold">{sub.code}</span>{" "}
                    <span className="text-stone">{subMeta?.[sub.code]?.label[locale] ?? ""}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    {sub.available ? (
                      <span title={subMeta?.[sub.code]?.unit ?? ""}>
                        {sub.rawValue != null
                          ? Number.isInteger(sub.rawValue)
                            ? num(sub.rawValue, ca)
                            : num1(sub.rawValue)
                          : sub.code === "C1" || sub.code === "E1"
                            ? sc.meta.rentIsComarcaRef
                              ? "—"
                              : "0/1"
                            : "—"}
                      </span>
                    ) : (
                      <span className="text-stone">—</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    {sub.normalized != null ? (
                      <span className="font-semibold">{num1(sub.normalized)}</span>
                    ) : (
                      <span className="text-stone">—</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-stone">{sub.period ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[10px] text-stone">
          {ca
            ? "Cada valor prové de la font oficial citada (fiances Incasòl, DOGC, Cens 2021 Idescat, padró Idescat, Atlas INE) amb el seu període; els no disponibles es mostren com a «—» (mai s'imputen)."
            : "Cada valor proviene de la fuente oficial citada (fianzas Incasòl, DOGC, Censo 2021 Idescat, padrón Idescat, Atlas INE) con su período; los no disponibles se muestran como «—» (nunca se imputan)."}
        </p>
      </div>

      {/* context de mercat del municipi */}
      <div className="rounded-xl border border-line bg-card p-4 text-xs text-moss space-y-1">
        <div className="font-bold text-pine text-sm">{ca ? "Context de mercat" : "Contexto de mercado"}</div>
        <div>
          · {ca ? "Renta registrada" : "Renta registrada"}:{" "}
          <b>{sc.meta.rentEffective != null ? `${eur(sc.meta.rentEffective, ca)}/mes` : "—"}</b>
          {sc.meta.rentIsComarcaRef && <span className="text-stone"> ({s.estat.ESTIMACIO_COMARCA})</span>}
        </div>
        <div>
          · {ca ? "Mediana de la comarca" : "Mediana de la comarca"}:{" "}
          <b>{sc.meta.comarcaMedian != null ? eur(sc.meta.comarcaMedian, ca) : "—"}</b>
        </div>
        <div>
          · {ca ? "Taxa d'activitat" : "Tasa de actividad"}:{" "}
          <b>{sc.meta.contractsPerK != null ? `${num1(sc.meta.contractsPerK)} /1.000 ${ca ? "hab" : "hab"}` : "—"}</b>
        </div>
        <div>
          · {ca ? "Flux de contractes (3 anys)" : "Flujo de contratos (3 años)"}:{" "}
          <b>{sc.meta.flujoGrowth3y != null ? pct1(sc.meta.flujoGrowth3y) : "—"}</b>
        </div>
        <div>
          · {detail.muni.isTense ? s.tensat : s.noTensat}
          {detail.muni.tenseList ? ` (llista ${detail.muni.tenseList})` : ""}
        </div>
      </div>

      {/* navegació ràpida entre veïns del ranking */}
      <div className="flex flex-wrap gap-1.5">
        {rows
          .filter((r) => r.ioc != null)
          .slice(0, 0)
          .map(() => null)}
        <button onClick={() => goBackRanking(rows, openFitxa)} className="text-xs text-pine underline">
          ← {s.tabRanking}
        </button>
      </div>
    </div>
  );
}

function goBackRanking(_rows: RankRow[], _openFitxa: (code: string) => void) {
  const hq = window.location.hash.split("?")[1] || "";
  window.location.hash = `/oportunitats${hq ? `?${new URLSearchParams(hq).toString().replace(/mun=[^&]*&?/, "tab=ranking&")}` : "?tab=ranking"}`;
}

// ── Pestanya COMPARADOR: fins a 6 (comparatorMax del servidor) ────────────────

function ComparadorTab({
  rows,
  signalMeta,
  openFitxa,
}: {
  rows: RankRow[];
  signalMeta: Record<string, { ca: string; es: string }> | null;
  openFitxa: (code: string) => void;
}) {
  const { locale } = useApp();
  const ca = locale === "ca";
  const s = ca ? S.ca : S.es;
  const [codes, setCodes] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{
    max: number;
    rows: Array<ScoreDetail & { muniName: string }>;
    conclusio: { topCode: string; topName: string; ioc: number | null; confianca: number; gaps: Array<{ letter: string; pct: number }>; capDada: number } | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [pdfMsg, setPdfMsg] = useState<string | null>(null);

  const candidates = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle === "") return [];
    return rows.filter((r) => r.name.toLowerCase().includes(needle) && !codes.includes(r.code)).slice(0, 6);
  }, [q, rows, codes]);

  useEffect(() => {
    const id = setTimeout(async () => {
      if (codes.length < 2) {
        setResult(null);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch("/api/oportunitats/comparador", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codes }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.ok) setResult(d);
        else setResult(null);
      } catch {
        setResult(null);
      } finally {
        setLoading(false);
      }
    }, 400);
    return () => clearTimeout(id);
  }, [codes.join("|")]);

  const add = (code: string) => setCodes((prev) => (prev.includes(code) || prev.length >= 6 ? prev : [...prev, code]));
  const remove = (code: string) => setCodes((prev) => prev.filter((c) => c !== code));

  const save = async () => {
    try {
      const res = await fetch("/api/comparisons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `IOC ${new Date().toLocaleDateString(ca ? "ca-ES" : "es-ES")}`, entities: codes.map((c) => ({ type: "MUNI", code: c })) }),
      });
      setSavedMsg(res.ok ? s.comparacioDesada : (res.status === 403 ? s.error403 : s.errorXarxa));
      setTimeout(() => setSavedMsg(null), 2500);
    } catch {
      setSavedMsg(s.errorXarxa);
    }
  };

  const downloadPdf = async () => {
    if (codes.length < 2) return;
    setPdfMsg(s.carregant);
    try {
      const res = await fetch(`/api/oportunitats/informe?codes=${codes.join(",")}&locale=${locale}`);
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "preureal_oportunitats_comparacio.pdf";
        a.click();
        URL.revokeObjectURL(url);
        setPdfMsg(null);
      } else {
        setPdfMsg(res.status === 402 ? (ca ? "Quota de PDF del mes exhaurida." : "Cuota de PDF del mes agotada.") : s.errorXarxa);
      }
    } catch {
      setPdfMsg(s.errorXarxa);
    }
  };

  const letterLabels: Record<string, string> = { A: ca ? "Preu" : "Precio", B: ca ? "Activitat" : "Actividad", C: ca ? "Tensió" : "Tensión", D: ca ? "Demanda" : "Demanda", E: ca ? "Normativa" : "Normativa", F: ca ? "Parc" : "Parque" };

  return (
    <div className="mt-4 space-y-4">
      <p className="text-xs text-stone">{s.compIntro}</p>

      {/* cerca i xips */}
      <div className="rounded-xl border border-line bg-card p-4 space-y-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={s.buscar}
          className="w-full rounded-lg border border-line px-3 py-1.5 text-sm bg-card"
        />
        {candidates.length > 0 && (
          <div className="rounded-lg border border-line overflow-hidden divide-y divide-line">
            {candidates.map((c) => (
              <button key={c.code} onClick={() => { add(c.code); setQ(""); }} className="w-full text-left px-2 py-1.5 text-xs hover:bg-sand">
                <span className="font-semibold">{c.name}</span>
                {c.comarca && <span className="text-stone"> · {c.comarca}</span>}
                {c.ioc != null && <span className="text-stone"> · IOC {num1(c.ioc)}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {codes.map((c) => {
            const r = rows.find((x) => x.code === c);
            return (
              <span key={c} className="inline-flex items-center gap-1 rounded-full border border-line bg-sand px-2 py-0.5 text-xs">
                {r?.name ?? c}
                <button onClick={() => remove(c)} className="text-stone hover:text-ember" aria-label={s.buscar}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
          <span className="text-[10px] text-stone self-center">{codes.length}/6</span>
        </div>
      </div>

      {loading && <p className="text-sm text-stone">{s.carregant}</p>}

      {result && result.rows.length >= 2 && (
        <>
          {/* taula comparativa */}
          <div className="overflow-x-auto rounded-xl border border-line bg-card">
            <table className="w-full text-xs">
              <thead className="border-b border-line bg-sand text-left text-[10px] font-bold uppercase text-stone">
                <tr>
                  <th className="px-2 py-1.5">{s.colMunicipi}</th>
                  <th className="px-2 py-1.5">IOC</th>
                  <th className="px-2 py-1.5">{s.colBanda}</th>
                  <th className="px-2 py-1.5">{s.colConfianca}</th>
                  <th className="px-2 py-1.5">A</th>
                  <th className="px-2 py-1.5">B</th>
                  <th className="px-2 py-1.5">C</th>
                  <th className="px-2 py-1.5">D</th>
                  <th className="px-2 py-1.5">E</th>
                  <th className="px-2 py-1.5">F</th>
                  <th className="px-2 py-1.5">{s.colPreu}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.rows.map((r) => (
                  <tr key={r.code} className="hover:bg-sand cursor-pointer" onClick={() => openFitxa(r.code)}>
                    <td className="px-2 py-1.5 font-semibold text-pine">{r.muniName}</td>
                    <td className="px-2 py-1.5 font-bold">{r.ioc != null ? num1(r.ioc) : "—"}</td>
                    <td className="px-2 py-1.5">
                      <span
                        className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                        style={{ background: r.band ? bandColor(r.band) : "#b8b3aa" }}
                      >
                        {r.band ?? "—"}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">{Math.round(r.confidence * 100)} %</td>
                    <td className="px-2 py-1.5">{r.iocA != null ? num1(r.iocA) : "—"}</td>
                    <td className="px-2 py-1.5">{r.iocB != null ? num1(r.iocB) : "—"}</td>
                    <td className="px-2 py-1.5">{r.iocC != null ? num1(r.iocC) : "—"}</td>
                    <td className="px-2 py-1.5">{r.iocD != null ? num1(r.iocD) : "—"}</td>
                    <td className="px-2 py-1.5">{r.iocE != null ? num1(r.iocE) : "—"}</td>
                    <td className="px-2 py-1.5">{r.iocF != null ? num1(r.iocF) : "—"}</td>
                    <td className="px-2 py-1.5">
                      {r.meta?.rentEffective != null ? eur(r.meta.rentEffective, ca) : "—"}
                      {r.meta?.rentIsComarcaRef && <span className="text-stone"> *</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* conclusió basada en dades */}
          {result.conclusio && (
            <div className="rounded-xl border-2 border-pine bg-card p-4">
              <h3 className="text-sm font-bold text-pine flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-ember" />
                {s.compConclusio}
              </h3>
              <p className="mt-2 text-xs text-moss leading-relaxed">
                <b>{result.conclusio.topName}</b>{" "}
                {ca ? "encapçala la comparació" : "encabeza la comparación"} (IOC{" "}
                {result.conclusio.ioc != null ? num1(result.conclusio.ioc) : "—"},{" "}
                {ca ? "confiança" : "confianza"} {Math.round(result.conclusio.confianca * 100)} %)
                {result.conclusio.gaps.length > 0 &&
                  `. ${ca ? "Es diferencia sobretot en" : "Se diferencia sobre todo en"}: ${result.conclusio.gaps
                    .map((g) => `${letterLabels[g.letter] ?? g.letter} (${g.pct >= 0 ? "+" : ""}${num1(g.pct)})`)
                    .join(" · ")}.`}
                {result.conclusio.capDada > 0 &&
                  ` ${ca
                    ? `${result.conclusio.capDada} municipi(s) sense càlcul publicat.`
                    : `${result.conclusio.capDada} municipio(s) sin cálculo publicado.`}`}
                {ca
                  ? " La confiança indica quants pesos tenen dada; un municipi amb poca evidència no hauria de descartar-se només per l'IOC."
                  : " La confianza indica cuántos pesos tienen dato; un municipio con poca evidencia no debería descartarse solo por el IOC."}
              </p>
              <p className="mt-2 text-[10px] text-stone">{s.disclaimer}</p>
            </div>
          )}

          {/* senyals dels municipis comparats */}
          <details className="rounded-xl border border-line bg-card p-4">
            <summary className="text-sm font-bold text-pine cursor-pointer">{s.senyals}</summary>
            <div className="mt-3 space-y-3">
              {result.rows.map((r) => (
                <div key={r.code}>
                  <div className="text-xs font-bold text-pine">{r.muniName}</div>
                  <ul className="mt-1 space-y-0.5">
                    {r.signals.map((sig, i) => (
                      <li key={`${r.code}-${sig.code}-${i}`} className="text-xs text-moss">
                        · {renderSignal(sig, signalMeta ?? {}, locale)}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>

          <div className="flex items-center gap-3">
            <button
              onClick={() => void downloadPdf()}
              className="px-3 py-1.5 rounded-lg border border-line bg-card hover:bg-sand text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {s.informePdf}
            </button>
            <button
              onClick={() => void save()}
              className="px-3 py-1.5 rounded-lg border border-line bg-card hover:bg-sand text-xs font-bold"
            >
              {s.desar}
            </button>
            {savedMsg && <span className="text-xs text-green2 font-semibold">{savedMsg}</span>}
            {pdfMsg && <span className="text-xs text-ember3 font-semibold">{pdfMsg}</span>}
          </div>
        </>
      )}

      {codes.length < 2 && !loading && <p className="text-sm text-stone">{s.compBuida}</p>}
    </div>
  );
}

// ── Pestanya GUARDATS: municipis vigilats amb el seu IOC ────────────────────

function GuardatsTab({ rows, openFitxa }: { rows: RankRow[]; openFitxa: (code: string) => void }) {
  const { locale, navigate } = useApp();
  const ca = locale === "ca";
  const s = ca ? S.ca : S.es;
  const [favs, setFavs] = useState<Array<{ entityKey: string; municipalityCode: string | null; label: string | null }> | null>(null);

  useEffect(() => {
    const id = setTimeout(async () => {
      try {
        const res = await fetch("/api/favorites");
        const d = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(d.favorites)) {
          setFavs(d.favorites as Array<{ entityKey: string; municipalityCode: string | null; label: string | null }>);
        } else {
          setFavs([]);
        }
      } catch {
        setFavs([]);
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const muniFavs = (favs ?? []).filter((f) => f.entityKey?.startsWith("MUNI:") && f.municipalityCode);
  const withIoc = muniFavs
    .map((f) => ({ fav: f, row: rows.find((r) => r.code === f.municipalityCode) ?? null }))
    .filter((x) => x.row != null);

  return (
    <div className="mt-4 space-y-4">
      <p className="text-xs text-stone">{s.guardatsIntro}</p>
      {favs === null && <p className="text-sm text-stone">{s.carregant}</p>}
      {favs != null && withIoc.length === 0 && (
        <div className="rounded-xl border border-line bg-card p-4 text-sm text-stone space-y-2">
          <p>{s.guardatsBuits}</p>
          <button onClick={() => navigate("/panell?tab=observatori")} className="text-pine underline text-xs">
            {s.anarObservatori}
          </button>
        </div>
      )}
      {withIoc.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-line bg-card">
          <table className="w-full text-xs">
            <thead className="border-b border-line bg-sand text-left text-[10px] font-bold uppercase text-stone">
              <tr>
                <th className="px-2 py-1.5">{s.colMunicipi}</th>
                <th className="px-2 py-1.5">IOC</th>
                <th className="px-2 py-1.5">{s.colBanda}</th>
                <th className="px-2 py-1.5">{s.colConfianca}</th>
                <th className="px-2 py-1.5">{s.colPreu}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {withIoc.map(({ fav, row }) => (
                <tr key={fav.entityKey} className="hover:bg-sand cursor-pointer" onClick={() => openFitxa(fav.municipalityCode as string)}>
                  <td className="px-2 py-1.5 font-semibold text-pine">{row?.name ?? fav.label ?? fav.municipalityCode}</td>
                  <td className="px-2 py-1.5 font-bold">{row?.ioc != null ? num1(row.ioc) : "—"}</td>
                  <td className="px-2 py-1.5">
                    <span
                      className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                      style={{ background: row?.band ? bandColor(row.band) : "#b8b3aa" }}
                    >
                      {row?.band ?? "—"}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">{row ? Math.round(row.confidence * 100) : "—"} %</td>
                  <td className="px-2 py-1.5">
                    {row?.rentEffective != null ? (
                      <>
                        {eur(row.rentEffective, ca)}
                        {row.rentIsComarcaRef && <span className="text-stone"> *</span>}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-stone">
        {s.gestiona} ·{" "}
        <button onClick={() => navigate("/panell?tab=observatori")} className="text-pine underline">
          {s.anarObservatori}
        </button>
      </p>
    </div>
  );
}
