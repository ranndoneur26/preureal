/**
 * Informe fase 4 «Eines del llogater» — inventari de sèries per municipi
 * i proposta de disseny (pendent de vistiplau). Coberta: recepta R1 (DS-1).
 * Executar: node scripts/informe_fase4_docx.cjs
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, AlignmentType, HeadingLevel, PageNumber, BorderStyle,
  WidthType, ShadingType, TableLayoutType, ImageRun, VerticalAlign,
} = require("docx");
const fs = require("fs");

// ── Paleta DS-1 Deep Sea (design-system) ────────────────────────────────────
const PAL = {
  bg: "0B1C2C", accent: "529286", ink: "0B1C2C",
  cover: { titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", footerColor: "687078" },
  table: { headerBg: "529286", headerText: "FFFFFF", accentLine: "529286", innerLine: "BECFCC", surface: "E8ECEB" },
};

const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };

// ── calcTitleLayout / calcCoverSpacing (design-system; amplada llatina) ─────
function splitTitleLines(title, charsPerLine) {
  if (title.length <= charsPerLine) return [title];
  const breakAfter = new Set([..."-_/· \t", ...",;:!?"]);
  const lines = [];
  let remaining = title;
  while (remaining.length > charsPerLine) {
    let breakAt = -1;
    for (let i = charsPerLine; i >= Math.floor(charsPerLine * 0.6); i--) {
      if (i < remaining.length && breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
    }
    if (breakAt === -1) {
      const limit = Math.min(remaining.length, Math.ceil(charsPerLine * 1.3));
      for (let i = charsPerLine + 1; i < limit; i++) {
        if (breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
      }
    }
    if (breakAt === -1) breakAt = charsPerLine;
    lines.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) lines.push(remaining);
  if (lines.length > 1 && lines[lines.length - 1].length <= 2) {
    const last = lines.pop();
    lines[lines.length - 1] += " " + last;
  }
  return lines;
}

function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  // text llatí: amplada mitjana ≈ pt × 11 twips (la recepta assumeix CJK pt × 20)
  const charWidth = (pt) => pt * 11;
  const charsPerLine = (pt) => Math.floor(maxWidthTwips / charWidth(pt));
  let titlePt = preferredPt;
  let lines;
  while (titlePt >= minPt) {
    const cpl = charsPerLine(titlePt);
    if (cpl < 2) { titlePt -= 2; continue; }
    lines = splitTitleLines(title, cpl);
    if (lines.length <= 3) break;
    titlePt -= 2;
  }
  if (!lines || lines.length > 3) lines = splitTitleLines(title, charsPerLine(minPt));
  return { titlePt, titleLines: lines };
}

function calcCoverSpacing(params) {
  const { titleLineCount = 1, titlePt = 36, hasSubtitle = false, hasEnglishLabel = false,
    metaLineCount = 0, fixedHeight = 800, pageHeight = 16838, marginTop = 0, marginBottom = 0 } = params;
  const SAFETY = 1200;
  const usableHeight = pageHeight - marginTop - marginBottom - SAFETY;
  const titleHeight = titleLineCount * (titlePt * 23 + 200);
  const subtitleHeight = hasSubtitle ? (12 * 23 + 600) : 0;
  const englishLabelHeight = hasEnglishLabel ? (9 * 23 + 600) : 0;
  const metaHeight = metaLineCount * (10 * 23 + 100);
  const implicitParaHeight = 3 * 300;
  const contentHeight = titleHeight + subtitleHeight + englishLabelHeight + metaHeight + fixedHeight + implicitParaHeight;
  const safeRemaining = Math.max(usableHeight - contentHeight, 400);
  const FOOTER_MIN = 800;
  const rawTop = Math.floor(safeRemaining * 0.45);
  const rawBottom = Math.floor(safeRemaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, FOOTER_MIN);
  const topSpacing = Math.max(rawTop - Math.max(0, FOOTER_MIN - rawBottom), 400);
  return { topSpacing, midSpacing: Math.max(safeRemaining - topSpacing - bottomSpacing, 0), bottomSpacing };
}

// ── Recepta R1: coberta de paràgrafs, alineada a l'esquerra ────────────────
function buildCoverR1(config) {
  const P = config.palette;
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
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: P.accent, font: { ascii: "Arial" }, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      indent: { left: padL },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true, color: P.cover.titleColor, font: { ascii: "Arial" } })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 800 },
      children: [new TextRun({ text: config.subtitle, size: 24, color: P.cover.subtitleColor, font: { ascii: "Arial" } })],
    }));
  }
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      indent: { left: padL + 200 }, spacing: { after: 80 },
      border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 24, color: P.cover.metaColor, font: { ascii: "Arial" } })],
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
        verticalAlign: VerticalAlign.TOP,
        children,
      })],
    })],
  })];
}

// ── Components del cos ──────────────────────────────────────────────────────
function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1, keepNext: true,
    spacing: { before: 400, after: 180, line: 312 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: PAL.accent, space: 6 } },
    children: [new TextRun({ text, bold: true, size: 32, color: PAL.ink, font: { ascii: "Arial" } })],
  });
}
function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2, keepNext: true,
    spacing: { before: 260, after: 120, line: 312 },
    children: [new TextRun({ text, bold: true, size: 26, color: PAL.ink, font: { ascii: "Arial" } })],
  });
}
function body(text, opts = {}) {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: 140 },
    children: [new TextRun({ text, size: 24, color: "000000", ...opts })],
  });
}
function bullet(text) {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    indent: { left: 480, hanging: 280 },
    spacing: { line: 312, after: 80 },
    children: [new TextRun({ text: "–  " + text, size: 24, color: "000000" })],
  });
}
function caption(text) {
  return new Paragraph({
    keepNext: true, alignment: AlignmentType.LEFT,
    spacing: { before: 160, after: 100, line: 312 },
    children: [new TextRun({ text, bold: true, size: 21, color: PAL.ink })],
  });
}
function table3(headers, rows, widths) {
  const lineAcc = { style: BorderStyle.SINGLE, size: 10, color: PAL.table.accentLine };
  const lineIn = { style: BorderStyle.SINGLE, size: 4, color: PAL.table.innerLine };
  const mkCell = (text, i, isHeader, rIdx) => new TableCell({
    width: { size: widths[i], type: WidthType.PERCENTAGE },
    shading: isHeader
      ? { type: ShadingType.CLEAR, fill: PAL.table.headerBg }
      : (rIdx % 2 === 1 ? { type: ShadingType.CLEAR, fill: PAL.table.surface } : undefined),
    margins: { top: 100, bottom: 100, left: 140, right: 140 },
    verticalAlign: VerticalAlign.CENTER,
    children: [new Paragraph({
      alignment: AlignmentType.LEFT, spacing: { line: 276 },
      children: [new TextRun({
        text, size: isHeader ? 22 : 22, bold: isHeader,
        color: isHeader ? PAL.table.headerText : "000000",
      })],
    })],
  });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: { top: lineAcc, bottom: lineAcc, left: NB, right: NB, insideHorizontal: lineIn, insideVertical: NB },
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: headers.map((t, i) => mkCell(t, i, true, 0)) }),
      ...rows.map((r, rIdx) => new TableRow({ cantSplit: true, children: r.map((t, i) => mkCell(t, i, false, rIdx)) })),
    ],
  });
}
function figure(path, w, h, alt) {
  return new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 },
    children: [new ImageRun({ data: fs.readFileSync(path), type: "png", transformation: { width: w, height: h }, altText: { title: alt, description: alt, name: "fig1" } })],
  });
}

// ── Contingut ───────────────────────────────────────────────────────────────
const cos = [];

cos.push(h1("1. Resum executiu"));
cos.push(body("Aquest informe tanca la fase 4 de l'encàrrec «Eines del llogater» amb l'única tasca que hi resta pendent: inventariar quines sèries reals per municipi hi ha a la base de dades i proposar el disseny del gràfic d'evolució, sense tocar encara cap codi de l'aplicació. Les xifres no són estimacions: provenen d'una reconstrucció completa de la base de dades local feta avui (migracions, seed oficial i importacions en viu de les fonts oficials) i del contrast amb la API pública de producció."));
cos.push(body("El resultat clau és que hi ha material abundant per a un gràfic honest: 693 municipis amb sèrie històrica de renda del 2005 al 2025 (mediana d'11 anys; 465 municipis amb 10 anys o més) i 942 municipis amb sèrie de contractes amb fiança dipositada d'almenys 2 anys, amb un rang de 19 anys (2007-2025). En canvi, l'indicador calculat «% d'habitatges de lloguer sobre el parc» no es pot ampliar avui perquè la taula censal d'Idescat que el sustenta respon HTTP 400 des d'avui mateix; la producció segueix servint les dades censals importades anteriorment, però cal una reparació de la font en una acció de manteniment separada."));
cos.push(body("La proposta concreta que et demano vistiplau és l'opció A: dins del panell «% de lloguer» de la fitxa del mapa (RentalSharePanel), substituir la llista de xifres del flux de contractes per un gràfic de línia amb el component LineChart que l'app ja fa servir, alimentat per la sèrie flujoSerie que l'API existent ja retorna. Cap canvi d'API, cap canvi d'esquema, cap dependència nova. Detalls i alternatives a la secció 6."));

cos.push(h1("2. Context i abast de la fase 4"));
cos.push(body("L'encàrrec «Eines del llogater» treballa per fases amb parada de revisió al final de cadascuna. Les fases 1 a 3 (calculadora d'actualització de renda, càlcul d'import pagat de més amb tres cartes model i detector de dades d'anuncis) ja estan entregades i commitades a v85 (57538f8), amb la matriu de CI ampliada a v85.1 que continua pendent de pujar per l'abast del token (limitació coneguda des de la v77). La fase 4 exigeix, abans de proposar qualsevol gràfic d'evolució, informar amb dades reals: quines sèries per municipi hi ha realment a la base de dades i quines funcions existents es poden reutilitzar."));
cos.push(body("El mètode ha estat tres passes verificables. Primera, corregir i executar el script d'inventari scripts/informe_series_fase4.ts, que havia quedat amb camps inexistents del model RentalShareObservation (geoCode i period) i impedia el build; ara llegeix els camps reals (municipalityCode, referenceKey, incasolPeriod) i afegeix l'inventari de StatObservation, el model on de veritat viuen les sèries. Segona, reconstruir la base de dades local des de zero: les 17 migracions de prisma, el seed oficial amb els 947 municipis (data/municipalities.json) i les importacions en viu d'avui de les fonts oficials. Tercera, contrastar l'estat de producció només amb la API pública (read-only), sense accedir a credencials ni a la base remota."));
cos.push(body("Cap dada d'aquest informe és inventada ni interpolada; on una font ha fallat, ho diu explícitament. El detall de font per font és a la secció 4."));

cos.push(h1("3. Sèries reals per municipi: què hi ha a la base de dades"));
cos.push(body("La taula 1 resumeix la cobertura per municipi de cada sèrie. La distinció fonamental és entre les tres fonts que tenen històric (renda Incasòl, referència comarcal, flux anual de fiances) i l'indicador de percentatge, que avui està buit per la caiguda del cens (secció 4)."));
cos.push(caption("Taula 1 — Cobertura de les sèries per municipi (BD local reconstruïda el 31-12-2026)"));
cos.push(table3(
  ["Sèrie", "Municipis amb dades", "Detall"],
  [
    ["Renda del lloguer, sèrie històrica (€/m², font Incasòl)", "693 de 947", "rentHistory; darrera xifra a rentLatest"],
    ["Renda per referència comarcal (estimació etiquetada)", "254 de 947", "comarcaRefHistory; la UI ja la marca com a estimació"],
    ["Contractes amb fiança dipositada (darrera xifra)", "945 de 947", "contractsLatest"],
    ["Flux anual de contractes amb fiança (sèrie 2007-2025)", "945 (942 amb 2 anys o més)", "StatObservation · INCASOL_CONTRACTES_PERIODE · 15.297 observacions"],
    ["% de lloguer calculat sobre el parc", "0 avui", "el recàlcul depèn del cens d'Idescat, que respon HTTP 400"],
    ["Cens 2021 de tinença (referència censal oficial)", "no reimportable avui", "615 municipis documentats; importació d'avui fallida (HTTP 400)"],
    ["Zones tensionades", "302 de 947", "isTense (referència per a context del gràfic)"],
  ],
  [44, 22, 34],
));
cos.push(body("La sèrie de renda és llarga i sana: 21 anys distints (2005-2025), mediana d'11 anys per municipi, màxim de 21 i mitjana d'11,1; 465 municipis tenen 10 anys o més. La de flux de fiances és encara més regular: períodes anuals continus del 2007 al 2025 i Barcelona amb la sèrie completa de 19 anys (taula 2)."));
cos.push(caption("Taula 2 — Longitud del flux anual de fiances per municipi (dades reals d'avui)"));
cos.push(table3(
  ["Mètrica", "Valor"],
  [
    ["Observacions totals (municipi × any)", "15.297"],
    ["Municipis amb sèrie de 2 anys o més", "942"],
    ["Rang temporal", "2007 → 2025 (19 períodes anuals)"],
    ["Longitud màxima (exemples)", "19 anys (Barcelona: 19 de 19)"],
    ["Municipis sense cap observació", "2 de 947"],
  ],
  [58, 42],
));
cos.push(body("La figura 1 mostra exactament la sèrie que el gràfic proposat pintaria, amb les dades reals d'avui per a Barcelona: l'expansió fins al màxim de 2013 (44.819 contractes amb fiança), la davallada posterior i la caiguda recent. Aquesta forma només té sentit mostrar-la completa; retallar-la o suavitzar-la seria manipular la dada."));
cos.push(figure("/home/z/my-project/scripts/informe_fase4_bcn.png", 600, 232, "Sèrie real de contractes amb fiança dipositada a Barcelona, 2007-2025"));
cos.push(body("Figura 1 — Barcelona, contractes amb fiança dipositada per any (font Incasòl SODA, importació en viu del 31-12-2026). És la mateixa sèrie flujoSerie que l'API ja entrega a la fitxa.", { size: 20, color: "606060" }));

cos.push(h1("4. Estat de les fonts oficials (31-12-2026)"));
cos.push(body("Les importacions d'avui deixen l'estat de les fonts ben clar i amb una incidència nova que et toca conèixer: la taula censal d'Idescat ha deixat de respondre."));
cos.push(bullet("Incasòl SODA (flux de fiances, qww9-bvhh): operativa. Importació en viu correcta amb 15.297 observacions creades."));
cos.push(bullet("ICGC RTT (edificis reals): operativa. 441 edificis de l'Eixample refets sense errors."));
cos.push(bullet("Idescat, taula censal censph/310/20419 (tinença, cens 2021): CAIGUDA. Respon HTTP 400 en les tres variants provades (amb lang=es, sense paràmetre d'idioma i amb lang=ca). El run d'importació queda en estat ERROR, el recàlcul del percentatge salta els 947 municipis i per això la taula RentalShareObservation resta sense files calculades a la BD local."));
cos.push(body("Impacte a producció: cap degradació visible per a l'usuari, perquè les dades censals importades en dates anteriors continen vigents (la API pública de rànquing torna 100 municipis amb percentatge censal de referència, estat CENS_REF_ONLY, amb Alp al capdavant amb un 34,18 %). Però mentre la font no es repari, no hi haurà refresc censal ni recàlcul del percentatge estimat. Proposo tractar-ho com a manteniment independent de la fase 4: investigar si Idescat ha canviat ruta o paràmetres de la taula i adaptar importIdescatCensTenencia. No ho he fet ara perquè queda fora de l'abast acordat d'aquesta fase."));

cos.push(h1("5. Codi reutilitzable: components i funcions"));
cos.push(body("No cal crear gairebé res: la fase 4 pot fer-se amb peces que l'app ja fa servir a producció avui. La taula 3 en fa l'inventari."));
cos.push(caption("Taula 3 — Components reutilitzables identificados a l'app"));
cos.push(table3(
  ["Peça", "On és avui", "Paper en la fase 4"],
  [
    ["LineChart (series, locale, unitLabel, height)", "components/charts/LineChart.tsx; usat a MapView i a DemografiaPanel", "el gràfic d'evolució del flux de contractes"],
    ["BarChart (rows, locale)", "components/charts/BarChart.tsx", "no cal per a l'opció A; disponible per a ampliacions"],
    ["Paleta de gràfics (CHART_EMBER / PINE / STONE)", "lib/chart-palette.ts", "colors coherents amb la resta de gràfics"],
    ["RentalSharePanel", "components/views/RentalSharePanel.tsx (166 línies)", "ja rep flujoSerie de GET /api/rental-share?muni= i avui ho pinta com a llista de xifres (línies 138-142)"],
    ["MapView com a contenidor", "components/views/MapView.tsx", "ja munta RentalSharePanel al costat de DemografiaPanel i ValuationPanel"],
    ["Patró de fetch i locale ca/es", "DemografiaPanel (fetch amb cache no-store, lang del locale)", "el mateix patró, sense rutes noves"],
    ["Camps del municipi", "rentHistory, comarcaRefHistory, contractsLatest", "context de la fitxa; la referència comarcal ja surt etiquetada com a estimació (MapView, línies 1586-1588)"],
  ],
  [30, 34, 36],
));
cos.push(body("La conseqüència pràctica és que l'opció A de la secció 6 no toca cap API, cap esquema ni cap dependència: les dades ja arriben al client amb la resposta actual de /api/rental-share?muni=."));

cos.push(h1("6. Proposta de disseny per al gràfic d'evolució (esperant el teu vistiplau)"));
cos.push(h2("6.1 Opció A — gràfic del flux de contractes dins RentalSharePanel (recomanada)"));
cos.push(body("Substituir la llista de xifres del bloc «Contractes amb fiança dipositada (flux)» per un LineChart de la sèrie flujoSerie, mantenint la xifra del darrer any com a text destacat. Concretament: mateix component i mateixa paleta que els gràfics de la fitxa; altura d'uns 170 píxels com als panells veïns; etiqueta del darrer període Incasòl visible; text ca/es amb el patró locale del panell; i una línia de nota metodològica que digui que són contractes amb fiança dipositada, no el nombre de lloguers existents. Amb 942 municipis amb sèrie de 2 anys o més i Barcelona amb 19 anys, el gràfic té contingut real gairebé a tota Catalunya; els municipis amb una sola observació mostren punt únic sense línia i la UI no inventarà res."));
cos.push(body("Cost i risc: un únic fitxer d'app modificat (RentalSharePanel.tsx), sense canvis d'API ni d'esquema ni de dependències, i una verificació al navegador del flux ca/es i de la fitxa amb sèrie curta. És reversible i no toca res del que ja funciona."));
cos.push(h2("6.2 Opció B — evolució del percentatge (complementària, no viable avui)"));
cos.push(body("Afegir l'evolució del «% d'habitatges de lloguer sobre el parc» per any. Avui no es pot fer honestament: l'única sèrie calculable depèn del cens caigut (secció 4) i del denominador del parc; en producció només hi ha el percentatge censal puntual del 2021. La proposo aparcada fins que la font censal es repari i es pugui recalcular; en aquell moment aquest informe queda ampliat amb les xifres reals."));
cos.push(h2("6.3 Descartades"));
cos.push(bullet("Interpolar o estimar percentatges entre anys amb el flux de fiances: viola el principi de l'encàrrec de no inventar dades; descartada."));
cos.push(bullet("Noves rutes d'API o nous camps de BD per a aquest gràfic: innecessaris (les dades ja arriben amb l'endpoint actual) i fora de l'encàrrec; descartada."));

cos.push(h1("7. Impacte previst amb el teu vistiplau"));
cos.push(body("Amb el vistiplau de l'opció A, l'execució seria aquesta i només aquesta: modificar components/views/RentalSharePanel.tsx per renderitzar el LineChart del flux; passar de nou el QA al navegador (fitxa amb sèrie llarga, fitxa amb sèrie curta, ca i es, mòbil); i afegir a la guia, a la targeta del percentatge de lloguer, mitja línia que esmenti el gràfic d'evolució, seguint la regla que la guia s'actualitza quan la funció existeix. Cap canvi de menú superior, cap canvi de plans ni de preus, cap dependència nova i cap test nou a CI perquè no hi ha lògica nova que es pugui trencar (el component és presentacional sobre dades que ja existien)."));
cos.push(body("Si prefers l'opció B o una combinació, ho fem però amb el bloqueig censal resolt abans, perquè sense font no hi ha sèrie."));

cos.push(h1("8. Constatacions de manteniment"));
cos.push(bullet("Idescat censal HTTP 400 des d'avui: la importació censal i el recàlcul del percentatge fallen; producció segueix servint les dades anteriors. Acció de manteniment proposada, fora de la fase 4."));
cos.push(bullet("v85.1 (ci.yml amb els 3 tests nous) continua pendent de pujar: el token no té l'abast «workflow». Puja sol quan amplïis l'abast o el puges tu a mà; cap altra acció necessària."));
cos.push(bullet("El build trencat que has vist venia del script d'inventari amb camps inexistents del model (geoCode/period): corregit cap als camps reals i el npm run build completa correctament després de la correcció."));
cos.push(bullet("L'entorn local ha quedat reconstruït de zero (17 migracions, seed oficial, imports en viu) i el .env local ara apunta al PostgreSQL local; és un canvi d'entorn de treball, no de repositori."));

cos.push(h1("9. Conclusió i decisió pendent"));
cos.push(body("Hi ha dades reals i abundants per a la fase 4 (693 sèries de renda del 2005 al 2025; 942 sèries de flux de contractes del 2007 al 2025), hi ha components ja fets per pintar-les (LineChart, paleta compartida, RentalSharePanel amb la sèrie ja al client) i hi ha una proposta concreta d'un sol fitxer sense cap dependència nova. També hi ha un bloqueig real, la caiguda del cens d'Idescat, que no impedeix l'opció A però sí la B."));
cos.push(body("Decisió que et demano: vistiplau per executar l'opció A tal com està descrita a la secció 6.1, o bé indica'm el canvi que vols i el reajusto abans de tocar codi. Cap desplegament passarà abans de la teva resposta."));

// ── Document ────────────────────────────────────────────────────────────────
const doc = new Document({
  creator: "Preureal",
  title: "Fase 4: sèries per municipi — informe i proposta",
  styles: {
    default: {
      document: {
        run: { font: { ascii: "Calibri", eastAsia: "Calibri" }, size: 24, color: "000000" },
        paragraph: { spacing: { line: 312 } },
      },
    },
  },
  sections: [
    {
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
      children: buildCoverR1({
        title: "Sèries per municipi",
        subtitle: "Informe d'inventari de dades i proposta de disseny — fase 4 de l'encàrrec «Eines del llogater»",
        englishLabel: "PREUREAL INTERNAL REPORT",
        metaLines: [
          "Encàrrec: Eines del llogater a preureal.com — fase 4 de 4",
          "Data: 31 de desembre de 2026",
          "Base de codi: v85 (57538f8) — cap canvi de codi de l'app en aquesta fase",
          "Estat: PENDENT DE VISTIPLAU — cap desplegament fins a la teva aprovació",
        ],
        footerLeft: "Preureal.cat · informe intern",
        footerRight: "31-12-2026 · v85.2",
        palette: PAL,
      }),
    },
    {
      properties: {
        page: {
          margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 },
          pageNumbers: { start: 1, formatType: "decimal" },
        },
      },
      headers: {
        default: new Header({
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: PAL.table.innerLine, space: 4 } },
            children: [new TextRun({ text: "Preureal · Fase 4 — informe intern", size: 16, color: "687078" })],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "687078" })],
          })],
        }),
      },
      children: cos,
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync("/home/z/my-project/download/Informe_fase4_series_municipi.docx", buf);
  console.log("OK Informe_fase4_series_municipi.docx", buf.length, "bytes");
});
