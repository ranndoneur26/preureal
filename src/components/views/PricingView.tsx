"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/app-context";
import { Check, Sparkles, Building2, AlertCircle, ChevronDown } from "lucide-react";
import ReportsShopSection from "@/components/views/ReportsShopSection";

/** Config que torna /api/plans (v91): dos plans + modalitats de PRO. */
interface PlansCfg {
  plans: { id: "FREE" | "PRO"; name: string; priceEur: number; quotaMonth: number; features: Record<string, boolean> }[];
  proAgents: {
    monthly: { available: boolean; priceEur: number };
    annual: { available: boolean; priceEur: number | null };
  };
}

export default function PricingView() {
  const { t, auth, navigate, locale } = useApp();
  const [demoMode, setDemoMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // v23/v91 — preus i MODALITATS efectives des del servidor (/api/plans és la
  // mateixa font que checkoutPriceForInterval del checkout: el que es mostra
  // és exactament el que es cobra). Si no carrega, textos i18n per defecte.
  const [cfg, setCfg] = useState<PlansCfg | null>(null);
  const [interval, setInterval] = useState<"month" | "year">("month");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => {
        if (d.integrations?.stripe?.demoCheckout && !d.integrations?.stripe?.configured) setDemoMode(true);
      })
      .catch(() => {});
    fetch("/api/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PlansCfg | null) => {
        if (d?.plans) setCfg(d);
      })
      .catch(() => {});
  }, []);

  const fmtEur = (eur: number) => `${eur.toFixed(2).replace(".", ",")} €`;
  const priceFree = cfg ? fmtEur(cfg.plans.find((p) => p.id === "FREE")?.priceEur ?? 0) : t.plans.free.price;
  const proMonthly = cfg?.proAgents.monthly.priceEur ?? 29.9;
  const annualAvailable = cfg?.proAgents.annual.available ?? true;
  const pricePro =
    interval === "year" && annualAvailable
      ? fmtEur(cfg?.proAgents.annual.priceEur ?? 299)
      : cfg
        ? fmtEur(proMonthly)
        : t.plans.pro.price;
  const perPro = interval === "year" && annualAvailable ? t.plans.modalitats.anual : t.plans.pro.per;

  const checkout = async (planInterval: "month" | "year") => {
    if (!auth.user) {
      navigate("/registre");
      return;
    }
    setBusy(planInterval);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: "PRO", interval: planInterval }),
      });
      const d = await res.json();
      if (d.ok && d.mode === "STRIPE" && d.url) {
        window.location.href = d.url;
      } else if (d.ok && d.mode === "DEMO") {
        await auth.refresh();
        setNotice(d.message);
      } else if (d.error === "ALREADY_SUBSCRIBED") {
        // v31: en vez de un callejón sin salida, señalamos el flujo de cambio
        setNotice(
          (d.message || d.error) +
            (locale === "ca"
              ? " També pots canviar de modalitat des de El meu compte → Facturació."
              : " También puedes cambiar de modalidad desde Mi cuenta → Facturación."),
        );
      } else {
        setNotice(d.message || d.error);
      }
    } catch {
      setNotice("Error de xarxa");
    } finally {
      setBusy(null);
    }
  };

  const currentPlan = auth.user?.plan === "PRO" ? "PRO" : "FREE";

  return (
    <div className="max-w-6xl mx-auto px-4 py-14 w-full">
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="text-4xl font-extrabold tracking-tight">{t.plans.title}</h1>
        <p className="mt-3 text-moss">{t.plans.subtitle}</p>
      </div>

      {demoMode && (
        <div className="mt-8 max-w-2xl mx-auto rounded-xl bg-ambersoft border border-amberline text-ambertext text-sm p-4 flex gap-2">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{t.plans.demoNote}</span>
        </div>
      )}

      {notice && (
        <div className="mt-8 max-w-2xl mx-auto rounded-xl bg-mintsoft border border-mintline text-green2 text-sm p-4">
          {notice}
        </div>
      )}

      <div className="mt-10 grid md:grid-cols-2 gap-5 items-stretch max-w-4xl mx-auto">
        {/* FREE — v45: les 3 consultes/mes destaquen en negreta */}
        <PlanCard
          name={t.plans.free.name}
          price={priceFree}
          per={t.plans.free.per}
          cta={currentPlan === "FREE" ? (locale === "ca" ? "Pla actual" : "Plan actual") : t.plans.free.cta}
          onCta={currentPlan === "FREE" ? undefined : () => navigate("/mapa")}
          feats={t.plans.free.feats}
          boldFeats={[1]}
          links={[{ at: 5, to: "/analitza", label: locale === "ca" ? "Obre l'eina Consulta" : "Abrir la herramienta Consulta" }]}
          onNavigate={navigate}
        />
        {/* PRO AGENTS — v91: única modalitat de pagament, amb selector mensual/anual */}
        <PlanCard
          highlight
          popular={t.plans.pro.popular}
          name={t.plans.pro.name}
          price={pricePro}
          per={perPro}
          cta={currentPlan === "PRO" ? (locale === "ca" ? "Pla actual" : "Plan actual") : t.plans.pro.cta}
          onCta={currentPlan === "PRO" ? undefined : () => checkout(interval)}
          feats={t.plans.pro.feats}
          busy={busy === interval}
          icon={<Building2 className="w-4 h-4" />}
          ivaNote={t.plans.ivaNote}
          modalitats={
            annualAvailable ? (
              <div className="mt-3 flex rounded-lg border border-white/30 overflow-hidden text-xs font-bold">
                <button
                  onClick={() => setInterval("month")}
                  className={`flex-1 py-1.5 transition-colors ${interval === "month" ? "bg-white text-pine" : "text-white/80 hover:bg-white/10"}`}
                >
                  {locale === "ca" ? "Mensual" : "Mensual"}
                </button>
                <button
                  onClick={() => setInterval("year")}
                  className={`flex-1 py-1.5 transition-colors ${interval === "year" ? "bg-white text-pine" : "text-white/80 hover:bg-white/10"}`}
                >
                  {locale === "ca" ? "Anual" : "Anual"}
                </button>
              </div>
            ) : null
          }
          anualEconomia={interval === "year" && annualAvailable ? t.plans.modalitats.anualEconomia : null}
        />
      </div>

      {/* v91 — nota de canvi de modalitat sota les targetes */}
      {annualAvailable && (
        <p className="mt-4 text-center text-xs text-stone">{t.plans.modalitats.canvi}</p>
      )}

      {/* v38.8 — informes individuals de pagament únic (Stripe mode payment) */}
      <ReportsShopSection />

      {/* v91 — FAQ honesta (P4/P1 declarats com a pendents, mai simulats) */}
      <div className="mt-12 max-w-3xl mx-auto">
        <h2 className="text-xl font-bold text-pine mb-4 text-center">
          {locale === "ca" ? "Preguntes freqüents" : "Preguntas frecuentes"}
        </h2>
        <div className="space-y-2">
          {t.plans.faq.map((f, i) => (
            <details key={i} className="group rounded-xl border border-line bg-card px-4 py-3">
              <summary className="flex items-center justify-between cursor-pointer list-none font-semibold text-sm text-pine">
                {f.q}
                <ChevronDown className="w-4 h-4 shrink-0 ml-2 transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2 text-sm text-moss leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
      </div>

      <div className="mt-10 text-center text-xs text-stone max-w-xl mx-auto leading-relaxed">
        {locale === "ca"
          ? "La subscripció es gestiona amb Stripe (pagaments xifrats) i la pots cancel·lar quan vulguis des del teu panell. Els preus no inclouen IVA."
          : "La suscripción se gestiona con Stripe (pagos cifrados) y puedes cancelarla cuando quieras desde tu panel. Los precios no incluyen IVA."}
      </div>
    </div>
  );
}

function PlanCard({
  name, price, per, cta, onCta, feats, highlight, popular, busy, icon, boldFeats, links, onNavigate, ivaNote, modalitats, anualEconomia,
}: {
  name: string; price: string; per: string; cta: string;
  onCta?: () => void; feats: readonly string[];
  highlight?: boolean; popular?: string; busy?: boolean; icon?: React.ReactNode;
  /** v45: índexs de feats que es mostren en negreta (p. ex. el límit de consultes) */
  boldFeats?: number[];
  /** v91: nota «+ IVA» sota el preu i selector de modalitat (PRO) */
  ivaNote?: string;
  modalitats?: React.ReactNode;
  anualEconomia?: string | null;
  /** Enllaç inline dins d'un bullet (p. ex. el checklist A–D → eina Consulta). */
  links?: readonly { at: number; to: string; label: string }[];
  onNavigate?: (to: string) => void;
}) {
  return (
    <div
      className={`relative rounded-2xl border p-6 flex flex-col ${
        highlight
          ? "border-pine bg-pine text-white shadow-2xl shadow-black/20 md:-mt-3 md:mb-3"
          : "border-line bg-card"
      }`}
    >
      {popular && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-ember text-white text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1">
          <Sparkles className="w-3 h-3" />
          {popular}
        </div>
      )}
      <div className={`font-bold flex items-center gap-2 ${highlight ? "text-white" : ""}`}>
        {icon}
        {name}
      </div>
      <div className="mt-3 flex items-end gap-1">
        <span className={`text-4xl font-black ${highlight ? "text-white" : "text-pine"}`}>{price}</span>
        <span className={`text-sm mb-1.5 ${highlight ? "text-white/70" : "text-stone"}`}>{per}</span>
      </div>
      {ivaNote && highlight && <div className="text-[11px] text-white/70 -mt-1">{ivaNote}</div>}
      {anualEconomia && highlight && (
        <div className="mt-1 text-[11px] font-bold text-mint">{anualEconomia}</div>
      )}
      {modalitats}
      <ul className={`mt-5 space-y-2.5 text-sm flex-1 ${highlight ? "text-white/90" : "text-moss"}`}>
        {feats.map((f, i) => (
          <li key={i} className="flex gap-2 items-start flex-wrap">
            <Check className={`w-4 h-4 mt-0.5 shrink-0 ${highlight ? "text-mint" : "text-green2"}`} />
            {boldFeats?.includes(i) ? <span className="font-bold">{f}</span> : <span>{f}</span>}
            {links?.filter((l) => l.at === i).map((l) => (
              <button
                key={l.to}
                onClick={() => onNavigate?.(l.to)}
                className="shrink-0 text-xs font-semibold text-pine underline underline-offset-2 hover:text-pine2"
              >
                {l.label}
              </button>
            ))}
          </li>
        ))}
      </ul>
      <button
        onClick={onCta}
        disabled={!onCta || busy}
        className={`mt-6 w-full py-3 rounded-xl font-bold text-sm transition-colors disabled:opacity-60 ${
          highlight
            ? "bg-ember text-white hover:bg-ember2"
            : "bg-pine text-white hover:bg-pine2"
        }`}
      >
        {busy ? "..." : cta}
      </button>
    </div>
  );
}
