-- Observatori Personal del Lloguer — FASE 2 (decisions D1+D2 APROVADES per Marc).
-- D2, literal de l'informe de Fase 1: «només dues taules noves (UserNotification
-- i MonthlyReport), sense tocar cap taula existent». Aquesta migració és 100%
-- ADDITIVA: cap DROP, cap ALTER sobre taules vives, cap canvi de defaults ni
-- índexos existents (el drift d'índexos renombrats de migracions antigues NO es
-- toca aquí: pertany a les seves migracions originals).
--
--   UserNotification — canal IN-APP de l'Observatori (PRD §7). El cron
--     /api/cron/alertes hi escriurà (F4) exactament el MATEIX fet detectat que
--     avui només va per correu: una detecció → un correu + una notificació,
--     mai dobles. Idempotència: idempotencyKey ÚNIC (mateix patró que EmailLog
--     i PriceAlertLog). payload TEXT amb JSON redactat (mai tokens vius, RGPD),
--     mateixa convenció String-JSON que PlanSetting.features.
--   MonthlyReport — un informe mensual per usuari (PRD §8; F5 el generarà amb
--     el motor PDF existent). Únic per usuari+període: regenerar un mes mai
--     crea fileres dobles. status inclou SENSE_NOVETATS explícit (regla del
--     PRD: mai farciment inventat).
--
-- RGPD: FKs amb ON DELETE RESTRICT ON UPDATE CASCADE (mateix comportament que
-- Favorite/PasskeyCredential de l'schema); el flux d'eliminació de compte
-- (account DELETE) ja esborra explícitament les taules d'usuari dins la seva
-- transacció — s'hi afegeixen aquestes dues al mateix $transaction (fitxer de
-- la ruta, canvi de 2 línies, sense tocar cap taula viva).

-- 0) Taula "UserNotification" — canal in-app (F4 l'omplirà; F2 la crea per D2).
CREATE TABLE IF NOT EXISTS "UserNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entityKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" TEXT NOT NULL DEFAULT '{}',
    "url" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserNotification_pkey" PRIMARY KEY ("id")
);

-- una fila per fet detectat, mai dobles notificacions
CREATE UNIQUE INDEX IF NOT EXISTS "UserNotification_idempotencyKey_key" ON "UserNotification"("idempotencyKey");

-- feed d'activitat del hub (les últimes notificacions de l'usuari)
CREATE INDEX IF NOT EXISTS "UserNotification_userId_createdAt_idx" ON "UserNotification"("userId", "createdAt");

-- 1) Taula "MonthlyReport" — informe mensual personalitzat (F5 el generarà).
CREATE TABLE IF NOT EXISTS "MonthlyReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "summaryJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonthlyReport_pkey" PRIMARY KEY ("id")
);

-- un informe per usuari i mes (histórico conservable sense dobles)
CREATE UNIQUE INDEX IF NOT EXISTS "MonthlyReport_userId_period_key" ON "MonthlyReport"("userId", "period");

CREATE INDEX IF NOT EXISTS "MonthlyReport_userId_idx" ON "MonthlyReport"("userId");

-- 2) Integritat referencial (mateix patró RESTRICT que Favorite/PasskeyCredential)
ALTER TABLE "UserNotification" ADD CONSTRAINT "UserNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MonthlyReport" ADD CONSTRAINT "MonthlyReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
