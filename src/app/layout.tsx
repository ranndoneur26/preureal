import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { getSiteUrl } from "@/lib/site-url";

/**
 * SEO: metadades bilingües (ca principal, es secundari), Open Graph i
 * JSON-LD. El sitemap i robots es generen dinàmicament (src/app/sitemap.ts
 * i src/app/robots.ts).
 * metadataBase usa el helper segur: un NEXT_PUBLIC_SITE_URL mal escrit
 * mai més no pot aturar el build (cau a la URL oficial per defecte).
 */
export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: {
    default: "Preureal — Preu real del lloguer a Catalunya, illa a illa",
    template: "%s | Preureal",
  },
  description:
    "Consulta el preu mitjà real del lloguer registrat oficialment (fiances Incasòl) a qualsevol municipi de Catalunya, l'any de construcció de l'edifici i si la zona és àrea de mercat residencial tensat. Mapa interactiu amb dades oficials.",
  keywords: [
    "preu lloguer Catalunya",
    "precio alquiler Cataluña",
    "fiances Incasòl",
    "fianzas alquiler",
    "àrea tensada",
    "zona tensionada alquiler",
    "índex referència lloguer",
    "mapa lloguer Barcelona",
    "any de construcció edifici",
  ],
  authors: [{ name: "Preureal" }],
  alternates: {
    canonical: "/",
    // v52 — sense languages ca/es: el lloc és bilingüe a UNA mateixa URL
    // (canvi d'idioma client); un hreflang ca i es cap a la mateixa URL no
    // aporta res i confon els motors de cerca (l'idioma el declara
    // <html lang> dinàmic i el JSON-LD inLanguage).
  },
  openGraph: {
    title: "Preureal — Descobreix si et cobren de més de lloguer",
    description:
      "El preu mitjà real del lloguer registrat oficialment (fiances Incasòl) sobre el mapa de Catalunya. 947 municipis, dades oficials.",
    url: "/",
    siteName: "Preureal",
    type: "website",
    locale: "ca_ES",
    alternateLocale: "es_ES",
  },
  twitter: {
    card: "summary_large_image",
    title: "Preureal — Preu real del lloguer a Catalunya",
    description:
      "Preu mitjà real (fiances Incasòl), àrees tensades i any de construcció, sobre el mapa.",
  },
  robots: { index: true, follow: true },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Preureal",
  applicationCategory: "RealEstateApplication",
  operatingSystem: "Web",
  description:
    "Mapa del preu mitjà real del lloguer registrat oficialment (fiances Incasòl) per municipi a Catalunya, amb àrees de mercat residencial tensat i any de construcció.",
  offers: [
    { "@type": "Offer", price: "0", priceCurrency: "EUR", name: "Gratuït" },
    { "@type": "Offer", price: "7.99", priceCurrency: "EUR", name: "Premium" },
    { "@type": "Offer", price: "19.99", priceCurrency: "EUR", name: "Pro" },
  ],
  inLanguage: ["ca", "es"],
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // v80 — F-C1: la CSP de producció ja no admet 'unsafe-inline' a script-src.
  // El middleware genera un nonce per request (capçalera x-nonce) i cada
  // script inline (aquest themeInit i el JSON-LD d'aquí sota) l'ha de portar
  // com a atribut; els scripts que emet el propi Next el reben automàticament
  // des de la capçalera CSP del request (src/lib/csp.ts).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  // Anti-FOUC del tema: aplica .dark abans del primer pintat seguint
  // localStorage "pr_theme" o prefers-color-scheme (v38.2).
  const themeInit = `(function(){try{var t=localStorage.getItem("pr_theme");var d=t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("dark");}catch(e){}})();`;
  return (
    <html lang="ca" suppressHydrationWarning>
      <body className="antialiased">
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInit }} />
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}
