import { NextResponse } from "next/server";
import { getPlanSettings, planName, type PlanId } from "@/lib/plans";
import {
  checkoutPriceForInterval,
  PRO_AGENTS_LIST_MONTHLY_EUR,
  PRO_AGENTS_LIST_ANNUAL_EUR,
} from "@/lib/subscription";

/**
 * GET /api/plans — configuració EFECTIVA dels plans (públic, sense sessió).
 *
 * v23 — unificació de preus (punt 9 de l'auditoria): el frontend (PricingView)
 * dibuixa els preus i features DES D'AQUÍ (config PlanSetting/PLANS), la
 * mateixa font que usen el checkout, els rebuts (import real de Stripe) i
 * l'MRR d'admin. Si l'API no respon, el frontend manté els textos i18n per
 * defecte (degradació elegant, mai pàgina trencada).
 *
 * v91 (unificació Free + Pro Agents): DOS plans i, per a PRO, les MODALITATS
 * de facturació que el checkout accepta realment (checkoutPriceForInterval
 * és la mateixa funció que tria el price ID a cobrar — la pàgina i el cobrament
 * mai poden divergir): el preu mostrat de la modalitat és el de LLISTA nou
 * (29,90/299) quan el price nou està configurat, o el vigent de PlanSetting
 * (24,99) mentre el propietari no creï els preus nous. Preus + IVA.
 */
export async function GET() {
  const s = await getPlanSettings();
  const ids: PlanId[] = ["FREE", "PRO"];
  const monthly = checkoutPriceForInterval("month");
  const annual = checkoutPriceForInterval("year");
  return NextResponse.json({
    plans: ids.map((id) => ({
      id,
      name: planName(id, "ca"),
      priceEur: s[id].priceEur,
      quotaMonth: s[id].quotaMonth,
      features: s[id].features,
    })),
    proAgents: {
      monthly: {
        available: Boolean(monthly),
        // preu que es COBRARÀ amb la config actual d'entorn: el nou si hi és,
        // el vigent (PlanSetting) si el checkout cauria al price actual
        priceEur: monthly?.source === "NEW" ? PRO_AGENTS_LIST_MONTHLY_EUR : s.PRO.priceEur,
      },
      annual: {
        available: Boolean(annual),
        priceEur: annual ? PRO_AGENTS_LIST_ANNUAL_EUR : null,
      },
    },
  });
}
