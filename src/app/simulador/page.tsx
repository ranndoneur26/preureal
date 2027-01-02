import type { Metadata } from "next";
import HashBridge from "@/components/HashBridge";

/**
 * v92 — Simulador d'inversió inmobiliària: pàgina real indexable (mateix
 * patró que /eines i /preus). El contingut viu al hash-router (#/simulador)
 * dins d'AppShell; el mòdul és PRO (gating server-side a POST /api/simulador
 * i candau a la vista — el client mai decideix).
 */
export const metadata: Metadata = {
  title: "Simulador d'inversió inmobiliària: yield bruta i neta amb la renta registrada",
  description:
    "Calcula la rendibilitat d'una inversió inmobiliària a Catalunya: preu de compra, reforma i despeses anuals contra la renta mitjana REGISTRADA oficialment (fiances Incasòl) del municipi triat, amb variació interanual i comparativa entre municipis. Mòdul Pro Agents: les dades són hipotètiques i no constitueixen una valoració; la yield neta no inclou impostos, finançament ni vacant.",
  robots: { index: true },
};

export default function Page() {
  return <HashBridge to="/#/simulador" />;
}
