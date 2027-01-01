import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/subscription";
import { planName } from "@/lib/plans";
import { maskEmail } from "@/lib/report-data";
import { informeMail, mailProvider, deliverWithResend, MAX_TOTAL_ATTEMPTS } from "@/lib/mail";
import { notifTitle, notificationIdempotencyKey } from "@/lib/observatori";
import {
  buildInforme,
  parseInformeSummary,
  resumAnterior,
  periodeBounds,
  periodeLabel,
  type ObsInformeSummary,
  type InformeZona,
  type InformeVivenda,
  type InformeFet,
} from "@/lib/observatori-informe";

/**
 * D5 — MUNTATGE DE DADES i persistència de l'INFORME MENSUAL (Observatori).
 *
 * Ho fan servir DUES rutes (i només elles):
 *  · GET /api/cron/observatori-informes — passada mensual (dies 1-3) per a
 *    tots els usuaris Pro verificats amb alguna cosa vigilada;
 *  · GET /api/observatori/informes — generació PERESA del mes tancat al
 *    primer accés de l'usuari (xarxa de seguretat si el cron del pla Hobby no
 *    corre: la funcionalitat NO depèn del cron).
 *
 * Idempotència: un informe per usuari+període (@@unique([userId, period])).
 * Reexecutar el cron o tornar a entrar no en crea cap de nou; una P2002 es
 * llegeix com «ja existeix» i es torna l'existent (mai error a l'usuari).
 *
 * Canal dual (decisió D4, aquí el mateix patró per l'INFORME): quan es crea un
 * informe NOU s'escriu una UserNotification kind=INFORME (idempotencyKey
 * obsnotif:usuari:USER:usuari:INFORME:període) i s'encola el correu resum a
 * l'outbox (EmailLog type=INFORME, idempotencyKey informe:usuari:període) amb
 * lliurament en la mateixa passada si el provider és resend; en sandbox queda
 * «logged» i visible a l'admin. Un informe creat → un correu i una
 * notificació, mai dobles.
 */

export interface GeneraInformeUser {
  id: string;
  email: string;
  locale: string | null;
  plan: string;
}

export interface EnsureResult {
  periode: string;
  status: "OK" | "SENSE_NOVETATS";
  created: boolean;
  zones: number;
  vivendes: number;
  fets: number;
}

/** Reuneix les dades reals i construeix el resum (seccions A-F) SENSE escriure
 *  res: pura respecte la BD (llegir) i testable indirectament via la llibreria
 *  pura. Retorna null si l'usuari no vigila res (cap farciment inventat). */
export async function assembleInforme(
  user: GeneraInformeUser,
  periode: string
): Promise<ObsInformeSummary | null> {
  const ca = user.locale !== "es";
  const locale: "ca" | "es" = ca ? "ca" : "es";

  const favs = await db.favorite.findMany({
    where: { userId: user.id },
    select: {
      entityKey: true,
      municipalityCode: true,
      buildingId: true,
      label: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
    take: 100, // matalàs d'higiene: els límits del pla són 10/10
  });
  const favZones = favs.filter((f) => f.entityKey.startsWith("MUNI:") && f.municipalityCode);
  const favVivendes = favs.filter((f) => f.entityKey.startsWith("BUILDING:") && f.buildingId);
  if (favZones.length === 0 && favVivendes.length === 0) return null;

  const codis = favZones.map((f) => f.municipalityCode as string);
  const muns = codis.length
    ? await db.municipality.findMany({
        where: { code: { in: codis } },
        select: {
          code: true, name: true, comarca: true,
          rentLatest: true, rentPeriod: true, rentSource: true,
          rentPrevYear: true, isTense: true, contractsLatest: true,
        },
      })
    : [];
  const munMap = new Map(muns.map((m) => [m.code, m]));

  const zones: InformeZona[] = favZones.map((f) => {
    const m = munMap.get(f.municipalityCode as string);
    return {
      code: m?.code ?? (f.municipalityCode as string),
      name: f.label || m?.name || (f.municipalityCode as string),
      comarca: m?.comarca ?? null,
      rentLatest: m?.rentLatest ?? null,
      rentPeriod: m?.rentPeriod ?? null,
      rentSource: m?.rentSource ?? null,
      rentPrevYear: m?.rentPrevYear ?? null,
      isTense: m?.isTense ?? false,
      contractsLatest: m?.contractsLatest ?? null,
      incorporada: f.createdAt.toISOString(),
    };
  });

  const bldIds = favVivendes.map((f) => f.buildingId as string);
  const blds = bldIds.length
    ? await db.building.findMany({
        where: { id: { in: bldIds } },
        select: { id: true, refcat: true, nom: true, yearBuilt: true, municipalityCode: true },
      })
    : [];
  const bldMap = new Map(blds.map((b) => [b.id, b]));
  const bldMunis = [...new Set(blds.map((b) => b.municipalityCode).filter((c): c is string => Boolean(c)))];
  const bldMuns = bldMunis.length
    ? await db.municipality.findMany({
        where: { code: { in: bldMunis } },
        select: { code: true, name: true, rentLatest: true, rentPeriod: true, isTense: true },
      })
    : [];
  const bldMunMap = new Map(bldMuns.map((m) => [m.code, m]));

  const vivendes: InformeVivenda[] = favVivendes.map((f) => {
    const b = bldMap.get(f.buildingId as string);
    const m = b?.municipalityCode ? bldMunMap.get(b.municipalityCode) : undefined;
    return {
      alias: f.label,
      refcat: b?.refcat ?? null,
      adreca: b?.nom ?? null,
      anyConstruccio: b?.yearBuilt ?? null,
      municipi: m?.name ?? null,
      municipiRent: m?.rentLatest ?? null,
      municipiPeriode: m?.rentPeriod ?? null,
      municipiTense: m?.isTense ?? null,
    };
  });

  // Fets del període: PriceAlertLog del seguiment diari (el MATEIX fet que va
  // generar el correu i la notificació in-app — una detecció, un fet).
  const { start, end } = periodeBounds(periode);
  const fetsRows = await db.priceAlertLog.findMany({
    where: { userId: user.id, notifiedAt: { gte: start, lt: end } },
    orderBy: { notifiedAt: "asc" },
    take: 100,
  });
  const fetMunis = [
    ...new Set(fetsRows.map((r) => r.entityKey.replace(/^MUNI:/, "")).filter((c) => /^[0-9]{5,6}$/.test(c))),
  ];
  const fetMuns = fetMunis.length
    ? await db.municipality.findMany({
        where: { code: { in: fetMunis } },
        select: { code: true, name: true },
      })
    : [];
  const fetMunMap = new Map(fetMuns.map((m) => [m.code, m.name]));
  const fets: InformeFet[] = fetsRows.map((r) => ({
    kind: r.kind,
    entityKey: r.entityKey,
    municipi: fetMunMap.get(r.entityKey.replace(/^MUNI:/, "")) ?? null,
    period: r.period,
    prevValue: r.prevValue ?? null,
    newValue: r.newValue ?? null,
    notifiedAt: r.notifiedAt.toISOString(),
  }));

  // Informe anterior: l'ÚLTIM amb període inferior (si el cron va fallar mesos,
  // es compara amb el més recent que existeix, no amb el teòric).
  const prevRow = await db.monthlyReport.findFirst({
    where: { userId: user.id, period: { lt: periode } },
    orderBy: { period: "desc" },
  });
  const prevSummary = parseInformeSummary(prevRow?.summaryJson ?? null);
  const anterior = prevSummary ? resumAnterior(prevSummary) : null;

  const plan = (user.plan as "FREE" | "PREMIUM" | "PRO") || "FREE";
  return buildInforme({
    periode,
    locale,
    generat: new Date().toISOString(),
    maskEmail: maskEmail(user.email),
    planLabel: planName(plan, locale),
    zones,
    vivendes,
    fets,
    anterior,
  });
}

/** Assegura que existeix l'informe de `periode` per a `user` (idempotent) i, si
 *  és NOU, escriu la notificació in-app i encola el correu resum. */
export async function ensureMonthlyReport(
  user: GeneraInformeUser,
  periode: string
): Promise<EnsureResult | null> {
  const existing = await db.monthlyReport.findUnique({
    where: { userId_period: { userId: user.id, period: periode } },
  });
  if (existing) {
    const s = parseInformeSummary(existing.summaryJson);
    return {
      periode,
      status: existing.status === "SENSE_NOVETATS" ? "SENSE_NOVETATS" : "OK",
      created: false,
      zones: s?.comptadors?.zones ?? 0,
      vivendes: s?.comptadors?.vivendes ?? 0,
      fets: s?.comptadors?.fets ?? 0,
    };
  }

  const summary = await assembleInforme(user, periode);
  if (!summary) return null; // res vigilat: cap informe, cap correu (regla PRD)

  let row;
  try {
    row = await db.monthlyReport.create({
      data: {
        userId: user.id,
        period: periode,
        status: summary.status,
        summaryJson: JSON.stringify(summary),
      },
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      // carrera cron/peresa: ja existeix — cap duplicat, cap error
      return {
        periode,
        status: summary.status,
        created: false,
        zones: summary.comptadors.zones,
        vivendes: summary.comptadors.vivendes,
        fets: summary.comptadors.fets,
      };
    }
    throw e;
  }
  void row;

  const ca = user.locale !== "es";
  const locale: "ca" | "es" = ca ? "ca" : "es";
  const periodeText = periodeLabel(periode, locale);

  // ── canal in-app (independent del provider de correu — decisió D4) ──
  await db.userNotification
    .create({
      data: {
        userId: user.id,
        entityKey: `USER:${user.id}`,
        kind: "INFORME",
        payload: JSON.stringify({
          title: notifTitle("INFORME", locale),
          detail: ca
            ? `L'informe de ${periodeText} ja és a punt: ${summary.comptadors.zones} zones, ${summary.comptadors.fets} fets (${summary.status === "SENSE_NOVETATS" ? "cap novetat" : "amb novetats"}).`
            : `El informe de ${periodeText} ya está listo: ${summary.comptadors.zones} zonas, ${summary.comptadors.fets} hechos (${summary.status === "SENSE_NOVETATS" ? "sin novedades" : "con novedades"}).`,
        }),
        url: "/panell?tab=observatori",
        idempotencyKey: notificationIdempotencyKey(user.id, `USER:${user.id}`, "INFORME", periode),
      },
    })
    .catch(() => null); // P2002: aquest informe ja va notificar

  // ── correu resum (outbox durable; en sandbox queda «logged») ──
  const provider = mailProvider();
  const mail = informeMail(
    {
      periodeText,
      zones: summary.comptadors.zones,
      vivendes: summary.comptadors.vivendes,
      fets: summary.comptadors.fets,
      lloguerMitja: summary.lloguerMitja,
      senseNovetats: summary.status === "SENSE_NOVETATS",
    },
    locale
  );
  try {
    const emailRow = await db.emailLog.create({
      data: {
        to: user.email,
        subject: mail.subject,
        body: mail.html,
        provider,
        status: provider === "resend" ? "pending" : "logged",
        type: "INFORME",
        userId: user.id,
        attempts: 0,
        nextRetryAt: provider === "resend" ? new Date() : null,
        idempotencyKey: `informe:${user.id}:${periode}`,
      },
    });
    if (provider === "resend") {
      const out = await deliverWithResend({ to: user.email, subject: mail.subject, html: mail.html }, 2);
      const total = emailRow.attempts + out.attempts;
      await db.emailLog
        .update({
          where: { id: emailRow.id },
          data: {
            status: out.ok ? "sent" : "error",
            error: out.ok ? null : out.error ?? "unknown",
            providerMessageId: out.ok ? out.messageId ?? null : null,
            sentAt: out.ok ? new Date() : null,
            attempts: total,
            nextRetryAt:
              out.ok || total >= MAX_TOTAL_ATTEMPTS || !out.retryable
                ? null
                : new Date(Date.now() + Math.min(2 ** Math.max(0, total - 2), 24) * 3600_000),
          },
        })
        .catch(() => {});
    }
  } catch {
    // P2002 (ja enculat) o altre: mai bloqueja la generació
  }

  return {
    periode,
    status: summary.status,
    created: true,
    zones: summary.comptadors.zones,
    vivendes: summary.comptadors.vivendes,
    fets: summary.comptadors.fets,
  };
}
