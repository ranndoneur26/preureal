/**
 * Informe «Observatorio Personal del Alquiler» — diagnóstico técnico del
 * código real y plan de implementación por fases (FASE 1 del PRD, antes de
 * cualquier cambio estructural). Cobertura: receta R1 (paleta DS-1).
 * Executar: node scripts/informe_observatori_docx.cjs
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

// ── Contingut ────────────────────────────────────────────────────────────────
const cos = [];

cos.push(h1("1. Resumen ejecutivo"));
cos.push(body("Este informe cierra la FASE 1 (análisis) del encargo «Observatorio Personal del Alquiler»: auditar el código real de PreuReal, comprobar qué puede reutilizarse y presentar el plan de implementación antes de tocar nada estructural. No se ha modificado ni una línea de la aplicación para producirlo; todo lo que se afirma proviene de la lectura del repositorio (v86, commit 316e5e8), de la base de datos local reconstruida y de la comprobación de la web en producción."));
cos.push(body("La conclusión principal es positiva y ahorra una parte enorme del encargo: el código ya contiene, funcionando a producción, aproximadamente dos tercios de la infraestructura que el PRD pide. Existe autenticación completa (contraseña, 2FA, passkeys, magic-link, Google, verificación de email), sistema de suscripción Stripe con cancelación, reactivación y cambio de plan, límites de plan configurables desde el backend (tabla PlanSetting en base de datos), zonas y edificios guardados (Favorite), alertas de precio, de zona tensionada y de normativa con revisión diaria automática e idempotencia (UserAlert + cron /api/cron/alertes), resumen mensual por correo de los favoritos (opt-in), informes PDF con cuota mensual por plan, comparador con comparaciones guardadas y exportación, y un sistema de correo con outbox duradero y reintentos."));
cos.push(body("Lo que de verdad falta construir se concentra en seis piezas: (1) la vista hub «Observatorio» que consolida todo en un panel con resumen superior, zonas vigiladas y actividad reciente; (2) notificaciones dentro de la web (hoy las alertas solo llegan por correo); (3) el informe mensual personalizado por usuario con conservación del histórico y comparación con el anterior; (4) la comparación entre períodos de las zonas guardadas; (5) la ficha de vivienda con alias e historial de actividad; y (6) el feed unificado de actividad. Todo puede hacerse de forma aditiva: dos tablas nuevas, un conjunto de rutas API nuevas siguiendo el patrón existente y un cron mensual nuevo, sin tocar autenticación, pagos, planes publicados ni ninguna funcionalidad viva."));
cos.push(body("Hay tres bloqueos externos que el PRD mima y este informe documenta con honestidad: el correo real necesita que el propietario active un proveedor (el código ya está listo para Resend); la vigilancia normativa automatizada de BOE/DOGC no tiene fuente conectada (existe un guion de vigilancia preparado, dogc_watch.py, pendiente de decisión); y el precio individual por edificio no existe en ninguna fuente oficial (solo estadística municipal o de sección censal), por lo que la ficha de vivienda separará siempre el dato del inmueble de los indicadores de su zona. La web sigue además en modo mantenimiento, así que nada de esto será público hasta que Marc la reactive."));

cos.push(h1("2. El encargo y el método"));
cos.push(body("El PRD pide un servicio de seguimiento inteligente del mercado del alquiler dentro del módulo de suscripción Preureal Pro: zonas vigiladas, viviendas guardadas, alertas normativas, notificaciones, informe mensual y comparador histórico, con seis fases (análisis, panel, datos, alertas, informes, pruebas) y reglas estrictas: nada de maquetas con botones muertos, ningún dato inventado, reutilizar antes que duplicar y no romper nada existente. Este informe corresponde a la primera de las fases y termina pidiendo visto bueno antes de cualquier cambio estructural."));
cos.push(body("El método de la auditoría ha sido: (1) inventario completo del esquema de base de datos (31 modelos) y de las rutas de la API (unos 90 endpoints bajo un único dispatcher); (2) lectura de los módulos críticos para el PRD (planes, suscripción, favoritos, alertas, correos, informes, comparador, crons, normativa); (3) comprobación del estado real de la web en producción; y (4) contraste con el historial de versiones (CHANGES.md hasta v86). Las cifras que se citan de la base de datos provienen de la reconstrucción local verificada del 31-12-2026 (17 migraciones, seed oficial de 947 municipios e importaciones en vivo de Incasòl con 15.297 observaciones del 2007 al 2025)."));

cos.push(h1("3. Diagnóstico del código existente"));
cos.push(h2("3.1 Arquitectura y convenciones"));
cos.push(body("Next.js 16.4 (App Router) con React 19, TypeScript y Tailwind 4; Prisma 6.11 sobre PostgreSQL gestionado compatible con Vercel serverless; despliegue automático a Vercel desde main vía git. La app combina una SPA con rutas hash (#/panell, #/admin, #/mapa) con páginas indexables para SEO (/lloguer/[slug], /eines, /guia, /preus...). La API tiene una particularidad determinante para el plan: un único endpoint catch-all (src/app/api/[[...path]]/route.ts) enruta los unos 90 handlers reales que viven en src/app/api/_impl/**; el dispatcher está autogenerado por scripts/gen_api_dispatcher.py (regla del propio fichero: no editar a mano) porque el plan Hobby de Vercel limita a 12 funciones serverless. Cada endpoint nuevo seguirá ese mismo patrón: handler en _impl y regeneración del dispatcher."));
cos.push(h2("3.2 Autenticación, permisos y RGPD"));
cos.push(body("Sesiones JWT firmadas (jose) con bcryptjs para contraseñas, tokenVersion para invalidar sesiones en bloque, 2FA TOTP con secreto cifrado AES-256-GCM y códigos de recuperación, passkeys WebAuthn (simplewebauthn), magic-link, Google OAuth y verificación de correo obligatoria para las funciones principales (requireVerifiedUser). Cada endpoint sensible comprueba sesión, verificación y plan en el servidor, con rate limiting compartido en base de datos (tabla RateLimit, compatible serverless). El lado RGPD ya existe: exportación de los datos de la cuenta (account/export), registro de actividad, revocación de sesiones, desactivación de cuenta por administración y retención limitada de correos (90 días) con cuerpos redactados. Las garantías del PRD §12 (aislamiento entre usuarios, validación de propiedad de cada recurso) ya son el patrón dominante: todos los CRUD actuales filtran por userId."));
cos.push(h2("3.3 Suscripción y planes: el sistema de límites ya existe"));
cos.push(body("Stripe Checkout, portal de cliente y webhook con idempotencia (tabla StripeEvent); Subscription con períodos, cancelación programada, motivo de baja, suscripciones DEMO sin Stripe; cancelación, reactivación y cambio de plan con prorrateo; y syncUserPlan, un mecanismo auto-curativo que expira suscripciones vencidas y fija el plan efectivo al más alto vigente (nunca queda un plan antiguo decidiendo el acceso). El punto más relevante para el PRD §10: los límites son configurables desde el backend sin desplegar, mediante la tabla PlanSetting (fuente de verdad, editable desde el panel de administración, caché de 30 segundos), con quotas mensuales contadas en SubscriptionUsage."));
cos.push(caption("Tabla 1 — Planes vigentes y límites relevantes (defaults en código; la BD puede sobreescribirlos)"));
cos.push(table3(
  ["Concepto", "Gratuito", "Premium (8,99 €/mes)", "Pro (24,99 €/mes)"],
  [
    ["Consultas de detalle/mes", "3", "ilimitadas", "ilimitadas"],
    ["Entidades por comparación", "2", "6", "6"],
    ["Informes PDF/mes", "0", "5", "30 (incluye edificio)"],
    ["Historial de consultas", "7 días (TTL)", "ilimitado", "ilimitado"],
    ["Favoritos (zonas y edificios)", "no", "sí", "sí"],
    ["Alertas configurables", "no (pausadas, no borradas)", "sí (máx. 20 activas)", "sí (máx. 20 activas)"],
    ["Normativa consolidada", "no", "sí", "sí"],
    ["Exportación CSV", "no", "no", "sí"],
  ],
  [34, 20, 23, 23],
));
cos.push(body("Nota importante: el PRD propone 10 zonas, 10 viviendas y 5 municipios de comparación. El comparador de pago hoy permite 6 entidades y las alertas están limitadas a 20 activas (constante MAX_ALERTES_ACTIVES). Estos valores pueden ajustarse por plan desde el panel de administración sin desplegar, o fijarse como claves nuevas específicas del Observatorio; la decisión D3 de la sección 9 lo plantea."));
cos.push(h2("3.4 Datos de mercado disponibles (reales, ya en BD)"));
cos.push(body("La base de datos ya contiene las series oficiales que alimentarán el seguimiento de precios del Observatorio. Se citan tal como están verificadas en la reconstrucción local del 31-12-2026 y en producción:"));
cos.push(caption("Tabla 2 — Series y datos de mercado por municipio"));
cos.push(table3(
  ["Dato", "Cobertura real", "Fuente / modelo"],
  [
    ["Renta media del alquiler (€/mes, sèrie)", "693 de 947 municipis; 2005-2025; mediana de 11 años", "Incasòl · Municipality.rentHistory / rentLatest"],
    ["Renta por referencia comarcal (estimación etiquetada)", "254 municipis", "comarcaRefHistory (la UI ya la marca como estimación)"],
    ["Flux anual de contratos con fianza", "945 municipis; 15.297 observaciones; 2007-2025", "Incasòl SODA · StatObservation / flujo de /api/rental-share"],
    ["Zonas de mercado residencial tensionado", "302 de 947", "Resoluciones TER/3739 + TER/3740/2026 · Municipality.isTense"],
    ["Demografía (padrón)", "serie municipal", "Idescat · cron diario /api/cron/demografia"],
    ["Indicadores INE (IPVA, Atlas de renta, esforç)", "catálogo con trazabilidad", "StatObservation + DataSource · cron trimestral INE"],
    ["Edificios reales (RTT)", "búsqueda por referencia catastral", "ICGC · Building + /api/buildings"],
    ["Ayudas al alquiler (catálogo editorial)", "estatal + Generalitat, con fecha de revisión", "RentalAid · /api/aid"],
    ["% de viviendas en alquiler (censal)", "no reimportable hoy (fuente caída, HTTP 400)", "Idescat censph · incidencia de mantenimiento abierta"],
  ],
  [30, 26, 44],
));
cos.push(h2("3.5 Vigilancia y notificaciones: lo que ya está construido"));
cos.push(body("Este es el bloque con más reutilización directa del PRD. La tabla Favorite guarda zonas (MUNI:código) y edificios (BUILDING:id) por usuario, con etiqueta y alerta de porcentaje de precio opcional (alertPct). La tabla UserAlert guarda alertas configurables de tres tipos sobre un municipio: PRICE (avanza del período oficial de fianzas), TENSE (entrada o salida de las listas de zona tensionada) y NORMATIVA (cambio de la normativa consolidada). El cron diario /api/cron/alertes (03:15 UTC, vercel.json) las revisa contra fuentes oficiales con idempotencia por PriceAlertLog (una notificación por usuario, entidad, tipo y período: nunca avisos dobles), ancla la línea base en la primera pasada (nunca una ráfaga con datos viejos) y omite sin borrar las alertas de usuarios de plan gratuito (se reanudan si vuelven a pagar). El cron /api/cron/emails (04:00 UTC) mantiene el outbox de correo con reintentos y backoff, y en los días 1 a 3 de cada mes encola el resumen mensual de favoritos para quienes lo han activado (opt-in explícito, alertsEnabled)."));
cos.push(body("El correo funciona con una regla de negocio que el propio PRD respeta: no se contrata proveedor sin autorización del propietario. Si RESEND_API_KEY está definida, los envíos salen con Resend; si no, todo queda registrado en modo sandbox (tabla EmailLog, visible en el panel de administración) sin enviar nada. Los cuerpos guardados van redactados (nunca contienen tokens vivos) y la retención es de 90 días."));
cos.push(h2("3.6 Informes PDF y comparador"));
cos.push(body("Ya existe un generador de informes PDF profesionales de 8 páginas (lib/pdf-report.ts, función pura y testeable, con la reunión de datos separada en lib/report-data.ts), con quota mensual por plan contada en SubscriptionUsage. Existe además la tienda de informes de pago único (ReportPurchase: informe de municipio, valoración y comparativa, con parámetros y precio congelados al pagar y token de descarga hasheado). El comparador (/api/comparator) compara hasta 6 entidades en una tabla con exportación, y SavedComparison guarda las consultas del usuario para recuperarlas. Para el informe mensual del Observatorio se reutilizarán el motor PDF, los estilos de marca y el patrón de token de descarga."));
cos.push(h2("3.7 Tareas programadas actuales"));
cos.push(caption("Tabla 3 — Cron jobs definidos en vercel.json (estado actual)"));
cos.push(table3(
  ["Job", "Horario (UTC)", "Función"],
  [
    ["/api/cron/alertes", "03:15 diario", "revisión diaria de alertas de precio, zona tensionada y normativa"],
    ["/api/cron/emails", "04:00 diario", "outbox, reintentos, resumen mensual de favoritos (días 1-3)"],
    ["/api/cron/history-ttl", "03:50 diario", "retroceso del TTL del historial de consultas"],
    ["/api/cron/ine", "05:00 día 1 de mar/jun/sep/dic", "importación trimestral de indicadores INE"],
    ["/api/cron/demografia", "06:15 diario", "importación de padrón (Idescat)"],
    ["/api/cron/entorn", "06:15 diario", "actualización de entorno urbano"],
    ["/api/cron/rental-share", "20:00 día 5 mensual", "importación mensual del flux de fianzas Incasòl"],
  ],
  [30, 26, 44],
));
cos.push(body("Punto de verificación pendiente: el dispatcher declara que el proyecto está diseñado para el plan Hobby de Vercel (12 funciones serverless), y el plan Hobby solo ejecuta 2 cron jobs. Con 7 jobs definidos, conviene confirmar en el dashboard de Vercel qué plan tiene el proyecto y cuántos crons se ejecutan realmente de los 7 programados, porque el Observatorio añadirá uno más (el generador del informe mensual). Es una comprobación de dos minutos que Marc puede hacer en Settings → Usage/Crons."));
cos.push(h2("3.8 Normativa consolidada y vigilancia DOGC"));
cos.push(body("El módulo normativo consolidado (NORM_FACTS en lib/analitza.ts) mantiene los hechos vigentes con período: último IRAV del INE, resoluciones de zonas tensionadas, límite extraordinario de actualización del RDL 29/2026 y nota de amianto; /api/normativa/[code] lo sirve por municipio. La alerta NORMATIVA se dispara cuando cambia el hash de esa consolidación, que es el mecanismo honesto mientras no haya fuente conectada. Existe además scripts/dogc_watch.py, un vigilante preparado (plan quincenal con ventanas diarias en abril y octubre, alertas A3/A7/A9, comparación contra línea base de 302 municipios) que hoy corre fuera de la aplicación; integrarlo como cron es la vía natural cuando Marc decida las condiciones de acceso. El PRD pide no hacer scraping indiscriminado: la propuesta de la sección 8 lo respeta."));

cos.push(h1("4. Auditoría de la web en producción"));
cos.push(body("www.preureal.com sigue en modo mantenimiento: todas las rutas sirven el aviso «Estem actualitzant la plataforma» y no se ve mapa, planes ni herramientas. La API, en cambio, sigue viva y sirviendo datos (es el comportamiento por diseño del modo mantenimiento). Ayer se subió v86 (316e5e8) con el gráfico del flux de contractes de la fase 4 del encargo anterior, ya desplegada por Vercel pero invisible al público hasta que Marc desactive el mantenimiento."));
cos.push(body("Dos consecuencias prácticas para este encargo: primero, todo el QA del Observatorio se hará en local con la base de datos reconstruida (el flujo ya probado en v86), sin tocar producción; segundo, el lanzamiento del Observatorio quedará listo detrás del mantenimiento junto con todo lo acumulado (eines del llogater incluidas), y será Marc quien decida cuándo levantarlo. Nada de este plan depende de que la web esté pública."));

cos.push(h1("5. Mapa del PRD sobre el código existente"));
cos.push(body("La tabla 4 cruza cada requisito funcional del PRD con lo que hay hoy. «Parcial» significa que el motor existe pero falta la pieza de presentación o de datos concreta; «nuevo» significa que no hay nada equivalente."));
cos.push(caption("Tabla 4 — Requisito por requisito: estado y reutilización"));
cos.push(table3(
  ["Requisito del PRD", "Estado", "Qué se reutiliza / qué falta"],
  [
    ["§3 Resumen superior (zonas, viviendas, alertas nuevas, fechas)", "nuevo (fácil)", "contadores de Favorite, UserAlert e ImportRun ya existen; falta la vista hub"],
    ["§3 Mis zonas vigiladas (tarjeta con precio, variación, evolución, acciones)", "parcial", "Favorite MUNI + rentLatest/rentPeriod/rentHistory; falta la tarjeta con variación entre períodos comparables y sparkline"],
    ["§3 Actividad reciente (feed con fecha, fuente, descripción)", "nuevo", "fuentes ya registradas: PriceAlertLog, EmailLog, ImportRun; falta unificarlas y filtrarlas por zonas del usuario"],
    ["§4 Seguimiento de precios (evolución, variación %, comparación, €/m²)", "parcial", "series de la tabla 2 + LineChart ya usado en la ficha (v86); falta selector de rango (trimestre/6 meses/1 año/3 años/todo) y variaciones solo entre períodos comparables"],
    ["§5 Alertas normativas (tensionadas, vigencias, índices, BOE/DOGC)", "parcial", "UserAlert NORMATIVA + TENSE con cron y idempotencia ya funcionando; falta notificación in-app y la fuente BOE/DOGC conectada (decisión D5)"],
    ["§6 Viviendas y edificios (refcat, dirección, mapa, alias, historial)", "parcial", "Favorite BUILDING + búsqueda por referencia catastral (ICGC) + /api/buildings/[id]; falta ficha propia, alias editable (el campo label ya existe) e historial de consultas"],
    ["§7 Notificaciones (in-app + correo, preferencias, sin duplicados)", "parcial", "correo completo (outbox + Resend + idempotencia); falta el canal in-app y el resumen semanal opcional"],
    ["§8 Informe mensual personalizado (A-F, PDF, histórico, sin novedades explícito)", "nuevo (base lista)", "motor PDF de 8 páginas + reunión de datos + patrones de cron; falta tabla MonthlyReport, generador y plantilla del informe"],
    ["§9 Comparador histórico personal (períodos, diferencias %, PDF, consultas guardadas)", "parcial", "comparador + exportación + SavedComparison; falta la comparación entre dos períodos y la exportación a PDF del resultado"],
    ["§10 Suscripción y permisos (Pro exclusivo, límites backend)", "ya existe", "Stripe + PlanSetting + syncUserPlan + SubscriptionUsage: solo hay que añadir claves de límite nuevas"],
    ["§11 Arquitectura (BD, API, cron, históricos, sin duplicados, trazabilidad)", "ya existe (patrones)", "dispatcher autogenerado, ImportRun con trazabilidad, crons; se replica el patrón para lo nuevo"],
    ["§12 Seguridad y RGPD (aislamiento, propiedad, conservación, borrado)", "ya existe", "requireVerifiedUser, rate limiting, export de cuenta, retención 90 días, cuerpos redactados"],
  ],
  [34, 12, 54],
));

cos.push(h1("6. Propuesta de diseño — Opción A: consolidación aditiva (recomendada)"));
cos.push(h2("6.1 Principios"));
cos.push(bullet("Aditivo: dos tablas nuevas, cero tablas existentes modificadas; ninguna función viva se toca ni se elimina."));
cos.push(bullet("Un solo sistema de cuentas y de pagos: el Observatorio es una sección del área Pro actual (pestaña en /#/panell), no una segunda web."));
cos.push(bullet("Límites en el backend ya existente: claves nuevas en PlanSetting.features, editables desde el panel de administración sin desplegar."));
cos.push(bullet("Solo datos reales: variaciones únicamente entre períodos estadísticos comparables; donde no hay dato, «Datos no disponibles»; el precio del edificio nunca se simula."));
cos.push(bullet("Ca/es en toda la interfaz con el patrón locale existente; el menú superior no se toca (regla del proyecto)."));
cos.push(h2("6.2 Interfaz: la pestaña «Observatori»"));
cos.push(body("Una pestaña nueva en el panel de usuario (junto a las actuales: resum, perfil, facturació, historial, preferits, comparacions, informes, alertes, normativa, seguretat) actúa como hub: arriba el resumen superior (zonas vigiladas, viviendas guardadas, alertas nuevas, fecha de la última actualización de datos y del último informe generado); debajo, «Mis zonas vigiladas» como tarjetas con precio medio disponible, variación respecto al período comparable anterior, mini-gráfico de evolución (LineChart reutilizado, misma paleta que la ficha del mapa), fecha de actualización, número de alertas activas y accesos a evolución, comparar, configurar alertas y eliminar. Debajo, «Actividad reciente» con las últimas novedades detectadas (estadísticas, precios, publicaciones oficiales, normativa, viviendas), cada una con fecha, fuente y descripción. Las pestañas existentes siguen donde están y se enlazan desde el hub: cero ruptura para los usuarios actuales."));
cos.push(body("Las viviendas forman una subsección del hub: ficha por inmueble con referencia catastral, dirección, municipio, características disponibles del RTT, alias editable, fecha de incorporación, última consulta y el historial de actividad. La ficha separa visualmente los datos del inmueble de los indicadores estadísticos municipales, como exige el PRD §6. Guardar desde el mapa ya funciona hoy (favoritos); se añade el guardado por referencia catastral y por dirección vía la búsqueda existente."));
cos.push(h2("6.3 Base de datos (migración aditiva — requiere visto bueno)"));
cos.push(body("Solo dos tablas nuevas:"));
cos.push(bullet("UserNotification (id, userId, entityKey, kind, payload, url, idempotencyKey única, readAt, createdAt): el canal in-app. El cron de alertas escribirá aquí la misma novedad que hoy solo va por correo, con la misma idempotencia, de modo que el feed de actividad y el correo nacen de un solo hecho detectado."));
cos.push(bullet("MonthlyReport (id, userId, period, status, summaryJson, createdAt, índices por usuario y período único): un informe por usuario y mes, con el resumen estructurado (secciones A-F del PRD) guardado para conservar el histórico y comparar informes consecutivos; el PDF se regenera bajo demanda con el motor existente."));
cos.push(body("Nada más: el alias de vivienda es el campo Favorite.label que ya existe; la última actualización de datos sale de ImportRun; la actividad del usuario ya queda en PriceAlertLog, EmailLog y SearchLog. Si más adelante hiciera falta un campo adicional en Favorite (p. ej. última consulta), sería otra migración aditiva mínima que se propondría aparte."));
cos.push(h2("6.4 API nuevas (siguiendo el patrón _impl + dispatcher autogenerado)"));
cos.push(caption("Tabla 5 — Endpoints nuevos, todos con validación de sesión, verificación, plan y propiedad en el servidor"));
cos.push(table3(
  ["Endpoint", "Qué hace"],
  [
    ["GET /api/observatori", "resumen del hub: contadores, alertas nuevas, última actualización de datos, último informe"],
    ["GET /api/observatori/zones", "zonas del usuario enriquecidas: precio, variación entre períodos comparables, mini-serie, alertas activas"],
    ["GET|POST|DELETE /api/observatori/vivendes", "viviendas guardadas (sobre Favorite BUILDING) con datos del inmueble y del municipio"],
    ["PATCH /api/observatori/vivendes", "alias de la vivienda (Favorite.label)"],
    ["GET /api/observatori/activitat", "feed unificado y paginado: alertas, correos y actualizaciones de datos de sus zonas"],
    ["GET|PATCH /api/observatori/notificacions", "notificaciones in-app y marca de leído"],
    ["GET /api/observatori/informes", "informes mensuales del usuario (histórico) y descarga del PDF por período"],
    ["POST /api/observatori/comparador", "comparación entre dos períodos de las zonas guardadas, con exportación a PDF"],
    ["GET|PATCH /api/observatori/preferencies", "preferencias de notificación (precios, normativa, publicaciones, viviendas; resumen semanal o mensual)"],
    ["GET /api/cron/observatori-informes", "generación mensual (cron nuevo, mismo patrón de auth por CRON_SECRET e idempotencia)"],
  ],
  [40, 60],
));
cos.push(h2("6.5 El informe mensual y el comparador histórico"));
cos.push(body("El cron mensual (días 1-3, igual que el resumen actual de favoritos) generará para cada suscriptor Pro verificado el informe con las secciones del PRD: resumen ejecutivo de cambios del mes, evolución de las zonas, municipios comparados (sin equiparar «más barato» a «mejor oportunidad»: se ordena por referencias estadísticas), cambios normativos, viviendas vigiladas y comparación con el informe anterior. Si no hay novedades, el informe lo dice expresamente sin rellenar con contenido inventado. El PDF usará el motor y la identidad visual existentes; el correo será un resumen con enlace directo al informe dentro del Observatorio, y el histórico queda consultable desde el hub. El comparador histórico reutiliza el comparador actual y SavedComparison, añadiendo la selección de dos períodos comparables y la exportación a PDF del resultado."));
cos.push(h2("6.6 Detección de novedades y límites"));
cos.push(body("El cron de alertas existente pasa a escribir también UserNotification (in-app) cada vez que detecta un cambio real, con la idempotencia actual: una detección, una notificación, sin duplicados entre canales (el correo y el in-app nacen del mismo hecho). Las alertas de nuevas publicaciones oficiales se apoyarán en el catálogo RentalAid, que ya guarda fecha de revisión y fuente, de modo que solo se notifique lo verificado editorialmente. Los límites del Observatorio (zonas, viviendas, municipios comparables, informe mensual, histórico ampliado) se definen como claves de PlanSetting.features, aplicables a Pro con los valores que Marc confirme en la decisión D3."));
cos.push(h2("6.7 Opción B — descartada"));
cos.push(bullet("Construir un área /#/observatori separada duplicando paneles propios: más coste, dos sitios que mantener y riesgo de divergencia con preferits/alertes/informes ya existentes. El propio PRD pide reutilizar en lugar de duplicar; descartada."));
cos.push(bullet("Ampliar tablas existentes (Favorite, UserAlert) con campos del Observatorio: innecesario hoy; las dos tablas nuevas cubren todo. Descartada por minimizar el riesgo."));

cos.push(h1("7. Plan por fases (según el orden del PRD)"));
cos.push(caption("Tabla 6 — Fases, entregables y verificación"));
cos.push(table3(
  ["Fase", "Entregable", "Verificación (gates)"],
  [
    ["F1 Análisis (esta entrega)", "este informe: diagnóstico, mapa de reutilización, plan; visto bueno de Marc", "—"],
    ["F2 Panel", "migración aditiva (2 tablas) + APIs del hub y CRUD de viviendas + pestaña Observatori con resumen superior, zonas y viviendas", "tsc/eslint/check_repo/build + tests aislados de límites + QA navegador ca/es y móvil"],
    ["F3 Datos", "series en el hub: sparklines, variaciones entre períodos comparables, selector de rango (trimestre/6m/1a/3a/todo), histórico consultado", "mismos gates + contraste de cifras con la API en local"],
    ["F4 Alertas", "UserNotification in-app, preferencias por tipo, resumen semanal opcional, extensión del cron de alertas al canal in-app", "gates + prueba de idempotencia (una detección, un aviso)"],
    ["F5 Informes", "MonthlyReport + cron mensual + PDF con identidad PreuReal + comparador histórico con exportación", "gates + informe de un mes sin novedades generado correctamente"],
    ["F6 Pruebas", "permisos (gratuito, Premium, Pro, caducado, reactivado), datos reales, notificaciones, rendimiento y móvil; e2e del flujo completo", "suite e2e + repaso final y entrada en CHANGES.md"],
  ],
  [14, 50, 36],
));
cos.push(body("Cada fase termina con commit versionado, entrada en CHANGES.md y despliegue automático a Vercel (invisible al público mientras dure el mantenimiento). Ninguna fase toca el menú superior, los planes publicados, los precios de Stripe, la autenticación ni el esquema existente."));

cos.push(h1("8. Limitaciones y pendientes de acceso a datos"));
cos.push(bullet("Correo real: el código está terminado (outbox, reintentos, redacción de tokens, retención de 90 días) pero sin RESEND_API_KEY todo queda en modo sandbox visible solo en el panel de administración. Se necesita la autorización y la cuenta del propietario (regla de negocio escrita en lib/mail.ts). Mientras tanto, el canal in-app de F4 funciona de forma independiente."));
cos.push(bullet("BOE/DOGC automatizado: no hay fuente conectada. Hoy la alerta NORMATIVA se dispara cuando cambia la consolidación NORM_FACTS (IRAV, resoluciones, límites), que se actualiza con revisión manual verificada. El vigilante dogc_watch.py está preparado (rastreo quincenal con ventanas diarias en abril y octubre, alertas graduadas, línea base de 302 municipios) pero corre fuera de la app; integrarlo como cron requiere la decisión de Marc sobre las condiciones de acceso a las páginas oficiales. El PRD prohíbe el scraping indiscriminado y esta propuesta lo respeta: no se conecta nada sin verificación previa."));
cos.push(bullet("Precio individual por edificio: ninguna fuente oficial lo publica (Incasòl es municipal; el RTT de ICGC es registro técnico sin alquiler). La ficha de vivienda separará siempre el dato del inmueble de los indicadores municipales, tal como exige el PRD §6; no se simulará ningún seguimiento individual."));
cos.push(bullet("Censo de Idescat caído (HTTP 400 desde el 31-12-2026): incidencia de mantenimiento abierta, sin impacto en el Observatorio (que usa las series de fianzas e INE ya importadas), pero el porcentaje de alquiler sobre el parque no se refrescará hasta repararla."));
cos.push(bullet("Períodos comparables: las variaciones se calcularán solo entre períodos oficiales comparables (anual con anual, etc.); donde falte el dato, «Datos no disponibles». Nada de interpolaciones."));
cos.push(bullet("Plan de Vercel: confirmar en el dashboard si el proyecto es Hobby o Pro y cuántos de los 7 crons definidos corren realmente (Hobby ejecuta 2); afecta a la frecuencia elegible del cron del informe mensual."));

cos.push(h1("9. Decisiones que te pido (visto bueno antes de tocar código)"));
cos.push(bullet("D1 — Enfoque: ¿apruebas la Opción A (pestaña hub «Observatori» en el panel actual, consolidación aditiva, sin duplicar áreas)?"));
cos.push(bullet("D2 — Migración de BD: ¿apruebas las dos tablas nuevas (UserNotification y MonthlyReport), sin tocar ninguna existente?"));
cos.push(bullet("D3 — Límites Pro: PRD propone 10 zonas, 10 viviendas y 5 municipios de comparación; hoy el comparador de pago permite 6 y las alertas 20. Confirmar 10/10/5 (o mantener 6 en comparación), todos configurables después desde el panel de administración."));
cos.push(bullet("D4 — Correo: ¿activamos Resend (crear cuenta y definir RESEND_API_KEY en Vercel) o mantenemos el modo sandbox y desplegamos solo el canal in-app hasta entonces?"));
cos.push(bullet("D5 — DOGC/BOE: ¿autorizas integrar el vigilante preparado (dogc_watch.py) como cron dentro de la app, o mantenemos la actualización manual de NORM_FACTS por ahora?"));
cos.push(bullet("D6 — Vercel: confirmar plan y crons activos en el dashboard (dos minutos)."));
cos.push(body("Con D1 y D2 aprobadas puedo empezar F2 en la siguiente sesión de trabajo; D3 a D6 pueden resolverse en paralelo sin bloquear el inicio, salvo que quieras revisarlas antes."));

cos.push(h1("10. Conclusión"));
cos.push(body("PreuReal ya tiene el sistema de cuentas, los pagos, los límites configurables, los favoritos, las alertas con revisión diaria, el correo con outbox, los informes PDF y el comparador: el Observatorio Personal no parte de cero, sino de una plataforma madura a la que le falta la capa de consolidación y tres piezas nuevas (notificaciones in-app, informe mensual por usuario y comparación entre períodos). El plan propuesto lo hace de forma aditiva, reutilizando los patrones y componentes existentes, sin segundas autenticaciones ni sistemas de pago paralelos, con límites editables desde el backend y con la misma disciplina de datos reales que ha guiado todo el proyecto."));
cos.push(body("Nada se ha modificado todavía. Espero tu visto bueno sobre las decisiones D1 a D6 (mínimamente D1 y D2) para arrancar la Fase 2."));

// ── Document ────────────────────────────────────────────────────────────────
const doc = new Document({
  creator: "Preureal",
  title: "Observatorio Personal del Alquiler — diagnóstico y plan",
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
        title: "Observatorio Personal del Alquiler",
        subtitle: "Diagnóstico técnico del código real y plan de implementación por fases — Fase 1 del encargo, antes de cualquier cambio estructural",
        englishLabel: "PREUREAL PRO REPORT",
        metaLines: [
          "Encargo: Observatorio Personal del Alquiler dentro de PreuReal Pro (PRD de 15 secciones)",
          "Fecha: 1 de enero de 2027",
          "Base de código: v86 (316e5e8), desplegada en Vercel — web en modo mantenimiento",
          "Estado: PENDIENTE DE VISTIPLAU — sin cambios de código en esta fase",
        ],
        footerLeft: "Preureal.cat · informe interno",
        footerRight: "01-01-2027 · fase 1 (análisis)",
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
            children: [new TextRun({ text: "Preureal Pro · Observatorio Personal — informe interno", size: 16, color: "687078" })],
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
  fs.writeFileSync("/home/z/my-project/download/Informe_observatori_diagnostic_pla.docx", buf);
  console.log("OK Informe_observatori_diagnostic_pla.docx", buf.length, "bytes");
});
