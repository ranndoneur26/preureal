import type { Metadata } from "next";
import HashBridge from "@/components/HashBridge";

/**
 * v93 — Detector d'Oportunitats de Captació per Municipi: pàgina real
 * indexable (mateix patró que /simulador i /eines). El contingut viu al
 * hash-router (#/oportunitats) dins d'AppShell; el mòdul és PRO (gating
 * server-side a /api/oportunitats/* i candau a la vista — el client mai
 * decideix). SEO honest: descriu QUÈ és amb les fonts, mai dades de pagament.
 */
export const metadata: Metadata = {
  title: "Detector d'Oportunitats de Captació per Municipi: índex IOC 0–100 (Pro Agents)",
  description:
    "Intel·ligència comercial per a agents inmobiliaris: on hi ha més indicis objectius de negoci de lloguer a Catalunya — activitat de contractes amb fiança (Incasòl), dinàmica de preus, àrees tensades (DOGC), demografia (padró Idescat), renda (Atlas INE) i parc en lloguer (Cens 2021). Índex IOC 0–100 amb confiança visible i desglossament traçable per indicador. Mòdul Pro Agents: no és una promesa de rendibilitat ni una valoració.",
  robots: { index: true },
};

export default function Page() {
  return <HashBridge to="/#/oportunitats" />;
}
