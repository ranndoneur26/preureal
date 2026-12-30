/**
 * v81 — Mode manteniment (portella d'accés per desplegar canvis en
 * producció sense que els visitants els vegin).
 *
 * Font ÚNICA de la decisió d'accés. La consumeix el middleware
 * (src/middleware.ts) i els tests (unit.test.ts) fixen el contracte.
 *
 * Mecànica:
 *  - MAINTENANCE_MODE=true activa el bloqueig.
 *  - Rutes SEMPRE exemptes: /api (webhooks de Stripe/Resend + cron de
 *    Vercel), /_next (assets), /mantenimiento (la pàgina pròpia, evita el
 *    bucle de redirecció) i qualsevol ruta amb extensió de fitxer
 *    (.ico, .svg, .jpg, .txt, .xml … robots.txt i sitemap.xml inclosos).
 *  - Accés de dev per paràmetre secret: obrir ?acceso=MAINTENANCE_KEY a
 *    qualsevol pàgina deixa una cookie httpOnly `dev_access=true` (7 dies)
 *    i redirigeix a la mateixa ruta SENSE el paràmetre (la clau no queda a
 *    la barra d'adreces ni a l'historial). Amb la cookie, tot el lloc es
 *    navega amb normalitat fins que s'expiri o s'esborri la cookie.
 *  - La resta de visitants → redirecció 307 a /mantenimiento.
 *
 * Nota de seguretat: és una PORTELLA d'edició, no una frontera de seguretat
 * — les rutes API continuen accessibles (els endpoints prussians ja tenen
 * el seu propi gating d'auth). La clau per defecte només evita que Marc es
 * quedi tancat fora si oblida definir MAINTENANCE_KEY a Vercel: defineix-la
 * sempre en producció.
 */

/** Nom de la cookie que autoritza la navegació durant el manteniment. */
export const COOKIE_ACCES = "dev_access";

/** Nom del paràmetre d'URL que concedeix l'accés (?acceso=…). */
export const PARAM_ACCES = "acceso";

/** Pàgina pública que veuen els visitants mentre dura el manteniment. */
export const RUTA_MANTENIMENT = "/mantenimiento";

/** Durada de la cookie d'accés: 7 dies (604800 s). */
export const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 7;

/** Clau d'accés si MAINTENANCE_KEY no està definida a l'entorn. */
export const CLAU_DEFECTE = "preureal-dev-2026";

export interface AccesInput {
  /** MAINTENANCE_MODE === "true". */
  actiu: boolean;
  /** req.nextUrl.pathname (sense query ni hash). */
  pathname: string;
  /** Valor de la cookie dev_access (undefined si no hi és). */
  cookie: string | undefined;
  /** Valor de ?acceso= (undefined si no hi és). */
  param: string | undefined;
  /** MAINTENANCE_KEY o CLAU_DEFECTE. */
  clau: string;
}

export type Accio =
  /** Deixar passar (el CSP del middleware s'aplica igual com abans). */
  | { tipus: "passa" }
  /** Paràmetre secret vàlid: posa la cookie i redirigeix a `to` net. */
  | { tipus: "autoritza"; to: string }
  /** Sense accés: redirecció a /mantenimiento. */
  | { tipus: "bloqueja" };

/** Una ruta és un fitxer estàtic si l'últim segment porta extensió
 * (.jpg, .svg, .ico, .txt, .xml, .webmanifest …). Compara amb l'API de
 * dispatch de Next: les rutes de pàgina no porten mai punt al darrer
 * segment; robots.txt i sitemap.xml (generats) hi encaixen i passen. */
function esFitxerEstatic(pathname: string): boolean {
  const darrer = pathname.slice(pathname.lastIndexOf("/") + 1);
  return darrer.includes(".") && /[a-zA-Z0-9]$/.test(darrer);
}

/** Decisió pura del gate (sense NextResponse, fàcil de testar). */
export function decideixAcces({
  actiu,
  pathname,
  cookie,
  param,
  clau,
}: AccesInput): Accio {
  if (!actiu) return { tipus: "passa" };

  // Exclusions absolutes (l'ordre no importa: són disjuntes).
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return { tipus: "passa" }; // webhooks Stripe/Resend + cron de Vercel
  }
  if (pathname === RUTA_MANTENIMENT || pathname.startsWith(RUTA_MANTENIMENT + "/")) {
    return { tipus: "passa" }; // la pàgina pròpia, evita bucle de redirecció
  }
  if (pathname.startsWith("/_next")) {
    return { tipus: "passa" }; // el matcher ja ho filtra; defensa en profunditat
  }
  if (esFitxerEstatic(pathname)) {
    return { tipus: "passa" }; // favicon, icon.svg, imatges, robots.txt…
  }

  // Paràmetre secret vàlid → autoritza (la clau és comparació exacta; una
  // clau equivocada NO autoritza i cau al bloqueig de sota).
  if (param !== undefined && param.length > 0 && param === clau) {
    // Redirecció neta: només la ruta, sense ?acceso= ni altres params.
    return { tipus: "autoritza", to: pathname };
  }

  // Ja autoritzat per la cookie → navega amb normalitat.
  if (cookie === "true") return { tipus: "passa" };

  return { tipus: "bloqueja" };
}
