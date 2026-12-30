import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Arrel de Turbopack fixada a la carpeta del projecte: evita que Next triï un
  // package-lock.json d'una carpeta pare (p. ex. ~/package-lock.json) com a arrel.
  turbopack: { root: path.resolve(__dirname) },
  // 'standalone' només serveix per autoallotjament (Docker/VPS). A Vercel el
  // builder fa el seu propi empaquetat i el mode standalone sobta — i el
  // script build:selfhost copiaria fitxers que no existeixen. VERCEL=1 el
  // defineix la pròpia plataforma durant el build.
  output: process.env.VERCEL ? undefined : "standalone",
  reactStrictMode: false,
  async headers() {
    // Capçaleres de seguretat (V8 de l'auditoria). La Content-Security-Policy
    // NO viu aquí des de la v80 (F-C1): el middleware (src/middleware.ts)
    // genera un nonce per request i construeix la CSP a src/lib/csp.ts —
    // una CSP a next.config no pot portar nonce per request, i una CSP doble
    // (next.config + middleware) s'aplicaria intersecció i és soroll.
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=()" },
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      },
    ];
    // X-Frame-Options és obsolet (frame-ancestors de la CSP el substitueix)
    // però es manté com a cinturó i tirants per a navegadors antics.
    if (process.env.NODE_ENV === "production") {
      headers.push({ key: "X-Frame-Options", value: "SAMEORIGIN" });
    }
    return [
      {
        source: "/(.*)",
        headers,
      },
    ];
  },
};

export default nextConfig;
