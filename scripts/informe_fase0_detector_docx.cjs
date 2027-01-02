/**
 * FASE 0 — Auditoría «Detector de Oportunidades de Captación por Municipio»
 * Generador del informe entregable (.docx): receta R1 (paleta DM-1, tech),
 * 3 secciones (portada / índice romano / cuerpo arábigo), TOC real.
 * Ejecutar: node scripts/informe_fase0_detector_docx.cjs
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, AlignmentType, HeadingLevel, PageNumber, BorderStyle,
  WidthType, ShadingType, TableLayoutType, SectionType, NumberFormat,
  TableOfContents, PageBreak,
} = require("docx");
const fs = require("fs");
const path = require("path");

// ── Paleta DM-1 (Deep Cyan — tech) ──────────────────────────────────────────
const P = {
  bg: "162235",
  accent: "37DCF2",
  cover: { titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", footerColor: "687078" },
  table: { headerBg: "1B6B7A", headerText: "FFFFFF", accentLine: "1B6B7A", innerLine: "C8DDE2", surface: "EDF3F5" },
};
const INK = "1C2430";      // cuerpo
const H1C = "0F2A3C";      // H1
const H2C = "1B6B7A";      // H2
const GRAY = "5A6570";

const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };

// ── calcTitleLayout adaptado a texto latino ────────────────────────────────
function splitTitleLinesLatin(title, maxChars) {
  const words = title.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + (cur ? " " : "") + w).length <= maxChars) {
      cur += (cur ? " " : "") + w;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  // sin huérfanos: última línea con 1 palabra corta se fusiona
  if (lines.length > 1 && lines[lines.length - 1].length <= 4) {
    const last = lines.pop();
    lines[lines.length - 1] += " " + last;
  }
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  const charW = (pt) => pt * 11; // latino medio (Arial bold)
  let titlePt = preferredPt, lines;
  while (titlePt >= minPt) {
    const cpl = Math.floor(maxWidthTwips / charW(titlePt));
    if (cpl < 8) { titlePt -= 2; continue; }
    lines = splitTitleLinesLatin(title, cpl);
    if (lines.length <= 3) break;
    titlePt -= 2;
  }
  if (!lines || lines.length > 3) {
    lines = splitTitleLinesLatin(title, Math.floor(maxWidthTwips / charW(minPt)));
    titlePt = minPt;
  }
  return { titlePt, titleLines: lines };
}
function calcCoverSpacing(prm) {
  const { titleLineCount = 1, titlePt = 36, hasSubtitle = false, hasEnglishLabel = false,
    metaLineCount = 0, fixedHeight = 400, pageHeight = 16838 } = prm;
  const SAFETY = 1200;
  const usable = pageHeight - SAFETY;
  const contentH = titleLineCount * (titlePt * 23 + 200) + (hasSubtitle ? 12 * 23 + 600 : 0) +
    (hasEnglishLabel ? 9 * 23 + 600 : 0) + metaLineCount * (10 * 23 + 100) + fixedHeight + 3 * 300;
  const remaining = Math.max(usable - contentH, 400);
  const FOOTER_MIN = 800;
  const rawTop = Math.floor(remaining * 0.45);
  const rawBottom = Math.floor(remaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, FOOTER_MIN);
  const topSpacing = Math.max(rawTop - Math.max(0, FOOTER_MIN - rawBottom), 400);
  return { topSpacing, bottomSpacing };
}

// ── Portada R1 ─────────────────────────────────────────────────────────────
function buildCoverR1(config) {
  const padL = 1200, padR = 800;
  const availableWidth = 11906 - padL - padR - 300;
  const { titlePt, titleLines } = calcTitleLayout(config.title, availableWidth, 40, 24);
  const titleSize = titlePt * 2;
  const spacing = calcCoverSpacing({
    titleLineCount: titleLines.length, titlePt,
    hasSubtitle: !!config.subtitle, hasEnglishLabel: !!config.englishLabel,
    metaLineCount: (config.metaLines || []).length, fixedHeight: 400,
  });
  const accentLeft = { style: BorderStyle.SINGLE, size: 8, color: P.accent, space: 12 };
  const children = [];
  children.push(new Paragraph({ spacing: { before: spacing.topSpacing } }));
  if (config.englishLabel) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 500 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: P.accent, space: 8 } },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: P.accent,
        font: { ascii: "Arial" }, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      indent: { left: padL },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true,
        color: P.cover.titleColor, font: { eastAsia: "Arial", ascii: "Arial" } })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      indent: { left: padL }, spacing: { after: 800, line: 340, lineRule: "atLeast" },
      children: [new TextRun({ text: config.subtitle, size: 24, color: P.cover.subtitleColor,
        font: { eastAsia: "Arial", ascii: "Arial" } })],
    }));
  }
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      indent: { left: padL + 200 }, spacing: { after: 80 },
      border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 22, color: P.cover.metaColor,
        font: { eastAsia: "Arial", ascii: "Arial" } })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: spacing.bottomSpacing } }));
  children.push(new Paragraph({
    indent: { left: padL, right: padR },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: P.accent, space: 8 } },
    spacing: { before: 200 },
    children: [
      new TextRun({ text: config.footerLeft || "", size: 16, color: P.cover.footerColor, font: { ascii: "Arial" } }),
      new TextRun({ text: "                                        " }),
      new TextRun({ text: config.footerRight || "", size: 16, color: P.cover.footerColor, font: { ascii: "Arial" } }),
    ],
  }));
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: 16838, rule: "exact" },
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, fill: P.bg }, borders: noBorders,
        children,
      })],
    })],
  })];
}

// ── Helpers de cuerpo ──────────────────────────────────────────────────────
function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 160, line: 380, lineRule: "atLeast" },
    children: [new TextRun({ text, bold: true, size: 30, color: H1C, font: { ascii: "Arial", eastAsia: "Arial" } })],
  });
}
function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 260, after: 120, line: 330, lineRule: "atLeast" },
    children: [new TextRun({ text, bold: true, size: 26, color: H2C, font: { ascii: "Arial", eastAsia: "Arial" } })],
  });
}
function h3(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 200, after: 100 },
    children: [new TextRun({ text, bold: true, size: 23, color: INK, font: { ascii: "Arial", eastAsia: "Arial" } })],
  });
}
// Párrafo: admite segmentos [texto, {b:true}] para negritas puntuales
function p(content, opts = {}) {
  const segs = typeof content === "string" ? [[content]] : content;
  const runs = segs.map((item) => {
    const seg = Array.isArray(item) ? item : [item];
    const text = seg[0];
    const o = seg[1] || {};
    return new TextRun({
      text, size: opts.size || 22, bold: !!o.b, italics: !!o.i,
      color: o.color || (opts.color || INK), font: { ascii: "Calibri", eastAsia: "Calibri" },
    });
  });
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { after: 120, line: 312 },
    children: runs,
  });
}
function bullet(content) {
  const segs = typeof content === "string" ? [[content]] : content;
  const runs = segs.map((item) => {
    const seg = Array.isArray(item) ? item : [item];
    const text = seg[0];
    const o = seg[1] || {};
    return new TextRun({ text, size: 22, bold: !!o.b, color: o.color || INK,
      font: { ascii: "Calibri", eastAsia: "Calibri" } });
  });
  return new Paragraph({ bullet: { level: 0 }, spacing: { after: 80, line: 312 }, children: runs });
}
function caption(text) {
  return new Paragraph({
    keepNext: true, spacing: { before: 160, after: 80 },
    children: [new TextRun({ text, bold: true, size: 20, color: GRAY, font: { ascii: "Calibri" } })],
  });
}
// Tabla zebra con tokens DM-1
function tbl(headers, rows, widths) {
  const n = headers.length;
  const w = widths || headers.map(() => Math.floor(100 / n));
  const mkCell = (text, isHeader, wPct, i) => new TableCell({
    width: { size: wPct, type: WidthType.PERCENTAGE },
    shading: { type: ShadingType.CLEAR, fill: isHeader ? P.table.headerBg : (i % 2 === 1 ? P.table.surface : "FFFFFF") },
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    children: [new Paragraph({
      spacing: { line: 312 },
      children: [new TextRun({ text: String(text), bold: isHeader, size: 19,
        color: isHeader ? P.table.headerText : INK, font: { ascii: "Calibri" } })],
    })],
  });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: P.table.accentLine },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: P.table.accentLine },
      left: NB, right: NB,
      insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: P.table.innerLine },
      insideVertical: NB,
    },
    rows: [
      new TableRow({
        tableHeader: true, cantSplit: true,
        children: headers.map((t, i) => mkCell(t, true, w[i], 0)),
      }),
      ...rows.map((r, ri) => new TableRow({
        cantSplit: true,
        children: r.map((t, i) => mkCell(t, false, w[i], ri)),
      })),
    ],
  });
}

const pageHeader = () => new Header({
  children: [new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "Auditoría Fase 0 · Detector de Oportunidades de Captación — PreuReal Pro Agents", size: 16, color: "808080", font: { ascii: "Calibri" } })],
  })],
});
const pageFooter = () => new Footer({
  children: [new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "808080" })],
  })],
});

// ═════════════════════════════════ CONTENIDO ════════════════════════════════
const body = [];

// ── Resumen ejecutivo ──
body.push(h1("Resumen ejecutivo"));
body.push(p([["El presente informe constituye la Fase 0 (auditoría bloqueante) del módulo ", { b: true }], ["«Detector de Oportunidades de Captación por Municipio»", { b: true }], [", un módulo exclusivo del plan Pro Agents con motor de puntuación IOC (índice de oportunidad de captación, escala 0–100), radar con mapa, ranking, ficha por municipio, comparador de hasta 6 municipios, integración con el Observatori e informes PDF."]]));
body.push(p("La auditoría se realiza sobre el repositorio real (rama main, v92, árbol limpio), con sondeo de solo lectura contra la base de datos local recargada con el snapshot real de los 947 municipios y con consultas a los probes públicos de producción. No se ha escrito ni una línea de código de producción."));
body.push(p([["Hallazgos principales:", { b: true }]]));
body.push(bullet("Los 947 municipios de Cataluña tienen hoy precio de renta municipal directo (73,2 %, Incasòl) o referencia de comarca 2025 marcada como estimación (26,8 %); no existe ningún municipio sin dato (SENSE_DADA = 0)."));
body.push(bullet([["El hueco de datos n.º 1 declarado en el encargo queda ", {}], ["corregido con evidencia", { b: true }], [": la serie anual municipal de contratos con fianza (2007–2025, 15.297 observaciones) ya está importada en StatObservation y publicada por el módulo Anàlisi. Su uso en el indicador B es una decisión del propietario (D2), no una ingesta nueva.", {}]]));
body.push(bullet("Renta neta media por hogar disponible para el 100 % de los 947 municipios (INE Atlas); IPVA municipal solo para 124 municipios de más de 10.000 habitantes; censo de tenencia 2021 para 615."));
body.push(bullet("497 municipios (52,6 %) tienen menos de 10 contratos en el periodo vigente: el diseño exige controles de volumen mínimo, ventanas multianuales y una confianza separada del IOC para evitar clasificaciones con evidencia insuficiente."));
body.push(bullet("Se proponen 2 tablas nuevas estrictamente aditivas (OpportunityScore y OpportunityConfig), 6 endpoints bajo el dispatcher único existente, un hub con pestañas (Radar, Ranking, Ficha, Comparador, Guardados) con una sola entrada de menú, i18n ca/es completo y PDF reutilizando el motor existente."));
body.push(p("El informe detalla a continuación el inventario de cobertura por fuente, la clasificación de los indicadores A–F, los municipios sin cobertura suficiente, los componentes reutilizables, el plan de datos y de interfaz, los riesgos con mitigación, el plan por fases y las cuatro decisiones (D1–D4) que requieren validación expresa del propietario antes de iniciar la Fase 1."));

// ── 1. Alcance y método ──
body.push(h1("1. Alcance, método y advertencia de interpretación"));
body.push(p("Base auditada: rama main del repositorio ranndoneur26/preureal en el commit 6df431d (v92, Simulador de inversión inmobiliaria), con el árbol de trabajo limpio. El método combina tres fuentes de evidencia: lectura directa del código y de los tests reales del proyecto; sondeo SQL de solo lectura contra el PostgreSQL local del sandbox recargado con el seed real de los 947 municipios (scripts/seed_municipis_pglocal.ts, datos Incasòl y DOGC de producción); y consulta de los probes públicos de producción (www.preureal.com) el 2 de enero de 2027. El script de sondeo queda conservado en scripts/auditoria_fase0_detector_pg.ts para su reproducibilidad. No ha habido ninguna escritura ni ningún DDL."));
body.push(p([["Advertencia de interpretación (riesgo declarado): ", { b: true }], ["la «spec v1.0 adjunta» referenciada en el encargo no ha llegado como archivo: en la carpeta de subidas solo existe muestra.jpg (usada por v92) y capturas de sesiones anteriores. La auditoría se basa íntegramente en los requisitos contenidos en el propio mensaje del encargo, que solo nombra expresamente los indicadores B (actividad del mercado, 25 %), E (contexto normativo, 10 %) y F (parque inmobiliario, 10 %), junto con el motor IOC 0–100, el radar con mapa, el ranking, la ficha, el comparador de hasta 6, la integración con el Observatori y los informes PDF.", {}]]));
body.push(p("En consecuencia, la nominación de los indicadores A, C y D de la sección 3 es una interpretación fundamentada en los datos disponibles y en el objetivo de negocio (captación de carteras de alquiler para agentes). Es el primer punto a validar en el gate (decisión D1). Ninguna parte de esta auditoría inventa funcionalidades de una especificación que no se ha podido leer."));

// ── 2. Inventario ──
body.push(h1("2. Inventario real de columnas y cobertura por fuente"));
body.push(p("Cada cifra de esta sección procede del sondeo a la base de datos o del probe público de producción; nada es estimación. Los periodos, unidades y fechas de actualización acompañan siempre a cada cobertura."));
body.push(h2("2.1 Tabla Municipality (947 filas: Incasòl/Gencat, DOGC, Idescat, ICGC)"));
body.push(caption("Tabla 1: Cobertura real por columna de Municipality"));
body.push(tbl(
  ["Columna", "Cobertura", "Periodo y observaciones"],
  [
    ["code (6 dígitos Gencat/ICGC)", "947/947", "Identificador; ineCode presente en 692 (73,1 %), el resto derivable por prefijo (convención ya usada por el importador de flujo)"],
    ["name, lat, lng, comarca, province", "947/947", "43 comarcas; 4 provincias: Barcelona 311, Lleida 231, Girona 221, Tarragona 184"],
    ["rentLatest (€/mes, fiances Incasòl)", "693 (73,2 %)", "rentSource = INCASOL"],
    ["rentPeriod", "693 con periodo", "2025: 545 · 2024: 45 · 2023: 26 · 2022 o anterior: 77 (dato no actualizado por la fuente)"],
    ["rentPrevYear", "611 (64,5 %)", "Año anterior al vigente de cada municipio"],
    ["rentHistory (JSON anual)", "693", "Con 2 o más años: 634 · con 5 o más: 564 · con 10 o más: 465 · máximo: 21. Series con huecos; regla del repo: nunca interpolar"],
    ["contractsLatest", "945 (99,8 %)", "P25 = 2 · mediana = 8 · P75 = 42 · máximo = 30.789 (Barcelona, 2025). Menos de 10 contratos: 497 (52,6 %); menos de 30: 656"],
    ["comarcaRefLatest/Period", "254 (26,8 %)", "Todos con periodo 2025; media ponderada por contratos de la comarca, marcada como estimación"],
    ["rentSource", "947", "INCASOL 693 · COMARCA_REF 254 · SENSE_DADA 0"],
    ["isTense / tenseList", "302 municipios", "Lista A (TER/3739/2026, DOGC 19-10-2026): 118 · B (TER/2408/2024, DOGC 3-7-2024): 131 · C (TER/3740/2026, DOGC 19-10-2026): 53. Estado vigente, sin historial"],
    ["boundary (GeoJSON ICGC)", "Caché perezoso", "Se llena al consultar la ficha (30 días de TTL); la cobertura real es la acumulada por visitas, no las 947"],
  ],
  [24, 16, 60]
));
body.push(h2("2.2 StatObservation y DataSource (INE, Idescat, Incasòl-flujo) — producción, probe del 2-1-2027"));
body.push(caption("Tabla 2: Observaciones estadísticas por fuente, nivel y periodo"));
body.push(tbl(
  ["Fuente / variable", "Nivel", "Obs.", "Cobertura", "Periodo y actualización"],
  [
    ["INE IPVA: índice y tasa anual (base 2015)", "MUNI", "1.222", "124 municipios", "Serie anual; INE solo publica municipios de más de 10.000 hab. Última importación 2026-12-01"],
    ["INE IPVA: índice y tasa anual", "PROV / CCAA / ESTATAL", "40 / 10 / 10", "4 provincias, Catalunya, España", "Serie anual"],
    ["INE Atlas de renta: neta media por hogar y por persona (€/año)", "MUNI", "9.240", "947 (100 %)", "Serie anual; última importación 2026-12-01"],
    ["INE Atlas de renta", "PROV / CCAA / ESTATAL", "40 / 10 / 4", "—", "Serie anual"],
    ["Idescat padrón: población total, sexo y tramos de edad", "CAT / COM / MUNI", "11.364 en MUNI", "947", "12 años de serie; cron demografia diario"],
    ["Idescat territorio y hogares: superficie, densidad, tamaño medio de hogar", "MUNI", "947 / 913–947", "947", "Anual; cron diario"],
    ["Incasòl flujo (SODA qww9-bvhh, anual): contratos con fianza depositada", "MUNI", "15.297", "947 (verificada)", "Serie 2007–2025 verificada en producción; cron rental-share mensual (día 5)"],
  ],
  [30, 14, 10, 16, 30]
));
body.push(p("El módulo «Anàlisi» ya cruza estas series públicamente (serie de contratos, crecimiento a 5 años, contratos por 1.000 habitantes, cruce precio-contratos-población) sin gating, al tratarse de contenido descriptivo."));
body.push(h2("2.3 RentalShareObservation, Building y otras tablas"));
body.push(p("RentalShareObservation: el porcentaje censal de alquiler (Cens 2021 de tenencia, Idescat censh) está disponible para 615 municipios con estado CENS_REF_ONLY en producción; el máximo real observado es Alp (34,2 %) y el mínimo ronda el 12 %, con Barcelona en 31,1 % y Manresa en 28,3 %. El indicador compuesto estimado (stock de fianzas vigentes sobre parque catastral) sigue pendiente de que las fuentes oficiales publiquen numerador y denominador, por lo que hoy no puede calcularse sin inventar. La convención de methodologyVersion y dataStatus ya existe y se reutilizará."));
body.push(p("Building: vacía en el seed local; en producción es caché bajo demanda de la ficha del mapa (RTT construcciones ICGC). El año de construcción es parcial (yearSource CADASTRE_DNP o IMPORT) y las rentas medias por isla alimentan las bandas P25/mediana/P75 del motor de indicadores con filtro IQR ponderado. El número de edificios no equivale al número de viviendas en alquiler."));
body.push(p("Otras tablas relevantes: RentalAid (catálogo editorial de ayudas con fecha de revisión y fuente), ImportRun (trazabilidad por fuente), AuditLog, RateLimit, PlanSetting (planes FREE y PRO con la fila PREMIUM archivada), Favorite (entidades MUNI y BUILDING), UserAlert (PRICE, TENSE, NORMATIVA), UserNotification (con idempotencia por hecho), PriceAlertLog, MonthlyReport, SavedComparison (límite de 6 = comparatorMax del plan PRO) y SubscriptionUsage (cuota PDF de 30 informes distintos al mes)."));
body.push(p("Actualizaciones activas (crons de vercel.json): demografia y entorn diarios; emails, alertes e history-ttl diarios; rental-share el día 5 de cada mes; ine trimestral (marzo, junio, septiembre, diciembre); observatori-informes el día 1. Además, scripts/update_all.sh ejecuta el refresco trimestral completo."));

// ── 3. Indicadores ──
body.push(h1("3. Clasificación de los indicadores"));
body.push(h2("3.1 Taxonomía propuesta (decisión D1)"));
body.push(p("Con los pesos del encargo (25/25/15/15/10/10) y los tres indicadores nominados expresamente (B, E, F), la interpretación propuesta para los restantes es la siguiente, pendiente de validación."));
body.push(caption("Tabla 3: Indicadores A–F y componentes con datos reales"));
body.push(tbl(
  ["Letra y peso", "Indicador", "Componentes con datos reales"],
  [
    ["A — 25 %", "Nivel y evolución del precio de la renta", "rentLatest y rentPeriod; rentPrevYear (611); rentHistory (693, hasta 21 años); posición frente a mediana de comarca, provincia y Catalunya (motor territorial existente); referencia de comarca (254, marcada)"],
    ["B — 25 %", "Actividad del mercado (nominado)", "contractsLatest (945) y posición relativa por comarca y tamaño; serie de flujo 2007–2025 (15.297 observaciones) si se aprueba D2"],
    ["C — 15 %", "Tensión del mercado", "isTense y tenseList (302, listas A/B/C vigentes con resolución y DOGC); peso censal del alquiler (615)"],
    ["D — 15 %", "Demanda estructural y solvencia", "Serie del padrón (12 años) para crecimiento; renta neta media por hogar (947); esfuerzo económico existente (EFFORT); tamaño medio del hogar"],
    ["E — 10 %", "Contexto normativo (nominado)", "Estado tensado vigente; serie IRAV (índice de actualización, NORM_FACTS); catálogo RentalAid con fecha de revisión"],
    ["F — 10 %", "Parque inmobiliario (nominado)", "Cens 2021 de tenencia (615); edad y dispersión de Building (parcial); propiedades residenciales pendientes de fuente"],
  ],
  [14, 26, 60]
));
body.push(h2("3.2 Verificación de los cinco huecos declarados"));
body.push(p([["Hueco 1 (sin serie histórica municipal de contratos): ", { b: true }], ["corregido con evidencia. La serie existe, ya importada y servida: StatObservation con la variable INCASOL_CONTRACTES_PERIODE (fuente SODA Incasòl, 15.297 observaciones MUNI, serie anual 2007–2025, verificada en producción para Barcelona, Abrera, Alpens y Calders). No requiere ninguna ingesta nueva. Si el propietario mantiene la restricción del encargo, el indicador B usará solo volumen vigente y posición relativa (opción B-1); si acepta emplear la serie ya presente, la evolución de contratos es calculable con controles de volumen (opción B-2, recomendada). Decisión D2.", {}]]));
body.push(p([["Hueco 2 (contexto normativo sin historial global): ", { b: true }], ["confirmado. tenseList es estado vigente y no existe un registro global de cambios normativos; los cambios recientes solo pueden inferirse de la serie IRAV y del estado tensado vigente. No se inventará historial: E puntúa estado vigente más IRAV, con confianza limitada.", {}]]));
body.push(p([["Hueco 3 (edificios no son viviendas en alquiler): ", { b: true }], ["confirmado. F usará el censo 2021 (615) como referencia estructural y declarará el límite de interpretación.", {}]]));
body.push(p([["Hueco 4 (series con huecos, sin interpolar): ", { b: true }], ["confirmado. Hay 77 municipios Incasòl con periodo 2022 o anterior; se aplicará rentSource y dataStatus, comparación en año común y nunca interpolación.", {}]]));
body.push(p([["Hueco 5 (declarar datos insuficientes y no clasificar): ", { b: true }], ["confirmado e integrado al diseño: campo de confianza separado del IOC y estado de datos por resultado (sección 6.1).", {}]]));
body.push(h2("3.3 Clasificación final"));
body.push(p([["Calculables directamente: ", { b: true }], ["nivel de renta municipal (947 con Incasòl o referencia de comarca marcada); variación interanual (611); posición frente a mediana territorial (motor existente); volumen vigente de contratos (945) y posición relativa; tensión declarada (302); peso censal del alquiler (615); renta neta por hogar (947) y esfuerzo económico; estado normativo vigente con IRAV; porcentaje de viviendas principales en alquiler del censo 2021 (615).", {}]]));
body.push(p([["Calculables con desarrollo adicional (motor puro nuevo, sin ingesta): ", { b: true }], ["tendencia robusta multianual sobre rentHistory; evolución del flujo 2007–2025 y contratos por 1.000 habitantes (solo con D2); posición relativa por estrato de tamaño; crecimiento poblacional a N años; derivadas demográficas; y la normalización IOC: percentiles o z-scores acotados por provincia, redistribución proporcional de pesos ante ausentes, confianza por cobertura y volumen, y versionado metodológico.", {}]]));
body.push(p([["No calculables con los datos actuales: ", { b: true }], ["historial global de entrada y salida de municipios en las listas tensadas (faltaría un registro histórico DOGC; las tres resoluciones vigentes sí pueden fecharse); porcentaje estimado de alquiler sobre parque catastral (pendiente de que Incasòl publique el stock vigente y Catastro el denominador); número exacto de viviendas en alquiler; evolución anual del parque (siguiente censo); y precio de venta municipal (fuera del alcance: el producto es de alquiler).", {}]]));

// ── 4. Municipios sin cobertura ──
body.push(h1("4. Municipios sin cobertura suficiente para clasificar"));
body.push(p("Regla propuesta para la Fase 1: el IOC numérico se calcula siempre que exista precio (directo o referencia de comarca), es decir para los 947 municipios, pero la banda de oportunidad (alta, media, baja) solo se publica con confianza suficiente, y el estado de datos lo explica en caso contrario. Los números reales para calibrar los umbrales son los siguientes."));
body.push(caption("Tabla 4: Situaciones de cobertura y tratamiento propuesto"));
body.push(tbl(
  ["Situación", "Municipios", "Tratamiento propuesto"],
  [
    ["Incasòl directo con periodo 2025", "545", "Plena elegibilidad"],
    ["Incasòl con periodo 2024", "45", "Elegible con penalización leve de confianza"],
    ["Incasòl con periodo 2023", "26", "Elegible con penalización de confianza"],
    ["Incasòl con periodo 2022 o anterior", "77", "Precio no actualizado: A puntúa con la historia hasta el último año; confianza penalizada"],
    ["Solo referencia de comarca 2025 (estimación marcada)", "254", "IOC calculable marcado como estimación; 251 de ellos con menos de 10 contratos implican B de confianza muy baja"],
    ["Menos de 10 contratos en el periodo vigente", "497 (52,6 %)", "Ventana multianual del flujo (3 años) y/o confianza de B reducida; nunca exclusión silenciosa"],
    ["Variación interanual no disponible", "336", "A puntúa sin componente de evolución (redistribución de pesos)"],
  ],
  [40, 14, 46]
));
body.push(p("Estimación con umbrales propuestos (precio vigente de 2023 o posterior, al menos 3 indicadores con dato y contratos suficientes o ventana multianual): unos 600 a 650 municipios con banda publicable; entre 80 y 120 en situación de estimación (referencia de comarca con volumen bajo); y el resto con evidencia insuficiente. La cifra exacta saldrá del precálculo de la Fase 2 con los pesos validados."));

// ── 5. Componentes ──
body.push(h1("5. Componentes reutilizables (inventario verificado)"));
body.push(caption("Tabla 5: Componentes existentes y su uso en el Detector"));
body.push(tbl(
  ["Componente", "Uso en el Detector"],
  [
    ["src/lib/indicators.ts e indicators-data.ts", "Normalización, medias territoriales, bandas, esfuerzo; capa de lectura con caché"],
    ["src/lib/territorial.ts", "Series municipales, agregados por año, variación interanual, medianas y extremos por año"],
    ["src/lib/stats.ts", "Filtro de atípicos IQR ponderado (control de extremos)"],
    ["src/lib/analisi.ts", "Patrón de cruce de series (precio, contratos, población) y crecimiento a 5 años"],
    ["src/lib/rental-share.ts", "Lectura del flujo anual, censo 2021 e indicador compuesto"],
    ["src/lib/simulador-inversio.ts (v92)", "Patrón de referencia del módulo: motor 100 % puro, parseo sanitizado, renta efectiva fianza o referencia marcada, límite de 6, cero escrituras"],
    ["src/lib/observatori.ts y rutas _impl/observatori", "Integración de favoritos, alertas y notificaciones; patrón de gating PRO con límites por plan"],
    ["src/lib/plans.ts", "comparatorMax 6, planAllows, getPlanSettings (features configurables), normalizePlan"],
    ["src/lib/indicators-gating.ts (gateIndicators)", "Patrón de gate de servidor: el plan FREE recibe nulls y teaser, nunca datos de pago"],
    ["src/lib/consulta-gate.ts", "Gate de sesión y cuota de consulta detallada"],
    ["Motores PDF (pdf-report, pdf-comparison, observatori-report)", "Identidad PDF (paleta, winAnsi) y patrón de informe pura bajo demanda"],
    ["src/components/AppShell.tsx", "Registro de la vista, una entrada de menú y enlace en el pie"],
    ["src/components/views/MapView.tsx y Leaflet", "Mapa, GeoJSON de límites, tooltip; coroplético con escala de renta existente"],
    ["src/lib/chart-palette.ts", "Escala de renta, colores de serie y tonos de variación"],
    ["src/components/charts y src/components/ui", "Gráficos y componentes visuales del sistema de diseño"],
    ["SimuladorView y ValuationPanel", "Candau PRO en cliente (patrón useUserPlan y candado)"],
    ["ComparadorView, /api/comparator y SavedComparison", "Comparador de hasta 6 y comparaciones guardadas (POST restringido a PRO)"],
    ["AdminView y /api/admin/plan-settings", "Panel de administración de features por plan sobre JSON"],
    ["src/lib/i18n.ts", "Claves ca/es y función t"],
    ["src/lib/cache.ts", "Caché en memoria con coalescing para agregados"],
    ["gen_api_dispatcher.py y check_repo.mjs", "Registro de rutas _impl y gate anti-drift del build"],
    ["src/app/simulador/page.tsx y sitemap.ts", "Patrón de página fina indexable con HashBridge y metadata"],
    ["tests/simulador_inversio.test.ts (S1–S7)", "Patrón de suite: motor puro, honestidad de nulls, gating de rutas, cableado, cero escrituras"],
  ],
  [42, 58]
));

// ── 6. Plan de datos ──
body.push(h1("6. Plan de modelos nuevos y endpoints"));
body.push(h2("6.1 Modelos Prisma nuevos (migración aditiva)"));
body.push(p("Se proponen dos modelos nuevos en una migración con carpeta propia y cabecera «Migració ADDITIVA: cap taula existent no es toca». OpportunityScore: resultados del precálculo por municipio y periodo, con IOC total, desglose por indicador (iocA a iocF, nulo cuando no disponible), pesos usados (JSON), confianza (0 a 1), estado de datos (OK, estimación de comarca, precio no actualizado, volumen bajo, datos insuficientes), señales explicables (JSON), versión de metodología, fecha de cálculo e identificador de ejecución. Único por municipio, periodo y versión. OpportunityConfig: una fila activa con pesos (validados a suma 100), umbrales de bandas, mínimos de datos, activación de indicadores, versión de metodología, fecha y autor. Los cambios de configuración se registran en AuditLog y no son retroactivos: los informes ya emitidos conservan su versión."));
body.push(p("Justificación según el contrato de base de datos del encargo: rendimiento (nada pesado por visita), trazabilidad e historial de recálculos, y versionado inmutable de la metodología. Si el propietario decide literalmente cero DDL nuevo, la alternativa es calcular on-the-fly con caché en memoria de 10 minutos: se pierden el historial y la trazabilidad de recálculos y aumenta el coste de la primera visita por instancia; la configuración pasaría al JSON de features del plan. La recomendación es crear las dos tablas, pues es exactamente el caso en que el contrato admite tablas nuevas."));
body.push(h2("6.2 Endpoints bajo el dispatcher único"));
body.push(caption("Tabla 6: Rutas nuevas (handlers _impl + dispatcher regenerado)"));
body.push(tbl(
  ["Ruta", "Método", "Gate", "Función"],
  [
    ["/api/oportunitats", "GET", "Público (presentación)", "Teaser para FREE: qué es, metodología y CTA de upgrade; cero datos de pago"],
    ["/api/oportunitats/ranking", "GET", "PRO (feature oportunitats)", "Ranking precargado con filtros de provincia, comarca y orden"],
    ["/api/oportunitats/muni/[code]", "GET", "PRO", "Ficha completa: IOC, desglose A–F con fuente, periodo y unidad, confianza, señales y series"],
    ["/api/oportunitats/comparador", "POST", "PRO", "Hasta 6 municipios (comparatorMax) con conclusión basada en datos"],
    ["/api/admin/oportunitats", "GET / PUT", "ADMIN", "Configuración de pesos, umbrales, mínimos y activación; estadísticas y errores; AuditLog"],
    ["/api/admin/oportunitats/recalc", "POST", "ADMIN (secreto de cron)", "Recálculo general por lotes dentro del límite de 60 s"],
  ],
  [26, 12, 20, 42]
));
body.push(p("El precálculo se dispara además desde el script de refresco trimestral y tras cada importación relevante, igual que hace el recálculo del indicador de participación de alquiler. No se crea ninguna Serverless Function nueva: solo handlers en _impl y dispatcher regenerado. Se respetan el rate limit, el identificador de petición y el formato de errores existentes."));
body.push(h2("6.3 Rendimiento"));
body.push(p("El radar, el ranking y la ficha leen siempre del precálculo (OpportunityScore): nada pesado por visita; el comparador lee seis fichas. El recálculo usa lecturas set-based y escritura por lotes, divisible por provincia para caber en el límite de 60 segundos de la función única. El mapa coroplético no fuerza los 947 límites municipales contra ICGC: pinta primero círculos proporcionales por latitud y longitud (disponible al 100 %) y carga el GeoJSON del municipio solo al interactuar, que es el patrón ya existente en la ficha del mapa. La precarga progresiva de límites en el recálculo queda como alternativa a valorar con el propietario (decisión D4), limitada por el plano Hobby."));

// ── 7. Plan de UI ──
body.push(h1("7. Plan de interfaz de usuario"));
body.push(p("Menú: una entrada nueva («Oportunitats» en catalán, «Oportunidades» en castellano) tras «Simulador», en escritorio y móvil, más el enlace en el pie de producto. El menú plano existente no se reestructura."));
body.push(p("Vista hub: src/components/views/OportunitatsView.tsx en la ruta hash #/oportunitats, con pestañas internas siguiendo el patrón del hub del Observatori: Radar (mapa Leaflet de Cataluña con círculos o coroplético por IOC, tooltip con nombre, IOC, confianza y precio, filtros de provincia y comarca, y leyenda de bandas); Ranking (tabla con filtros de provincia, comarca y orden por IOC o confianza, con distintivos del estado de datos); Ficha (desglose A–F trazable con valor, fuente, periodo y unidad, confianza visible, evolución con las series existentes, señales de por qué puede ser una oportunidad, y botones para seguir en el Observatori, configurar alerta y generar informe PDF); Comparador (hasta 6 municipios reutilizando la selección del comparador existente y el guardado con SavedComparison, con conclusión basada en datos); y Guardados (municipios vigilados del usuario sobre Favorite y UserAlert: sin un segundo sistema de favoritos)."));
body.push(p("Candau PRO con el patrón v92: el plan FREE y los usuarios anónimos ven la presentación y el CTA de upgrade; el servidor ya no envía el IOC. Página fina indexable en src/app/oportunitats/page.tsx (patrón simulador: HashBridge y metadata) más entrada en el sitemap y enlaces internos desde Anàlisi y desde el hub del Observatori. i18n ca/es completo con un bloque nuevo en el diccionario único del repo, catalán por defecto."));
body.push(p("PDF: src/lib/oportunitat-report.ts pura con pdf-lib, reutilizando la identidad exportada del motor existente (paleta, winAnsi y estructura de sección), al igual que hizo el informe mensual del Observatori; consume la cuota PDF del plan PRO con la clave por informe distinto."));

// ── 8. Riesgos ──
body.push(h1("8. Riesgos y mitigaciones"));
body.push(caption("Tabla 7: Riesgos identificados y mitigación"));
body.push(tbl(
  ["Riesgo", "Mitigación"],
  [
    ["Municipios pequeños con variaciones extremas (497 con menos de 10 contratos; saltos de 100 % con 1 a 4 contratos)", "Ventana multianual del flujo (3 años), volumen mínimo publicable, tope de contribución de B, confianza reducida y banda de evidencia insuficiente"],
    ["Discontinuidades y desfase entre series (77 municipios con precio de 2022 o anterior; renta Atlas 2024 frente a fianzas 2025, censo 2021, padrón 2025)", "Nunca interpolar; comparar en año común; mostrar el periodo de cada componente; estado de datos explícito"],
    ["Clasificar oportunidad alta con poca evidencia (riesgo reputacional central)", "Confianza separada del IOC y visible en toda vista; umbrales mínimos configurables en admin; señales siempre verificables; disclaimer de no promesa; PDF con desglose"],
    ["Fuga de permisos hacia el plan FREE", "Gate de servidor en todas las rutas de datos (patrón gateIndicators y v92), teaser sin datos y tests de gating en la suite"],
    ["Spec no recibida; interpretación de la taxonomía A–F", "Gate de Fase 0 (este informe) y decisión D1 antes de codificar"],
    ["Desfase del flujo (cron el día 5 de cada mes)", "El precálculo tolera series desalineadas usando el último año común"],
    ["Coste ICGC del coroplético completo", "Círculos primero y GeoJSON por interacción; sin scraping"],
    ["Convenciones del repo (3 funciones serverless, drift del dispatcher, 2 tests preexistentes de computeValuation fallando, CI aún no activo)", "Handlers _impl y dispatcher regenerado en cada fase con endpoints; los tests preexistentes no se tocan; gate real hoy: build de Vercel con check_repo"],
    ["Retroactividad de la configuración de admin", "Versión de metodología congelada por resultado; cambios auditados en AuditLog"],
  ],
  [46, 54]
));

// ── 9. Plan por fases ──
body.push(h1("9. Plan por fases y estimación"));
body.push(caption("Tabla 8: Fases de implementación, entregables y estimación"));
body.push(tbl(
  ["Fase", "Contenido", "Entregables", "Estimación"],
  [
    ["1", "Motor puro IOC: indicadores A–F con pesos 25/25/15/15/10/10; normalización robusta (percentiles por provincia, z-scores acotados); redistribución proporcional de pesos ante ausentes; confianza; versión de metodología 1.0; señales puras", "src/lib/oportunitat-ioc.ts y tests bun con fixtures reales (947 municipios y casos límite)", "1 sesión"],
    ["2", "Migración aditiva de OpportunityScore y OpportunityConfig; recálculo (admin y refresco trimestral); caché de ranking y agregados", "SQL versionado, capa de datos, recálculo y QA de BD", "1 sesión"],
    ["3", "Hub con pestañas (Radar con mapa, Ranking, Ficha, Comparador de hasta 6), menú, candau, i18n ca/es, landing fina y sitemap", "OportunitatsView, cableado en AppShell y página fina", "1 a 2 sesiones"],
    ["4", "Inteligencia comercial: señales explicables por patrón (crecimiento, actividad elevada, contexto normativo, emergente) y por qué puede ser una oportunidad", "Generador de señales y tests de explicabilidad", "1 sesión (paralela a la 3)"],
    ["5", "Integración: Observatori (Favorite, UserAlert, UserNotification), SavedComparison, PDF con el motor existente y cuota del plan PRO", "oportunitat-report.ts, rutas y tests", "1 sesión"],
    ["6", "Admin (pesos que sumen 100, umbrales, mínimos, activación, recálculo, municipios sin cobertura, errores, estadísticas) y suite completa (cálculo, permisos, rendimiento, seguridad)", "Panel admin, suite y QA de navegador", "1 sesión"],
  ],
  [8, 46, 32, 14]
));
body.push(p("Cada fase cierra con los gates del repo: typecheck sin errores, lint sin errores, check_repo correcto (dispatcher sin drift), tests verdes salvo los dos tests preexistentes de computeValuation, y build de producción correcto. A continuación, push, verificación de CI y despliegue en Vercel."));

// ── 10. Decisiones ──
body.push(h1("10. Decisiones requeridas del propietario"));
body.push(p("La Fase 0 termina aquí: no se escribirá código de producción hasta la validación explícita. Las decisiones que requieren respuesta son cuatro."));
body.push(caption("Tabla 9: Decisiones D1–D4 para el gate de Fase 0"));
body.push(tbl(
  ["#", "Decisión", "Opciones", "Recomendación"],
  [
    ["D1", "Nominación y definición de los indicadores A, C y D (la spec adjunta no llegó)", "A: nivel y evolución del precio · C: tensión · D: demanda estructural y solvencia; u otra nominación que corrija el propietario", "Aprobar la propuesta o enviar la spec v1.0"],
    ["D2", "Uso de la serie de flujo 2007–2025 ya importada para el indicador B (corrige el hueco 1)", "B-1: solo volumen vigente y posición relativa (texto del encargo) · B-2: añadir evolución con controles de volumen", "B-2 (no requiere ingesta nueva; el módulo Anàlisi ya la publica)"],
    ["D3", "DDL nuevo", "Crear OpportunityScore y OpportunityConfig (aditivo) · o cero DDL: cálculo on-the-fly con caché, perdiendo trazabilidad", "Dos tablas nuevas"],
    ["D4", "Mapa del radar", "Círculos por defecto y GeoJSON al interactuar · o precarga de límites en el recálculo", "Círculos y GeoJSON por interacción"],
  ],
  [7, 33, 40, 20]
));

// ── 11. Criterios ──
body.push(h1("11. Verificación contra los criterios de aceptación"));
body.push(p("El diseño responde uno a uno a los dieciocho criterios de aceptación del encargo: análisis de todos los municipios con datos suficientes sin lista manual (947 analizados, bandas solo con confianza suficiente); distinción permanente entre cero real, no disponible, no actualizado e insuficiente mediante estado de datos y nulos honestos; IOC reproducible y versionado (misma entrada y misma versión producen el mismo resultado); desglose trazable por indicador con fuente, periodo y unidad; confianza separada del IOC y visible en toda vista; ranking, filtros y mapa con datos reales desde precálculo; ficha completa y enlazable con deep link; comparador de hasta 6 con conclusión basada en datos; recomendaciones vinculadas a señales verificables sin promesas; integración real con el Observatori sin duplicar seguimiento; informes PDF con el motor existente y cuota del plan PRO; administración con pesos que suman 100, umbrales y recálculo; plan FREE bloqueado a nivel de API con solo presentación; build que pasa el check del repo sin drift ni rutas fuera del dispatcher; typecheck, lint y tests verdes salvo los dos preexistentes; i18n ca/es completo; migración aditiva sin cambios destructivos; y ausencia de degradación de rendimiento, sirviéndolo todo desde precálculo y caché."));
body.push(p("Pendiente del visto bueno del propietario sobre las decisiones D1 a D4, la Fase 1 (motor puro IOC con tests sobre fixtures reales) puede comenzar inmediatamente con la misma disciplina de gates que las fases previas del producto."));

// ═════════════════════════════════ ENSAMBLAJE ══════════════════════════════
const doc = new Document({
  styles: {
    default: {
      document: {
        run: { font: { ascii: "Calibri", eastAsia: "Calibri" }, size: 22, color: INK },
        paragraph: { spacing: { line: 312 } },
      },
      heading1: {
        run: { font: { ascii: "Arial", eastAsia: "Arial" }, size: 30, bold: true, color: H1C },
        paragraph: { spacing: { before: 360, after: 160 }, outlineLevel: 0 },
      },
      heading2: {
        run: { font: { ascii: "Arial", eastAsia: "Arial" }, size: 26, bold: true, color: H2C },
        paragraph: { spacing: { before: 260, after: 120 }, outlineLevel: 1 },
      },
      heading3: {
        run: { font: { ascii: "Arial", eastAsia: "Arial" }, size: 23, bold: true, color: INK },
        paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 2 },
      },
    },
  },
  sections: [
    { // Sección 1: portada — sin número de página, sin pie
      properties: {
        page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } },
      },
      children: buildCoverR1({
        title: "Detector de Oportunidades de Captación por Municipio",
        subtitle: "Auditoría Fase 0 · Módulo exclusivo Pro Agents — motor IOC 0–100, radar, ranking, ficha, comparador e informes",
        englishLabel: "PREUREAL AUDITORIA FASE 0",
        metaLines: [
          "Repositorio: ranndoneur26/preureal · main @ 6df431d (v92)",
          "Fecha de auditoría: 2 de enero de 2027",
          "Método: código real + sondeo BD (947 municipios) + probes de producción",
          "Estado: PENDIENTE DE VALIDACIÓN — gate bloqueante de Fase 0",
        ],
        footerLeft: "PreuReal.cat · Pro Agents",
        footerRight: "Informe v1.0 · 2027-01-02",
        palette: P,
      }),
    },
    { // Sección 2: índice — números romanos
      properties: {
        type: SectionType.NEXT_PAGE,
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 },
          pageNumbers: { start: 1, formatType: NumberFormat.UPPER_ROMAN },
        },
      },
      headers: { default: pageHeader() },
      footers: { default: pageFooter() },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 480, after: 360 },
          children: [new TextRun({ text: "Índice", bold: true, size: 32, font: { ascii: "Arial" }, color: H1C })],
        }),
        new TableOfContents("Tabla de contenido", { hyperlink: true, headingStyleRange: "1-3" }),
        new Paragraph({
          spacing: { before: 200 },
          children: [new TextRun({
            text: "Nota: este índice se genera mediante campos. Para asegurar la exactitud de los números de página tras editarlo, haga clic derecho sobre el índice y elija «Actualizar campos».",
            italics: true, size: 18, color: "888888", font: { ascii: "Calibri" },
          })],
        }),
      ],
    },
    { // Sección 3: cuerpo — números arábigos desde 1
      properties: {
        type: SectionType.NEXT_PAGE,
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 },
          pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL },
        },
      },
      headers: { default: pageHeader() },
      footers: { default: pageFooter() },
      children: body,
    },
  ],
});

const OUT = path.resolve("/home/z/my-project/download/FASE0_Auditoria_Detector_Oportunitats.docx");
fs.mkdirSync(path.dirname(OUT), { recursive: true });
Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(OUT, buf);
  console.log("OK", OUT, buf.length, "bytes");
});
