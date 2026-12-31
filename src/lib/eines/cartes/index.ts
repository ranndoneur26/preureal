/**
 * Fase 2 «Eines del llogater» — esborranys de carta (ca/es).
 *
 * Tres plantilles de l'encàrrec:
 *   1. «pujada» — resposta a una pujada de la renta (art. 18 LAU i, si
 *      escau, RDL 29/2026 DF 6a).
 *   2. «fianca» — reclamació de la devolució de la fiança (art. 36.4 LAU:
 *      interès legal passat un mes des de les claus).
 *   3. «contracte-anterior» — petició de la renda del contracte anterior en
 *      zona tensada (art. 17.2 LAU en la redacció de la Llei 12/2023; el
 *      límit només lliga per a GRANS TENIDORS — LAU art. 2 — i si la
 *      vivienda feia 5 anys o més sense llogar el límit és el rang oficial
 *      de referència; la carta ho condiciona expressament).
 *
 * PROHIBICIONS de l'encàrrec respectades:
 *  - Mai s'afirma que una renta és IL·LEGAL perquè supera la mitjana de
 *    fiances d'Incasòl (aquesta mitjana NO és un màxim legal). El test el
 *    comprova (cap menció d'Incasòl com a màxim).
 *  - Les cartes només usen dades que introdueixi l'usuari: tot el que no
 *    hi és queda com a marcador [entre claudàtors] que l'usuari edita a la
 *    vista prèvia. Cap nom, cap adreça, cap valor inventat.
 *  - Cada carta porta l'avís que NO és assessorament jurídic.
 *
 * Les cites legals reutilitzen els fets ja verificats del repositori
 * (NORM_FACTS i els comentaris de v79/v82): mai no es cita cap article
 * nou sense verificació prèvia.
 */

import { NORM_FACTS } from "../../analitza";
import type { ClausulaUpdate, SuperaIndex } from "../actualitzacio";

export type IdCarta = "pujada" | "fianca" | "contracte-anterior";

export const AVIS_LEGAL = {
  ca: "Aquest text és un esborrany orientatiu generat amb les dades que has introduït: no és assessorament jurídic. Revisa'l i consulta el text vigent de la norma abans d'enviar-lo.",
  es: "Este texto es un borrador orientativo generado con los datos que has introducido: no es asesoramiento jurídico. Revísalo y consulta el texto vigente de la norma antes de enviarlo.",
} as const;

export const TIPUS_CARTA: ReadonlyArray<{
  id: IdCarta;
  t: { ca: string; es: string };
}> = [
  { id: "pujada", t: { ca: "Resposta a una pujada de la renta", es: "Respuesta a una subida de la renta" } },
  { id: "fianca", t: { ca: "Reclamació de la devolució de la fiança", es: "Reclamación de la devolución de la fianza" } },
  { id: "contracte-anterior", t: { ca: "Renda del contracte anterior (zona tensada)", es: "Renta del contrato anterior (zona tensionada)" } },
];

/** Dades que la vista passa a la plantilla. Tot el que sigui null o buit
 *  apareix a la carta com a marcador [ entre claudàtors ]. */
export interface DadesCarta {
  rentaActual: number | null;
  rentaMaxima: number | null;
  rentaPagada: number | null;
  /** Fiança entregada (€) — carta 2. */
  fianca: number | null;
  /** Garantia addicional (€) — carta 2. */
  garantia: number | null;
  /** Data d'entrega de les claus (DD-MM-YYYY) — carta 2. */
  dataClaus: string;
  /** Renta del darrer contracte dels 5 anys anteriors — carta 3. */
  rentaAnterior: number | null;
  /** Renta ofertada del nou contracte — carta 3. */
  rentaOfertada: number | null;
  dataActualitzacio: string;
  dataSignatura: string;
  dataAvui: string;
  pct: number | null;
  /** Etiqueta de l'IRAV usat («setembre 2026 (+2,54 %, INE)») o buida. */
  iravTxt: string;
  superaIndex: SuperaIndex;
  clausula: ClausulaUpdate;
  /** Total estimat pagat de més, ja formatat («192,00 €») o buit. */
  totalExces: string;
}

const CAP = NORM_FACTS.updateCapPct;
const DESDE = NORM_FACTS.updateCapFrom.split("-").reverse().join("-");
const FINS = NORM_FACTS.updateCapTo.split("-").reverse().join("-");

const val = (v: number | null, decimals = 2): string =>
  v === null || !Number.isFinite(v) ? "[€]" : `${v.toFixed(decimals).replace(".", ",")} €`;

/** Capçalera i peu comuns (marcadors per a les dades que l'usuari ha d'omplir). */
function capcalera(ca: boolean, assumpte: string): string {
  return ca
    ? `[El teu nom]\n[DNI/NIE]\n[Adreça de l'habitatge]\n\n[Localitat], ${"[data]"}\n\nA l'atenció de: [propietari o agència]\n\nAssumpte: ${assumpte}\n\n`
    : `[Tu nombre]\n[DNI/NIE]\n[Dirección de la vivienda]\n\n[Localidad], ${"[fecha]"}\n\nA la atención de: [propietario o agencia]\n\nAsunto: ${assumpte}\n\n`;
}

function peu(ca: boolean): string {
  return ca
    ? `\n\nQuedo a la teva disposició per a qualsevol aclariment.\n\nAtentament,\n\n[El teu nom]\n\n———\n${AVIS_LEGAL.ca}`
    : `\n\nQuedo a tu disposición para cualquier aclarimiento.\n\nAtentamente,\n\n[Tu nombre]\n\n———\n${AVIS_LEGAL.es}`;
}

/** Carta 1 — resposta a una pujada (art. 18 LAU i RDL 29/2026 DF 6a). */
function cartaPujada(ca: boolean, d: DadesCarta): string {
  const assumpte = ca
    ? `actualització anual de la renta — màxim legal de ${d.rentaMaxima !== null ? val(d.rentaMaxima) : "[€]"} al mes`
    : `actualización anual de la renta — máximo legal de ${d.rentaMaxima !== null ? val(d.rentaMaxima) : "[€]"} al mes`;
  const cos = ca
    ? `Benvolgut/ada:

En relació amb la notificació d'actualització de la renta de l'habitatge situat a [adreça de l'habitatge]${d.dataActualitzacio ? `, amb efecte el ${d.dataActualitzacio}` : ""}, us comunico el següent:

La clàusula d'actualització del contracte (${d.clausula === "CAP" ? "el contracte no pacta cap actualització" : d.clausula === "IRAV" ? `clàusula IRAV${d.iravTxt ? ` — darrer valor publicat: ${d.iravTxt}` : ""}` : "clàusula pactada amb percentatge"}) i la normativa vigents estableixen un màxim per a aquesta anualitat. Concretament:

- RDL 29/2026, de 6 d'octubre, disposició final 6a: entre el ${DESDE} i el ${FINS}, si la renta és superior al màxim de l'índex de referència no hi ha cap increment; en la resta de casos, sense nou pacte, l'increment no pot superar el ${CAP} %.${d.superaIndex === "si" ? " Segons la consulta del rang oficial de referència (SERPAVI), la renta actual ja supera aquest màxim, de manera que no procedeix cap increment." : ""}
- LAU art. 18.1 (redacció Llei 12/2023): si el contracte no pacta actualització, la renta no s'actualitza; si en pacta, l'índex de referència (IRAV, INE) n'és el topall.${d.iravTxt ? ` Últim valor publicat aplicable: ${d.iravTxt}.` : ""}

En conseqüència, la renta actualitzada no pot superar ${d.rentaMaxima !== null ? val(d.rentaMaxima) + " al mes" : "[el màxim que surti del càlcul]"}. Us sol·licito que es rectifiqui el rebut o la notificació per ajustar-se a aquest màxim i que se m'enviï la nova quantitat per escrit.

Aquesta comunicació no suposa l'acceptació de cap quantitat superior al màxim legal.`
    : `Estimado/a:

En relación con la notificación de actualización de la renta de la vivienda alquilada en [dirección de la vivienda]${d.dataActualitzacio ? `, con efecto el ${d.dataActualitzacio}` : ""}, les comunico lo siguiente:

La cláusula de actualización del contrato (${d.clausula === "CAP" ? "el contrato no pacta ninguna actualización" : d.clausula === "IRAV" ? `cláusula IRAV${d.iravTxt ? ` — último valor publicado: ${d.iravTxt}` : ""}` : "cláusula pactada con porcentaje"}) y la normativa vigentes establecen un máximo para esta anualidad. Concretamente:

- RDL 29/2026, de 6 de octubre, disposición final 6ª: entre el ${DESDE} y el ${FINS}, si la renta es superior al máximo del índice de referencia no hay ningún incremento; en el resto de casos, sin nuevo pacto, el incremento no puede superar el ${CAP} %.${d.superaIndex === "si" ? " Según la consulta del rango oficial de referencia (SERPAVI), la renta actual ya supera ese máximo, por lo que no procede ningún incremento." : ""}
- LAU art. 18.1 (redacción Ley 12/2023): si el contrato no pacta actualización, la renta no se actualiza; si la pacta, el índice de referencia (IRAV, INE) es su tope.${d.iravTxt ? ` Último valor publicado aplicable: ${d.iravTxt}.` : ""}

En consecuencia, la renta actualizada no puede superar ${d.rentaMaxima !== null ? val(d.rentaMaxima) + " al mes" : "[el máximo que salga del cálculo]"}. Les solicito que se rectifique el recibo o la notificación para ajustarse a ese máximo y que se me envíe la nueva cantidad por escrito.

Esta comunicación no supone la aceptación de ninguna cantidad superior al máximo legal.`;
  return capcalera(ca, assumpte) + cos + peu(ca);
}

/** Carta 2 — reclamació de la devolució de la fiança (art. 36.4 LAU). */
function cartaFianca(ca: boolean, d: DadesCarta): string {
  const totalGarantit =
    d.fianca !== null && Number.isFinite(d.fianca)
      ? d.garantia !== null && Number.isFinite(d.garantia)
        ? val(d.fianca + d.garantia)
        : val(d.fianca)
      : "[total]";
  const assumpte = ca
    ? `reclamació de la devolució de la fiança i garanties (${totalGarantit})`
    : `reclamación de la devolución de la fianza y garantías (${totalGarantit})`;
  const cos = ca
    ? `Benvolgut/ada:

Vaig entregar les claus de l'habitatge de [adreça de l'habitatge]${d.dataClaus ? ` el ${d.dataClaus}` : " el [data d'entrega de les claus]"}, i el contracte d'arrendament ha finalitzat sense que hagi rebut la devolució de:

- Fiança legal: ${val(d.fianca)}${d.garantia !== null && Number.isFinite(d.garantia) ? `\n- Garantia addicional: ${val(d.garantia)}` : ""}
- Total pendent: ${totalGarantit}

L'art. 36.4 de la LAU estableix que, passat el termini d'un mes des de l'entrega de les claus, el saldo pendent ja genera l'interès legal. La garantia addicional es retorna al termini que hagi pactat el contracte (art. 36.5);${d.totalExces ? ` i per les anualitats dins del període ${DESDE}-${FINS}, l'excés pagat per sobre del màxim legal és de ${d.totalExces}, quantitat que també reclamo,` : ""} i només es poden descomptar deutes degudament justificats (art. 36 LAU).

Us sol·licito que es retorni l'import pendent en el termini de [número de dies, p. ex. 15] dies des de la recepció d'aquesta carta. Passat aquest termini, reclamaré també els interessos legals corresponents i em reservo les accions que corresponguin.

Si hi ha cap descompte que considereu procedent, us demano que s'acrediti amb justificant (factures o pressupostos) per escrit.`
    : `Estimado/a:

Entregué las llaves de la vivienda de [dirección de la vivienda] ${d.dataClaus ? `el ${d.dataClaus}` : "el [fecha de entrega de las llaves]"}, y el contrato de arrendamiento ha finalizado sin que haya recibido la devolución de:

- Fianza legal: ${val(d.fianca)}${d.garantia !== null && Number.isFinite(d.garantia) ? `\n- Garantía adicional: ${val(d.garantia)}` : ""}
- Total pendiente: ${totalGarantit}

El art. 36.4 de la LAU establece que, pasado el plazo de un mes desde la entrega de las llaves, el saldo pendiente ya devenga el interés legal. La garantía adicional se devuelve en el plazo pactado en el contrato (art. 36.5);${d.totalExces ? ` y para las anualidades dentro del período ${DESDE}-${FINS}, el exceso pagado por encima del máximo legal es de ${d.totalExces}, cantidad que también reclamo,` : ""} y solo se pueden descontar deudas debidamente justificadas (art. 36 LAU).

Les solicito que se devuelva el importe pendiente en el plazo de [número de días, p. ej. 15] días desde la recepción de esta carta. Pasado ese plazo, reclamaré también los intereses legales correspondientes y me reservo las acciones que correspondan.

Si hay algún descuento que consideréis procedente, os pido que se acredite con justificante (facturas o presupuestos) por escrito.`;
  return capcalera(ca, assumpte) + cos + peu(ca);
}

/** Carta 3 — renda del contracte anterior en zona tensada (art. 17.2 LAU,
 *  redacció Llei 12/2023; condicionada a gran tenidor). */
function cartaContracteAnterior(ca: boolean, d: DadesCarta): string {
  const assumpte = ca
    ? "renda del nou contracte de lloguer en zona de mercat residencial tensat"
    : "renta del nuevo contrato de alquiler en zona de mercado residencial tensionado";
  const cos = ca
    ? `Benvolgut/ada:

Pendent de signar el contracte de lloguer de l'habitatge de [adreça de l'habitatge], ubicada en un municipi declarat zona de mercat residencial tensat, i en relació amb la renta que m'heu ofert (${d.rentaOfertada !== null ? val(d.rentaOfertada) : "[€]"} al mes), us comunico el següent:

L'art. 17.2 de la LAU (Llei 29/1994), en la redacció donada per la Llei 12/2023, estableix que, quan l'arrendador té la condició de gran tenidor (LAU art. 2) i l'habitatge és en zona de mercat residencial tensat, la renta del nou contracte no pot excedir la darrera renta vigent dels cinc anys anteriors, amb les seves clàusules d'actualització.${d.rentaAnterior !== null ? ` Segons les meves dades, aquesta renta de referència és de ${val(d.rentaAnterior)} al mes.` : ` Us demano que em faciliteu per escrit la renta d'aquest darrer contracte, que és la que constitueix el límit.`}

${d.rentaOfertada !== null && d.rentaAnterior !== null ? (d.rentaOfertada > d.rentaAnterior ? `La renta oferta (${val(d.rentaOfertada)}) supera aquest límit: us sol·licito que s'ajusti al màxim aplicable (${val(d.rentaAnterior)} al mes) abans de signar.` : `La renta oferta no supera aquest límit de referència.`) : `Si la renta oferta supera aquest límit, us sol·licito la seva correcció abans de signar.`}

Us recordo, a més, que si l'habitatge ha estat cedit en lloguer per última vegada fa cinc anys o més, o és de nova construcció, el límit aplicable és el sistema d'índexs de preus de referència (SERPAVI, MIVAU), el rang oficial del qual es pot consultar a https://serpavi.mivau.gob.es/.

Si considereu que no us aplica aquest règim (per exemple, si no teniu la condició de gran tenidor), us prego que m'ho indiqueu per escrit amb els motius, per poder valorar-ho amb la font oficial.`
    : `Estimado/a:

Pendiente de firmar el contrato de alquiler de la vivienda de [dirección de la vivienda], ubicada en un municipio declarado zona de mercado residencial tensionado, y en relación con la renta que me habéis ofrecido (${d.rentaOfertada !== null ? val(d.rentaOfertada) : "[€]"} al mes), les comunico lo siguiente:

El art. 17.2 de la LAU (Ley 29/1994), en la redacción dada por la Ley 12/2023, establece que, cuando el arrendador tiene la condición de gran tenedor (LAU art. 2) y la vivienda está en zona de mercado residencial tensionado, la renta del nuevo contrato no puede exceder la última renta vigente de los cinco años anteriores, con sus cláusulas de actualización.${d.rentaAnterior !== null ? ` Según mis datos, esa renta de referencia es de ${val(d.rentaAnterior)} al mes.` : ` Les pido que me facilitéis por escrito la renta de ese último contrato, que es la que constituye el límite.`}

${d.rentaOfertada !== null && d.rentaAnterior !== null ? (d.rentaOfertada > d.rentaAnterior ? `La renta ofrecida (${val(d.rentaOfertada)}) supera ese límite: les solicito que se ajuste al máximo aplicable (${val(d.rentaAnterior)} al mes) antes de firmar.` : `La renta ofrecida no supera ese límite de referencia.`) : `Si la renta ofrecida supera ese límite, les solicito su corrección antes de firmar.`}

Les recuerdo, además, que si la vivienda estuvo cedida en alquiler por última vez hace cinco años o más, o es de nueva construcción, el límite aplicable es el sistema de índices de precios de referencia (SERPAVI, MIVAU), cuyo rango oficial se puede consultar en https://serpavi.mivau.gob.es/.

Si consideráis que no os aplica este régimen (por ejemplo, si no tenéis la condición de gran tenedor), os pido que me lo indiquéis por escrito con los motivos, para poder valorarlo con la fuente oficial.`;
  return capcalera(ca, assumpte) + cos + peu(ca);
}

/** Genera l'esborrany de la carta indicada. Determinista i pura. */
export function generaNCarta(id: IdCarta, ca: boolean, d: DadesCarta): string {
  if (id === "pujada") return cartaPujada(ca, d);
  if (id === "fianca") return cartaFianca(ca, d);
  return cartaContracteAnterior(ca, d);
}
