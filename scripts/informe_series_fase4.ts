/**
 * Fase 4 «Eines del llogater» — INFORME de sèries per municipi (sense cap
 * canvi de codi de l'app). Analitza la BD real: quines sèries hi ha, quants
 * municipis en tenen, longitud i rang d'anys.
 * Ús: DATABASE_URL=... bun scripts/informe_series_fase4.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function parseJson(v: string | null): Record<string, number> {
  if (!v) return {};
  try {
    const o = JSON.parse(v);
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
}

async function main() {
  const muns = await db.municipality.findMany({
    select: {
      code: true, name: true, rentHistory: true, rentLatest: true,
      rentPeriod: true, rentSource: true, comarcaRefHistory: true,
      contractsLatest: true, isTense: true,
    },
  });
  const total = muns.length;
  const ambRentLatest = muns.filter((m) => m.rentLatest != null).length;
  const ambHistoria = muns.filter((m) => Object.keys(parseJson(m.rentHistory)).length > 0);
  const ambComarca = muns.filter((m) => Object.keys(parseJson(m.comarcaRefHistory)).length > 0);
  const ambContracts = muns.filter((m) => (m.contractsLatest ?? 0) > 0);

  // longitud de les sèries i rang d'anys (només anys de 4 dígits)
  const anysTots = new Set<string>();
  let sumaLong = 0;
  const longituts: number[] = [];
  for (const m of ambHistoria) {
    const anys = Object.keys(parseJson(m.rentHistory)).filter((y) => /^\d{4}$/.test(y)).sort();
    anys.forEach((y) => anysTots.add(y));
    longituts.push(anys.length);
    sumaLong += anys.length;
  }
  longituts.sort((a, b) => a - b);
  const mediana = longituts.length ? longituts[Math.floor(longituts.length / 2)] : 0;
  const minLong = longituts[0] ?? 0;
  const maxLong = longituts[longituts.length - 1] ?? 0;
  const anysOrdenats = [...anysTots].sort();
  const primerAny = anysOrdenats[0] ?? "—";
  const darrerAny = anysOrdenats[anysOrdenats.length - 1] ?? "—";
  const ambSerieLlarga = longituts.filter((l) => l >= 10).length;

  // fonts de renda vigents
  const fonts: Record<string, number> = {};
  for (const m of muns) {
    const f = m.rentSource ?? "null";
    fonts[f] = (fonts[f] ?? 0) + 1;
  }

  // % de lloguer (RentalShareObservation): l'any ve de incasolPeriod ("2025",
  // "2026-T1"...) o del component D:<any> de referenceKey; "C2021" = cens.
  const flujo = await db.rentalShareObservation.findMany({
    select: { municipalityCode: true, referenceKey: true, incasolPeriod: true, rentalPercentage: true },
  });
  const anyDe = (o: { referenceKey: string; incasolPeriod: string | null }): string | null => {
    const m = /(\d{4})/.exec(o.incasolPeriod ?? "") ?? /D:(\d{4})/.exec(o.referenceKey);
    return m ? m[1] : null;
  };
  const muniFlujo = new Map<string, Set<string>>();
  const muniFlujoPct = new Map<string, Set<string>>();
  for (const o of flujo) {
    const any = anyDe(o);
    if (!any) continue;
    const s = muniFlujo.get(o.municipalityCode) ?? new Set<string>();
    s.add(any);
    muniFlujo.set(o.municipalityCode, s);
    if (o.rentalPercentage != null) {
      const sp = muniFlujoPct.get(o.municipalityCode) ?? new Set<string>();
      sp.add(any);
      muniFlujoPct.set(o.municipalityCode, sp);
    }
  }
  const ambFlujoSerie = [...muniFlujo.values()].filter((s) => s.size >= 2).length;
  const ambFlujoPctSerie = [...muniFlujoPct.values()].filter((s) => s.size >= 2).length;
  const anysFlujo = [...new Set([...muniFlujo.values()].flatMap((s) => [...s]))].sort();

  // inventari StatObservation per variable+geoLevel (el model real de les
  // sèries: INCASOL_CONTRACTES_PERIODE, POB_TOTAL, IPVA, renda...)
  const stats = await db.statObservation.findMany({
    select: { variable: true, geoLevel: true, geoCode: true, period: true, value: true },
  });
  const statClau = new Map<string, Map<string, Set<string>>>(); // clau -> geoCode -> períodes
  const statAmbValor = new Map<string, number>();
  for (const o of stats) {
    const clau = `${o.variable}|${o.geoLevel}`;
    const munis = statClau.get(clau) ?? new Map<string, Set<string>>();
    const s = munis.get(o.geoCode) ?? new Set<string>();
    s.add(o.period);
    munis.set(o.geoCode, s);
    statClau.set(clau, munis);
    if (o.value != null) statAmbValor.set(clau, (statAmbValor.get(clau) ?? 0) + 1);
  }
  const statResum = [...statClau.entries()]
    .map(([clau, munis]) => {
      const [variable, geoLevel] = clau.split("|");
      const longituts = [...munis.values()].map((s) => s.size).sort((a, b) => a - b);
      return {
        variable,
        geoLevel,
        municipis: munis.size,
        observacions: longituts.reduce((a, b) => a + b, 0),
        ambValor: statAmbValor.get(clau) ?? 0,
        municipisAmbSerieDe2: longituts.filter((l) => l >= 2).length,
        longMax: longituts[longituts.length - 1] ?? 0,
      };
    })
    .sort((a, b) => b.observacions - a.observacions);

  console.log(JSON.stringify({
    totalMunicipis: total,
    rentLatest: ambRentLatest,
    ambRentHistory: ambHistoria.length,
    ambComarcaRefHistory: ambComarca.length,
    ambContractsLatest: ambContracts.length,
    fonts,
    serie: {
      anys: `${primerAny} → ${darrerAny}`,
      numAnysDistints: anysTots.size,
      longitud: { min: minLong, mediana, max: maxLong },
      ambSerieDe10AnysOMes: ambSerieLlarga,
      mitjanaAnys: (sumaLong / Math.max(1, ambHistoria.length)).toFixed(1),
    },
    percentatgeLloguer: {
      observacions: flujo.length,
      municipisAmbSerieDe2AnysOMes: ambFlujoSerie,
      municipisAmbPctCalculatDe2AnysOMes: ambFlujoPctSerie,
      municipisAmbPctCalculat: muniFlujoPct.size,
      anys: `${anysFlujo[0] ?? "—"} → ${anysFlujo[anysFlujo.length - 1] ?? "—"} (${anysFlujo.length} anys)`,
    },
    statSeries: statResum,
    tensats: muns.filter((m) => m.isTense).length,
  }, null, 2));
}

main().finally(() => db.$disconnect());
