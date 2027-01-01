"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * v22 — useUserPlan() (encàrrec Fase 1, punt 6).
 *
 * Obté l'estat de la suscripció DES DEL SERVIDOR (GET /api/subscription) i mai
 * des del client: el pla efectiu el decideix el backend a partir de les
 * subscripcions vigents (equivalent a supabase.auth.getUser() + RLS del
 * encàrrec). El frontend es refresca amb `refresh()` després de qualsevol
 * acció que canvii la suscripció (checkout, cancelar, reactivar...).
 *
 * v91 (unificació): dos plans — FREE i PRO (Pro Agents). Els camps
 * isPremium/hasPremiumAccess desapareixen (Premium ja no és cap pla);
 * s'hi afegeix billingInterval (modalitat mensual/anual de la subscripció
 * vigent, per al flux de canvi de modalitat de Facturació).
 */

export interface UserPlanState {
  planType: "free" | "pro_agents";
  subscriptionStatus: string;
  isFree: boolean;
  isProAgents: boolean;
  hasProAgentsAccess: boolean;
  billingInterval: "month" | "year" | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  subscriptionCount: number;
  monthlyDetailedQueriesUsed: number;
  stripeConfigured: boolean;
  demoCheckout: boolean;
}

const DEFAULT_STATE: UserPlanState = {
  planType: "free",
  subscriptionStatus: "free",
  isFree: true,
  isProAgents: false,
  hasProAgentsAccess: false,
  billingInterval: null,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  subscriptionCount: 0,
  monthlyDetailedQueriesUsed: 0,
  stripeConfigured: false,
  demoCheckout: false,
};

export function useUserPlan() {
  const [state, setState] = useState<UserPlanState>(DEFAULT_STATE);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/subscription", { cache: "no-store" });
      if (r.ok) {
        const d = await r.json();
        setState({ ...DEFAULT_STATE, ...d });
      } else if (r.status === 401) {
        // sense sessió: estat per defecte (pla gratuït)
        setState(DEFAULT_STATE);
      }
      // altres errors: es manté l'últim estat conegut
    } catch {
      // xarxa caiguda: es manté l'últim estat conegut
    } finally {
      setLoading(false);
    }
  }, []);

  // lint v2: el refresc inicial es fa en una continuació asíncrona (setState
  // mai és síncron dins de l'efecte; regla react-hooks/set-state-in-effect)
  useEffect(() => {
    void (async () => {
      await Promise.resolve();
      await refresh();
    })();
  }, [refresh]);

  return { ...state, loading, refresh };
}
