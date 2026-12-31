/**
 * Fase 2 «Eines del llogater» — «Quant he pagat de més?»
 *
 * Funció PURA: diferència mensual × mesos complets, MAI negativa, SENS
 * interessos (regles de l'encàrrec). Si la renta màxima va canviar dins
 * del període, l'usuari pot afegir trams (cada tram amb la seva parella
 * renta pagada / renta màxima i el seu rang de mesos).
 *
 * Els mesos són complets i INCLUSIUS: de 2026-07 a 2026-12 són 6 mesos.
 * Això fa que el cas de test de l'encàrrec (950 − 918 durant 6 mesos =
 * 192 €) sigui directament (950 − 918) × 6.
 */

export interface TramExces {
  /** Renta pagada per l'usuari en aquest tram (€/mes). */
  rentaPagada: number;
  /** Renta màxima coneguda en aquest tram (€/mes). */
  rentaMaxima: number;
  /** Mes inicial del tram («YYYY-MM»). */
  mesInici: string;
  /** Mes final del tram, inclòs («YYYY-MM»). */
  mesFi: string;
}

export interface DetallTram {
  /** Mesos complets del tram (0 si el rang és buit o invàlid). */
  mesos: number;
  /** Diferència mensual (mai negativa). */
  diferencia: number;
  /** Diferència × mesos (mai negativa). */
  exces: number;
}

export interface ResultatExces {
  /** Suma dels excessos de tots els trams (€). */
  total: number;
  detalls: DetallTram[];
}

const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Mesos complets entre dos mesos «YYYY-MM», inclusius. 0 si són invàlids
 *  o el final és anterior a l'inici. */
export function mesosComplets(mesInici: string, mesFi: string): number {
  if (!MES_RE.test(mesInici) || !MES_RE.test(mesFi)) return 0;
  const [y1, m1] = mesInici.split("-").map(Number);
  const [y2, m2] = mesFi.split("-").map(Number);
  const n = (y2 - y1) * 12 + (m2 - m1) + 1;
  return n > 0 ? n : 0;
}

/** Càlcul del total pagat de més amb suport de trams. Les entrades
 *  invàlides (valors no numèrics, mesos invertits…) no exploten: el tram
 *  es compta com a buit (mesos 0). */
export function calculaExces(trams: TramExces[]): ResultatExces {
  const detalls: DetallTram[] = trams.map((t) => {
    const mesos = mesosComplets(t.mesInici, t.mesFi);
    const pagada = Number(t.rentaPagada);
    const maxima = Number(t.rentaMaxima);
    const numsOK = Number.isFinite(pagada) && Number.isFinite(maxima) && pagada > 0 && maxima > 0;
    if (mesos === 0 || !numsOK) return { mesos, diferencia: 0, exces: 0 };
    const diferencia = round2(Math.max(0, pagada - maxima));
    return { mesos, diferencia, exces: round2(diferencia * mesos) };
  });
  const total = round2(detalls.reduce((acc, d) => acc + d.exces, 0));
  return { total, detalls };
}
