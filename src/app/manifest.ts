import type { MetadataRoute } from "next";

/**
 * v83 — Manifest PWA (ruta de metadades de l'App Router).
 *
 * Next serveix aquesta ruta a /manifest.webmanifest i injecta
 * <link rel="manifest" href="/manifest.webmanifest"> al <head> de totes
 * les pàgines automàticament. Fins ara el lloc no tenia manifest: els
 * navegadors mòbils no sabien com presentar-lo si es guarda a la pantalla
 * d'inici (nom, icona, colors), i Chrome/Edge no el tractaven com una
 * instal·lable candidata.
 *
 * Colors = paleta de marca de globals.css (tema clar):
 *   background cream #faf9f7 · theme pine #0f2e21.
 * Icona: /icon.svg (monograma PR, mateixa família que el favicon v78).
 *
 * Nota CSP/middleware: el manifest és JSON, no executa res; el middleware
 * v80/v81 l'hi afegeix la capçalera CSP com a la resta i, amb el mode
 * manteniment actiu, el deixa passar perquè acaba en extensió
 * (.webmanifest → esFitxerEstatic) i mai el bloqueja.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Preureal — Preu real del lloguer a Catalunya",
    short_name: "Preureal",
    description:
      "El preu mitjà real del lloguer registrat oficialment (fiances Incasòl) sobre el mapa de Catalunya. 947 municipis, dades oficials.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "ca",
    dir: "ltr",
    background_color: "#faf9f7",
    theme_color: "#0f2e21",
    categories: ["business", "utilities"],
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/favicon.ico",
        sizes: "32x32",
        type: "image/x-icon",
      },
    ],
  };
}
