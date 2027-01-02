"use client";

/**
 * v92 — Simulador d'inversió inmobiliaria (mòdul PRO, /#/simulador).
 *
 * Mostra aprovada per Marc (muestra.jpg) amb les dues parts:
 *  1) LA CALCULADORA INTERACTIVA — 4 inputs (preu de compra, renta mensual,
 *     despeses anuals, inversió en reforma) i 2 resultats en verd (yield
 *     bruta i neta), amb «Restableix l'exemple» (valors exactes de la mostra:
 *     180.000 / 950 / 1.800 / 10.000 → 6,00 % / 5,05 %). El càlcul és
 *     INSTANT al client amb la MATEIXA funció pura que el servidor
 *     (yieldCalc de @/lib/simulador-inversio): el que es veu és el que és.
 *  2) LA CONNEXIÓ AMB LES DADES PREUREAL (els 5 passos de la mostra) —
 *     tria el municipi → la renta REGISTRADA oficial (fiances Incasòl,
 *     amb període i variació interanual) autoomple la renta → yield de
 *     referència → comparativa amb altres municipis (mateixa inversió,
 *     renta oficial de cadascun, fins a 6 com el comparador).
 *
 * Gating (patró ValuationPanel): el client NO decideix res — la UI mostra
 * el candau per al pla Gratuït i les dades oficials/exclusives només surten
 * de POST /api/simulador, que exigeix sessió verificada + flag
 * simuladorInversio del pla (Pro Agents). La calculadora manual és
 * aritmètica pura a l'estat del component (res no s'envia ni es desa:
 * CAP escriptura a la BD, restricció de l'encàrrec).
 */

import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/app-context";
import { useUserPlan } from "@/hooks/use-user-plan";
import { Calculator, Lock, MapPin, RotateCcw, TrendingUp, TrendingDown, X, Plus, Info } from "lucide-react";
import { yieldCalc, EXAMPLE, MAX_COMPARE, type CompareRow } from "@/lib/simulador-inversio";

const S = {
  ca: {
    titol: "Simulador d'inversió inmobiliària",
    intro:
      "Calcula la rendibilitat bruta i neta d'un invers inmobiliari: el preu de compra, la reforma i la renta que pots cobrar. En triar un municipi, la renta s'omple amb la mitjana REGISTRADA oficialment (fiances Incasòl).",
    inputPreu: "Preu de compra (€)",
    inputRenta: "Renta mensual estimada (€)",
    inputDespeses: "Despeses anuals (€)",
    inputReforma: "Inversió en reforma (€)",
    inputMuni: "Municipi (renta registrada oficial)",
    inputMuniPh: "Cerca un municipi…",
    rentaOficial: "Renta registrada oficial",
    rentaComarca: "Referència de comarca (estimació)",
    variacio: "variació interanual",
    contractes: "contractes registrats",
    invertit: "Inversió total",
    rentaAny: "Renta anual",
    netaAny: "Renda neta anual",
    bruta: "Yield bruta",
    neta: "Yield neta",
    reset: "Restableix l'exemple",
    exemple: "Exemple interactiu: les dades són hipotètiques i no constitueixen una valoració.",
    simpl: "La yield neta només descuenta les despeses anuals introduïdes: no inclou impostos, finançament, períodes de vacant ni altres costos.",
    comFunciona: "Com es connecta amb les dades de Preureal",
    passos: [
      "Tria un municipi.",
      "Preureal mostra la renta mitjana registrada i la seva variació.",
      "Introdueix el preu de compra de l'inmueble (i la reforma, si n'hi ha).",
      "Preureal calcula la yield de referència amb la renta registrada.",
      "Compara el resultat amb altres municipis: la mateixa inversió, la renta oficial de cadascun.",
    ],
    compTitol: "Comparativa per municipis",
    compIntro: "La mateixa inversió i despeses, amb la renta REGISTRADA de cada municipi. Fins a 6.",
    compBuida: "Afegeix municipis des del cercador de dalt per comparar la yield de referència.",
    compMun: "Municipi",
    compRenta: "Renta registrada",
    compBruta: "Yield bruta",
    compNeta: "Yield neta",
    compVar: "Variació",
    compSenseDada: "Sense dada oficial",
    afegeixComp: "Afegeix a la comparativa",
    errorXarxa: "Error de xarxa. Torna-ho a provar.",
    error403: "El simulador amb dades oficials és per al pla Pro Agents.",
    error422: "Aquest municipi no té dada oficial de renta: introdueix la renta a mà per simular igualment.",
    paywall:
      "Amb Pro Agents: simula la rendibilitat del teu invers inmobiliari amb la renta REGISTRADA oficialment (fiances Incasòl) de qualsevol municipi de Catalunya i compara la yield de referència entre municipis.",
    veurePlans: "Veure plans",
    zonaTensada: "zona de mercat residencial tensionat",
  },
  es: {
    titol: "Simulador de inversión inmobiliaria",
    intro:
      "Calcula la rentabilidad bruta y neta de una inversión inmobiliaria: el precio de compra, la reforma y la renta que puedes cobrar. Al elegir un municipio, la renta se rellena con la media REGISTRADA oficialmente (fianzas Incasòl).",
    inputPreu: "Precio de compra (€)",
    inputRenta: "Renta mensual estimada (€)",
    inputDespeses: "Gastos anuales (€)",
    inputReforma: "Inversión en reforma (€)",
    inputMuni: "Municipio (renta registrada oficial)",
    inputMuniPh: "Busca un municipio…",
    rentaOficial: "Renta registrada oficial",
    rentaComarca: "Referencia de comarca (estimación)",
    variacio: "variación interanual",
    contractes: "contratos registrados",
    invertit: "Inversión total",
    rentaAny: "Renta anual",
    netaAny: "Renta neta anual",
    bruta: "Yield bruta",
    neta: "Yield neta",
    reset: "Restablece el ejemplo",
    exemple: "Ejemplo interactivo: los datos son hipotéticos y no constituyen una valoración.",
    simpl: "La yield neta solo descuenta los gastos anuales introducidos: no incluye impuestos, financiación, períodos de vacante ni otros costos.",
    comFunciona: "Cómo se conecta con los datos de Preureal",
    passos: [
      "Elige un municipio.",
      "Preureal muestra la renta media registrada y su variación.",
      "Introduce el precio de compra del inmueble (y la reforma, si la hay).",
      "Preureal calcula la yield de referencia con la renta registrada.",
      "Compara el resultado con otros municipios: la misma inversión, la renta oficial de cada uno.",
    ],
    compTitol: "Comparativa por municipios",
    compIntro: "La misma inversión y gastos, con la renta REGISTRADA de cada municipio. Hasta 6.",
    compBuida: "Añade municipios desde el buscador de arriba para comparar la yield de referencia.",
    compMun: "Municipio",
    compRenta: "Renta registrada",
    compBruta: "Yield bruta",
    compNeta: "Yield neta",
    compVar: "Variación",
    compSenseDada: "Sin dato oficial",
    afegeixComp: "Añadir a la comparativa",
    errorXarxa: "Error de red. Inténtalo de nuevo.",
    error403: "El simulador con datos oficiales es para el plan Pro Agents.",
    error422: "Este municipio no tiene dato oficial de renta: introduce la renta a mano para simular igualmente.",
    paywall:
      "Con Pro Agents: simula la rentabilidad de tu inversión inmobiliaria con la renta REGISTRADA oficialmente (fianzas Incasòl) de cualquier municipio de Cataluña y compara la yield de referencia entre municipios.",
    veurePlans: "Ver planes",
    zonaTensada: "zona de mercado residencial tensionado",
  },
} as const;

interface MuniCandidate {
  code: string;
  name: string;
  comarca: string | null;
  rentLatest: number | null;
}

interface MuniContext {
  code: string;
  name: string;
  rent: number | null;
  rentPeriod: string | null;
  isComarcaRef: boolean;
  variationPct: number | null;
  contracts: number | null;
  isTense: boolean;
}

const eur = (v: number, ca: boolean): string =>
  v.toLocaleString(ca ? "ca-ES" : "es-ES", { maximumFractionDigits: 0 }) + " €";
const pct = (v: number): string => `${v.toFixed(2).replace(".", ",")} %`;
const pct1 = (v: number): string => `${v > 0 ? "+" : ""}${v.toFixed(1).replace(".", ",")} %`;

/** Inputs numèrics: només dígits (el punt decimal no fa falta: són euros sencers). */
const digits = (s: string): string => s.replace(/[^\d]/g, "").slice(0, 9);

export default function SimuladorView() {
  const { locale, navigate } = useApp();
  const ca = locale === "ca";
  const s = ca ? S.ca : S.es;
  const { hasProAgentsAccess, loading: planLoading } = useUserPlan();

  // ── inputs de la calculadora (per defecte: l'exemple de la mostra) ──
  const [purchasePrice, setPurchasePrice] = useState(String(EXAMPLE.purchasePrice));
  const [monthlyRent, setMonthlyRent] = useState(String(EXAMPLE.monthlyRent));
  const [annualExpenses, setAnnualExpenses] = useState(String(EXAMPLE.annualExpenses));
  const [renovation, setRenovation] = useState(String(EXAMPLE.renovation));

  // ── selector de municipi (mode dada oficial) ──
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<MuniCandidate[]>([]);
  const [muni, setMuni] = useState<MuniContext | null>(null);
  const [muniError, setMuniError] = useState<string | null>(null);

  // ── comparativa (mateixa inversió, renta oficial de cada municipi) ──
  const [compareCodes, setCompareCodes] = useState<string[]>([]);
  const [comparison, setComparison] = useState<CompareRow[] | null>(null);

  // càlcul INSTANT (mateixa funció pura que el servidor)
  const calc = useMemo(
    () =>
      yieldCalc({
        purchasePrice: Number(purchasePrice) || 0,
        monthlyRent: Number(monthlyRent) || 0,
        renovation: Number(renovation) || 0,
        annualExpenses: Number(annualExpenses) || 0,
      }),
    [purchasePrice, monthlyRent, renovation, annualExpenses],
  );

  // ── cerca de municipis (debounce 220 ms, mateixa crida que el comparador) ──
  // lint v2: setCandidates mai és síncron dins de l'efecte — sempre a la
  // continuació asíncrona del setTimeout (regla react-hooks/set-state-in-effect)
  useEffect(() => {
    const q = query.trim();
    const id = setTimeout(async () => {
      if (q.length < 2) {
        setCandidates([]);
        return;
      }
      try {
        const res = await fetch(`/api/municipalities?q=${encodeURIComponent(q)}&limit=6`);
        const d = await res.json();
        setCandidates((d.municipalities || []).map((m: Record<string, unknown>) => ({
          code: String(m.code),
          name: String(m.name),
          comarca: (m.comarca as string | null) ?? null,
          rentLatest: (m.rentLatest as number | null) ?? null,
        })));
      } catch {
        setCandidates([]);
      }
    }, 220);
    return () => clearTimeout(id);
  }, [query]);

  // ── POST /api/simulador: dades oficials del municipi triat ──
  const selectMuni = async (c: MuniCandidate): Promise<void> => {
    setQuery("");
    setCandidates([]);
    setMuniError(null);
    setMuni(null);
    try {
      const res = await fetch("/api/simulador", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          municipalityCode: c.code,
          purchasePrice: Number(purchasePrice) || EXAMPLE.purchasePrice,
          renovation: Number(renovation) || 0,
          annualExpenses: Number(annualExpenses) || 0,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.rent?.value != null) {
        // la renta REGISTRADA autoomple el camp (editable després, com la mostra)
        setMonthlyRent(String(Math.round(d.rent.value)));
        setMuni({
          code: String(d.municipality?.code ?? c.code),
          name: String(d.municipality?.name ?? c.name),
          rent: d.rent.value,
          rentPeriod: d.municipality?.rentPeriod ?? null,
          isComarcaRef: Boolean(d.rent.isComarcaRef),
          variationPct: d.municipality?.variationPct ?? null,
          contracts: d.municipality?.contracts ?? null,
          isTense: Boolean(d.municipality?.isTense),
        });
        if (!compareCodes.includes(c.code)) setCompareCodes((prev) => [...prev, c.code].slice(0, MAX_COMPARE));
      } else if (res.status === 422) {
        setMuniError(s.error422);
      } else if (res.status === 403) {
        setMuniError(s.error403);
      } else {
        setMuniError(s.errorXarxa);
      }
    } catch {
      setMuniError(s.errorXarxa);
    }
  };

  // ── comparativa: refresca en afegir/treure municipis (debounce 500 ms) ──
  // lint v2: setComparison mai és síncron dins de l'efecte — sempre a la
  // continuació asíncrona del setTimeout (regla react-hooks/set-state-in-effect)
  useEffect(() => {
    const id = setTimeout(async () => {
      if (compareCodes.length === 0) {
        setComparison(null);
        return;
      }
      try {
        const res = await fetch("/api/simulador", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            municipalityCode: muni?.code ?? compareCodes[0],
            purchasePrice: Number(purchasePrice) || EXAMPLE.purchasePrice,
            renovation: Number(renovation) || 0,
            annualExpenses: Number(annualExpenses) || 0,
            compareCodes,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(d.comparison)) {
          setComparison(d.comparison as CompareRow[]);
        } else {
          setComparison(null);
        }
      } catch {
        setComparison(null);
      }
    }, 500);
    return () => clearTimeout(id);
  }, [compareCodes.join("|")]);

  const addCompare = (c: MuniCandidate): void => {
    setCompareCodes((prev) =>
      prev.includes(c.code) || prev.length >= MAX_COMPARE ? prev : [...prev, c.code],
    );
  };
  const removeCompare = (code: string): void => {
    setCompareCodes((prev) => prev.filter((c) => c !== code));
  };

  const resetExample = (): void => {
    setPurchasePrice(String(EXAMPLE.purchasePrice));
    setMonthlyRent(String(EXAMPLE.monthlyRent));
    setAnnualExpenses(String(EXAMPLE.annualExpenses));
    setRenovation(String(EXAMPLE.renovation));
  };

  const labelCls = "text-[10px] font-semibold text-stone uppercase";
  const inputCls =
    "mt-0.5 w-full rounded-lg border border-line px-2 py-1.5 text-sm bg-card focus:outline-none focus:border-ember";

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 w-full">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-pine">{s.titol}</h1>
        <p className="mt-2 text-moss text-sm leading-relaxed">{s.intro}</p>
      </div>

      {planLoading ? null : !hasProAgentsAccess ? (
        /* Candau PRO (patró ValurationPanel): el client mai decideix */
        <div className="mt-8 rounded-xl border border-amberline2 bg-ambersoft2 p-4 flex items-center gap-3">
          <Lock className="w-5 h-5 text-ember3 shrink-0" />
          <p className="text-sm text-amberdark flex-1">{s.paywall}</p>
          <button
            onClick={() => navigate("/preus")}
            className="px-3 py-1.5 rounded-lg bg-ember text-white text-xs font-bold shrink-0 hover:bg-ember2"
          >
            {s.veurePlans}
          </button>
        </div>
      ) : (
        <>
          {/* ── calculadora + resultats ── */}
          <div className="mt-8 grid md:grid-cols-2 gap-5 items-start">
            <div className="rounded-xl border-2 border-pine p-4 space-y-3 bg-card">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-ember" />
                <div className="font-bold text-pine text-sm">{s.titol}</div>
              </div>

              {/* selector de municipi: renta registrada oficial */}
              <div>
                <span className={labelCls}>{s.inputMuni}</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={s.inputMuniPh}
                  className={inputCls}
                  autoComplete="off"
                />
                {candidates.length > 0 && (
                  <div className="mt-1 rounded-lg border border-line bg-card overflow-hidden divide-y divide-line">
                    {candidates.map((c) => (
                      <div key={c.code} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                        <button
                          onClick={() => void selectMuni(c)}
                          className="flex-1 text-left hover:bg-sand px-1 py-0.5 rounded"
                        >
                          <span className="font-semibold">{c.name}</span>
                          {c.comarca && <span className="text-stone"> · {c.comarca}</span>}
                          {c.rentLatest != null && (
                            <span className="text-stone"> · {eur(c.rentLatest, ca)}/mes</span>
                          )}
                        </button>
                        <button
                          onClick={() => addCompare(c)}
                          disabled={compareCodes.includes(c.code) || compareCodes.length >= MAX_COMPARE}
                          title={s.afegeixComp}
                          className="p-1 rounded hover:bg-sand disabled:opacity-30"
                        >
                          <Plus className="w-3.5 h-3.5 text-moss" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* targeta del municipi triat: la dada oficial del pas 2 */}
              {muni && (
                <div className="rounded-lg bg-cream border border-line p-2.5 text-xs space-y-1">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-pine mt-0.5 shrink-0" />
                    <div className="flex-1">
                      <span className="font-bold text-pine">{muni.name}</span>
                      {muni.rent != null && (
                        <span>
                          {" · "}
                          {muni.isComarcaRef ? s.rentaComarca : s.rentaOficial}:{" "}
                          <span className="font-bold">{eur(muni.rent, ca)}/mes</span>
                          {muni.rentPeriod && <span className="text-stone"> ({muni.rentPeriod})</span>}
                        </span>
                      )}
                      {muni.variationPct != null && (
                        <span className="ml-1 font-semibold inline-flex items-center gap-0.5">
                          {muni.variationPct >= 0 ? (
                            <TrendingUp className="w-3 h-3 text-green2" />
                          ) : (
                            <TrendingDown className="w-3 h-3 text-ember3" />
                          )}
                          {pct1(muni.variationPct)} {s.variacio}
                        </span>
                      )}
                      {muni.contracts != null && (
                        <span className="text-stone">
                          {" · "}
                          {muni.contracts.toLocaleString(ca ? "ca-ES" : "es-ES")} {s.contractes}
                        </span>
                      )}
                      {muni.isTense && (
                        <span className="block text-[10px] font-semibold text-amberdark mt-0.5">
                          {s.zonaTensada}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {muniError && (
                <div className="rounded-lg border border-amberline2 bg-ambersoft2 p-2.5 text-xs text-amberdark">
                  {muniError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className={labelCls}>{s.inputPreu}</span>
                  <input
                    inputMode="numeric"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(digits(e.target.value))}
                    className={inputCls}
                  />
                </label>
                <label className="block">
                  <span className={labelCls}>{s.inputRenta}</span>
                  <input
                    inputMode="numeric"
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(digits(e.target.value))}
                    className={inputCls}
                  />
                </label>
                <label className="block">
                  <span className={labelCls}>{s.inputDespeses}</span>
                  <input
                    inputMode="numeric"
                    value={annualExpenses}
                    onChange={(e) => setAnnualExpenses(digits(e.target.value))}
                    className={inputCls}
                  />
                </label>
                <label className="block">
                  <span className={labelCls}>{s.inputReforma}</span>
                  <input
                    inputMode="numeric"
                    value={renovation}
                    onChange={(e) => setRenovation(digits(e.target.value))}
                    className={inputCls}
                  />
                </label>
              </div>

              <button
                onClick={resetExample}
                className="w-full rounded-lg border border-line py-1.5 text-xs font-semibold text-moss hover:bg-sand flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {s.reset}
              </button>
            </div>

            {/* resultats: els dos números verds de la mostra */}
            <div className="rounded-xl border border-line bg-card p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-cream border border-line p-3 text-center">
                  <div className="text-[10px] font-semibold text-stone uppercase">{s.bruta}</div>
                  <div className="text-3xl font-extrabold text-green2 mt-1">{pct(calc.grossYieldPct)}</div>
                </div>
                <div className="rounded-lg bg-cream border border-line p-3 text-center">
                  <div className="text-[10px] font-semibold text-stone uppercase">{s.neta}</div>
                  <div className="text-3xl font-extrabold text-green2 mt-1">{pct(calc.netYieldPct)}</div>
                </div>
              </div>
              <dl className="text-xs divide-y divide-line rounded-lg border border-line">
                <div className="flex justify-between px-2.5 py-1.5">
                  <dt className="text-stone">{s.invertit}</dt>
                  <dd className="font-semibold">{eur(calc.totalInvestment, ca)}</dd>
                </div>
                <div className="flex justify-between px-2.5 py-1.5">
                  <dt className="text-stone">{s.rentaAny}</dt>
                  <dd className="font-semibold">{eur(calc.annualRent, ca)}</dd>
                </div>
                <div className="flex justify-between px-2.5 py-1.5">
                  <dt className="text-stone">{s.netaAny}</dt>
                  <dd className="font-semibold">{eur(calc.annualNetIncome, ca)}</dd>
                </div>
              </dl>
              <div className="text-[10px] text-stone space-y-1.5">
                <p className="flex gap-1.5">
                  <Info className="w-3 h-3 shrink-0 mt-0.5" />
                  {s.exemple}
                </p>
                <p className="pl-4.5">{s.simpl}</p>
              </div>
            </div>
          </div>

          {/* ── comparativa per municipis (pas 5 de la mostra) ── */}
          <div className="mt-8 rounded-xl border border-line bg-card p-4">
            <h2 className="text-sm font-bold text-pine">{s.compTitol}</h2>
            <p className="text-xs text-stone mt-0.5">{s.compIntro}</p>
            {compareCodes.length === 0 ? (
              <p className="mt-3 text-xs text-stone">{s.compBuida}</p>
            ) : (
              <>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {compareCodes.map((c) => {
                    const row = comparison?.find((r) => r.code === c);
                    return (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 rounded-full border border-line bg-cream px-2 py-0.5 text-[11px] font-semibold"
                      >
                        {row?.name ?? c}
                        <button onClick={() => removeCompare(c)} aria-label={c} className="hover:text-ember3">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="text-left text-[10px] uppercase text-stone border-b border-line">
                        <th className="py-1.5 pr-2 font-semibold">{s.compMun}</th>
                        <th className="py-1.5 pr-2 font-semibold text-right">{s.compRenta}</th>
                        <th className="py-1.5 pr-2 font-semibold text-right">{s.compBruta}</th>
                        <th className="py-1.5 pr-2 font-semibold text-right">{s.compNeta}</th>
                        <th className="py-1.5 font-semibold text-right">{s.compVar}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(comparison ?? []).map((r) => (
                        <tr key={r.code} className="border-b border-line/60">
                          <td className="py-1.5 pr-2 font-semibold">
                            {r.name}
                            {r.isTense && (
                              <span className="ml-1 text-[9px] font-bold text-amberdark" title={s.zonaTensada}>
                                ZMRT
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 pr-2 text-right">
                            {r.rent != null ? (
                              <>
                                {eur(r.rent, ca)}/mes
                                {r.isComarcaRef && <span className="text-[9px] text-stone"> ~</span>}
                              </>
                            ) : (
                              <span className="text-stone">{s.compSenseDada}</span>
                            )}
                          </td>
                          <td className="py-1.5 pr-2 text-right font-bold text-green2">
                            {r.grossYieldPct != null ? pct(r.grossYieldPct) : "—"}
                          </td>
                          <td className="py-1.5 pr-2 text-right font-bold text-green2">
                            {r.netYieldPct != null ? pct(r.netYieldPct) : "—"}
                          </td>
                          <td className="py-1.5 text-right">
                            {r.variationPct != null ? (
                              <span className={r.variationPct >= 0 ? "text-green2" : "text-ember3"}>
                                {pct1(r.variationPct)}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* ── com funciona: els 5 passos de la mostra ── */}
      <div className="mt-10 max-w-2xl">
        <h2 className="text-lg font-bold text-pine">{s.comFunciona}</h2>
        <ol className="mt-3 space-y-2">
          {s.passos.map((p, i) => (
            <li key={i} className="flex gap-2.5 text-sm text-moss">
              <span className="w-5 h-5 shrink-0 rounded-full bg-pine text-white text-[11px] font-bold flex items-center justify-center">
                {i + 1}
              </span>
              <span className="leading-relaxed">{p}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
