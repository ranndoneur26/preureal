/**
 * Fase 1 «Eines del llogater» — «Em poden apujar el lloguer?»
 *
 * Funció PURA (sense DOM ni servidor): el navegador la crida amb les entrades
 * de l'usuari i res no s'envia al servidor ni es desa (regla de l'encàrrec).
 *
 * Font ÚNICA de les regles: NORM_FACTS i IRAV_MONTHLY de src/lib/analitza.ts
 * (reutilitzats, mai duplicats — regla de l'encàrrec). Els límits legals són
 * els verificats a v79/v82:
 *  - RDL 29/2026, DF 6a: màxim +2 % per a les anualitats entre updateCapFrom
 *    i updateCapTo; renta superior al màxim de l'índex de referència → 0;
 *    sense nou pacte, màxim +2 %; amb nou pacte, val el pactat (sense cap
 *    calculable).
 *  - LAU art. 18.1 (Llei 12/2023): sens clàusula d'actualització, la renta
 *    NO s'actualitza.
 *  - Llei 12/2023 (DA 11a, IRAV): per als contractes signats des del
 *    26-5-2023 (data fixada a l'encàrrec), l'IRAV també fa de topall de
 *    l'actualització pactada. Per als anteriors, el dubte queda marcat
 *    REVISAR (mai es ressegueix amb una afirmació no verificada).
 *
 * L'IRAV usat és sempre el darrer PUBLICAT ABANS de la data d'actualització
 * (regla de l'encàrrec). Les entrades de la taula amb publishedAt null
 * (data de publicació no registrada) es consideren disponibles un mes
 * sencer després del final del període: l'INE publica cap al dia 15 del
 * mes següent (comentari de IRAV_MONTHLY), i el marge de 31 dies és una
 * regla d'enginyeria CONSERVADORA (afegeix marges, mai inventa dates).
 */

import { IRAV_MONTHLY, NORM_FACTS } from "../analitza";

export type TipusContracte = "habitatge" | "temporada" | "habitacio";
export type ClausulaUpdate = "IRAV" | "IPC" | "FIXE" | "CAP";
export type SuperaIndex = "si" | "no" | "noHoSe";
export type EstatEina = "CALCULAT" | "REVISAR" | "FORA_ABAST";

export interface ActualitzacioInput {
  /** Renta mensual actual (€). */
  rentaActual: number;
  /** Data de l'actualització anual (ISO YYYY-MM-DD). */
  dataActualitzacio: string;
  /** Data de signatura del contracte (ISO YYYY-MM-DD). */
  dataSignatura: string;
  tipus: TipusContracte;
  clausula: ClausulaUpdate;
  /** Percentatge pactat (IPC o percentatge fix). Obligatori si clausula=IPC|FIXE. */
  pctPactat: number | null;
  superaIndex: SuperaIndex;
  pacteNou: boolean;
}

export interface IravUsat {
  period: string;
  pct: number;
  publishedAt: string | null;
}

export interface ResultatActualitzacio {
  estat: EstatEina;
  /** Renta màxima €/mes (null quan no es pot calcular: FORA_ABAST o pacte nou). */
  rentaMaxima: number | null;
  /** Percentatge màxim aplicable (null quan no es pot calcular). */
  pct: number | null;
  /** Cita de la font del percentatge (text pla, sense validar res de nou). */
  pctFont: string;
  /** L'IRAV usat pel càlcul, si n'hi ha cap de disponible a la taula. */
  iravUsat: IravUsat | null;
  /** Cert quan l'usuari no sap si la renta supera el màxim de referència. */
  condicional: boolean;
  motiu: { ca: string; es: string };
}

/** Data de tall de l'encàrrec (fase 1, regla 6): contractes signats des de
 *  l'entrada en vigor de la Llei 12/2023 (26-5-2023). */
export const DATA_LLEI_12_2023 = "2023-05-26";

/** Últim dia del mes d'un període de la taula («setembre 2026» → 2026-09-30). */
const MES_IDX: Readonly<Record<string, number>> = {
  gener: 0, febrer: 1, març: 2, abril: 3, maig: 4, juny: 5,
  juliol: 6, agost: 7, setembre: 8, octubre: 9, novembre: 10, desembre: 11,
};

function fiDeMesISO(period: string): string | null {
  const [mes, anyTxt] = period.split(" ");
  const idx = MES_IDX[mes];
  const any = Number(anyTxt);
  if (idx === undefined || !Number.isInteger(any)) return null;
  const d = new Date(Date.UTC(any, idx + 1, 0)); // dia 0 del mes següent = últim dia
  return d.toISOString().slice(0, 10);
}

function sumaDiesISO(iso: string, dies: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dies);
  return d.toISOString().slice(0, 10);
}

/**
 * L'IRAV de la taula publicat ABANS de la data d'actualització (darrer que
 * compleix). publishedAt null → disponible només 31 dies després del final
 * del període (regla conservadora documentada més amunt).
 */
export function iravDisponible(dataActualitzacio: string): IravUsat | null {
  let usat: IravUsat | null = null;
  for (const e of IRAV_MONTHLY) {
    const fiMes = fiDeMesISO(e.period);
    const lim =
      e.publishedAt ?? (fiMes ? sumaDiesISO(fiMes, 31) : null);
    if (lim && lim <= dataActualitzacio) {
      usat = { period: e.period, pct: e.pct, publishedAt: e.publishedAt };
    }
  }
  return usat;
}

function dataValida(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(new Date(`${iso}T00:00:00Z`).getTime());
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Decisió pura de la fase 1 (regles 1-7 de l'encàrrec, en aquest ordre). */
export function calculaActualitzacio(input: ActualitzacioInput): ResultatActualitzacio {
  const m = (ca: string, es: string) => ({ ca, es });
  const df6a = "RDL 29/2026, disposició final 6a / disposición final 6ª";
  const datesPeriode = `${NORM_FACTS.updateCapFrom.split("-").reverse().join("-")} i el ${NORM_FACTS.updateCapTo.split("-").reverse().join("-")}`;
  const datesPeriodeEs = `${NORM_FACTS.updateCapFrom.split("-").reverse().join("-")} y el ${NORM_FACTS.updateCapTo.split("-").reverse().join("-")}`;

  // Guardes d'entrada (la UI ja valida, però la funció pura és blindada)
  if (!Number.isFinite(input.rentaActual) || input.rentaActual <= 0) {
    return {
      estat: "REVISAR", rentaMaxima: null, pct: null,
      pctFont: "", iravUsat: null, condicional: false,
      motiu: m("Escriu la renta actual en euros.", "Escribe la renta actual en euros."),
    };
  }
  if (!dataValida(input.dataActualitzacio) || !dataValida(input.dataSignatura)) {
    return {
      estat: "REVISAR", rentaMaxima: null, pct: null,
      pctFont: "", iravUsat: null, condicional: false,
      motiu: m("Completa les dues dates (signatura i actualització).", "Completa las dos fechas (firma y actualización)."),
    };
  }

  // 1) Temporada o habitació → FORA_ABAST (LAU art. 3: regles diferents).
  if (input.tipus !== "habitatge") {
    return {
      estat: "FORA_ABAST", rentaMaxima: null, pct: null,
      pctFont: NORM_FACTS.temporadaSource, iravUsat: null, condicional: false,
      motiu: m(
        "Els contractes de temporada i el lloguer d'habitació no tenen el límit d'actualització de l'habitatge habitual: regeix el que digui el contracte (LAU art. 3).",
        "Los contratos de temporada y el alquiler de habitación no tienen el límite de actualización de la vivienda habitual: rige lo que diga el contrato (LAU art. 3).",
      ),
    };
  }

  // 2) Fora del període del límit extraordinari → FORA_ABAST.
  if (input.dataActualitzacio < NORM_FACTS.updateCapFrom || input.dataActualitzacio > NORM_FACTS.updateCapTo) {
    const abans = input.dataActualitzacio < NORM_FACTS.updateCapFrom;
    return {
      estat: "FORA_ABAST", rentaMaxima: null, pct: null,
      pctFont: NORM_FACTS.updateCapSource, iravUsat: null, condicional: false,
      motiu: abans
        ? m(
          `L'actualització és anterior al ${NORM_FACTS.updateCapFrom.split("-").reverse().join("-")}: el límit extraordinari del RDL 29/2026 encara no hi aplica. Allà regeix l'art. 18 LAU i el que digui la teva clàusula.`,
          `La actualización es anterior al ${NORM_FACTS.updateCapFrom.split("-").reverse().join("-")}: el límite extraordinario del RDL 29/2026 todavía no se aplica. Allí rige el art. 18 LAU y lo que diga tu cláusula.`,
        )
        : m(
          `L'actualització és posterior al ${NORM_FACTS.updateCapTo.split("-").reverse().join("-")}: el marc vigent per a aquelles dates no es coneix encara, i no podem calcular res sense inventar.`,
          `La actualización es posterior al ${NORM_FACTS.updateCapTo.split("-").reverse().join("-")}: el marco vigente para esas fechas aún no se conoce, y no podemos calcular nada sin inventar.`,
        ),
    };
  }

  // 3) Renta per sobre del màxim de l'índex de referència → 0 %.
  if (input.superaIndex === "si") {
    return {
      estat: "CALCULAT", rentaMaxima: round2(input.rentaActual), pct: 0,
      pctFont: `${df6a}: renta superior al màxim de l'índex de referència → cap increment`,
      iravUsat: null, condicional: false,
      motiu: m(
        `Amb la renta per sobre del màxim de l'índex de referència, entre el ${datesPeriode} no hi ha cap increment (RDL 29/2026, DF 6a).`,
        `Con la renta por encima del máximo del índice de referencia, entre el ${datesPeriodeEs} no hay ningún incremento (RDL 29/2026, DF 6ª).`,
      ),
    };
  }

  // 4) Pacte nou → REVISAR, sense calcular cap màxim.
  if (input.pacteNou) {
    return {
      estat: "REVISAR", rentaMaxima: null, pct: null,
      pctFont: df6a, iravUsat: null, condicional: false,
      motiu: m(
        `Hi ha un pacte nou de les parts: val el que acordeu (RDL 29/2026, DF 6a). Sense pacte, el màxim seria +${NORM_FACTS.updateCapPct} %, però el teu pacte el substitueix.`,
        `Hay un pacto nuevo de las partes: vale lo que acordéis (RDL 29/2026, DF 6ª). Sin pacto, el máximo sería +${NORM_FACTS.updateCapPct} %, pero tu pacto lo sustituye.`,
      ),
    };
  }

  // 5) Sense clàusula → 0 % (art. 18.1 LAU).
  if (input.clausula === "CAP") {
    return {
      estat: "CALCULAT", rentaMaxima: round2(input.rentaActual), pct: 0,
      pctFont: "LAU art. 18.1 (Llei 12/2023): sens clàusula, la renta no s'actualitza",
      iravUsat: null, condicional: false,
      motiu: m(
        "El contracte no pacta cap actualització: la renta NO s'actualitza (art. 18.1 LAU). Cap índex per defecte.",
        "El contrato no pacta ninguna actualización: la renta NO se actualiza (art. 18.1 LAU). Ningún índice por defecto.",
      ),
    };
  }

  // 6-7) Amb clàusula: el menor entre el 2 %, l'índex pactat i l'IRAV.
  const irav = iravDisponible(input.dataActualitzacio);
  const caps: number[] = [NORM_FACTS.updateCapPct];
  let pctFontPactatCa = "";
  let pctFontPactatEs = "";
  if (input.clausula === "IPC" || input.clausula === "FIXE") {
    if (input.pctPactat === null || !Number.isFinite(input.pctPactat) || input.pctPactat < 0) {
      return {
        estat: "REVISAR", rentaMaxima: null, pct: null,
        pctFont: "", iravUsat: irav, condicional: false,
        motiu: m(
          input.clausula === "IPC"
            ? "Digues el percentatge d'IPC de la teva clàusula o de la darrera actualització: no l'inventem mai."
            : "Digues el percentatge fix de la teva clàusula: no l'inventem mai.",
          input.clausula === "IPC"
            ? "Di el porcentaje de IPC de tu cláusula o de la última actualización: no lo inventamos nunca."
            : "Di el porcentaje fijo de tu cláusula: no lo inventamos nunca.",
        ),
      };
    }
    caps.push(input.pctPactat);
    pctFontPactatCa = input.clausula === "IPC" ? "IPC pactat" : "percentatge fix pactat";
    pctFontPactatEs = input.clausula === "IPC" ? "IPC pactado" : "porcentaje fijo pactado";
  }

  const postLlei12 = input.dataSignatura >= DATA_LLEI_12_2023;
  let iravNotaCa = "";
  let iravNotaEs = "";
  if (irav) {
    const pctTxt = irav.pct.toFixed(2).replace(".", ",");
    iravNotaCa = `IRAV de ${irav.period} (INE, +${pctTxt} %${irav.publishedAt ? ", publicat abans de la data d'actualització" : ""})`;
    iravNotaEs = `IRAV de ${irav.period.replace("setembre", "septiembre").replace("novembre", "noviembre")} (INE, +${pctTxt} %${irav.publishedAt ? ", publicado antes de la fecha de actualización" : ""})`;
  } else {
    iravNotaCa = "l'IRAV publicat abans d'aquesta data no consta encara a la nostra taula (l'INE publica cap al dia 15 del mes següent)";
    iravNotaEs = "el IRAV publicado antes de esta fecha no consta aún en nuestra tabla (el INE publica hacia el día 15 del mes siguiente)";
  }

  const cap = Math.min(...caps);
  const rentaMaxima = round2(input.rentaActual * (1 + cap / 100));
  const pactatCa = pctFontPactatCa ? ` i el teu ${pctFontPactatCa}` : "";
  const pactatEs = pctFontPactatEs ? ` y tu ${pctFontPactatEs}` : "";

  // Estat base: CALCULAT, però REVISAR si el contracte és anterior a la Llei
  // 12/2023 (dubte: no és clar que l'IRAV també hi faci de topall — encàrrec,
  // regla 7) o si falta l'IRAV aplicable (provisional).
  let estat: EstatEina = "CALCULAT";
  let motiu: { ca: string; es: string };
  if (!postLlei12) {
    estat = "REVISAR";
    motiu = m(
      `Contracte anterior al 26-5-2023: el màxim és el menor entre el ${NORM_FACTS.updateCapPct} % (RDL 29/2026, DF 6a)${pactatCa}. No és clar si l'IRAV també hi fa de topall en aquests contractes: revisa-ho amb la font oficial.`,
      `Contrato anterior al 26-5-2023: el máximo es el menor entre el ${NORM_FACTS.updateCapPct} % (RDL 29/2026, DF 6ª)${pactatEs}. No está claro si el IRAV también actúa de tope en estos contratos: revísalo con la fuente oficial.`,
    );
  } else if (!irav) {
    estat = "REVISAR";
    motiu = m(
      `Màxim provisional: el menor entre el ${NORM_FACTS.updateCapPct} %${pactatCa}. ${iravNotaCa.charAt(0).toUpperCase()}${iravNotaCa.slice(1)}; quan estigui publicat podria rebaixar el màxim.`,
      `Máximo provisional: el menor entre el ${NORM_FACTS.updateCapPct} %${pactatEs}. ${iravNotaEs.charAt(0).toUpperCase()}${iravNotaEs.slice(1)}; cuando esté publicado podría rebajar el máximo.`,
    );
  } else {
    motiu = m(
      `Màxim = el menor entre el ${NORM_FACTS.updateCapPct} % (RDL 29/2026, DF 6a)${pactatCa}, l'${iravNotaCa}.`,
      `Máximo = el menor entre el ${NORM_FACTS.updateCapPct} % (RDL 29/2026, DF 6ª)${pactatEs}, el ${iravNotaEs}.`,
    );
  }

  // «No ho sé» (superaIndex): el resultat es mostra com a condicional i REVISAR.
  const condicional = input.superaIndex === "noHoSe";
  if (condicional) {
    estat = "REVISAR";
    motiu = m(
      `${motiu.ca} ATENCIÓ: no saps si la renta supera el màxim de l'índex de referència (SERPAVI). Si la supera, la pujada seria 0.`,
      `${motiu.es} ATENCIÓN: no sabes si la renta supera el máximo del índice de referencia (SERPAVI). Si la supera, la subida sería 0.`,
    );
  }

  const fontParts: string[] = [
    cap === NORM_FACTS.updateCapPct
      ? `${df6a}: màxim +${NORM_FACTS.updateCapPct} %`
      : `el més restrictiu: +${cap.toFixed(2).replace(".", ",")} %${pctFontPactatCa ? ` (${pctFontPactatCa})` : irav ? ` (${iravNotaCa})` : ""}`,
    iravNotaCa,
  ];
  return {
    estat,
    rentaMaxima,
    pct: cap,
    pctFont: fontParts.filter(Boolean).join(" · "),
    iravUsat: irav,
    condicional,
    motiu,
  };
}
