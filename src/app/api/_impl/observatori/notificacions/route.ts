import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { observatoriLimitsForPlan } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { parseNotificationPayload, notifTitle, type ObsNotificacio } from "@/lib/observatori";

/**
 * /api/observatori/notificacions — canal in-app del PRD §7 (D4: desplegat
 * independent del provider de correu; funciona igual en mode sandbox).
 *
 * Les notificacions SÓN les UserNotification que escriu el cron
 * /api/cron/alertes per cada FET detectat (una detecció, una notificació, la
 * mateixa idempotència que el correu — mai dobles entre canals).
 *
 *  GET ?take=20&before=<ISO> — llista paginada (createdAt desc) amb el recompte
 *      de no llegides. `before` és un cursor exclusiu per a «carrega'n més».
 *      El payload es llegeix amb fallback segur (parseNotificationPayload) i el
 *      títol cau en notifTitle(kind, locale del SOL·LICITANT) si el payload no
 *      en porta (compatibilitat amb files antigues o corruptes — mai 500).
 *  PATCH { id } | { totes: true } — marca una (o totes) com a llegides; where
 *      sempre amb userId → aïllament entre usuaris (PRD §12). Tornar a marcar
 *      una ja llegida és un no-op (idempotent).
 */
async function gate() {
  let user;
  try {
    user = await requireVerifiedUser();
  } catch (e) {
    if (isEmailNotVerifiedError(e)) {
      return { err: NextResponse.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 403 }) };
    }
    return { err: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  }
  const plan = (user.plan as "FREE" | "PREMIUM" | "PRO") || "FREE";
  const limits = await observatoriLimitsForPlan(plan);
  if (!limits.allowed) {
    return { err: NextResponse.json({ error: "PLAN_REQUIRED", plan: "PRO" }, { status: 403 }) };
  }
  return { user };
}

export async function GET(req: Request) {
  const g = await gate();
  if (g.err) return g.err;
  const url = new URL(req.url);
  const takeRaw = Number(url.searchParams.get("take") || 20);
  const take = Number.isFinite(takeRaw) && takeRaw > 0 ? Math.min(Math.floor(takeRaw), 50) : 20;
  const beforeRaw = url.searchParams.get("before");
  const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : null;

  const [rows, pendents] = await Promise.all([
    db.userNotification.findMany({
      where: { userId: g.user!.id, ...(before ? { createdAt: { lt: before } } : {}) },
      orderBy: { createdAt: "desc" },
      take: take + 1, // una extra: sabem si hi ha més pàgina sense comptar-ho tot
      select: { id: true, entityKey: true, kind: true, payload: true, url: true, readAt: true, createdAt: true },
    }),
    db.userNotification.count({ where: { userId: g.user!.id, readAt: null } }),
  ]);

  const mes = rows.length > take;
  const notificacions: ObsNotificacio[] = rows.slice(0, take).map((r) => {
    const p = parseNotificationPayload(r.payload, notifTitle(r.kind, "ca"));
    return {
      id: r.id,
      entityKey: r.entityKey,
      kind: r.kind,
      title: p.title,
      detail: p.detail,
      url: r.url,
      readAt: r.readAt ? r.readAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  });

  return NextResponse.json({ notificacions, pendents, mes });
}

export async function PATCH(req: Request) {
  const g = await gate();
  if (g.err) return g.err;
  const user = g.user!;
  const rl = await rateLimit(`obs-notif:${user.id}`, 60, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.totes === true) {
    const upd = await db.userNotification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return NextResponse.json({ ok: true, marcades: upd.count, pendents: 0 });
  }
  const id = typeof body?.id === "string" ? body.id.slice(0, 40) : "";
  if (!id) return NextResponse.json({ error: "BAD_INPUT" }, { status: 400 });
  // where amb userId: només el propietari marca la seva notificació (PRD §12).
  const upd = await db.userNotification.updateMany({
    where: { userId: user.id, id, readAt: null },
    data: { readAt: new Date() },
  });
  const pendents = await db.userNotification.count({ where: { userId: user.id, readAt: null } });
  return NextResponse.json({ ok: true, marcades: upd.count, pendents });
}
