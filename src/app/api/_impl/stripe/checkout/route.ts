import { NextResponse } from "next/server";
import Stripe from "stripe";
import { db } from "@/lib/db";
import { requireVerifiedUser, isEmailNotVerifiedError } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/security";
import { getSiteUrlOrigin } from "@/lib/site-url";
import { checkoutPriceForInterval } from "@/lib/subscription";

/**
 * POST /api/stripe/checkout { plan: "PRO", interval: "month" | "year" }
 *
 * v91 (unificació): només es ven PRO — Pro Agents — amb MODALITAT mensual o
 * anual. La modalitat tria el price ID amb checkoutPriceForInterval():
 *  - month: el nou (STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID, 29,90) si està
 *    configurat; si no, el vigent (24,99) — així el checkout funciona a
 *    producció abans que el propietari creï els preus nous i puja sol.
 *  - year: NOMÉS el nou (STRIPE_PRO_AGENTS_ANNUAL_PRICE_ID, 299); si no hi
 *    és, 503 PRICE_NOT_CONFIGURED (l'anual mai s'ha ofert abans).
 *  "PREMIUM" com a target s'accepta i es NORMALITZA a PRO (clients antics o
 *  sessions obertes de l'era de 3 plans: cap carreró sense sortida, cap doble
 *  cobrament; l'event queda registrat per auditar la transició).
 *
 * REGLA DE NEGOCIO: no se activa NINGÚN cobro real hasta que el propietario
 * conecte y autorice su cuenta de Stripe (variables STRIPE_* en .env).
 * Mientras tanto:
 *  - Sin STRIPE_SECRET_KEY y sin DEMO_CHECKOUT → error controlado.
 *  - Con DEMO_CHECKOUT=true (solo entorno de pruebas) → suscripción "demo"
 *    marcada en la BD para poder probar el embudo completo sin cobros.
 */
export async function POST(req: Request) {
  let user;
  try {
    // P1.3: MAI es cobra a un correu sense verificar (ni DEMO ni Stripe real)
    user = await requireVerifiedUser();
  } catch (e) {
    if (isEmailNotVerifiedError(e)) {
      return NextResponse.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 403 });
    }
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  // rate limit PER USUARI (E5 de l'auditoria: abans era una clau global compartida)
  const rl = await rateLimit(`checkout:${user.id}`, 10, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });

  const body = await req.json().catch(() => null);
  let planId = String(body?.plan || "");
  // v91: normalització documentada de la transició (mai un 400 a un client antic)
  if (planId === "PREMIUM") {
    await db.event
      .create({ data: { type: "CHECKOUT_PREMIUM_NORMALIZED", userId: user.id, meta: JSON.stringify({ plan: planId, to: "PRO" }) } })
      .catch(() => {});
    planId = "PRO";
  }
  if (planId !== "PRO") {
    return NextResponse.json({ error: "BAD_PLAN", valid: ["PRO"] }, { status: 400 });
  }
  const interval = body?.interval === "year" ? "year" : "month";

  const secret = process.env.STRIPE_SECRET_KEY;

  // v23 — anti-cobros duplicados: si el usuario ya tiene una suscripción REAL
  // de Stripe activa, NO se permite un segundo checkout (dos suscripciones
  // activas = doble cargo). El cambio de plan o de modalidad se hace desde el
  // Panel (Facturación → cambio con prorrateo) o el Portal de Cliente de
  // Stripe. Las DEMO no bloquean.
  if (secret) {
    const existing = await db.subscription.findFirst({
      where: {
        userId: user.id,
        status: { in: ["active", "trialing"] },
        demo: false,
        stripeSubscriptionId: { not: null },
      },
    });
    if (existing && existing.stripeSubscriptionId && !existing.stripeSubscriptionId.startsWith("session_")) {
      await db.event
        .create({ data: { type: "CHECKOUT_BLOCKED", userId: user.id, meta: JSON.stringify({ plan: planId, reason: "already_subscribed" }) } })
        .catch(() => {});
      return NextResponse.json(
        {
          error: "ALREADY_SUBSCRIBED",
          message:
            "Ya tienes una suscripción activa. Para cambiar de plan o de modalidad (mensual/anual), gestiónalo desde el Portal de facturación de Stripe en tu panel: así Stripe aplica el prorrateo y nunca se te cobra dos veces.",
        },
        { status: 409 }
      );
    }
  }

  if (!secret) {
    if (process.env.DEMO_CHECKOUT === "true") {
      // P1.4: una ÚNICA subscripció activa — les anteriors (demo o reals de
      // proves) queden cancel·lades abans de crear la nova
      await db.subscription.updateMany({
        where: { userId: user.id, status: "active" },
        data: { status: "canceled" },
      });
      // MODO PRUEBA: activa la suscripción sin Stripe, marcada como demo
      const updated = await db.user.update({
        where: { id: user.id },
        data: { plan: planId },
      });
      const sub = await db.subscription.create({
        data: {
          userId: updated.id,
          plan: planId,
          status: "active",
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
          demo: true,
        },
      });
      await db.event.create({ data: { type: "CHECKOUT_DEMO", userId: updated.id, meta: JSON.stringify({ plan: planId }) } }).catch(() => {});
      await db.event.create({ data: { type: "SUBSCRIBE_SUCCESS", userId: updated.id, meta: JSON.stringify({ plan: planId, demo: true }) } }).catch(() => {});
      await audit(updated.id, "CHECKOUT_DEMO", sub.id, { plan: planId });
      return NextResponse.json({
        ok: true,
        mode: "DEMO",
        message:
          "Suscripción DEMO activada (modo prueba, sin cobro real). Conecta tu cuenta de Stripe para activar cobros reales.",
        subscriptionId: sub.id,
      });
    }
    return NextResponse.json(
      {
        error: "STRIPE_NOT_CONFIGURED",
        message:
          "Stripe no está configurado todavía. El propietario debe conectar su cuenta de Stripe y definir STRIPE_SECRET_KEY / STRIPE_PRICE_* en .env.",
      },
      { status: 503 }
    );
  }

  // Stripe real (requiere precios creados en el panel de Stripe)
  // v91: price per MODALITAT (checkoutPriceForInterval fa el fallback al
  // price vigent per al mensual; l'anual no té fallback).
  const target = checkoutPriceForInterval(interval);
  if (!target) {
    return NextResponse.json(
      {
        error: "PRICE_NOT_CONFIGURED",
        message:
          interval === "year"
            ? "Falta STRIPE_PRO_AGENTS_ANNUAL_PRICE_ID en .env (créalo en el panel de Stripe como precio recurrente anual)."
            : "Falta STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID (o STRIPE_PRO_AGENTS_PRICE_ID) en .env (créalo en el panel de Stripe como precio recurrente).",
      },
      { status: 503 }
    );
  }
  const priceId = target.priceId;
  const stripe = new Stripe(secret);

  // v38.10: normalitza NEXT_PUBLIC_SITE_URL mal escrit (sense https://) —
  // el mateix bug url_invalid vist en producció al checkout d'informes.
  const origin = process.env.NEXT_PUBLIC_SITE_URL ? getSiteUrlOrigin() : new URL(req.url).origin;
  const cs = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: user.email,
    // la confirmació definitiva SEMPRE via webhook signat; la pantalla de
    // retorn només consulta l'estat real de la sessió (Fase 7)
    success_url: `${origin}/#/subscripcio/exit?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/#/subscripcio/cancelat`,
    metadata: { userId: user.id, plan: "PRO", interval },
  });
  await db.event.create({ data: { type: "CHECKOUT_START", userId: user.id, meta: JSON.stringify({ plan: "PRO", interval }) } }).catch(() => {});
  return NextResponse.json({ ok: true, mode: "STRIPE", url: cs.url });
}
