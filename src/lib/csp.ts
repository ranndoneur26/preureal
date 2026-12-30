/**
 * v80 — F-C1 (P2, auditoria de seguretat): CSP amb nonce per request.
 *
 * Font ÚNICA de la Content-Security-Policy de producció. La construeix el
 * middleware (src/middleware.ts) per cada request i els tests (unit.test.ts)
 * en verifiquen els requisits. Abans vivia a next.config.ts amb
 * 'unsafe-inline' a script-src (F-C1): ara els scripts inline porten el nonce
 * del request i 'unsafe-inline' desapareix de script-src.
 *
 * Mecànica Next 16 (guia oficial «Content Security Policy»):
 *  1. El middleware genera un nonce aleatori per request (newNonce) i el posa
 *     a la capçalera `x-nonce` del REQUEST i a la capçalera
 *     `Content-Security-Policy` del request i de la resposta.
 *  2. Next llegeix el nonce de la CSP del request i el propaga AUTOMÀTICAMENT
 *     als scripts que ell mateix emet (bootstrap d'hidratació, chunks).
 *  3. Els scripts inline PROPI (themeInit anti-FOUC, els JSON-LD) llegeixen
 *     `x-nonce` via headers() i el posen com a atribut nonce.
 *
 * Conseqüència documentada (guia Next): el nonce fa incompatible la
 * pre-renderització estàtica/ISR — tot el lloc passa a SSR per request
 * (les HTML en memòria portarien un nonce vell i el navegador les bloquejaria).
 */

/** Nonce criptogràfic per request: 128 bits d'aleatorietat en base64
 * (24 caràcters, vàlid segons la gramàtica `nonce-source` de CSP). Edge-safe:
 * Web Crypto + btoa, sense Buffer ni Node APIs. */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let raw = "";
  for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i]);
  return btoa(raw);
}

export interface CspInput {
  /** Nonce d'aquest request (el mateix que va a `x-nonce`). */
  nonce: string;
  /** Valor de `frame-ancestors`: "'self'" en producció, "*" en dev/preview o
   * la llista d'orígens de l'env FRAME_ANCESTORS (p. ex. un widget). */
  frameAncestors: string;
}

/** CSP de producció (v80). Paritat amb la v38.3 excepte script-src. */
export function buildCsp({ nonce, frameAncestors }: CspInput): string {
  return [
    "default-src 'self'",

    // F-C1: 'nonce-…' + 'strict-dynamic' substitueixen 'unsafe-inline'.
    // - 'nonce-…': scripts inline propis (themeInit, JSON-LD) i tots els
    //   chunks que Next emet porten el nonce del request.
    // - 'strict-dynamic': els scripts carregats des de codi de confiança
    //   (p. ex. si alguna llibreria injecta el seu propi <script>) queden
    //   coberts sense llistar orígens. En navegadors CSP3 ANULA 'self' i
    //   'unsafe-inline' — per això aquest últim desapareix: un inline SENSE
    //   nonce es bloqueja, que és precisament la protecció demanada.
    // - 'self' es manté per a navegadors CSP2 (strict-dynamic és CSP3).
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,

    // styles: NO porten nonce. Els atributs style= que React, Leaflet i els
    // components Radix escriuen constantment queden governats per
    // style-src-attr (que cau a style-src): un nonce aquí trencaria tots els
    // estils en línia de la UI. El CSS injectat no executa codi — el risc
    // és incomparablement inferior al de JS, i 'unsafe-inline' hi és des de
    // la v38.3 per mateixa raó.
    "style-src 'self' 'unsafe-inline'",

    // Tiles del mapa (ICGC/CARTO/OSM sobre https:) i imatges blob: de Leaflet.
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    // El client només parla amb la nostra API: el backend és qui surt a
    // Incasòl/ICGC/Catastro/Stripe/Resend (v38.3).
    "connect-src 'self'",
    "frame-src 'self' https://checkout.stripe.com https://js.stripe.com",
    "form-action 'self' https://checkout.stripe.com",
    "object-src 'none'",
    "base-uri 'self'",
    // 'frame-ancestors' substitueix X-Frame-Options (obsolet): anti-clickjacking
    // en producció i '*' en dev/preview per poder incrustar-ho al xat.
    `frame-ancestors ${frameAncestors}`,
    "upgrade-insecure-requests",
  ].join("; ");
}
