import { NextResponse } from "next/server";
import { getOpportunityTeaser } from "@/lib/oportunitat-data";
import { IOC_METHODOLOGY, IOC_FONTS } from "@/lib/oportunitat-ioc";

/**
 * GET /api/oportunitats — teaser PÚBLIC del Detector d'Oportunitats de
 * Captació (v93, mòdul PRO).
 *
 * Què és, metodologia i comptadors de cobertura (quants municipis tenen
 * banda, per quants no i per què — resum agregat). CAP dada de pagament:
 * ni IOC per municipi, ni desglossaments, ni posicions del ranking. El gate
 * real de les dades és a /api/oportunitats/ranking|munis|comparador (PRO).
 */
export async function GET() {
  const teaser = await getOpportunityTeaser();
  return NextResponse.json({
    teaser,
    metodologia: IOC_METHODOLOGY,
    fonts: IOC_FONTS,
    // què necessitarà l'usuari per veure-ho tot (text de la UI, no dades)
    requiresPlan: "PRO",
  });
}
