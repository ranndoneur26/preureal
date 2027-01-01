/**
 * Informe «Observatorio Personal del Alquiler» — resolución de D3 (límites
 * 10/10/5) y D4 (correo: sandbox + canal in-app). Cobertura: receta R1
 * (paleta DS-1). Executar: node scripts/informe_observatori_d3d4_docx.cjs
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, AlignmentType, HeadingLevel, PageNumber, BorderStyle,
  WidthType, ShadingType, TableLayoutType, VerticalAlign,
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

// ── Recepta R1: coberta de paràgrafs, alineada a l'esquerra ────────────────────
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

// ── Components del cos ───────────────────────────────────────────────────────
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
        text, size: 22, bold: isHeader,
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

// ── Cos ─────────────────────────────────────────────────────────────────────
const cos = [];

cos.push(h1("1. Resumen ejecutivo"));
cos.push(body("Con la FASE 2 desplegada (v87: hub «Observatori» con zonas y viviendas), este informe cierra las dos decisiones que quedaban en el camino crítico: D3 (límites Pro) y D4 (correo). Ambas se resuelven con las opciones recomendadas por el informe de FASE 1 y sin tocar ninguna red line: nada publicado cambia para Gratuitos ni Premium, no hay migraciones nuevas (las dos tablas de la FASE 2 ya cubren el canal in-app) y el menú, los planes publicados y los precios de Stripe quedan intactos."));
cos.push(bullet("D3 — Límites confirmados 10/10/5 según el PRD: 10 zonas vigiladas, 10 viviendas y 5 municipios comparables en el seguimiento. Todo configurable desde el panel de administración sin desplegar (claves de PlanSetting). El comparador publicado de 6 entidades NO se toca: es otra funcionalidad."));
cos.push(bullet("D4 — Correo: se mantiene el modo sandbox (ningún proveedor se contrata sin tu autorización, regla de negocio escrita en el código) y se despliega el canal in-app independiente del proveedor. Cuando definas RESEND_API_KEY en Vercel, los correos saldrán sin ningún cambio de código."));
cos.push(bullet("Verificación: tsc 0 · eslint 0 · check_repo ✓ · build ✓ · 480 tests en la matriz (más los preexistentes de entorno documentados) · QA de navegador real 32/32 con datos reales, incluida la reejecución del cron probando la idempotencia (una detección, una notificación, nunca avisos dobles)."));

cos.push(h1("2. D3 — Límites Pro 10/10/5"));
cos.push(h2("2.1 La decisión"));
cos.push(body("El PRD proponía 10 zonas, 10 viviendas y 5 municipios de comparación; el comparador de pago permitía hoy 6 entidades. La resolución respeta ambos: los tres límites nuevos son claves específicas del Observatorio (obsZonesMax, obsVivendesMax, obsComparacioMax) editables desde el panel, mientras que el comparador publicado mantiene su comparatorMax de siempre. La comparación de 5 municipios la consumirá la FASE 3 (seguimiento de precios), y ya se anuncia en el hub."));
cos.push(caption("Tabla 1 — Límites del Observatorio (defaults en código; la BD puede sobreescribirlos)"));
cos.push(table3(
  ["Concepto", "Gratuito", "Premium", "Pro"],
  [
    ["Acceso al Observatori (features.observatori)", "no", "no", "sí"],
    ["Zonas vigiladas (obsZonesMax)", "—", "—", "10"],
    ["Viviendas vigiladas (obsVivendesMax)", "—", "—", "10"],
    ["Municipios comparables en el seguimiento (obsComparacioMax)", "—", "—", "5"],
    ["Favoritos publicados (estrella del mapa)", "no", "ilimitados", "10 zonas / 10 viviendas"],
    ["Comparador publicado (comparatorMax)", "2", "6", "6 (intacto)"],
  ],
  [40, 16, 18, 26],
));
cos.push(h2("2.2 Qué se ha implementado"));
cos.push(bullet("plans.ts: la clave nueva obsComparacioMax (Pro 5) y observatoriAccess() devuelve los tres límites con el mismo patrón puro y testable de siempre, incluido el fallback defensivo si la administración escribe un valor no numérico."));
cos.push(bullet("POST /api/favorites (la estrella del mapa): aplica el tope de zonas (MUNI) y vivendas (BUILDING) en el servidor, solo cuando features.observatori está activo. La funcionalidad publicada de favoritos Premium (ilimitada) queda intacta: un usuario Free o Premium nunca ve un límite nuevo. El upsert es amable (reintentar un favorito existente no consume plaza) y los favoritos que ya estén por encima del máximo se conservan todos: solo se impiden altas nuevas."));
cos.push(bullet("MapView: nuevo estado «limit» con mensaje propio en catalán y castellano («Has arribat al límit… allibera espai des del panell → Observatori»), nunca un error genérico que confunda."));
cos.push(bullet("GET /api/observatori: el resumen del hub ahora incluye limits.comparacioMax, y la nota de la interfaz anuncia la comparación de hasta 5 municipios que traerá la FASE 3."));

cos.push(h1("3. D4 — Correo: sandbox + canal in-app"));
cos.push(h2("3.1 La decisión"));
cos.push(body("La pregunta del informe de FASE 1 era si activábamos Resend o manteníamos el modo sandbox desplegando solo el canal in-app. La resolución es la segunda opción, por dos razones: no se contrata ningún proveedor sin tu autorización (regla de negocio escrita en lib/mail.ts), y el canal in-app funciona exactamente igual con o sin proveedor, de modo que nada queda bloqueado. El código de envío ya estaba completo (outbox, reintentos, cuerpos redactados, retención de 90 días): cuando verifiques el dominio en Resend y definas RESEND_API_KEY y MAIL_FROM en Vercel, los correos de alerta empezarán a salir sin tocar una sola línea."));
cos.push(h2("3.2 El canal dual: una detección, un correo y una notificación"));
cos.push(body("El cron diario de alertas (/api/cron/alertes) ya detectaba cambios reales con idempotencia por PriceAlertLog: un hecho detectado (avance del período oficial de fianzas, entrada o salida de zona tensionada, cambio de normativa consolidada) generaba como máximo un aviso por usuario, entidad, tipo y período. Ahora, cada hecho detectado escribe también una notificación in-app (tabla UserNotification creada en la FASE 2) con la misma idempotencia: el correo y la notificación nacen del mismo hecho, nunca se duplican entre canales y reejecutar el cron no crea nada nuevo."));
cos.push(caption("Tabla 2 — El circuito de una detección (idempotente en cada paso)"));
cos.push(table3(
  ["Paso", "Qué ocurre", "Protección"],
  [
    ["1. Detección", "El cron compara la fuente oficial con la última línea base del usuario", "Primera pasada: solo ancla la línea base, nunca ráfaga con datos viejos"],
    ["2. PriceAlertLog", "Una fila única por usuario+entidad+tipo+período disparador", "Clave única: el mismo hecho no puede abrirse dos veces"],
    ["3. Correo", "Un email consolidado por usuario y día (outbox con reintentos)", "idempotencyKey alertes:usuario:día; en sandbox queda visible en el admin"],
    ["4. Notificación in-app", "Una UserNotification con título y detalle en la lengua del usuario", "idempotencyKey obsnotif:usuario:entidad:tipo:período"],
    ["5. Lectura", "GET /api/observatori/notificacions + PATCH marca una o todas", "Where siempre con userId (aislamiento entre usuarios, PRD §12)"],
  ],
  [16, 42, 42],
));
cos.push(h2("3.3 Qué ve el usuario en el hub"));
cos.push(body("La pestaña «Observatori» gana una sección «Notificacions» entre el resumen superior y las zonas: un contador de no leídas, cada notificación con icono según el tipo (precio, zona tensionada, normativa), las no leídas destacadas, un clic marca la notificación como leída y lleva al municipio afectado, y un botón las marca todas. El pie recuerda la regla del producto: una detección, una notificación; los cambios solo provienen de fuentes oficiales (Incasòl, DOGC, INE). Las notificaciones también se escriben para usuarios Premium con alertas: si más adelante suben a Pro, encuentran su historial ya construido."));

cos.push(h1("4. Verificación"));
cos.push(caption("Tabla 3 — Gates y QA ejecutados (reproducibles con los scripts del repo)"));
cos.push(table3(
  ["Prueba", "Resultado"],
  [
    ["TypeScript (tsc --noEmit)", "0 errores"],
    ["ESLint", "0 errores"],
    ["check_repo + dispatcher regenerado (109 rutas)", "verde"],
    ["Build de producción (next build)", "verde"],
    ["Tests aislados (matriu CI completa)", "480 pass · preexistents de entorno documentats"],
    ["QA navegador D3/D4 (qa_observatori_d3d4_browser.sh)", "32 OK · 0 FALLOS"],
    ["Idempotencia del cron (segunda pasada inmediata)", "0 notificaciones nuevas · 0 detecciones nuevas"],
    ["Límite D3 por API (11.ª zona con Pro)", "400 OBS_ZONES_LIMIT con el límite en el cuerpo"],
    ["Límite D3 en la estrella del mapa (RC real de Badalona vía ICGC)", "mensaje propio de límite, no error genérico"],
    ["Red line Premium (12.ª zona)", "200 OK: el favorito publicado sigue ilimitado"],
    ["Gating Pro", "403 PLAN_REQUIRED en /api/observatori y /api/observatori/notificacions"],
    ["Móvil 390×844", "hub usable, sin desbordamiento horizontal, 0 errores de consola"],
  ],
  [52, 48],
));
cos.push(body("Los fallos que quedan en la matriz local son los preexistentes de entorno (verificados con git stash: fallan igual antes de estos cambios) y la guarda H2, que fallaba porque un commit accidental había resucitado tailwind.config.ts (borrado en v76); este envío lo saca del historial y la guarda vuelve a verde. Las detecciones del QA son reales: Barcelona con el período oficial 2024→2025 para PRICE y el cambio de estado 0→1 para TENSE, más una parcela catastral real de Badalona (ICGC) para probar la estrella."));

cos.push(h1("5. Qué queda"));
cos.push(caption("Tabla 4 — Resto del plan del Observatorio"));
cos.push(table3(
  ["Elemento", "Estado"],
  [
    ["D5 — DOGC/BOE: integrar dogc_watch.py como cron dentro de la app", "pendiente de tu decisión"],
    ["D6 — Vercel: confirmar plan y crons activos en el dashboard", "pendiente de tu comprobación (dos minutos)"],
    ["FASE 3 (Datos): variaciones entre períodos comparables, sparklines y comparación de hasta 5 municipios", "siguiente fase natural"],
    ["FASE 5 (Informes): MonthlyReport + cron mensual + PDF con identidad PreuReal", "pendiente"],
    ["FASE 6 (Pruebas): permisos por plan, e2e completo y repaso final", "pendiente"],
  ],
  [64, 36],
));
cos.push(body("De tu lado siguen los pendientes ya anotados en TASKS.md: verificar el dominio preureal.com en Resend y definir RESEND_API_KEY y MAIL_FROM en Vercel (activa los correos sin cambiar código), y confirmar el plan de Vercel y sus crons. Nada de esto bloquea la FASE 3, que puede empezar cuando digas."));

// ── Document ────────────────────────────────────────────────────────────────
const doc = new Document({
  creator: "Preureal",
  title: "Observatorio Personal del Alquiler — D3 y D4 resueltos",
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
        title: "Observatorio Personal: D3 y D4",
        subtitle: "Límites Pro 10/10/5 confirmados y canal in-app de notificaciones desplegado — seguimiento del plan del informe de FASE 1",
        englishLabel: "PREUREAL PRO REPORT",
        metaLines: [
          "Encargo: Observatorio Personal del Alquiler dentro de PreuReal Pro",
          "Fecha: 1 de enero de 2027",
          "Base de código: v88 sobre v87 (hub «Observatori» en producción tras el mantenimiento)",
          "Estado: D3 y D4 RESUELTOS — implementado y verificado (32/32 QA de navegador)",
        ],
        footerLeft: "Preureal.cat · informe interno",
        footerRight: "01-01-2027 · D3+D4",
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
            children: [new TextRun({ text: "Preureal Pro · Observatorio Personal — D3 y D4", size: 16, color: "687078" })],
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
  fs.writeFileSync("/home/z/my-project/download/Informe_observatori_D3_D4.docx", buf);
  console.log("OK Informe_observatori_D3_D4.docx", buf.length, "bytes");
});
