import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { db } from "@/lib/db";

/**
 * GET /api/health — estat de l'aplicació, la BASE DE DADES (Fase 4.2) i les
 * integracions externes. Visible al panell d'administració.
 *
 * v75 — autodiagnòstic d'enviament d'email: afegint ?email_probe=<CRON_SECRET>
 * (el mateix secret dels crons de vercel.json) la resposta inclou un camp
 * «emailProbe» amb una prova REAL contra l'API de Resend: clau vàlida o no,
 * domini verificat, remitent efectiu (MAIL_FROM) i el missatge d'error literal
 * de Resend si el enviament falla. Sense aquest paràmetre la resposta és
 * IDÈNTICA a la d'abans (canari, uptime, monitors). No retorna mai la clau ni
 * secrets; el destinatari de la prova és el propi remitent (self-send).
 */

/** comparació en temps constant del token de sondatge */
function probeTokenOk(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Sondatge real del canal d'enviament (només amb CRON_SECRET). Fa 1 enviament
 * de prova al propi remitent i, si la clau té permís de lectura, consulta
 * l'estat de verificació dels dominis. Mai retorna la clau.
 */
async function emailDeepProbe(): Promise<Record<string, unknown>> {
  const key = process.env.RESEND_API_KEY || "";
  const mailFromEnv = process.env.MAIL_FROM || "";
  const from = mailFromEnv || "Preureal <onboarding@resend.dev>";
  const m = from.match(/<([^>]+)>/);
  const fromAddr = (m ? m[1] : from).trim();
  const fromDomain = fromAddr.includes("@") ? fromAddr.split("@")[1] : "(sense domini)";
  const base: Record<string, unknown> = {
    provider: key ? "resend" : "sandbox",
    fromAddress: fromAddr,
    fromDomain,
    mailFromConfigured: !!mailFromEnv,
  };
  if (!key) {
    return {
      ...base,
      send: { ok: false, problem: "RESEND_API_KEY no configurada en aquest entorn de Vercel" },
      conclusio: "Afegeix RESEND_API_KEY i fes Redeploy",
    };
  }

  // 1) enviament real a la pròpia adreça del remitent (self-send inofensiu:
  //    si l'adreça no té bústia, Resend l'accepta i el rebot queda al seu log)
  let send: Record<string, unknown>;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [fromAddr],
        subject: "[PreuReal] autodiagnòstic d'enviament",
        html: "<p>Correu de prova generat per l'autodiagnòstic de preureal.com. Pots ignorar-lo.</p>",
      }),
      signal: AbortSignal.timeout(9000),
    });
    const text = await r.text();
    let msg = "";
    try {
      const j = JSON.parse(text);
      msg = String(j?.message || j?.name || "");
    } catch {
      msg = text.slice(0, 200);
    }
    send = { ok: r.ok, status: r.status, error: r.ok ? null : msg.slice(0, 300) };
  } catch (e: any) {
    send = { ok: false, status: null, error: String(e?.message || e).slice(0, 300) };
  }

  // 2) estat del domini a Resend (best-effort: claus «sending access» restringides
  //    no poden llistar dominis i rebran 403 — no és un error de la clau d'enviar)
  let domains: unknown = null;
  try {
    const r = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(9000),
    });
    const text = await r.text();
    try {
      const j = JSON.parse(text);
      domains = Array.isArray(j?.data)
        ? j.data.map((d: any) => ({ name: d.name, status: d.status }))
        : { note: `GET /domains → HTTP ${r.status} (les claus d'enviament restringides no poden llistar dominis)` };
    } catch {
      domains = { note: `GET /domains → HTTP ${r.status}` };
    }
  } catch (e: any) {
    domains = { note: String(e?.message || e).slice(0, 200) };
  }

  return { ...base, send, domains };
}

export async function GET(req: Request) {
  // --- base de dades ---
  let dbStatus: { ok: boolean; latencyMs: number | null; error?: string };
  const t0 = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    dbStatus = { ok: true, latencyMs: Date.now() - t0 };
  } catch (e: any) {
    dbStatus = { ok: false, latencyMs: null, error: String(e?.message || e).slice(0, 200) };
  }

  // Contadors AGREGATS de dades municipals (només recomptes, cap dada
  // sensible): permeten verificar des de fora si el seed municipal ha
  // aterrat a la BD després de sincronitzar des del panell #/admin.
  let municipalities: Record<string, number | string>;
  try {
    const [total, withRent, withComarcaRef] = await Promise.all([
      db.municipality.count(),
      db.municipality.count({ where: { rentLatest: { not: null } } }),
      db.municipality.count({ where: { comarcaRefLatest: { not: null } } }),
    ]);
    municipalities = { total, withRent, withComarcaRef };
  } catch (e: any) {
    municipalities = { error: String(e?.message || e).slice(0, 200) };
  }

  function check(name: string, url: string, timeout = 6000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    return fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "Preureal/1.0" } })
      .then((r) => ({ name, ok: r.ok, status: r.status }))
      .catch((e) => ({ name, ok: false, status: String(e?.message || e) }))
      .finally(() => clearTimeout(t));
  }

  const [icgc] = await Promise.all([
    check("ICGC API Territorial", "https://api.icgc.cat/territorial/collections"),
  ]);

  // Catastro: prova REAL del servei viu (fix 2026-11-11). El servei WCF antic
  // COVCCatastro.svc/Consulta_DNPPC va ser retirat per la D.G. del Catastro
  // (404 global, WSDL inclòs); el substitut és OVCCallejero.asmx /
  // Consulta_DNPRC (Provincia + Municipio + RC, any al camp <debi><ant>).
  // RC de prova: parcel·la real de Carrer de Sants 10, Barcelona (any 1900).
  let catastro: { name: string; ok: boolean; status: string | number };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch(
      "https://ovc.catastro.meh.es/ovcservweb/OVCSWLocalizacionRC/OVCCallejero.asmx/Consulta_DNPRC?Provincia=BARCELONA&Municipio=BARCELONA&RC=8110708DF2881A",
      { signal: ctrl.signal, headers: { "User-Agent": "Preureal/1.0" }, cache: "no-store" }
    ).finally(() => clearTimeout(t));
    const text = r.ok ? await r.text() : "";
    // ok només si el servei respon XML vàlid sense <err> (errors de negoci
    // arriben amb HTTP 200; un 200 buit no seria una prova fiable)
    const ok = r.ok && text.includes("<consulta_dnp") && !text.includes("<err>");
    catastro = { name: "Cadastre (any construcció)", ok, status: r.status };
  } catch (e: any) {
    catastro = { name: "Cadastre (any construcció)", ok: false, status: String(e) };
  }

  // ── autodiagnòstic d'email (v75) — només amb ?email_probe=<CRON_SECRET> ──
  let emailProbe: Record<string, unknown> | undefined;
  const probeParam = new URL(req.url).searchParams.get("email_probe") || "";
  if (probeParam) {
    const cronSecret = process.env.CRON_SECRET || "";
    emailProbe = !cronSecret
      ? { ok: false, problem: "CRON_SECRET no configurada al servidor — defineix-la a Vercel (env) per usar el sondatge" }
      : probeTokenOk(probeParam, cronSecret)
        ? await emailDeepProbe()
        : { ok: false, problem: "token incorrecte" };
  }

  return NextResponse.json({
    status: dbStatus.ok ? "ok" : "degraded",
    database: { ...dbStatus, provider: "postgresql" },
    municipalities,
    integrations: {
      icgc,
      catastro,
      stripe: {
        configured: !!process.env.STRIPE_SECRET_KEY,
        demoCheckout: process.env.DEMO_CHECKOUT === "true",
      },
      email: { provider: process.env.RESEND_API_KEY ? "resend" : "sandbox" },
      google: { configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) },
    },
    time: new Date().toISOString(),
    ...(emailProbe ? { emailProbe } : {}),
  });
}
