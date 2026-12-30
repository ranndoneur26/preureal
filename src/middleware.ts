import { NextRequest, NextResponse } from "next/server";
import { buildCsp, newNonce } from "./lib/csp";

/**
 * Middleware v80: dues feines.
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

  // CSP amb nonce (veure src/lib/csp.ts). El NODE_ENV el llegim DINS de la
  // funció (no a l'arribada del mòdul) perquè els tests el poden alterar.
  const prod = process.env.NODE_ENV === "production";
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
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
