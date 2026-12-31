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

  // flujo de contractes (RentalShareObservation)
  const flujo = await db.rentalShareObservation.findMany({
    select: { geoCode: true, period: true },
  });
  const muniFlujo = new Map<string, Set<string>>();
  for (const o of flujo) {
    if (!/^\d{4}$/.test(o.period)) continue;
    const s = muniFlujo.get(o.geoCode) ?? new Set<string>();
    s.add(o.period);
    muniFlujo.set(o.geoCode, s);
  }
  const ambFlujoSerie = [...muniFlujo.values()].filter((s) => s.size >= 2).length;
  const anysFlujo = [...new Set(flujo.map((f) => f.period).filter((p) => /^\d{4}$/.test(p)))].sort();

  // població (StatObservation POB_TOTAL muni)
  const pob = await db.statObservation.findMany({
    where: { variable: "POB_TOTAL", geoLevel: "MUNI" },
    select: { geoCode: true, period: true },
  });
  const muniPob = new Map<string, Set<string>>();
  for (const o of pob) {
    const s = muniPob.get(o.geoCode) ?? new Set<string>();
    s.add(o.period);
    muniPob.set(o.geoCode, s);
  }
  const ambPobSerie = [...muniPob.values()].filter((s) => s.size >= 2).length;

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
    flujoContractes: {
      observacions: flujo.length,
      municipisAmbSerieDe2AnysOMes: ambFlujoSerie,
      anys: `${anysFlujo[0] ?? "—"} → ${anysFlujo[anysFlujo.length - 1] ?? "—"} (${anysFlujo.length} anys)`,
    },
    poblacio: { municipisAmbSerieDe2AnysOMes: ambPobSerie },
    tensats: muns.filter((m) => m.isTense).length,
  }, null, 2));
}

main().finally(() => db.$disconnect());
