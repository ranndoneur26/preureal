/**
 * v93 — Constructor PDF de l'INFORME D'OPORTUNITAT DE CAPTACIÓ (mòdul PRO).
 *
 * Funció PURA (mateixa convenció que pdf-report.ts / observatori-report.ts):
 * rep la fitxa completa (municipi + OpportunityScore ja calculat) i torna els
 * bytes del PDF. Res s'emmagatzema: el PDF es regenera sota demanda a
 * /api/oportunitats/informe amb la quota PDF_REPORT del pla (30 informes
 * distincts/mes a PRO, clau PDF_REPORT:oportunitat:CODE).
 *
 * Identitat PreuReal reutilitzada: mateixa paleta i fonts de pdf-report.ts
 * (DARK/ACCENT/GRAY/LIGHT + Helvetica, A4), cap estil nou inventat.
 *
 * Honestedat metodològica al document: la confiança va sempre visible al costat
 * de l'IOC, cada sub-indicador porta valor/període/font i el peu recorda que
 * NO és una promesa de rendibilitat ni una valoració.
 */
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { winAnsi, DARK, ACCENT, GRAY, LIGHT, WHITE, W, H } from "./pdf-report";
import {
  IOC_LETTERS,
  IOC_LETTER_LABELS,
  IOC_SUB_META,
  IOC_FONTS,
  IOC_METHODOLOGY,
  renderSignalText,
  type IocMuniResult,
} from "./oportunitat-ioc";

const INK = rgb(0.09, 0.11, 0.09);
const AMBER = rgb(0.6, 0.29, 0.11); // amberdark — avisos

export interface OportunitatReportInput {
  locale: "ca" | "es";
  muni: {
    code: string;
    name: string;
    comarca: string | null;
    province: string | null;
  };
  score: (IocMuniResult & { period: string; methodologyVersion: string; computedAt: string });
  subscriberMasked: string;
  planLabel: string;
}

export interface OportunitatComparacioRow {
  muniName: string;
  score: IocMuniResult;
}

export interface OportunitatComparacioInput {
  locale: "ca" | "es";
  period: string;
  rows: OportunitatComparacioRow[];
  conclusio: { topName: string; ioc: number | null; gaps: Array<{ letter: string; pct: number }> } | null;
  subscriberMasked: string;
  planLabel: string;
}

const fmt0 = (n: number, ca: boolean) =>
  n.toLocaleString(ca ? "ca-ES" : "es-ES", { maximumFractionDigits: 0 });
const fmt1 = (n: number) => n.toLocaleString("ca-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

const STATUS_TXT: Record<string, { ca: string; es: string }> = {
  OK: { ca: "Dades completes", es: "Datos completos" },
  ESTIMACIO_COMARCA: { ca: "Preu de referència de comarca (estimació)", es: "Precio de referencia de comarca (estimación)" },
  PREU_NO_ACTUALITZAT: { ca: "Preu no actualitzat", es: "Precio desactualizado" },
  VOLUM_BAIX: { ca: "Volum de mostres baix", es: "Volumen de muestras bajo" },
  DADES_INSUFICIENTS: { ca: "Evidència insuficient per publicar banda", es: "Evidencia insuficiente para publicar banda" },
  NO_DATA: { ca: "Sense dades", es: "Sin datos" },
};

// ── Informe de FITXA (un municipi) ───────────────────────────────────────────

export async function buildOportunitatPdf(input: OportunitatReportInput): Promise<Uint8Array> {
  const ca = input.locale === "ca";

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page!: PDFPage;
  let pageNo = 0;
  let y = 0;

  const text = (s: string, size = 10, color = INK, b = false, x = 40) => {
    page.drawText(winAnsi(s), { x, y, size, font: b ? bold : font, color });
  };
  const line = (s: string, size = 10, color = INK, b = false, x = 40, max = 515) => {
    const words = s.split(" ");
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      // mesura SEMPRE el text ja sanejat (WinAnsi substitueix → per ->, etc.):
      // pdf-lib no pot mesurar caràcters fora de WinAnsi i llançaria aquí.
      if ((b ? bold : font).widthOfTextAtSize(winAnsi(test), size) > max) {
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
    if (y < 130) newPage();
    text(s, 13, DARK, true);
    y -= 6;
    page.drawRectangle({ x: 40, y, width: 515, height: 1.2, color: ACCENT });
    y -= 16;
  };
  const footer = () => {
    page.drawRectangle({ x: 0, y: 0, width: W, height: 30, color: LIGHT });
    page.drawText(
      winAnsi(
        `Preureal · Detector d'Oportunitats · ${input.muni.name} · ${ca ? "generat el" : "generado el"} ${new Date().toLocaleDateString(ca ? "ca-ES" : "es-ES")} · ${ca ? "no és una promesa de rendibilitat" : "no es una promesa de rentabilidad"}`,
      ),
      { x: 40, y: 11, size: 7.5, font, color: GRAY },
    );
    const pn = ca ? `Pàgina ${pageNo}` : `Página ${pageNo}`;
    page.drawText(winAnsi(pn), { x: W - 40 - font.widthOfTextAtSize(pn, 8), y: 11, size: 8, font, color: GRAY });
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
        winAnsi(
          ca
            ? `Detector d'Oportunitats · ${input.muni.name} · IOC ${input.score.period}`
            : `Detector de Oportunidades · ${input.muni.name} · IOC ${input.score.period}`,
        ),
        { x: 200, y: H - 18, size: 9, font, color: rgb(0.79, 0.83, 0.8) },
      );
    }
  };

  // ---------- PORTADA ----------
  newPage(true);
  page.drawRectangle({ x: 0, y: H - 262, width: W, height: 262, color: DARK });
  page.drawText("Preureal", { x: 40, y: H - 96, size: 34, font: bold, color: WHITE });
  page.drawText(
    winAnsi(ca ? "Detector d'Oportunitats de Captació · informe PRO" : "Detector de Oportunidades de Captación · informe PRO"),
    { x: 40, y: H - 126, size: 12, font, color: rgb(0.79, 0.83, 0.8) },
  );
  page.drawText(winAnsi(input.muni.name), { x: 40, y: H - 160, size: 22, font: bold, color: WHITE });
  page.drawText(
    winAnsi(
      `${input.muni.comarca ?? "—"} · ${input.muni.province ?? "—"} · ${ca ? "període" : "período"} ${input.score.period}`,
    ),
    { x: 40, y: H - 182, size: 10, font, color: rgb(0.79, 0.83, 0.8) },
  );
  // IOC gegant + banda + confiança
  page.drawText(winAnsi(input.score.ioc != null ? `IOC ${fmt1(input.score.ioc)}` : "IOC —"), {
    x: 40,
    y: H - 222,
    size: 26,
    font: bold,
    color: rgb(0.99, 0.78, 0.66),
  });
  const bandTxt =
    input.score.band ?? (ca ? "sense banda (confiança insuficient)" : "sin banda (confianza insuficiente)");
  page.drawText(winAnsi(`${ca ? "banda" : "banda"}: ${bandTxt} · ${ca ? "confiança" : "confianza"} ${Math.round(input.score.confidence * 100)} %`), {
    x: 200,
    y: H - 222,
    size: 11,
    font: bold,
    color: WHITE,
  });
  page.drawText(
    winAnsi(
      `${input.subscriberMasked} · ${input.planLabel} · metodologia v${input.score.methodologyVersion}`,
    ),
    { x: 40, y: H - 246, size: 9, font, color: rgb(0.79, 0.83, 0.8) },
  );

  y = H - 262 - 40;

  // ---------- QUÈ MESURA (metodologia + disclaimer) ----------
  section(ca ? "Què mesura l'IOC" : "Qué mide el IOC");
  line(IOC_METHODOLOGY[input.locale], 9.5, INK);

  y -= 8;
  line(
    ca
      ? `Estat de dades: ${STATUS_TXT[input.score.dataStatus]?.ca ?? input.score.dataStatus} · coberta ${Math.round(input.score.coverageW)} % · confiança ${Math.round(input.score.confidence * 100)} %.`
      : `Estado de datos: ${STATUS_TXT[input.score.dataStatus]?.es ?? input.score.dataStatus} · cobertura ${Math.round(input.score.coverageW)} % · confianza ${Math.round(input.score.confidence * 100)} %.`,
    9.5,
    AMBER,
    true,
  );

  // ---------- PER QUÈ (senyals) ----------
  section(ca ? "Per què pot ser una oportunitat" : "Por qué puede ser una oportunidad");
  if (input.score.signals.length === 0) {
    line(ca ? "Sense senyals destacables amb les dades disponibles." : "Sin señales destacables con los datos disponibles.", 9.5, GRAY);
  } else {
    for (const sig of input.score.signals) {
      line(`· ${renderSignalText(sig, input.locale)}`, 9.5);
      y -= 2;
    }
  }

  // ---------- DESGLOSAMENT A–F ----------
  section(ca ? "Desglossament per indicador (A–F)" : "Desglose por indicador (A–F)");
  for (const letter of IOC_LETTERS) {
    const score = input.score[`ioc${letter}` as "iocA"] as number | null;
    const weight = input.score.weightsUsed[letter];
    const label = IOC_LETTER_LABELS[letter][input.locale];
    if (y < 120) newPage();
    // barra horitzontal fina + valor
    page.drawRectangle({ x: 40, y: y - 2, width: 515, height: 10, color: LIGHT });
    if (score != null) {
      const barW = Math.max(2, (score / 100) * 515);
      page.drawRectangle({ x: 40, y: y - 2, width: barW, height: 10, color: DARK });
      // valor: al costat de la barra quan hi cap (fosc sobre fons clar) o DINS
      // la barra alineat a la dreta en BLANC quan la barra ocupa gairebé tota
      // l'amplada (QA visual v93: el 99,3 queia sobre la barra fosca)
      const vTxt = winAnsi(score.toFixed(1));
      const vW = bold.widthOfTextAtSize(vTxt, 10);
      if (40 + barW + 4 + vW <= 555) {
        page.drawText(vTxt, { x: 40 + barW + 4, y, size: 10, font: bold, color: DARK });
      } else {
        page.drawText(vTxt, { x: 40 + barW - vW - 4, y, size: 10, font: bold, color: WHITE });
      }
    }
    page.drawText(winAnsi(`${letter} · ${label} (${weight} %)`), { x: 44, y: y + 1, size: 8, font: bold, color: score != null ? WHITE : GRAY });
    y -= 22;
  }

  // ---------- SUB-INDICADORS TRAÇABLES ----------
  section(ca ? "Sub-indicadors (valor · normalitzat · període)" : "Sub-indicadores (valor · normalizado · período)");
  for (const sub of input.score.subs) {
    if (y < 110) newPage();
    const meta = IOC_SUB_META[sub.code];
    const rawTxt =
      sub.rawValue != null
        ? Number.isInteger(sub.rawValue)
          ? fmt0(sub.rawValue, ca)
          : fmt1(sub.rawValue)
        : sub.available
          ? "0/1"
          : "—";
    line(
      `${sub.code} ${meta ? meta.label[input.locale] : ""}: ${rawTxt}${meta ? ` ${meta.unit}` : ""} · ${ca ? "norm." : "norm."} ${sub.normalized != null ? sub.normalized.toFixed(1) : "—"} · ${sub.period ?? "—"}`,
      9,
      sub.available ? INK : GRAY,
    );
    y -= 1;
  }
  y -= 6;
  line(
    ca
      ? "Els valors no disponibles es mostren com a «—»: mai s'imputen ni s'interpolen. Fonts: fiances Incasòl, flux anual SODA, DOGC (àrees tensades), Cens 2021 Idescat, padró Idescat, Atlas INE."
      : "Los valores no disponibles se muestran como «—»: nunca se imputan ni se interpolan. Fuentes: fianzas Incasòl, flujo anual SODA, DOGC (áreas tensionadas), Censo 2021 Idescat, padrón Idescat, Atlas INE.",
    8.5,
    GRAY,
  );

  // ---------- CONTEXT DE MERCAT ----------
  section(ca ? "Context de mercat" : "Contexto de mercado");
  const m = input.score.meta;
  const ctx: Array<[string, string]> = [
    [
      ca ? "Renta registrada" : "Renta registrada",
      m.rentEffective != null ? `${fmt0(m.rentEffective, ca)} €/mes${m.rentIsComarcaRef ? (ca ? " (ref. comarca)" : " (ref. comarca)") : ""}` : "—",
    ],
    [ca ? "Mediana de la comarca" : "Mediana de la comarca", m.comarcaMedian != null ? `${fmt0(m.comarcaMedian, ca)} €/mes` : "—"],
    [ca ? "Mediana provincial (any del municipi)" : "Mediana provincial (año del municipio)", m.provinceMedian != null ? `${fmt0(m.provinceMedian, ca)} €/mes` : "—"],
    [ca ? "Taxa d'activitat" : "Tasa de actividad", m.contractsPerK != null ? `${fmt1(m.contractsPerK)} ${ca ? "contractes/1.000 hab" : "contratos/1.000 hab"}` : "—"],
    [ca ? "Flux de contractes (finestra 3 anys)" : "Flujo de contratos (ventana 3 años)", m.flujoGrowth3y != null ? `${m.flujoGrowth3y >= 0 ? "+" : ""}${fmt1(m.flujoGrowth3y)} %` : "—"],
  ];
  for (const [k, v] of ctx) {
    if (y < 90) newPage();
    text(`${k}:`, 9.5, INK, true);
    const kx = 40 + bold.widthOfTextAtSize(`${k}:`, 9.5) + 8;
    page.drawText(winAnsi(v), { x: kx, y, size: 9.5, font, color: INK });
    y -= 16;
  }

  // ---------- FONTS ----------
  section(ca ? "Fonts oficials" : "Fuentes oficiales");
  for (const f of IOC_FONTS) {
    line(`· ${f.name[input.locale]} (${f.url})`, 9, GRAY);
    y -= 1;
  }

  footer();
  return pdf.save();
}

// ── Informe de COMPARACIÓ (fins a 6 municipis) ───────────────────────────────

export async function buildOportunitatComparacioPdf(input: OportunitatComparacioInput): Promise<Uint8Array> {
  const ca = input.locale === "ca";
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page!: PDFPage;
  let pageNo = 0;
  let y = 0;

  const newPage = (first = false) => {
    if (!first) {
      page.drawRectangle({ x: 0, y: 0, width: W, height: 30, color: LIGHT });
      page.drawText(
        winAnsi(`Preureal · ${ca ? "comparació IOC" : "comparación IOC"} · ${ca ? "no és una promesa de rendibilitat" : "no es una promesa de rentabilidad"}`),
        { x: 40, y: 11, size: 7.5, font, color: GRAY },
      );
    }
    page = pdf.addPage([W, H]);
    pageNo++;
    y = H - 60;
    if (!first) {
      page.drawRectangle({ x: 0, y: H - 26, width: W, height: 26, color: DARK });
      page.drawText("Preureal", { x: 40, y: H - 18, size: 10, font: bold, color: WHITE });
      page.drawText(winAnsi(ca ? "Comparació d'oportunitats" : "Comparación de oportunidades"), {
        x: 200,
        y: H - 18,
        size: 9,
        font,
        color: rgb(0.79, 0.83, 0.8),
      });
    }
  };

  // portada compacta
  newPage(true);
  page.drawRectangle({ x: 0, y: H - 180, width: W, height: 180, color: DARK });
  page.drawText("Preureal", { x: 40, y: H - 76, size: 30, font: bold, color: WHITE });
  page.drawText(
    winAnsi(ca ? "Comparació d'oportunitats de captació · informe PRO" : "Comparación de oportunidades de captación · informe PRO"),
    { x: 40, y: H - 104, size: 11, font, color: rgb(0.79, 0.83, 0.8) },
  );
  page.drawText(
    winAnsi(`${ca ? "període" : "período"} ${input.period} · ${input.rows.length} ${ca ? "municipis" : "municipios"}`),
    { x: 40, y: H - 130, size: 12, font: bold, color: WHITE },
  );
  page.drawText(winAnsi(`${input.subscriberMasked} · ${input.planLabel}`), { x: 40, y: H - 152, size: 9, font, color: rgb(0.79, 0.83, 0.8) });

  y = H - 180 - 40;

  // taula: municipi · IOC · banda · confiança · lletres
  const header = ca
    ? ["Municipi", "IOC", "Banda", "Conf.", "A", "B", "C", "D", "E", "F", "Renta"]
    : ["Municipio", "IOC", "Banda", "Conf.", "A", "B", "C", "D", "E", "F", "Renta"];
  const colX = [40, 175, 205, 262, 300, 330, 360, 390, 420, 450, 480];
  const drawHeader = () => {
    page.drawRectangle({ x: 40, y: y - 4, width: 515, height: 14, color: LIGHT });
    header.forEach((h, i) => {
      page.drawText(winAnsi(h), { x: colX[i], y, size: 8, font: bold, color: GRAY });
    });
    y -= 20;
  };
  drawHeader();
  for (const r of [...input.rows].sort((a, b) => (b.score.ioc ?? -1) - (a.score.ioc ?? -1))) {
    if (y < 80) {
      newPage();
      drawHeader();
    }
    const vals = [
      r.muniName.slice(0, 24),
      r.score.ioc != null ? r.score.ioc.toFixed(1) : "—",
      r.score.band ?? "—",
      `${Math.round(r.score.confidence * 100)} %`,
      ...(["A", "B", "C", "D", "E", "F"] as const).map((l) => {
        const v = r.score[`ioc${l}` as "iocA"] as number | null;
        return v != null ? v.toFixed(0) : "—";
      }),
      r.score.meta?.rentEffective != null ? `${fmt0(r.score.meta?.rentEffective as number, ca)}` : "—",
    ];
    vals.forEach((v, i) => {
      page.drawText(winAnsi(String(v)), { x: colX[i], y, size: 9, font: i === 0 ? bold : font, color: INK });
    });
    y -= 18;
  }

  y -= 10;
  if (input.conclusio) {
    page.drawText(winAnsi(ca ? "Conclusió basada en dades" : "Conclusión basada en datos"), { x: 40, y, size: 12, font: bold, color: DARK });
    y -= 8;
    page.drawRectangle({ x: 40, y, width: 515, height: 1.2, color: ACCENT });
    y -= 16;
    const gaps = input.conclusio.gaps
      .map((g) => `${IOC_LETTER_LABELS[g.letter as "A"]?.[input.locale] ?? g.letter} (${g.pct >= 0 ? "+" : ""}${fmt1(g.pct)})`)
      .join(" · ");
    const concl =
      input.locale === "ca"
        ? `${input.conclusio.topName} encapçala la comparació (IOC ${input.conclusio.ioc != null ? fmt1(input.conclusio.ioc) : "—"}). Es diferencia sobretot en: ${gaps}. La confiança indica quants pesos tenen dada; un municipi amb poca evidència no hauria de descartar-se només per l'IOC.`
        : `${input.conclusio.topName} encabeza la comparación (IOC ${input.conclusio.ioc != null ? fmt1(input.conclusio.ioc) : "—"}). Se diferencia sobre todo en: ${gaps}. La confianza indica cuántos pesos tienen dato; un municipio con poca evidencia no debería descartarse solo por el IOC.`;
    for (const chunk of concl.split(/(?<=\.) /)) {
      if (y < 80) newPage();
      const words = chunk.split(" ");
      let cur = "";
      for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        // mesura el text sanejat (mateixa correcció que line() de la fitxa)
        if (font.widthOfTextAtSize(winAnsi(test), 9.5) > 515) {
          page.drawText(winAnsi(cur), { x: 40, y, size: 9.5, font, color: INK });
          y -= 14;
          cur = w;
        } else cur = test;
      }
      if (cur) {
        page.drawText(winAnsi(cur), { x: 40, y, size: 9.5, font, color: INK });
        y -= 14;
      }
    }
  }

  y -= 8;
  page.drawText(winAnsi(IOC_METHODOLOGY[input.locale].slice(0, 320) + "…"), { x: 40, y, size: 8.5, font, color: GRAY });
  y -= 14;
  page.drawText(winAnsi(ca ? "Intel·ligència comercial amb dades verificables: NO és una promesa de rendibilitat ni una valoració." : "Inteligencia comercial con datos verificables: NO es una promesa de rentabilidad ni una valoración."), {
    x: 40,
    y,
    size: 8.5,
    font: bold,
    color: AMBER,
  });

  return pdf.save();
}
