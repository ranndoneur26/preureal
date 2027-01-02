// Autogenerat per scripts/gen_api_dispatcher.py — NO editar a mà.
//
// Un ÚNIC serverless function (catch-all) enruta totes les rutes de l'API
// (limit de 12 functions del pla Hobby de Vercel; l'app en té ~45).
// Els handlers reals viuen a src/app/api/_impl/**/route.ts sense canvis;
// /api/health i /api/stripe/webhook segueixen sent funcions pròpies.
import { NextResponse, type NextRequest } from "next/server";

import * as h_account from "../_impl/account/route";
import * as h_account_activity from "../_impl/account/activity/route";
import * as h_account_export from "../_impl/account/export/route";
import * as h_admin_audit from "../_impl/admin/audit/route";
import * as h_admin_backfill_slugs from "../_impl/admin/backfill-slugs/route";
import * as h_admin_bootstrap from "../_impl/admin/bootstrap/route";
import * as h_admin_datos_fuentes from "../_impl/admin/datos-fuentes/route";
import * as h_admin_emails from "../_impl/admin/emails/route";
import * as h_admin_export_csv from "../_impl/admin/export-csv/route";
import * as h_admin_import from "../_impl/admin/import/route";
import * as h_admin_import_demografia from "../_impl/admin/import-demografia/route";
import * as h_admin_import_ine from "../_impl/admin/import-ine/route";
import * as h_admin_import_rental_share from "../_impl/admin/import-rental-share/route";
import * as h_admin_imports from "../_impl/admin/imports/route";
import * as h_admin_oportunitats from "../_impl/admin/oportunitats/route";
import * as h_admin_oportunitats_recalc from "../_impl/admin/oportunitats/recalc/route";
import * as h_admin_plan_settings from "../_impl/admin/plan-settings/route";
import * as h_admin_reports from "../_impl/admin/reports/route";
import * as h_admin_seed_aid from "../_impl/admin/seed-aid/route";
import * as h_admin_seed_municipalities from "../_impl/admin/seed-municipalities/route";
import * as h_admin_stats from "../_impl/admin/stats/route";
import * as h_admin_users from "../_impl/admin/users/route";
import * as h_aid from "../_impl/aid/route";
import * as h_alertes from "../_impl/alertes/route";
import * as h_analitza from "../_impl/analitza/route";
import * as h_analitza_serveis from "../_impl/analitza/serveis/route";
import * as h_auth_2fa_disable from "../_impl/auth/2fa/disable/route";
import * as h_auth_2fa_enable from "../_impl/auth/2fa/enable/route";
import * as h_auth_2fa_recovery from "../_impl/auth/2fa/recovery/route";
import * as h_auth_2fa_setup from "../_impl/auth/2fa/setup/route";
import * as h_auth_2fa_verify from "../_impl/auth/2fa/verify/route";
import * as h_auth_change_password from "../_impl/auth/change-password/route";
import * as h_auth_google from "../_impl/auth/google/route";
import * as h_auth_google_callback from "../_impl/auth/google/callback/route";
import * as h_auth_google_status from "../_impl/auth/google/status/route";
import * as h_auth_login from "../_impl/auth/login/route";
import * as h_auth_logout from "../_impl/auth/logout/route";
import * as h_auth_magic_link from "../_impl/auth/magic-link/route";
import * as h_auth_magic_link_consume from "../_impl/auth/magic-link/consume/route";
import * as h_auth_me from "../_impl/auth/me/route";
import * as h_auth_passkeys from "../_impl/auth/passkeys/route";
import * as h_auth_passkeys_auth_options from "../_impl/auth/passkeys/auth-options/route";
import * as h_auth_passkeys_auth_verify from "../_impl/auth/passkeys/auth-verify/route";
import * as h_auth_passkeys_delete from "../_impl/auth/passkeys/delete/route";
import * as h_auth_passkeys_register from "../_impl/auth/passkeys/register/route";
import * as h_auth_passkeys_register_options from "../_impl/auth/passkeys/register-options/route";
import * as h_auth_password_reset from "../_impl/auth/password-reset/route";
import * as h_auth_password_reset_confirm from "../_impl/auth/password-reset/confirm/route";
import * as h_auth_register from "../_impl/auth/register/route";
import * as h_auth_sessions_revoke_all from "../_impl/auth/sessions/revoke-all/route";
import * as h_auth_verify from "../_impl/auth/verify/route";
import * as h_billing_history from "../_impl/billing/history/route";
import * as h_buildings from "../_impl/buildings/route";
import * as h_comparator from "../_impl/comparator/route";
import * as h_comparator_export from "../_impl/comparator/export/route";
import * as h_comparisons from "../_impl/comparisons/route";
import * as h_cron_alertes from "../_impl/cron/alertes/route";
import * as h_cron_demografia from "../_impl/cron/demografia/route";
import * as h_cron_emails from "../_impl/cron/emails/route";
import * as h_cron_entorn from "../_impl/cron/entorn/route";
import * as h_cron_history_ttl from "../_impl/cron/history-ttl/route";
import * as h_cron_ine from "../_impl/cron/ine/route";
import * as h_cron_observatori_informes from "../_impl/cron/observatori-informes/route";
import * as h_cron_rental_share from "../_impl/cron/rental-share/route";
import * as h_email_status from "../_impl/email-status/route";
import * as h_estima from "../_impl/estima/route";
import * as h_events from "../_impl/events/route";
import * as h_export_dataset from "../_impl/export/dataset/route";
import * as h_favorites from "../_impl/favorites/route";
import * as h_geo_edifici from "../_impl/geo/edifici/route";
import * as h_geo_illes from "../_impl/geo/illes/route";
import * as h_geocode from "../_impl/geocode/route";
import * as h_history from "../_impl/history/route";
import * as h_indicators_status from "../_impl/indicators/status/route";
import * as h_ine_status from "../_impl/ine/status/route";
import * as h_lookup from "../_impl/lookup/route";
import * as h_lookup_refcat from "../_impl/lookup-refcat/route";
import * as h_municipalities from "../_impl/municipalities/route";
import * as h_observatori from "../_impl/observatori/route";
import * as h_observatori_informes from "../_impl/observatori/informes/route";
import * as h_observatori_notificacions from "../_impl/observatori/notificacions/route";
import * as h_observatori_vivendes from "../_impl/observatori/vivendes/route";
import * as h_observatori_zones from "../_impl/observatori/zones/route";
import * as h_oportunitats from "../_impl/oportunitats/route";
import * as h_oportunitats_comparador from "../_impl/oportunitats/comparador/route";
import * as h_oportunitats_informe from "../_impl/oportunitats/informe/route";
import * as h_oportunitats_ranking from "../_impl/oportunitats/ranking/route";
import * as h_plans from "../_impl/plans/route";
import * as h_provenance from "../_impl/provenance/route";
import * as h_rental_share from "../_impl/rental-share/route";
import * as h_rental_share_ranking from "../_impl/rental-share/ranking/route";
import * as h_reports from "../_impl/reports/route";
import * as h_reports_pdf from "../_impl/reports/pdf/route";
import * as h_reports_shop_catalog from "../_impl/reports/shop/catalog/route";
import * as h_reports_shop_checkout from "../_impl/reports/shop/checkout/route";
import * as h_reports_shop_download from "../_impl/reports/shop/download/route";
import * as h_reports_shop_return from "../_impl/reports/shop/return/route";
import * as h_reports_summary from "../_impl/reports/summary/route";
import * as h_root from "../_impl/root/route";
import * as h_simulador from "../_impl/simulador/route";
import * as h_stripe_checkout from "../_impl/stripe/checkout/route";
import * as h_stripe_demo from "../_impl/stripe/demo/route";
import * as h_stripe_portal from "../_impl/stripe/portal/route";
import * as h_stripe_return from "../_impl/stripe/return/route";
import * as h_subscription from "../_impl/subscription/route";
import * as h_subscription_cancel from "../_impl/subscription/cancel/route";
import * as h_subscription_change from "../_impl/subscription/change/route";
import * as h_subscription_reactivate from "../_impl/subscription/reactivate/route";
import * as h_valuation from "../_impl/valuation/route";
import * as h_zones from "../_impl/zones/route";
import * as h_analisi_muni_code from "../_impl/analisi/muni/[code]/route";
import * as h_buildings_id from "../_impl/buildings/[id]/route";
import * as h_demografia_muni_code from "../_impl/demografia/muni/[code]/route";
import * as h_entorn_id from "../_impl/entorn/[id]/route";
import * as h_export_code from "../_impl/export/[code]/route";
import * as h_indicators_muni_code from "../_impl/indicators/muni/[code]/route";
import * as h_municipalities_code from "../_impl/municipalities/[code]/route";
import * as h_normativa_code from "../_impl/normativa/[code]/route";
import * as h_oportunitats_muni_code from "../_impl/oportunitats/muni/[code]/route";

type Ctx = { params: Promise<Record<string, string>> };
type Handler = (req: NextRequest, ctx: Ctx) => Promise<Response> | Response;

const TABLE: Array<{ seg: string[]; h: Record<string, Handler | unknown> }> = [
  { seg: ["account"], h: h_account },
  { seg: ["account", "activity"], h: h_account_activity },
  { seg: ["account", "export"], h: h_account_export },
  { seg: ["admin", "audit"], h: h_admin_audit },
  { seg: ["admin", "backfill-slugs"], h: h_admin_backfill_slugs },
  { seg: ["admin", "bootstrap"], h: h_admin_bootstrap },
  { seg: ["admin", "datos-fuentes"], h: h_admin_datos_fuentes },
  { seg: ["admin", "emails"], h: h_admin_emails },
  { seg: ["admin", "export-csv"], h: h_admin_export_csv },
  { seg: ["admin", "import"], h: h_admin_import },
  { seg: ["admin", "import-demografia"], h: h_admin_import_demografia },
  { seg: ["admin", "import-ine"], h: h_admin_import_ine },
  { seg: ["admin", "import-rental-share"], h: h_admin_import_rental_share },
  { seg: ["admin", "imports"], h: h_admin_imports },
  { seg: ["admin", "oportunitats"], h: h_admin_oportunitats },
  { seg: ["admin", "oportunitats", "recalc"], h: h_admin_oportunitats_recalc },
  { seg: ["admin", "plan-settings"], h: h_admin_plan_settings },
  { seg: ["admin", "reports"], h: h_admin_reports },
  { seg: ["admin", "seed-aid"], h: h_admin_seed_aid },
  { seg: ["admin", "seed-municipalities"], h: h_admin_seed_municipalities },
  { seg: ["admin", "stats"], h: h_admin_stats },
  { seg: ["admin", "users"], h: h_admin_users },
  { seg: ["aid"], h: h_aid },
  { seg: ["alertes"], h: h_alertes },
  { seg: ["analitza"], h: h_analitza },
  { seg: ["analitza", "serveis"], h: h_analitza_serveis },
  { seg: ["auth", "2fa", "disable"], h: h_auth_2fa_disable },
  { seg: ["auth", "2fa", "enable"], h: h_auth_2fa_enable },
  { seg: ["auth", "2fa", "recovery"], h: h_auth_2fa_recovery },
  { seg: ["auth", "2fa", "setup"], h: h_auth_2fa_setup },
  { seg: ["auth", "2fa", "verify"], h: h_auth_2fa_verify },
  { seg: ["auth", "change-password"], h: h_auth_change_password },
  { seg: ["auth", "google"], h: h_auth_google },
  { seg: ["auth", "google", "callback"], h: h_auth_google_callback },
  { seg: ["auth", "google", "status"], h: h_auth_google_status },
  { seg: ["auth", "login"], h: h_auth_login },
  { seg: ["auth", "logout"], h: h_auth_logout },
  { seg: ["auth", "magic-link"], h: h_auth_magic_link },
  { seg: ["auth", "magic-link", "consume"], h: h_auth_magic_link_consume },
  { seg: ["auth", "me"], h: h_auth_me },
  { seg: ["auth", "passkeys"], h: h_auth_passkeys },
  { seg: ["auth", "passkeys", "auth-options"], h: h_auth_passkeys_auth_options },
  { seg: ["auth", "passkeys", "auth-verify"], h: h_auth_passkeys_auth_verify },
  { seg: ["auth", "passkeys", "delete"], h: h_auth_passkeys_delete },
  { seg: ["auth", "passkeys", "register"], h: h_auth_passkeys_register },
  { seg: ["auth", "passkeys", "register-options"], h: h_auth_passkeys_register_options },
  { seg: ["auth", "password-reset"], h: h_auth_password_reset },
  { seg: ["auth", "password-reset", "confirm"], h: h_auth_password_reset_confirm },
  { seg: ["auth", "register"], h: h_auth_register },
  { seg: ["auth", "sessions", "revoke-all"], h: h_auth_sessions_revoke_all },
  { seg: ["auth", "verify"], h: h_auth_verify },
  { seg: ["billing", "history"], h: h_billing_history },
  { seg: ["buildings"], h: h_buildings },
  { seg: ["comparator"], h: h_comparator },
  { seg: ["comparator", "export"], h: h_comparator_export },
  { seg: ["comparisons"], h: h_comparisons },
  { seg: ["cron", "alertes"], h: h_cron_alertes },
  { seg: ["cron", "demografia"], h: h_cron_demografia },
  { seg: ["cron", "emails"], h: h_cron_emails },
  { seg: ["cron", "entorn"], h: h_cron_entorn },
  { seg: ["cron", "history-ttl"], h: h_cron_history_ttl },
  { seg: ["cron", "ine"], h: h_cron_ine },
  { seg: ["cron", "observatori-informes"], h: h_cron_observatori_informes },
  { seg: ["cron", "rental-share"], h: h_cron_rental_share },
  { seg: ["email-status"], h: h_email_status },
  { seg: ["estima"], h: h_estima },
  { seg: ["events"], h: h_events },
  { seg: ["export", "dataset"], h: h_export_dataset },
  { seg: ["favorites"], h: h_favorites },
  { seg: ["geo", "edifici"], h: h_geo_edifici },
  { seg: ["geo", "illes"], h: h_geo_illes },
  { seg: ["geocode"], h: h_geocode },
  { seg: ["history"], h: h_history },
  { seg: ["indicators", "status"], h: h_indicators_status },
  { seg: ["ine", "status"], h: h_ine_status },
  { seg: ["lookup"], h: h_lookup },
  { seg: ["lookup-refcat"], h: h_lookup_refcat },
  { seg: ["municipalities"], h: h_municipalities },
  { seg: ["observatori"], h: h_observatori },
  { seg: ["observatori", "informes"], h: h_observatori_informes },
  { seg: ["observatori", "notificacions"], h: h_observatori_notificacions },
  { seg: ["observatori", "vivendes"], h: h_observatori_vivendes },
  { seg: ["observatori", "zones"], h: h_observatori_zones },
  { seg: ["oportunitats"], h: h_oportunitats },
  { seg: ["oportunitats", "comparador"], h: h_oportunitats_comparador },
  { seg: ["oportunitats", "informe"], h: h_oportunitats_informe },
  { seg: ["oportunitats", "ranking"], h: h_oportunitats_ranking },
  { seg: ["plans"], h: h_plans },
  { seg: ["provenance"], h: h_provenance },
  { seg: ["rental-share"], h: h_rental_share },
  { seg: ["rental-share", "ranking"], h: h_rental_share_ranking },
  { seg: ["reports"], h: h_reports },
  { seg: ["reports", "pdf"], h: h_reports_pdf },
  { seg: ["reports", "shop", "catalog"], h: h_reports_shop_catalog },
  { seg: ["reports", "shop", "checkout"], h: h_reports_shop_checkout },
  { seg: ["reports", "shop", "download"], h: h_reports_shop_download },
  { seg: ["reports", "shop", "return"], h: h_reports_shop_return },
  { seg: ["reports", "summary"], h: h_reports_summary },
  { seg: ["root"], h: h_root },
  { seg: ["simulador"], h: h_simulador },
  { seg: ["stripe", "checkout"], h: h_stripe_checkout },
  { seg: ["stripe", "demo"], h: h_stripe_demo },
  { seg: ["stripe", "portal"], h: h_stripe_portal },
  { seg: ["stripe", "return"], h: h_stripe_return },
  { seg: ["subscription"], h: h_subscription },
  { seg: ["subscription", "cancel"], h: h_subscription_cancel },
  { seg: ["subscription", "change"], h: h_subscription_change },
  { seg: ["subscription", "reactivate"], h: h_subscription_reactivate },
  { seg: ["valuation"], h: h_valuation },
  { seg: ["zones"], h: h_zones },
  { seg: ["analisi", "muni", ":code"], h: h_analisi_muni_code },
  { seg: ["buildings", ":id"], h: h_buildings_id },
  { seg: ["demografia", "muni", ":code"], h: h_demografia_muni_code },
  { seg: ["entorn", ":id"], h: h_entorn_id },
  { seg: ["export", ":code"], h: h_export_code },
  { seg: ["indicators", "muni", ":code"], h: h_indicators_muni_code },
  { seg: ["municipalities", ":code"], h: h_municipalities_code },
  { seg: ["normativa", ":code"], h: h_normativa_code },
  { seg: ["oportunitats", "muni", ":code"], h: h_oportunitats_muni_code },
];

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type Method = (typeof METHODS)[number];

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

async function dispatch(req: NextRequest, method: Method, parts: string[]): Promise<Response> {
  for (const r of TABLE) {
    if (r.seg.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < r.seg.length; i++) {
      const s = r.seg[i];
      const got = safeDecode(parts[i]);
      if (s.startsWith(":")) {
        params[s.slice(1)] = got;
      } else if (s !== got) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const fn = r.h[method] as Handler | undefined;
    if (!fn) {
      return NextResponse.json({ error: "method_not_allowed" }, { status: 405 });
    }
    return fn(req, { params: Promise.resolve(params) });
  }
  return NextResponse.json({ error: "not_found" }, { status: 404 });
}

async function handle(
  req: NextRequest,
  method: Method,
  ctx: { params: Promise<{ path?: string[] }> }
): Promise<Response> {
  const { path } = await ctx.params;
  return dispatch(req, method, path ?? []);
}

// v41.1 — límit de temps explícit de la funció única (route segment config:
// només val si s'exporta AQUÍ, no als _impl). Sense aquest export, Vercel
// aplica el límit per defecte i els passos llargs (sembrat inicial del cron
// rental-share) moren sense respondre mai el JSON final.
export const maxDuration = 60;

export const GET = (req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) =>
  handle(req, "GET", ctx);
export const POST = (req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) =>
  handle(req, "POST", ctx);
export const PUT = (req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) =>
  handle(req, "PUT", ctx);
export const PATCH = (req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) =>
  handle(req, "PATCH", ctx);
export const DELETE = (req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) =>
  handle(req, "DELETE", ctx);
