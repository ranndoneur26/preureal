/**
 * Informe de AUDITORÍA — FASE 1 del prompt maestro «Unificación de planes y
 * suscripciones PreuReal» (Free + Pro Agents, desaparición de Premium).
 * Genera download/Informe_Unificacion_Planes_Free_ProAgents.docx
 * Ejecutar: node scripts/informe_unificacion_plans_docx.cjs
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, AlignmentType, HeadingLevel, PageNumber, BorderStyle,
  WidthType, ShadingType, TableLayoutType, VerticalAlign,
} = require("docx");
const fs = require("fs");

// ── Paleta DS-1 Deep Sea ────────────────────────────────────────────────────
const PAL = {
  bg: "0B1C2C", accent: "529286", ink: "0B1C2C",
  cover: { titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", footerColor: "687078" },
  table: { headerBg: "529286", headerText: "FFFFFF", accentLine: "529286", innerLine: "BECFCC", surface: "E8ECEB" },
};
const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

// ── Helpers de maquetación (mismo patrón que los informes anteriores) ───────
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
  let titlePt = preferredPt, lines;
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
  return children;
}

// ── Helpers de contenido ───────────────────────────────────────────────────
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
function table3(headers, rows, widths, size = 22) {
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
      children: [new TextRun({ text, size, bold: isHeader, color: isHeader ? PAL.table.headerText : "000000" })],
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

// ── Contenido del informe ───────────────────────────────────────────────────
const cos = [];

cos.push(h1("1. Resumen ejecutivo"));
cos.push(body("Este informe corresponde a la FASE 1 (AUDITORÍA) del prompt maestro de unificación de planes y NO se ha modificado absolutamente nada del código ni de la base de datos para producirlo. Todo lo que se afirma proviene de la lectura del repositorio en su estado actual (v90, commit 3ddfd15, ya desplegado en producción), de la consulta directa a la configuración efectiva de producción (/api/plans y /api/health) y del análisis de las 45 unidades de código que hoy contienen referencias al plan Premium."));
cos.push(body("La conclusión principal es favorable y reduce el alcance real del encargo: la integración funcional de Premium dentro de Pro YA EXISTE. Cuando se construyó el Pro actual (fases de planes de noviembre), se diseñó expresamente como superconjunto de Premium («Todo el de Premium» es literalmente el primer punto publicado del plan Pro), y la auditoría lo verifica feature a feature contra la configuración efectiva de producción: de las 14 capacidades de Premium, las 14 están ya activas en Pro, que además añade CSV, 30 informes PDF (frente a 5), informes de edificio y el módulo Observatori completo con seguimiento 10 zonas / 10 viviendas / 5 comparaciones, alertas con idempotencia, notificaciones in-app y el informe mensual personalizado (D5, entregado en v89). Por tanto no hay que «mover» funcionalidades de un plan a otro: el trabajo es eliminar la modalidad comercial Premium, adoptar el nombre y precios de Pro Agents, dar de alta la modalidad anual en Stripe y migrar a los usuarios Premium actuales a Pro sin perder nada."));
cos.push(body("El estado de los sistemas de soporte también es bueno: Stripe está configurado en producción (integración activa, sin modo demo) con checkout, portal de cliente, cambio de plan con prorrateo, cancelación programada, reactivación y webhook idempotente que deduce el plan del price ID; los límites de plan son configurables desde el panel de administración sin desplegar (tabla PlanSetting como fuente de verdad con caché de 30 segundos); y el esquema de base de datos NO necesita ningún cambio estructural (la columna plan es texto libre, sin enum de PostgreSQL), por lo que la unificación puede hacerse sin migraciones de esquema y sin toques destructivos."));
cos.push(body("Se han detectado, eso sí, puntos que exigen decisión o trabajo adicional y se documentan con honestidad: el plan Pro de producción tiene los informes de edificio desactivados por una sobreescritura de PlanSetting (el código los da por buenos); las descargas repetidas de un mismo PDF consumen cuota (el prompt pide que no); los umbrales configurables de alerta del 3/5/10/15 % no existen (las alertas saltan por avance de período oficial, no por porcentaje); las comparaciones guardadas no tienen gate de plan (cualquier usuario verificado puede guardarlas, incluidos los Free); el envío real de correo sigue en modo sandbox pendiente de que el propietario defina RESEND_API_KEY; y una docena de tests fijan el comportamiento Premium actual y habrá que reescribirlos, no desactivarlos."));

cos.push(h1("2. Cómo funciona hoy el sistema de planes"));
cos.push(h2("2.1 Arquitectura de permisos y límites"));
cos.push(body("El identificador interno de plan es un union de TypeScript con tres valores (FREE | PREMIUM | PRO) definido en src/lib/plans.ts y replicado en subscription.ts (PLAN_RANK), auth.ts, consulta-gate.ts, indicators-gating.ts, plan-change.ts y el hook use-user-plan.ts. La fuente de verdad de los LÍMITES no es el código: es la tabla PlanSetting de la base de datos (una fila por plan con quotaMonth, priceEur y un JSON de features), editable desde el panel de administración vía PUT /api/admin/plan-settings, con caché de 30 segundos y fallback a los defaults del código si la BD no responde. Todos los gates del backend siguen dos patrones: planAllows(plan, feature) para capacidades booleanas y comparaciones de PLAN_RANK para niveles; los 403 devuelven PLAN_REQUIRED indicando el plan mínimo."));
cos.push(body("El plan efectivo del usuario no se guarda solo en User.plan: syncUserPlan() (auto-curativo, invocado desde requireUser, los webhooks y el flujo demo) expira las suscripciones vencidas y fija el plan al más alto de las suscripciones vigentes (active | trialing | past_due), de modo que una suscripción antigua nunca decide el acceso. Los contadores de cuota son atómicos en PostgreSQL (SubscriptionUsage, upsert con condición de límite: imposible pasarse con peticiones concurrentes) y las consultas de detalle se contabilizan de forma CONJUNTA en un único tipo de uso (DETAIL_QUERY) compartido por /api/lookup, /api/analitza y /api/estima, que es exactamente la contabilización conjunta que pide el nuevo Free de 3 consultas/mes."));
cos.push(h2("2.2 Configuración efectiva real (capturada de producción el 2027-01-02)"));
cos.push(caption("Tabla 1 — Planes vigentes y límites relevantes (config efectiva de producción, no los defaults del código)"));
cos.push(table3(
  ["Concepto", "Free (0 €)", "Premium (8,99 €/mes)", "Pro · agents (24,99 €/mes)"],
  [
    ["Consultas de detalle/mes", "3 (conjuntas: mapa + Consulta + Análisis)", "ilimitadas", "ilimitadas"],
    ["Entidades por comparación", "2", "6", "6"],
    ["Informes PDF/mes", "0", "5 (solo municipio)", "30 (municipio; edificio desact. en prod.)"],
    ["Historial de consultes", "7 días (TTL)", "ilimitado", "ilimitado"],
    ["Favoritos (zonas y edificios)", "no", "sí, ilimitados", "sí, ilimitados"],
    ["Banda P25/mediana/P75", "no", "sí", "sí"],
    ["Indicadores INE/IPVA/renta/esfuerzo", "no", "sí", "sí"],
    ["Evolución temporal y comparativa territorial", "no", "sí", "sí"],
    ["Valoración de renta (Valora)", "no", "sí, ilimitada", "sí, ilimitada"],
    ["Normativa consolidada", "no", "sí", "sí"],
    ["Alertas (precio/zona tensa/normativa)", "no", "sí", "sí"],
    ["Exportación CSV", "no", "no", "sí (dataset + comparador)"],
    ["Observatori (seguimiento)", "no", "no", "sí: 10 zonas / 10 viviendas / 5 compar."],
    ["Notificaciones internas + informe mensual", "no", "no", "sí (histórico 24 meses, D5 v89)"],
  ],
  [30, 20, 24, 26],
));
cos.push(body("Hallazgo relevante de producción: la fila PRO de PlanSetting tiene pdfEdifici=false, una sobreescritura sobre el default del código (pdfEdifici=true en plans.ts). Es decir, hoy los informes de edificio están desactivados para todos en producción, aunque el código los soporta y el prompt maestro los incluye en Pro Agents («informe de edificio»). Habrá que decidir si se reactivan (un cambio de configuración, sin desplegar) o si la desactivación fue intencionada."));
cos.push(h2("2.3 Referencias a Premium en el código"));
cos.push(body("El inventario completo arroja 45 ficheros con la constante PREMIUM en src/ (58 ficheros contando textos en minúscula como los bullets de i18n) más 12 ficheros de tests que fijan comportamientos del plan. La inmensa mayoría son comprobaciones del patrón «plan === PREMIUM || plan === PRO» (tratamiento de pago), filtros de cron (plan IN [PREMIUM, PRO]) o textos comerciales (i18n, PricingView, PanelView, correo de bienvenida). No existe ninguna lógica de negocio de pago que SOLO aplique a Premium: todo gate de pago es común Premium+Pro, lo que confirma la viabilidad de la unificación."));

cos.push(h1("3. Punto 1 — Archivos que deben modificarse"));
cos.push(body("Inventario por categorías (los porcentajes de referencia de línea no son exhaustivos al 100 %: la lista completa se obtiene con una búsqueda de PREMIUM sobre src/, que es el criterio de cierre de la implementación: cero referencias comerciales y cero uniones de tipo con PREMIUM, salvo la normalización documentada de la migración)."));
cos.push(caption("Tabla 2 — Alcance por categorías"));
cos.push(table3(
  ["Categoría", "Ficheros", "Naturaleza del cambio"],
  [
    ["Núcleo del sistema de planes", "src/lib/plans.ts · subscription.ts · plan-change.ts · consulta-gate.ts · indicators-gating.ts · auth.ts · hooks/use-user-plan.ts · app-context.ts", "Union PlanId a 2 valores; PLANS a 2 entradas; PLAN_RANK; planName («Free» / «Pro Agents»); normalización PREMIUM→PRO; planFromPriceId ampliado; SubscriptionState sin isPremium/hasPremiumAccess"],
    ["Pago y suscripción", "stripe/checkout · stripe/webhook · stripe/portal · subscription/change · subscription/cancel · subscription/reactivate · subscription (GET)", "Checkout solo PRO con modalidad mensual/anual (nuevos price IDs); cambio de modalidad con prorrateo; derivación de plan de TODOS los price IDs históricos; recibos con nombre nuevo"],
    ["Gates de rutas API", "favorites · geo/edifici · valuation · normativa/[code] · lookup · history · alertes · reports/pdf · export/dataset · export/[code] · comparator · comparator/export · indicators/muni/[code] · plans", "Sustituir «PREMIUM|PRO» por «PRO» en tipos y en los 403 PLAN_REQUIRED; favorites ya esquina solo el topall de l'Observatori per PRO"],
    ["Observatori (D1–D5)", "observatori · observatori/zones · observatori/vivendes · observatori/notificacions · observatori/informes · observatori-generate.ts", "Solo el tipo PlanId y textos del resumen del hub; la lógica de límites ya vive en features (obsZonesMax/obsVivendesMax/obsComparacioMax)"],
    ["Crons", "cron/alertes · cron/emails", "Filtro plan IN (PREMIUM, PRO) → PRO (manteniendo PREMIUM durante la transición si no se migra antes)"],
    ["Admin", "admin/plan-settings · admin/users · admin/stats · AdminView.tsx", "Editor a 2 planes; filtros y asignación a 2 valores; contadores y MRR (idealmente desglosado por modalidad con billingInterval, ya almacenado)"],
    ["Frontend comercial", "PricingView · PanelView · MapView · LandingMap · ComparadorView · i18n.ts (ca+es)", "2 tarjetas con selector mensual/anual y FAQ; eliminación de la tarjeta y textos Premium; avisos de límite «2 de 3», «7 de 10»... ya presentes en su mayoría"],
    ["Correos", "mail.ts (welcomeMail pasa el precio del plan de pago; receiptMail recibe planName)", "Bienvenida sin mención a Premium; recibos con «Pro Agents»"],
    ["Auth", "auth/register · auth/me · auth/google/callback", "Tipo de plan en payloads y respuestas"],
    ["Tests", "home_premium_v49 · plans_fase1 · plans_fase2 · unit · geo · features_v60 · funcionalitats · email_first · audit_v23 · pdf_report · observatori_f2 · observatori_d3d4 (+d5 si toca textos)", "Reescribir aserciones a la matriz nueva (nunca desactivar)"],
    ["Documentación", "CHANGES.md (entrada v91) · docs de planes históricos sin tocar", "Registro del cambio"],
  ],
  [22, 40, 38],
  20,
));
cos.push(body("Nota de arquitectura: no hay que crear ninguna ruta API nueva (el selector de modalidad reutiliza POST /api/stripe/checkout y POST /api/subscription/change ya existentes), por lo que el dispatcher catch-all y el guardián de drift no se ven afectados."));

cos.push(h1("4. Punto 2 — Funcionalidades actuales de Premium que se integran en Pro Agents"));
cos.push(body("La auditoría verifica feature a feature, contra la configuración efectiva de producción, que el plan Pro activo ya incluye TODO lo que tiene Premium. La tabla muestra cada capacidad de Premium (columna central) y su estado en Pro (columna derecha):"));
cos.push(caption("Tabla 3 — Premium actual frente a Pro actual (verificado en producción)"));
cos.push(table3(
  ["Capacidad (flag de PlanSetting)", "Premium efectivo hoy", "Pro efectivo hoy"],
  [
    ["quotaMonth (consultas detalladas)", "-1 (ilimitadas)", "-1 (ilimitadas) — igual"],
    ["comparatorMax (entidades por comparación)", "6", "6 — igual"],
    ["historial + historialTtlDies", "sí / -1 (ilimitado)", "sí / -1 — igual"],
    ["preferits (favoritos)", "sí", "sí — igual"],
    ["pdfMunicipi + pdfMonth (informes PDF)", "sí / 5 al mes", "sí / 30 al mes — superior"],
    ["referenciaAmpliada (banda P25/mediana/P75)", "sí", "sí — igual"],
    ["indicadorsTerritorials (IPVA, renta, esfuerzo)", "sí", "sí — igual"],
    ["comparadorAvancat (columnas avanzadas)", "sí", "sí — igual"],
    ["evolucioTemporal (gráficos de series)", "sí", "sí — igual"],
    ["comparativaTerritorial (barras muni/comarca/prov.)", "sí", "sí — igual"],
    ["valoracio + valoracionsMonth (Valora)", "sí / -1 (ilimitada)", "sí / -1 — igual"],
    ["normativaCompleta (IRAV, índice, SERPAVI, LAU)", "sí", "sí — igual"],
    ["alertes (precio/área tensa/normativa)", "sí", "sí — igual"],
    ["exportCsv", "no", "sí — exclusivo de Pro"],
    ["pdfEdifici (informe de edificio)", "no", "false en producción (default del código true) — decisión pendiente"],
    ["observatori + límites 10/10/5", "no", "sí — exclusivo de Pro"],
  ],
  [40, 28, 32],
));
cos.push(body("Conclusión: la «integración de Premium en Pro Agents» no requiere trasladar ninguna funcionalidad: es la herencia natural del plan Pro que ya se publicó como «Todo el de Premium». Lo que queda es retirar la modalidad Premium como identidad: eliminar su tarjeta y textos comerciales, dejar de ofrecerla en checkout, redirigir su derivación de price ID y migrar a sus usuarios activos a Pro (con comunicación y aceptación previa de las nuevas condiciones de precio, tal como exige el prompt)."));

cos.push(h1("5. Punto 3 — Funcionalidades actuales de Pro que se conservan"));
cos.push(body("Todas, sin excepción. El inventario de lo que el plan Pro tiene hoy en producción y que el nuevo Pro Agents mantiene íntegro:"));
cos.push(bullet("Consultas detalladas ilimitadas y acceso a los 947 municipios con histórico completo según fuente (series 2007–2025 de fiances Incasòl)."));
cos.push(bullet("Comparador profesional de hasta 6 entidades con columnas avanzadas, comparativas guardadas (SavedComparison) y exportación CSV tanto del dataset municipal como del comparador (gates exportCsv)."));
cos.push(bullet("Informes PDF con cuota propia de 30 al mes (pdfMonth) contada en SubscriptionUsage con PDF_REPORT; el informe mensual del Observatori NO consume esa cuota (verificado: /api/observatori/informes y observatori-generate no registran PDF_REPORT) y su histórico se conserva 24 meses."));
cos.push(bullet("Módulo Observatori completo (D1–D5): panel de seguimiento, 10 zonas vigiladas, 10 viviendas/edificios por referencia catastral con alias, comparación de hasta 5 municipios del seguimiento, histórico de cambios, detección de variaciones, seguimiento de áreas tensionadas y normativa, notificaciones in-app con registro histórico y leídas, informe mensual personalizado A–F regenerable en PDF con estado «Sense novetats» explícito y sin farciment."));
cos.push(bullet("Alertas de precio, de zona tensionada y de normativa por municipio (UserAlert, cron diario 03:15 UTC con idempotencia por PriceAlertLog: una detección, un correo y una notificación, nunca dobles), resumen mensual de favoritos por correo y canal dual in-app."));
cos.push(bullet("Valoración de renta ilimitada (Valora) con horquilla, factores y metodología transparente; estimación por edificio por referencia catastral (geo/edifici)."));
cos.push(bullet("Normativa consolidada por municipio (índice de referencia vigente, IRAV, gran tenedor/SERPAVI, LAU, áreas tensionadas) con fuentes y períodos citados."));
cos.push(bullet("Historial ilimitado de consultas, favoritos ilimitados con etiquetas, factura nominal y trato de agente."));
cos.push(body("El algoritmo de valoración no se toca (regla 4 del prompt) y las fuentes de datos tampoco (regla 5). El único ajuste de límites dentro de Pro es el precio comercial (29,90 € mensual / 299 € anual) y la decisión sobre pdfEdifici documentada en el punto 2."));

cos.push(h1("6. Punto 4 — Funcionalidades Free que deben mantenerse"));
cos.push(body("El Free actual ya coincide casi por completo con el del prompt maestro; se mantiene íntegro:"));
cos.push(bullet("Mapa de toda Cataluña con los 947 municipios, precio medio registrado y número de contratos cuando existen, y marcador de área de mercado tensionada — todo público, sin consumir consultas."));
cos.push(bullet("Capa de edificios del ICGC pública (búsqueda por bbox sin autenticación), con referencia catastral y año de construcción vía la integración de catastro: el «acceso básico a edificios» del spec ya existe así; la estimación de renta por edificio sí es de pago (coherente con «indicadores avanzados» de Pro)."));
cos.push(bullet("3 consultas detalladas al mes con contabilización CONJUNTA ya implementada (un único contador DETAIL_QUERY compartido por el mapa, la herramienta Consulta y el Análisis de mercado), reinicio mensual natural (clave de mes UTC) y navegación pública sin consumo."));
cos.push(bullet("Comparador de 2 entidades con indicadores básicos, sin columnas avanzadas, sin CSV y sin comparaciones guardadas (a día de hoy las guardadas no tienen gate: ver pendiente P8)."));
cos.push(bullet("Historial de consultas con TTL de 7 días (historialTtlDies=7). El spec pide «últimas 3 consultas durante 7 días si puede incorporarse sin alterar el sistema»: el sistema actual guarda todas las de 7 días; acotar a 3 es posible pero exige tocar el filtrado del historial — decisión de Marc, por defecto se conserva tal cual."));
cos.push(bullet("Restricciones actuales que se mantienen: sin Observatori, sin seguimiento, sin alertas, sin notificaciones, sin percentiles, sin indicadores INE, sin valoración, sin PDF, sin CSV, sin normativa avanzada, sin favoritos."));
cos.push(body("Los bloqueos a funciones de pago ya muestran aviso elegante con CTA (paywall «Descobreix el pla de pagament» con 402/403 tipados y redirección a precios), y el panel ya muestra contadores («consultes 2 de 3»). El prompt pide el texto «Descobrir Pro Agents»: es un cambio de copy, no de mecanismo."));

cos.push(h1("7. Punto 5 — Cambios necesarios en Stripe"));
cos.push(h2("7.1 Estado actual verificado"));
cos.push(bullet("Stripe CONFIGURADO en producción (health: configured=true, demoCheckout=false): checkout real, portal de cliente, webhook con firma y idempotencia (tabla StripeEvent), cambio de plan con prorrateo (subscriptions.update + create_prorations), baja programada (cancel_at_period_end), reactivación e impago (past_due como gracia)."));
cos.push(bullet("Variables activas en Vercel (plantilla del repo): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PREMIUM_PRICE_ID (8,99) y STRIPE_PRO_AGENTS_PRICE_ID (24,99), con retrocompatibilidad STRIPE_PRICE_PREMIUM / STRIPE_PRICE_PRO en planFromPriceId()."));
cos.push(bullet("El importe de los recibos se toma siempre del cobro real de Stripe (formatEurFromCents), nunca de un precio memorizado: buen punto de partida para el cambio de precios."));
cos.push(h2("7.2 Cambios propuestos"));
cos.push(caption("Tabla 4 — Precios objetivo"));
cos.push(table3(
  ["Concepto", "Hoy", "Objetivo"],
  [
    ["Producto", "PreuReal (suscripción)", "«Preureal Pro Agents» (o el existente renombrado)"],
    ["Mensual", "24,99 € (STRIPE_PRO_AGENTS_PRICE_ID)", "NUEVO Price ID 29,90 € + IVA"],
    ["Anual", "no existe", "NUEVO Price ID 299 € + IVA"],
    ["Premium 8,99 €", "STRIPE_PREMIUM_PRICE_ID", "Se deja de ofrecer; price NO se borra (histórico de suscriptores)"],
    ["Suscriptores Pro actuales", "24,99 €", "SIN CAMBIO: mantienen su precio (transición de fidelidad de 12 meses); nunca se modifica un price en uso"],
  ],
  [24, 34, 42],
));
cos.push(bullet("Nuevas variables de entorno: STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID y STRIPE_PRO_AGENTS_ANNUAL_PRICE_ID. La variable STRIPE_PRO_AGENTS_PRICE_ID actual (24,99) se mantiene también mapeada, para que las renovaciones de los suscriptores actuales sigan derivando el plan correcto."));
cos.push(bullet("planFromPriceId() debe pasar a mapear TODOS los price IDs conocidos (24,99 mensual actual, 29,90 mensual nuevo, 299 anual nuevo, 8,99 premium histórico y los legacy) al plan PRO: es la pieza crítica para que las renovaciones de migrados no degraden a nadie."));
cos.push(bullet("Checkout: aceptar modalidad (month | year) y elegir el price ID correspondiente; el resto del flujo (sesión, metadata userId+plan, confirmación solo por webhook firmado, anti doble suscripción 409) no cambia."));
cos.push(bullet("Cambio de modalidad mensual/anual: reutilizar /api/subscription/change, que ya hace subscriptions.update con prorrateo entre prices — basta ampliar la validación de targets (hoy PREMIUM ⇄ PRO ⇄ FREE; mañana PRO-month ⇄ PRO-year ⇄ FREE)."));
cos.push(bullet("IVA: crear los precios con el comportamiento fiscal decidido (recomendado: exclusive + Stripe Tax activado por el propietario, mostrando «29,90 € + IVA» / «299 € + IVA» en la web). La comprobación de la configuración fiscal del panel de Stripe es acción de Marc, previa al alta en producción."));
cos.push(bullet("Acciones de Marc en el panel de Stripe (sin código): crear producto/precios nuevos, no borrar nada histórico, copiar los dos Price IDs nuevos a las variables de entorno de Vercel."));
cos.push(body("Ningún cargo ni cambio de precio se aplica sobre suscripciones activas sin consentimiento: los Pro actuales simplemente continúan a 24,99 € y los Premium migrados solo pasarán a 29,90 € (o a la baja) cuando lo acepten explícitamente."));

cos.push(h1("8. Punto 6 — Cambios necesarios en base de datos"));
cos.push(body("Respuesta corta y tranquilizadora: NINGUNO estructural. La columna User.plan es String sin enum de PostgreSQL, PlanSetting.plan es String @id, Subscription.plan es String de auditoría y no existe ninguna clave forzada de plan. Cero migraciones de esquema, cero tablas nuevas, cero toques destructivos — exactamente lo que exige la instrucción de partida («no toques nada de la base de datos», cumplido: esta auditoría no ha escrito ni una fila)."));
cos.push(h2("8.1 Estrategia A — solo código (cero escrituras de datos)"));
cos.push(body("Mantener el valor «PREMIUM» donde ya esté (usuarios y suscripciones históricas) y tratarlo como equivalente de PRO en cada punto de normalización (PLAN_RANK igual, syncUserPlan, highestVigentPlan, getSubscriptionState, auth, consulta-gate). Ventaja: cero riesgo de datos. Inconveniente: el tipo PlanId sigue teniendo tres valores y la «única fuente de verdad» de permisos no queda limpia, con PREMIUM viviendo como fantasma indefinidamente."));
cos.push(h2("8.2 Estrategia B — migración puntual reversible (recomendada)"));
cos.push(body("Una única sentencia de datos, reversible y documentada, ejecutada en la FASE 4 y SOLO con visto bueno explícito: UPDATE \"User\" SET plan='PRO' WHERE plan='PREMIUM' (con registro de auditoría MIGRATION). Las filas de Subscription NO se tocan: su campo plan es histórico y la derivación de renovaciones ya normaliza premium→PRO vía planFromPriceId ampliado; así se conserva el rastro de quién fue Premium y cuándo. La fila PREMIUM de PlanSetting se archiva sin borrarse (queda inalcanzable para la app de 2 planes y sirve de registro de la configuración que tuvo). Esta estrategia deja el código con exactamente dos planes y la matriz única de permisos real."));

cos.push(h1("9. Punto 7 — Riesgos de migración"));
cos.push(caption("Tabla 5 — Riesgos y mitigaciones"));
cos.push(table3(
  ["#", "Riesgo", "Mitigación"],
  [
    ["R1", "Eliminar PREMIUM de las uniones de tipo sin migrar antes a los usuarios: los Premium activos caerían a FREE y perderían todo (45 ficheros tocan el tipo)", "Estrategia B (migración previa) + normalización defensiva en syncUserPlan durante la transición + tests de regresión con usuarios Premium simulados"],
    ["R2", "Cambiar el precio de suscripciones activas (prohibido por el prompt)", "Precios NUEVOS en Stripe; los antiguos quedan mapeados a PRO; nadie cambia de price sin aceptación explícita"],
    ["R3", "planFromPriceId incompleto: la renovación de un Premium migrado derivaría plan null/antiguo y syncUserPlan lo dejaría en FREE", "Mapear TODOS los price IDs (antiguos, legacy y nuevos) a PRO antes de desplegar; test específico del webhook con cada price"],
    ["R4", "cron/alertes y cron/emails con filtro plan IN (PRO) a secas silenciaría alertas de no migrados", "Incluir PREMIUM en el filtro durante la transición (la migración lo hace inocuo) y verificar con QA real"],
    ["R5", "MRR de admin/stats usa el priceEur del plan: al pasar a 29,90 sobreestima a los suscriptores de 24,99", "Calcular MRR desde el price/billingInterval de cada suscripción (campos ya almacenados) o mantener precio efectivo por suscripción"],
    ["R6", "Descarga repetida de PDF consume cuota (contradice el spec)", "Implementar dedup por usuario+entidad+mes en la FASE 3 antes de publicar la promesa de los 30 informes"],
    ["R7", "Una docena de tests fijan textos/comportamiento Premium (home_premium_v49, plans_fase2...): fallarán en cascada", "Reescribirlos con la matriz nueva (jamás desactivar); el gate del repo exige matriu completa en verde"],
    ["R8", "Modalidad mensual/anual y prorrateo month⇄year sin probar", "FASE 5 completa en Stripe test mode (alta, renovación, cambio, cancelación, impago, recuperación, webhook) antes de producción"],
    ["R9", "Comunicación a usuarios Premium (aceptación de condiciones/precio)", "Proceso externo al código: correo + aviso en el panel; sin cargos automáticos ni plazos impuestos"],
    ["R10", "La web sigue en mantenimiento (MAINTENANCE_MODE=true)", "Coordinar la publicación (FASE 6) con la reactivación del modo por el propietario"],
  ],
  [6, 52, 42],
  20,
));

cos.push(h1("10. Punto 8 — Funcionalidades del prompt que NO están implementadas hoy"));
cos.push(body("Identificadas para NO simular su funcionamiento, tal como exige el prompt (regla 15):"));
cos.push(caption("Tabla 6 — Pendientes identificados"));
cos.push(table3(
  ["#", "Funcionalidad del prompt", "Estado real hoy", "Trabajo necesario"],
  [
    ["P1", "Umbrales configurables de alerta 3/5/10/15 %", "NO existe: UserAlert no tiene campo de umbral; las alertas saltan por avance de período oficial o cambio de estado de zona tensa, no por porcentaje de variación", "Columna threshold + lógica del cron + UI de configuración — decisión de Marc (scope)"],
    ["P2", "Descarga repetida de informe sin consumir cuota", "NO existe: cada GET /api/reports/pdf registra un PDF_REPORT", "Dedup por usuario+entidad+mes (o token de descarga) en la FASE 3"],
    ["P3", "Historial Free «últimas 3 consultas / 7 días»", "Hoy: todas las consultas de los últimos 7 días (TTL), sin tope de 3", "El propio prompt permite conservar el sistema actual; si Marc quiere el tope, es un filtro del listado"],
    ["P4", "Informe PDF de VALORACIÓN y COMPARATIVO con cuota", "Existen: informe de municipio, informe de edificio (desactivado en prod.), informe mensual del Observatori y tienda de informes individuales; NO existe el PDF de valoración del panel ni el comparativo", "Construcción nueva o declaración explícita de pendiente en la página de precios (no simular)"],
    ["P5", "Envío real de correo", "Resend integrado pero SIN RESEND_API_KEY en producción: todo queda en outbox registrado (sandbox honesto)", "Acción de Marc: definir la clave y probar; el código ya envía real en cuanto exista"],
    ["P6", "MRR desglosado mensual/anual en admin", "billingInterval ya se guarda por suscripción; el panel muestra MRR agregado", "Pequeña mejora de admin/stats en la FASE 3"],
    ["P7", "Selector mensual/anual + FAQ en la página de precios", "No existe (una sola modalidad)", "FASE 3 UI con i18n ca/es"],
    ["P8", "Comparaciones guardadas como exclusividad Pro", "Hoy /api/comparisons NO tiene gate de plan: cualquier verificado (incluido Free) guarda comparaciones", "Añadir gate (features.preferits o flag propio) + paywall elegante"],
    ["P9", "pdfEdifici activo para Pro", "Desactivado en producción por PlanSetting (el código lo soporta)", "Reactivar por configuración tras confirmación de Marc (sin desplegar)"],
  ],
  [6, 34, 33, 27],
  20,
));

cos.push(h1("11. Punto 9 — Orden de ejecución recomendado"));
cos.push(bullet("FASE 2 (arquitectura, sin código en producción): fijar la matriz de permisos definitiva (tabla del prompt mapeada a los flags existentes), decidir estrategia A/B de migración de usuarios, resolver las decisiones de Marc (pdfEdifici, umbrales de alerta P1, tope de 3 consultas P3, IVA/Stripe Tax, precios nuevos en Stripe) y documentar el plan de reversión."));
cos.push(bullet("FASE 3a (backend): plans.ts a 2 planes + planFromPriceId completo con todos los price IDs; checkout con modalidad; subscription/change con cambio month⇄year; filtros de crons; 403 PLAN_REQUIRED a PRO; admin a 2 planes con MRR por modalidad; welcomeMail sin Premium; dedup de descargas PDF (P2) y gate de comparaciones guardadas (P8)."));
cos.push(bullet("FASE 3b (frontend e i18n ca/es): PricingView con 2 tarjetas + selector mensual/anual + FAQ + «+ IVA»; PanelView, MapView, AdminView y textos de upsell «Pro Agents»; página de precios sin rastro de Premium."));
cos.push(bullet("FASE 4 (migración, con visto bueno explícito y backup previo con scripts/backup_pg.sh ya existente): UPDATE de usuarios Premium→PRO con auditoría; verificación de 0 Premium activos; Marc crea los precios nuevos en Stripe y copia los Price IDs a Vercel; comprobación de que nadie ha cambiado de cobro."));
cos.push(bullet("FASE 5 (testing completo del §11 del prompt): permisos por backend (Free no accede a Pro, ni manipulando peticiones), cuotas (3 consultas conjuntas, 30 PDF con descargas repetidas gratis, cuotas del Observatori independientes), Stripe en test mode (alta mensual/anual, renovación, cambio de modalidad, cancelación, impago, recuperación, webhooks), Observatori íntegro, integridad de datos (nada perdido, nada duplicado) e interfaz (ca/es, responsive, mensajes de acceso restringido) + gate completo del repo (tsc, eslint, check_repo, matriu de tests, audit, build)."));
cos.push(bullet("FASE 6 (publicación): informe de pruebas entregado, migración validada, Stripe comprobado, backup hecho, reversión documentada y lista de verificación de funcionalidades firmada; publicación coordinada con la salida del modo mantenimiento."));
cos.push(body("Criterio de cierre de la FASE 3: cero referencias comerciales a Premium en src/ y cero uniones de tipo con el valor PREMIUM (salvo la normalización documentada de la transición), matriz de permisos con una única fuente de verdad (PlanSetting) y matriu de tests en verde."));

cos.push(h1("12. Matriz de permisos objetivo y su implementación"));
cos.push(caption("Tabla 7 — Matriz del prompt mapeada al sistema real"));
cos.push(table3(
  ["Funcionalidad", "FREE", "PRO AGENTS", "Implementación"],
  [
    ["Mapa Cataluña / 947 municipios / datos básicos", "Sí", "Sí", "Ya público, sin gate"],
    ["Datos históricos avanzados", "No", "Sí", "evolucioTemporal / referenciaAmpliada"],
    ["Consultas detalladas", "3/mes conjuntas", "Ilimitadas", "quotaMonth 3 / -1 (contador DETAIL_QUERY atómico conjunto)"],
    ["Comparador", "2", "6", "comparatorMax 2 / 6"],
    ["Indicadores avanzados / percentiles", "No", "Sí", "indicadorsTerritorials + comparadorAvancat"],
    ["Indicadores INE", "Básicos", "Completos", "Mismo flag; los básicos del mapa son públicos"],
    ["Valoración de alquiler", "No", "Ilimitada", "valoracio + valoracionsMonth -1"],
    ["Normativa avanzada", "No", "Sí", "normativaCompleta"],
    ["Historial", "7 días", "Ilimitado", "historialTtlDies 7 / historial"],
    ["Favoritos profesionales", "No", "Sí", "preferits"],
    ["Comparaciones guardadas", "No", "Ilimitadas", "P8: falta el gate"],
    ["Zonas vigiladas", "0", "10", "observatori + obsZonesMax"],
    ["Edificios vigilados", "0", "10", "obsVivendesMax"],
    ["Observatori", "No", "Sí", "observatori (D1–D5 íntegro)"],
    ["Alertas", "No", "Sí", "alertes (P1: umbrales % pendientes)"],
    ["Notificaciones internas", "No", "Sí", "UserNotification (D4)"],
    ["Informes PDF", "No", "30/mes", "pdfMonth 30 (P2: dedup de descargas pendiente; P9: pdfEdifici)"],
    ["Informe Observatori", "No", "1/mes", "D5 v89 (no consume cuota, histórico 24 meses)"],
    ["CSV", "No", "Ilimitado razonable", "exportCsv + rate limits existentes"],
  ],
  [34, 14, 18, 34],
  20,
));

cos.push(h1("13. Verificaciones realizadas para este informe"));
cos.push(bullet("Lectura del código: sistema completo de planes (plans.ts, subscription.ts, plan-change.ts, consulta-gate.ts, indicators-gating.ts, auth.ts, use-user-plan.ts), rutas de pago (checkout, webhook, portal, change, cancel, reactivate), gates de 45 ficheros con referencias PREMIUM, crons de alertas y correos, cuota PDF, comparaciones guardadas, admin (plan-settings, users, stats) y correos (mail.ts)."));
cos.push(bullet("Configuración efectiva de producción capturada el 2027-01-02 vía /api/plans (defaults reales de PlanSetting en Vercel) y /api/health (Stripe configurado y sin demo; Resend sin clave, en modo sandbox)."));
cos.push(bullet("Análisis de las migraciones históricas de planes (20261118120000 fase 1 TTL y 20261118130000 fase 2 Premium) para entender el patrón aditivo e idempotente que la nueva migración debe seguir."));
cos.push(bullet("Inventario de tests que fijan el comportamiento actual (plans_fase1, plans_fase2, home_premium_v49 y otros) y de los scripts de QA del repo reutilizables para la FASE 5."));
cos.push(bullet("NADA se ha modificado: ni una línea de código, ni una fila de base de datos, ni una variable de entorno. Este informe es el entregable de la FASE 1 y queda PENDIENTE DE VISTO BUENO antes de empezar la FASE 2."));

// ── Documento ───────────────────────────────────────────────────────────────
const doc = new Document({
  creator: "PreuReal",
  title: "Auditoría — Unificación de planes Free + Pro Agents (FASE 1)",
  styles: { default: { document: { run: { font: "Arial", size: 24 } } } },
  sections: [
    {
      properties: {
        page: { margin: { top: 1200, bottom: 1000, left: 1100, right: 1100 } },
      },
      children: [
        ...buildCoverR1({
          palette: PAL,
          title: "Auditoría: unificación de planes Free + Pro Agents",
          subtitle: "FASE 1 del prompt maestro — desaparición de Premium, matriz única de permisos y facturación mensual/anual",
          englishLabel: "PREUREAL.CAT",
          metaLines: [
            "Informe de auditoría — sin cambios aplicados",
            "Base: v90 · commit 3ddfd15 · producción verificada 2027-01-02",
            "Estado: PENDIENTE DE VISTO BUENO",
          ],
        }),
      ],
    },
    {
      properties: {
        page: { margin: { top: 1200, bottom: 1000, left: 1100, right: 1100 } },
      },
      headers: {
        default: new Header({
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: PAL.accent, space: 4 } },
            children: [new TextRun({ text: "PreuReal.cat — Auditoría de unificación de planes", size: 18, color: PAL.ink })],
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
  fs.mkdirSync("/home/z/my-project/download", { recursive: true });
  const out = "/home/z/my-project/download/Informe_Unificacion_Planes_Free_ProAgents.docx";
  fs.writeFileSync(out, buf);
  console.log("OK:", out, buf.length, "bytes");
});
