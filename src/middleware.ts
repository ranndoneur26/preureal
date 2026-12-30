import { NextRequest, NextResponse } from "next/server";
import { buildCsp, newNonce } from "./lib/csp";
import {
  CLAU_DEFECTE,
  COOKIE_ACCES,
  COOKIE_MAX_AGE_S,
  PARAM_ACCES,
  RUTA_MANTENIMENT,
  decideixAcces,
} from "./lib/manteniment";

/**
 * Middleware v81: tres feines.
 *
 * 1) Redireccions de domini canònic (301) — intactes des de v36.
 *    Domini canònic: https://www.preureal.com
 *    - L'apex preureal.com → www (una sola canonical evita contingut duplicat).
 *    - Les variants de marca (preureal.cat i subdominis) → www.preureal.com,
 *      perquè el producte ha de tenir un sol nom (rebranding v36).
 *    - No toca cap altre host: localhost i els previews de Vercel
 *      (*.vercel.app) continuen funcionant sense redirigir (el RP ID de
 *      WebAuthn depèn d'ells durant el desenvolupament).
 *
 * 2) CSP amb nonce per request (v80, F-C1 de l'auditoria — abans la CSP
 *    vivia a next.config.ts amb 'unsafe-inline' a script-src):
 *    - Genera un nonce aleatori per request i el posa a `x-nonce` del request
 *      (els scripts inline propis el llegeixen via headers()) i a la capçalera
 *      CSP del request (Next el propaga als scripts que ell emet).
 *    - Producció: CSP completa de src/lib/csp.ts (script-src amb nonce +
 *      strict-dynamic, SENSE 'unsafe-inline').
 *    - Dev/preview: només `frame-ancestors`, com abans, per no trencar el
 *      HMR de Turbopack (que usa eval i websockets d'inline).
 *    - 'frame-ancestors': 'self' en producció (anti-clickjacking), '*' en dev
 *      per poder incrustar el preview al xat; configurable amb FRAME_ANCESTORS.
 *
 * 3) Mode manteniment (v81 — font de la decisió: src/lib/manteniment.ts):
 *    - MAINTENANCE_MODE=true bloqueja les pàgines per als visitants → 307 a
 *      /mantenimiento (pàgina minimalista a src/app/mantenimiento).
 *    - Accés de dev: ?acceso=MAINTENANCE_KEY deixa una cookie httpOnly
 *      dev_access=true (7 dies) i redirigeix net (sense el paràmetre); amb
 *      la cookie tot el lloc es navega amb normalitat.
 *    - Mai bloqueja /api (webhooks Stripe/Resend + cron), /_next, la pàgina
 *      /mantenimiento pròpia ni fitxers estàtics amb extensió (favicon,
 *      imatges, robots.txt, sitemap.xml…).
 *    - Llegim les variables DINS de la funció (no a l'arribada del mòdul):
 *      un valor per request és el patró correcte al Edge (un const de
 *      mòdul quedaria congelat per isolate). NOTA Vercel: canviar el valor
 *      d'una env al dashboard NO s'aplica als deployments ja creats — cal
 *      Redeploy (Deployments → ··· → Redeploy) perquè arribi al middleware.
 */

const CANON_HOST = "www.preureal.com";

export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") || "").toLowerCase().split(":")[0];

  const isApex = host === "preureal.com";
  const isBrandVariant =
    host === "preureal.cat" || host.endsWith(".preureal.cat");

  if (host !== CANON_HOST && (isApex || isBrandVariant)) {
    const url = req.nextUrl.clone();
    url.protocol = "https";
    url.host = CANON_HOST;
    url.port = "";
    return NextResponse.redirect(url, 301);
  }

  // El NODE_ENV el llegim DINS de la funció (no a l'arribada del mòdul)
  // perquè els tests el poden alterar.
  const prod = process.env.NODE_ENV === "production";

  // ── 3) Mode manteniment ────────────────────────────────────────
  const accio = decideixAcces({
    actiu: process.env.MAINTENANCE_MODE === "true",
    pathname: req.nextUrl.pathname,
    cookie: req.cookies.get(COOKIE_ACCES)?.value,
    param: req.nextUrl.searchParams.get(PARAM_ACCES) ?? undefined,
    clau: process.env.MAINTENANCE_KEY ?? CLAU_DEFECTE,
  });

  if (accio.tipus === "autoritza") {
    // Clau vàlida via ?acceso=: cookie + redirecció neta (sense el
    // paràmetre, perquè no quedi a la barra d'adreces ni a l'historial).
    const url = req.nextUrl.clone();
    url.search = "";
    const res = NextResponse.redirect(url, 307);
    res.cookies.set(COOKIE_ACCES, "true", {
      httpOnly: true,
      sameSite: "lax",
      secure: prod,
      path: "/",
      maxAge: COOKIE_MAX_AGE_S,
    });
    return res;
  }

  if (accio.tipus === "bloqueja") {
    const url = req.nextUrl.clone();
    url.pathname = RUTA_MANTENIMENT;
    url.search = "";
    const res = NextResponse.redirect(url, 307);
    // Cap CDN ni navegador ha de memoritzar la redirecció: si es desactiva
    // el mode, el lloc real ha de tornar immediatament.
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  // ── 2) CSP amb nonce (veure src/lib/csp.ts) ──────────────────────
  const frameAncestors =
    process.env.FRAME_ANCESTORS ?? (prod ? "'self'" : "*");
  const nonce = newNonce();
  const csp = prod
    ? buildCsp({ nonce, frameAncestors })
    : `frame-ancestors ${frameAncestors}`;

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  // Next llegeix el nonce d'aquesta capçalera del REQUEST i el posa als
  // <script> que ell mateix renderitza (bootstrap, chunks) — guia oficial.
  requestHeaders.set("Content-Security-Policy", csp);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  // Igual que a v80: _next/static, _next/image i favicon.ico queden fora
  // del middleware; la resta d'exclusions del manteniment (/api, fitxers
  // estàtics…) les decideix decideixAcces dins de la funció, perquè la CSP
  // i el redirect canònic de l'API continuïn aplicant-se com sempre.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
