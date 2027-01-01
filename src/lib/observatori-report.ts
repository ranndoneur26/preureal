import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { winAnsi, DARK, ACCENT, GRAY, LIGHT, WHITE, W, H } from "./pdf-report";
import {
  periodeLabel,
  dataText,
  type ObsInformeSummary,
} from "./observatori-informe";

/**
 * D5 — Constructor PDF de l'INFORME MENSUAL PERSONALITZAT de l'Observatori.
 *
 * Funció PURA (mateixa convenció que lib/pdf-report.ts, el motor de l'informe
 * professional de 10 pàgines): rep el resum estructurat (ObsInformeSummary, el
 * MATEIX JSON guardat a MonthlyReport.summaryJson) i torna els bytes del PDF.
 * El PDF es REGENERA sota demanda a /api/observatori/informes?format=pdf —
 * no s'emmagatzemen bytes enlloc (decisió D2 de l'informe F1), de manera que
 * l'històric és estable (el summaryJson és immutable) i el document sempre és
 * reconstruïble.
 *
 * Identitat PreuReal reutilitzada: mateixa paleta i fonts de pdf-report.ts
 * (DARK/ACCENT/LIGHT + Helvetica), cap estil nou inventat.
 *
 * Regla del producte (PRD §8): sense farciment — si el mes no ha tingut
 * novetats, la portada i la secció A ho diuen expressament.
 */

const INK = rgb(0.09, 0.11, 0.09); // text corrent (mateix que pdf-report)
const PINE = rgb(0.059, 0.18, 0.129);

const fmt0 = (n: number) => n.toLocaleString("ca-ES", { maximumFractionDigits: 0 });
const fmt1 = (n: number) => n.toLocaleString("ca-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const fmtPct = (n: number) => `${n >= 0 ? "+" : ""}${fmt1(n)} %`;

export async function buildMonthlyReportPdf(summary: ObsInformeSummary): Promise<Uint8Array> {
  const ca = summary.locale !== "es";
  // sanejament WinAnsi de tot el que es pintarà (mateixa salvaguarda que el
  // motor de 10 pàgines: pdf-lib StandardFonts no pot codificar fora WinAnsi)
  const T = (s: string) => winAnsi(s);
  const nul = (s: string | null | undefined) => (s == null ? null : winAnsi(s));

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page!: PDFPage;
  let pageNo = 0;
  let y = 0;

  const text = (s: string, size = 10, color = INK, b = false, x = 40) => {
    page.drawText(s, { x, y, size, font: b ? bold : font, color });
  };
  const line = (s: string, size = 10, color = INK, b = false, x = 40, max = 515) => {
    const words = s.split(" ");
    let cur = "";
    for (const w of words) {
      const test = cur ? cur + " " + w : w;
      if ((b ? bold : font).widthOfTextAtSize(test, size) > max) {
        text(cur, size, color, b, x);
        y -= size + 4;
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) {
      text(cur, size, color, b, x);
      y -= size + 4;
    }
  };
  const section = (s: string) => {
    if (y < 120) newPage();
    text(s, 13, DARK, true);
    y -= 6;
    page.drawRectangle({ x: 40, y, width: 515, height: 1.2, color: ACCENT });
    y -= 16;
  };
  const footer = () => {
    page.drawRectangle({ x: 0, y: 0, width: W, height: 30, color: LIGHT });
    page.drawText(
      T(`Preureal · Observatori · ${periodeLabel(summary.periode, summary.locale)} · generat el ${dataText(summary.generat, summary.locale)}`),
      { x: 40, y: 11, size: 8, font, color: GRAY }
    );
    const pn = ca ? `Pàgina ${pageNo}` : `Página ${pageNo}`;
    page.drawText(pn, { x: W - 40 - font.widthOfTextAtSize(pn, 8), y: 11, size: 8, font, color: GRAY });
  };
  const newPage = (first = false) => {
    if (!first) footer();
    page = pdf.addPage([W, H]);
    pageNo++;
    y = H - 60;
    if (!first) {
      page.drawRectangle({ x: 0, y: H - 26, width: W, height: 26, color: DARK });
      page.drawText("Preureal", { x: 40, y: H - 18, size: 10, font: bold, color: WHITE });
      page.drawText(
        T(ca ? `Observatori personal · informe mensual ${periodeLabel(summary.periode, summary.locale)}` : `Observatorio personal · informe mensual ${periodeLabel(summary.periode, summary.locale)}`),
        { x: 200, y: H - 18, size: 9, font, color: rgb(0.79, 0.83, 0.8) }
      );
    }
  };
  /** Línia de taula amb valors alineats a la dreta (sense taules de bg repetides). */
  const espai = (h = 10) => {
    y -= h;
  };

  // ---------- PORTADA ----------
  newPage(true);
  page.drawRectangle({ x: 0, y: H - 262, width: W, height: 262, color: DARK });
  page.drawText("Preureal", { x: 40, y: H - 96, size: 34, font: bold, color: WHITE });
  page.drawText(
    T(ca ? "Observatori Personal del Lloguer · informe mensual" : "Observatorio Personal del Alquiler · informe mensual"),
    { x: 40, y: H - 126, size: 12, font, color: rgb(0.79, 0.83, 0.8) }
  );
  page.drawText(T(periodeLabel(summary.periode, summary.locale)), { x: 40, y: H - 160, size: 22, font: bold, color: WHITE });
  page.drawText(T(`${nul(summary.maskEmail) || "—"} · ${nul(summary.planLabel) || ""}`), { x: 40, y: H - 186, size: 10, font, color: rgb(0.79, 0.83, 0.8) });
  page.drawText(
    T(ca ? `Estat del mes: ${summary.status === "SENSE_NOVETATS" ? "SENSE NOVETATS (cap canvi detectat)" : "AMB NOVETATS DETECTADES"}` : `Estado del mes: ${summary.status === "SENSE_NOVETATS" ? "SIN NOVEDADES (ningún cambio detectado)" : "CON NOVEDADES DETECTADAS"}`),
    { x: 40, y: H - 210, size: 9.5, font: bold, color: summary.status === "SENSE_NOVETATS" ? rgb(0.79, 0.83, 0.8) : rgb(0.99, 0.78, 0.66) }
  );

  y = H - 262 - 40;
  // KPI boxes (zones · mitjana · vivendes · fets)
  const kpis: Array<[string, string]> = [
    [ca ? "Zones vigilades" : "Zonas vigiladas", String(summary.comptadors?.zones ?? summary.zones.length)],
    [ca ? "Lloguer mitjà" : "Alquiler medio", summary.lloguerMitja != null ? `${fmt0(summary.lloguerMitja)} €/mes` : "—"],
    [ca ? "Vivendes" : "Viviendas", String(summary.comptadors?.vivendes ?? summary.vivendes.length)],
    [ca ? "Fets del mes" : "Hechos del mes", String(summary.comptadors?.fets ?? summary.fets.length)],
  ];
  const bw = 515 / 4;
  kpis.forEach((k, i) => {
    const bx = 40 + i * bw;
    page.drawRectangle({ x: bx, y: y - 60, width: bw - 8, height: 64, color: LIGHT });
    page.drawText(T(k[0]), { x: bx + 8, y: y - 18, size: 8, font, color: GRAY });
    page.drawText(k[1], { x: bx + 8, y: y - 44, size: 13, font: bold, color: DARK });
  });
  y -= 60 + 22;

  text(ca ? "Contingut de l'informe" : "Contenido del informe", 11, DARK, true);
  y -= 18;
  (
    ca
      ? [
          "A. Resum executiu del mes",
          "B. Evolució de les zones vigilades",
          "C. Comparativa estadística de les zones",
          "D. Canvis normatius i àrees tensionades",
          "E. Vivendes i edificis vigilats",
          "F. Comparació amb l'informe anterior",
        ]
      : [
          "A. Resumen ejecutivo del mes",
          "B. Evolución de las zonas vigiladas",
          "C. Comparativa estadística de las zonas",
          "D. Cambios normativos y áreas tensionadas",
          "E. Viviendas y edificios vigilados",
          "F. Comparación con el informe anterior",
        ]
  ).forEach((s) => line(s, 10));
  espai(8);
  line(
    ca
      ? "El document s'ha generat amb la identitat i el motor de Preureal; totes les dades provenen de fonts oficials (fiances Incasòl, DOGC, INE) i el PDF es regenera sota demanda."
      : "El documento se ha generado con la identidad y el motor de Preureal; todos los datos provienen de fuentes oficiales (fianzas Incasol, DOGC, INE) y el PDF se regenera bajo demanda.",
    8.5,
    GRAY
  );

  // ---------- A · RESUM EXECUTIU ----------
  newPage();
  section(ca ? "A. Resum executiu del mes" : "A. Resumen ejecutivo del mes");
  summary.resumExecutiu.forEach((s) => {
    line(T(s), 10.5);
    espai(6);
  });
  espai(4);
  if (summary.fets.length > 0) {
    text(ca ? "Fets detectats" : "Hechos detectados", 10.5, DARK, true);
    espai(6);
    for (const f of summary.fets) {
      if (y < 110) newPage();
      const badge = f.kind === "PRICE" ? (ca ? "PREU" : "PRECIO") : f.kind === "TENSE" ? (ca ? "ZONA TENSADA" : "ZONA TENSADA") : "NORMATIVA";
      text(T(`${badge} · ${f.label}`), 9.5, f.kind === "NORMATIVA" ? PINE : ACCENT, true);
      y -= 3;
      line(T(f.detail), 9.5, INK, false, 52, 503);
      espai(5);
    }
  } else {
    line(
      ca
        ? "Cap fet detectat aquest mes: no hi ha res més en aquesta secció (regla del PRD: mai farciment inventat)."
        : "Ningún hecho detectado este mes: no hay nada más en esta sección (regla del PRD: nunca relleno inventado).",
      9.5,
      GRAY
    );
  }

  // ---------- F · COMPARACIÓ AMB L'INFORME ANTERIOR ----------
  espai(8);
  section(ca ? "F. Comparació amb l'informe anterior" : "F. Comparación con el informe anterior");
  if (summary.anterior) {
    line(
      T(
        ca
          ? `Informe anterior: ${periodeLabel(summary.anterior.periode, "ca")} · ${summary.anterior.zones} zones · ${summary.anterior.vivendes} vivendes · ${summary.anterior.fets} fets.`
          : `Informe anterior: ${periodeLabel(summary.anterior.periode, "es")} · ${summary.anterior.zones} zonas · ${summary.anterior.vivendes} viviendas · ${summary.anterior.fets} hechos.`
      ),
      10
    );
    const dZones = (summary.comptadors?.zones ?? summary.zones.length) - summary.anterior.zones;
    const dViv = (summary.comptadors?.vivendes ?? summary.vivendes.length) - summary.anterior.vivendes;
    line(T(`${ca ? "Zones" : "Zonas"}: ${summary.anterior.zones} → ${summary.comptadors?.zones ?? summary.zones.length} (${dZones >= 0 ? "+" : ""}${dZones})`), 10);
    line(T(`${ca ? "Vivendes" : "Viviendas"}: ${summary.anterior.vivendes} → ${summary.comptadors?.vivendes ?? summary.vivendes.length} (${dViv >= 0 ? "+" : ""}${dViv})`), 10);
    line(
      T(
        ca
          ? `Fets detectats: ${summary.anterior.fets} → ${summary.comptadors?.fets ?? summary.fets.length}`
          : `Hechos detectados: ${summary.anterior.fets} → ${summary.comptadors?.fets ?? summary.fets.length}`
      ),
      10
    );
    if (summary.anterior.lloguerMitja != null && summary.lloguerMitja != null && summary.anterior.lloguerMitja > 0) {
      const dR = ((summary.lloguerMitja - summary.anterior.lloguerMitja) / summary.anterior.lloguerMitja) * 100;
      line(
        T(
          ca
            ? `Lloguer mitjà: ${fmt0(summary.anterior.lloguerMitja)} → ${fmt0(summary.lloguerMitja)} €/mes (${fmtPct(dR)} respecte al mes anterior)`
            : `Alquiler medio: ${fmt0(summary.anterior.lloguerMitja)} → ${fmt0(summary.lloguerMitja)} €/mes (${fmtPct(dR)} respecto al mes anterior)`
        ),
        10
      );
    } else {
      line(ca ? "Lloguer mitjà: sense comparació possible (manca dada en un dels dos mesos)." : "Alquiler medio: sin comparación posible (falta dato en uno de los dos meses).", 10, GRAY);
    }
  } else {
    line(ca ? "Aquest és el teu primer informe: encara no hi ha anterior amb qui comparar." : "Este es tu primer informe: aún no hay anterior con quien comparar.", 10, GRAY);
  }

  // ---------- B · EVOLUCIÓ DE LES ZONES ----------
  newPage();
  section(ca ? "B. Evolució de les zones vigilades" : "B. Evolución de las zonas vigiladas");
  if (summary.zones.length === 0) {
    line(ca ? "Encara no vigiles cap zona." : "Aún no vigilas ninguna zona.", 10, GRAY);
  } else {
    for (const z of summary.zones) {
      if (y < 110) newPage();
      text(T(z.name), 11, DARK, true);
      y -= 3;
      const det: string[] = [];
      det.push(z.rentLatest != null ? `${fmt0(z.rentLatest)} €/mes` : ca ? "sense dada oficial" : "sin dato oficial");
      if (z.rentPeriod) det.push(`${ca ? "període" : "período"} ${z.rentPeriod}`);
      if (z.varAnualPct != null) det.push(`${ca ? "var. interanual" : "var. interanual"} ${fmtPct(z.varAnualPct)}`);
      if (z.rentSource === "COMARCA_REF") det.push(ca ? "referència de comarca (estimació)" : "referencia de comarca (estimación)");
      if (z.isTense) det.push(ca ? "zona tensionada (DOGC)" : "zona tensionada (DOGC)");
      line(T(det.join(" · ")), 9.5, INK, false, 52, 503);
      espai(7);
    }
    line(
      ca
        ? "La variació interanual compara el preu vigent amb el de fa un any (fiances Incasòl); manca quan el municipi encara no té la parella de períodes."
        : "La variación interanual compara el precio vigente con el de hace un año (fianzas Incasol); falta cuando el municipio aún no tiene la pareja de períodos.",
      8.5,
      GRAY
    );
  }

  // ---------- C · COMPARATIVA ESTADÍSTICA ----------
  espai(8);
  section(ca ? "C. Comparativa estadística de les zones" : "C. Comparativa estadística de las zonas");
  const ambPreu = summary.zones
    .filter((z) => z.rentLatest != null)
    .sort((a, b) => (b.rentLatest as number) - (a.rentLatest as number));
  if (ambPreu.length === 0) {
    line(ca ? "Cap zona amb preu vigent disponible aquest mes." : "Ninguna zona con precio vigente disponible este mes.", 10, GRAY);
  } else {
    const maxR = Math.max(...ambPreu.map((z) => z.rentLatest as number));
    for (const z of ambPreu) {
      if (y < 100) newPage();
      const label = T(z.name);
      page.drawText(label, { x: 40, y, size: 9.5, font, color: INK });
      const labelW = font.widthOfTextAtSize(label, 9.5);
      const barX = 190;
      const barW = Math.max(6, ((z.rentLatest as number) / maxR) * 220);
      page.drawRectangle({ x: barX, y: y - 2, width: barW, height: 10, color: PINE });
      const valTxt = ` ${fmt0(z.rentLatest as number)} €`;
      page.drawText(valTxt, { x: barX + barW + 6, y, size: 9.5, font: bold, color: DARK });
      if (z.varAnualPct != null) {
        const vt = fmtPct(z.varAnualPct);
        page.drawText(vt, { x: W - 40 - font.widthOfTextAtSize(vt, 9), y, size: 9, font, color: z.varAnualPct >= 0 ? ACCENT : rgb(0.1, 0.45, 0.25) });
      }
      y -= 20;
    }
    espai(4);
    line(
      ca
        ? "Barres = lloguer mitjà vigent (fiances Incasòl), a escala del màxim de les teves zones. L'ordre és estadístic (preu vigent): més barat NO vol dir millor oportunitat — cap criteri de recomanació."
        : "Barras = alquiler medio vigente (fianzas Incasol), a escala del máximo de tus zonas. El orden es estadístico (precio vigente): más barato NO significa mejor oportunidad — ningún criterio de recomendación.",
      8.5,
      GRAY
    );
  }

  // ---------- D · NORMATIVA ----------
  espai(8);
  section(ca ? "D. Canvis normatius i àrees tensionades" : "D. Cambios normativos y áreas tensionadas");
  const fetsNorm = summary.fets.filter((f) => f.kind === "TENSE" || f.kind === "NORMATIVA");
  if (fetsNorm.length > 0) {
    for (const f of fetsNorm) {
      if (y < 100) newPage();
      line(T(`${f.kind === "TENSE" ? (ca ? "ZONA TENSADA" : "ZONA TENSADA") : "NORMATIVA"} · ${f.label}`), 9.5, ACCENT, true);
      y -= 3;
      line(T(f.detail), 9.5, INK, false, 52, 503);
      espai(5);
    }
  } else {
    line(
      ca
        ? "Aquest mes no s'ha detectat cap canvi normatiu ni d'àrees tensionades a les teves zones."
        : "Este mes no se ha detectado ningún cambio normativo ni de áreas tensionadas en tus zonas.",
      10,
      GRAY
    );
  }
  espai(4);
  const tenses = summary.zones.filter((z) => z.isTense);
  line(
    T(
      tenses.length > 0
        ? ca
          ? `Zones vigents actualment declarades àrea de mercat residencial tensat: ${tenses.map((z) => z.name).join(", ")}.`
          : `Zonas vigentes actualmente declaradas área de mercado residencial tensionado: ${tenses.map((z) => z.name).join(", ")}.`
        : ca
          ? "Cap de les teves zones consta actualment com a àrea de mercat residencial tensat."
          : "Ninguna de tus zonas consta actualmente como área de mercado residencial tensionado."
    ),
    9.5
  );

  // ---------- E · VIVENDES ----------
  newPage();
  section(ca ? "E. Vivendes i edificis vigilats" : "E. Viviendas y edificios vigilados");
  if (summary.vivendes.length === 0) {
    line(ca ? "Encara no vigiles cap vivenda per referència catastral." : "Aún no vigilas ninguna vivienda por referencia catastral.", 10, GRAY);
  } else {
    for (const v of summary.vivendes) {
      if (y < 100) newPage();
      text(T(v.alias || v.refcat || (ca ? "Vivenda" : "Vivienda")), 11, DARK, true);
      y -= 3;
      const det: string[] = [];
      if (v.refcat) det.push(`${ca ? "ref. cat." : "ref. cat."} ${v.refcat}`);
      if (v.adreca) det.push(T(v.adreca));
      if (v.anyConstruccio != null) det.push(`${ca ? "any" : "año"} ${v.anyConstruccio}`);
      if (v.municipi) det.push(T(v.municipi));
      if (v.municipiRent != null) det.push(`${fmt0(v.municipiRent)} €/mes${v.municipiPeriode ? ` (${v.municipiPeriode})` : ""}`);
      if (v.municipiTense) det.push(ca ? "municipi tensionat" : "municipio tensionado");
      line(det.length > 0 ? det.join(" · ") : ca ? "sense dades addicionals" : "sin datos adicionales", 9.5, INK, false, 52, 503);
      espai(7);
    }
    line(
      ca
        ? "El preu que es cita és el del MUNICIPI (fiances Incasòl): a nivell de finca només existeix dada quan hi ha importació seccional publicada."
        : "El precio que se cita es el del MUNICIPIO (fianzas Incasol): a nivel de finca solo existeix dato cuando hay importación seccional publicada.",
      8.5,
      GRAY
    );
  }

  // ---------- METODOLOGIA I AVÍS ----------
  espai(8);
  section(ca ? "Metodologia, fonts i avís" : "Metodología, fuentes y aviso");
  (
    ca
      ? [
          "Fonts: fiances d'habitatge Incasòl (renda municipal, períodes oficials), llistats d'àrees de mercat residencial tensat (DOGC) i índex IRAV (INE). Cap altra font.",
          "El resum execuciu i els fets provenen del MATEIX seguiment diari que envia les alertes (una detecció, un fet; sense reinterpretació).",
          "La mitjana de les zones és una mitjana simple amb final descriptiu; no és un índex oficial ponderat per població.",
          "Aquest informe és informació estadística, no assessorament financer, jurídic ni immobiliari; per a decisions contractuals consulta la normativa vigent i un professional.",
          `Històric: aquest document es pot tornar a descarregar sempre que vulguis des del panell → Observatori (regenerat des del resum del ${periodeLabel(summary.periode, "ca")}, que és immutable).`,
        ]
      : [
          "Fuentes: fianzas de vivienda Incasol (renta municipal, períodos oficiales), listas de áreas de mercado residencial tensionado (DOGC) e índice IRAV (INE). Ninguna otra fuente.",
          "El resumen ejecutivo y los hechos provienen del MISMO seguimiento diario que envía las alertas (una detección, un hecho; sin reinterpretación).",
          "La media de las zonas es una media simple con fin descriptivo; no es un índice oficial ponderado por población.",
          "Este informe es información estadística, no asesoramiento financiero, jurídico ni inmobiliario; para decisiones contractuales consulta la normativa vigente y un profesional.",
          `Histórico: este documento se puede volver a descargar siempre que quieras desde el panel → Observatorio (regenerado del resumen de ${periodeLabel(summary.periode, "es")}, que es inmutable).`,
        ]
  ).forEach((s) => {
    line(T(s), 9);
    espai(4);
  });

  footer();
  return pdf.save();
}
