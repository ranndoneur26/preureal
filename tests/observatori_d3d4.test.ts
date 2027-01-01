/**
 * Observatori Personal del Lloguer — D3 (límits 10/10/5 confirmats) + D4 (correu:
 * sandbox + canal in-app desplegat independent del provider).
 *
 * Suite aïllada i SENSE BD (mateix patró que observatori_f2): funcions pures de
 * lib/plans (observatoriAccess amb comparacioMax) i lib/observatori (helpers de
 * notificacions), més comprovacions de fitxer que el que D3/D4 prometen és al
 * codi real: topall a /api/favorites, canal dual al cron d'alertes, ruta de
 * notificacions registrada al dispatcher i missatge de límit a l'estrella del
 * mapa. El que necessita BD/servidor (403 real, PATCH marca llegides) va al QA
 * navegador de la fase.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS, observatoriAccess } from "../src/lib/plans";
import {
  notifTitle, notificationIdempotencyKey, parseNotificationPayload,
  OBS_NOTIF_KINDS,
} from "../src/lib/observatori";

const readSrc = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("D3 — límits confirmats 10/10/5, res publicat no canvia", () => {
  test("PRO: 10 zones / 10 vivendes / 5 municipis de comparació (PRD, D3 confirmada)", () => {
    const f = PLANS.PRO.features;
    expect(f.observatori).toBe(true);
    expect(f.obsZonesMax).toBe(10);
    expect(f.obsVivendesMax).toBe(10);
    expect(f.obsComparacioMax).toBe(5);
    expect(observatoriAccess(PLANS.PRO.features)).toEqual({
      allowed: true, zonesMax: 10, vivendesMax: 10, comparacioMax: 5,
    });
  });

  test("FREE i PREMIUM: sense Observatori, però amb els límits a zero (no negatives)", () => {
    for (const cfg of [PLANS.FREE, PLANS.PREMIUM]) {
      const a = observatoriAccess(cfg.features);
      expect(a.allowed).toBe(false);
      expect(a.zonesMax).toBe(0);
      expect(a.vivendesMax).toBe(0);
      expect(a.comparacioMax).toBe(0);
    }
  });

  test("red lines: el comparador publicat (6 entitats) i els preus/quotes QUEDEN intactes", () => {
    // D3 només afegeix obsComparacioMax (Comparació de l'Observatori, F3):
    // comparatorMax és el comparador PUBLICAT i no es toca.
    expect(PLANS.FREE.comparatorMax).toBe(2);
    expect(PLANS.PREMIUM.comparatorMax).toBe(6);
    expect(PLANS.PRO.comparatorMax).toBe(6);
    expect(PLANS.PREMIUM.priceEur).toBe(8.99);
    expect(PLANS.PRO.priceEur).toBe(24.99);
    // l'estrella del mapa segueix sent Premium il·limitada (feature preferits,
    // sense cap límit nou per a qui NO té features.observatori)
    expect(PLANS.PREMIUM.features.preferits).toBe(true);
    expect(PLANS.PREMIUM.features.observatori).toBe(false);
  });

  test("observatoriAccess: l'admin pot reconfigurar via PlanSetting (merge) amb fallback defensiu", () => {
    const merged = { ...PLANS.PRO.features, ...JSON.parse('{"obsZonesMax": 8, "obsComparacioMax": 3}') };
    expect(observatoriAccess(merged)).toEqual({ allowed: true, zonesMax: 8, vivendesMax: 10, comparacioMax: 3 });
    const boig = { ...PLANS.PRO.features, obsComparacioMax: "cinc" as unknown as number };
    expect(observatoriAccess(boig).comparacioMax).toBe(5); // fallback al default del PRD
    // obrir l'Observatori a Premium des de l'admin hereta els defaults del PRD
    const prem = { ...PLANS.PREMIUM.features, ...JSON.parse('{"observatori": true}') };
    expect(observatoriAccess(prem)).toEqual({ allowed: true, zonesMax: 10, vivendesMax: 10, comparacioMax: 5 });
  });

  test("favorites (D3): el topall s'aplica AL SERVIDOR només amb features.observatori actiu", () => {
    const src = readSrc("../src/app/api/_impl/favorites/route.ts");
    expect(src).toContain("observatoriLimitsForPlan");
    expect(src).toContain("OBS_ZONES_LIMIT");
    expect(src).toContain("OBS_VIVENDES_LIMIT");
    // upsert amable: reintentar un favorit que ja es té no compta plaça nova
    expect(src).toMatch(/if \(!existing\) \{[\s\S]*?count >= max/);
    // el gating publicat de preferits (Premium) queda abans del topall dins del
    // POST: un usuari sense pla rep 403 PLAN_REQUIRED, mai un error de límit
    const post = src.slice(src.indexOf("export async function POST"));
    expect(post.indexOf('planAllows(plan, "preferits")')).toBeLessThan(post.indexOf("obsLimits.allowed"));
  });

  test("MapView (D3): l'estrella tracta el topall amb missatge propi (no error genèric)", () => {
    const src = readSrc("../src/components/views/MapView.tsx");
    expect(src).toContain("OBS_ZONES_LIMIT");
    expect(src).toContain("OBS_VIVENDES_LIMIT");
    expect(src).toContain('favState === "limit"');
  });
});

describe("D4 — canal in-app: helpers purs (una sola font de veritat ca/es)", () => {
  test("notifTitle: títol per tipus en ca i es; desconegut → pass-through honest", () => {
    expect(notifTitle("PRICE", "ca")).toBe("Canvi de preu oficial");
    expect(notifTitle("PRICE", "es")).toBe("Cambio de precio oficial");
    expect(notifTitle("TENSE", "ca")).toBe("Zona de mercat tensionada");
    expect(notifTitle("NORMATIVA", "es")).toBe("Normativa actualizada");
    expect(notifTitle("DADES", "ca")).toBe("Dades de mercat actualitzades");
    expect(notifTitle("INFORME", "es")).toBe("Informe mensual listo");
    expect(notifTitle("NOU_TIPUS", "ca")).toBe("NOU_TIPUS");
    for (const k of OBS_NOTIF_KINDS) {
      expect(notifTitle(k, "ca").length).toBeGreaterThan(0);
      expect(notifTitle(k, "es").length).toBeGreaterThan(0);
    }
  });

  test("notificationIdempotencyKey: usuari+entitat+tipus+període disparador (determinista)", () => {
    expect(notificationIdempotencyKey("u1", "MUNI:080193", "PRICE", "2025"))
      .toBe("obsnotif:u1:MUNI:080193:PRICE:2025");
    // el mateix fet amb altre període és una notificació NOVA (clau diferent)
    expect(notificationIdempotencyKey("u1", "MUNI:080193", "PRICE", "2026"))
      .not.toBe(notificationIdempotencyKey("u1", "MUNI:080193", "PRICE", "2025"));
    // dos usuaris amb el mateix fet tenen claus diferents (mai col·lisions)
    expect(notificationIdempotencyKey("u1", "MUNI:080193", "TENSE", "DOGC 19-10-2026#1"))
      .not.toBe(notificationIdempotencyKey("u2", "MUNI:080193", "TENSE", "DOGC 19-10-2026#1"));
  });

  test("parseNotificationPayload: JSON vàlid, corrupte, buit i sense títol (fallback)", () => {
    expect(parseNotificationPayload('{"title":"Títol","detail":"Detall"}')).toEqual({ title: "Títol", detail: "Detall" });
    expect(parseNotificationPayload("no sóc json", "Fallback")).toEqual({ title: "Fallback", detail: null });
    expect(parseNotificationPayload(null, "Fallback")).toEqual({ title: "Fallback", detail: null });
    expect(parseNotificationPayload("{}", "Fallback")).toEqual({ title: "Fallback", detail: null });
    expect(parseNotificationPayload('{"detail":"sense títol"}', "Fallback")).toEqual({ title: "Fallback", detail: "sense títol" });
    expect(parseNotificationPayload('{"title":"   ","detail":"x"}', "Fallback")).toEqual({ title: "Fallback", detail: "x" });
  });
});

describe("D4 — canal dual al cron i ruta de notificacions (comprovacions de fitxer)", () => {
  test("cron/alertes: escriu UserNotification per fet amb la idempotència compartida", () => {
    const src = readSrc("../src/app/api/_impl/cron/alertes/route.ts");
    expect(src).toContain("notifs.push");
    expect(src).toContain("db.userNotification");
    expect(src).toContain("notificationIdempotencyKey(u.id, n.entityKey, n.kind, n.period)");
    expect(src).toContain("notificacionsInApp");
    // el correu i la notificació neixen del MATEIX fet (PriceAlertLog created)
    expect(src).toMatch(/if \(created\) \{[\s\S]*?entries\.push/);
    // el canal in-app NO depèn del provider de correu (decisió D4: sandbox ok)
    expect(src.indexOf("for (const n of notifs)")).toBeLessThan(src.indexOf("if (entries.length > 0)"));
  });

  test("dispatcher: la ruta de notificacions registrada (patró _impl autogenerat)", () => {
    const dispatcher = readSrc("../src/app/api/[[...path]]/route.ts");
    expect(dispatcher).toContain('{ seg: ["observatori", "notificacions"], h: h_observatori_notificacions }');
  });

  test("ruta notificacions: gating Pro + PATCH on where userId (aïllament PRD §12)", () => {
    const src = readSrc("../src/app/api/_impl/observatori/notificacions/route.ts");
    expect(src).toContain("requireVerifiedUser");
    expect(src).toContain("observatoriLimitsForPlan");
    expect(src).toContain("PLAN_REQUIRED");
    expect(src).toMatch(/where: \{ userId: (user|g\.user!\.id)/);
  });

  test("RGPD: l'eliminació del compte esborra també les notificacions (v87 + D4)", () => {
    const src = readSrc("../src/app/api/_impl/account/route.ts");
    expect(src).toContain("userNotification.deleteMany");
    expect(src).toContain("monthlyReport.deleteMany");
  });
});
