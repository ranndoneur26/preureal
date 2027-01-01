-- Preureal — v91 · UNIFICACIÓ DE PLANS: Free + Pro Agents (desaparició de Premium)
-- Prompt maestro aprobado por Marc 2027-01-02 («adelante con las decisiones,
-- la Fase Free mantener 7 dias, reactivar PDFedifici»).
--
-- Estrategia B de la auditoría (FASE 1, aprobada): migración puntual,
-- reversible y documentada. CERO cambios de esquema, cero tablas nuevas,
-- cero toques destructivos — solo TRES sentencias de datos idempotentes:
--
--   1) INSERT de auditoría (id fijo 'migration-v91-unificacio-plans'): captura
--      CUÁNTOS usuarios Premium se migran y SUS IDs (json_agg) ANTES del
--      UPDATE — es lo que hace la migración genuinamente REVERSIBLE (el
--      rollback solo devuelve a PREMIUM a los que lo eran, nunca toca a los
--      PRO de siempre). ON CONFLICT implícito por guard NOT EXISTS: reejecutar
--      la migración es un no-op.
--   2) UPDATE "User" SET plan='PRO' WHERE plan='PREMIUM' — los usuarios
--      Premium pasan a Pro Agents conservando TODO (Pro ya era un superconjunto
--      de Premium: «Todo el de Premium» era su primer bullet publicado) y su
--      precio de suscripción (las filas de Subscription NO se tocan: su campo
--      plan es histórico y las renovaciones derivan PRO vía planFromPriceId,
--      que ahora mapea TODOS los price IDs —incluido el Premium 8,99— a PRO).
--   3) UPDATE "PlanSetting" fila PRO: merge aditivo jsonb "pdfEdifici": true —
--      REACTIVACIÓN explícita pedida por Marc. En producción esta fila tenía
--      pdfEdifici=false (sobrescritura sobre el default true del código).
--
-- La fila PREMIUM de PlanSetting NO se toca ni se borra: queda ARCHIVADA como
-- registro histórico (la app de 2 planes ya no la lee: getPlanSettings solo
-- construye FREE y PRO). La fila FREE no se toca (historial TTL 7 días tal
-- cual, decisión de Marc). Subscription.plan y SubscriptionUsage tampoco.
--
-- RED LINES QUE AQUESTA MIGRACIÓ NO TOCA:
--   · Esquema (ni una DDL: esto es 100% datos, lo que exige el prompt maestro).
--   · Stripe: ni un price ID, ni una suscripción, ni un cobro. Los suscriptores
--     de Pro mantienen 24,99 € (fidelidad); los Premium migrados mantienen
--     8,99 € hasta que acepten explícitamente las condiciones nuevas.
--   · RGPD: nada personal se crea ni se elimina; el Event de auditoría solo
--     guarda IDs internos (no emails).

-- 1) Auditoría con los IDs migrados (ANTES del UPDATE) — idempotente por guard
INSERT INTO "Event" ("id", "type", "userId", "meta", "createdAt")
SELECT
  'migration-v91-unificacio-plans',
  'PLAN_MIGRATION',
  NULL,
  json_build_object(
    'from', 'PREMIUM',
    'to', 'PRO',
    'note', 'unificacio de plans v91: Premium desapareix, PRO = Pro Agents; pdfEdifici reactivat a PlanSetting',
    'count', (SELECT count(*) FROM "User" WHERE "plan" = 'PREMIUM'),
    'ids', COALESCE((SELECT json_agg("id") FROM "User" WHERE "plan" = 'PREMIUM'), '[]'::json)
  ),
  now()
WHERE NOT EXISTS (SELECT 1 FROM "Event" WHERE "id" = 'migration-v91-unificacio-plans');

-- 2) Usuarios Premium → PRO (conservan acceso, quota y su precio de Stripe)
UPDATE "User" SET "plan" = 'PRO' WHERE "plan" = 'PREMIUM';

-- 3) Reactivación de los informes de edificio para PRO (decisión de Marc)
UPDATE "PlanSetting"
SET "features" = (COALESCE(NULLIF("features", ''), '{}')::jsonb || '{"pdfEdifici": true}'::jsonb)::text
WHERE "plan" = 'PRO';

-- ROLLBACK documentado (NUNCA automático; solo los IDs capturados en el Event):
--   UPDATE "User" SET "plan" = 'PREMIUM'
--     WHERE "id" IN (SELECT jsonb_array_elements_text((meta::jsonb)->'ids')
--                   FROM "Event" WHERE "id" = 'migration-v91-unificacio-plans');
--   UPDATE "PlanSetting" SET "features" = (("features")::jsonb - 'pdfEdifici')::text
--     WHERE "plan" = 'PRO';
--   DELETE FROM "Event" WHERE "id" = 'migration-v91-unificacio-plans';
-- (Nota: el rollback de usuarios debe ejecutarse solo con la versión de código
--  anterior a v91 desplegada; el código v91 normaliza PREMIUM→PRO en lectura.)
