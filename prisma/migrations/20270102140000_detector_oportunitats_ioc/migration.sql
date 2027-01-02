-- v93 — Detector d'Oportunitats de Captació per Municipi (mòdul PRO).
--
-- Migració ADDITIVA: cap taula existent no es toca (cap DROP, cap ALTER, cap
-- canvi d'índexos ni defaults). Decisions D1–D4 de l'audit de FASE 0
-- aprovades per Marc el 2027-01-02 («todas»): taxonomia A–F 25/25/15/15/10/10,
-- sèrie de flux 2007–2025 per a B (D2), DUES TAULES NOVES (D3) i radar amb
-- cercles + GeoJSON per interacció (D4, sense cap canvi de BD).
--
--   OpportunityScore — resultats del PRECÀLCUL de l'IOC 0–100. Únic per
--     (municipi, període, metodologia): el recàlcul fa upsert idempotent i
--     l'historial de períodes es conserva. Cada fila congela weightsUsed i
--     methodologyVersion (els canvis de config de l'admin NO són retroactius).
--     municipalityCode és un enllaç LÒGIC amb Municipality.code, sense FK
--     física — mateixa convenció que StatObservation i RentalShareObservation.
--
--   OpportunityConfig — UNA fila activa amb pesos A–F (validats: sumen 100),
--     llindars de bandes i mínims de confiança/coberta/contractes.
--
-- El motor (src/lib/oportunitat-ioc.ts) és PUR i no escriu res: qui escriu aquí
-- és el recàlcul (admin/recalc + scripts/update_all.sh), mai cap visita.

CREATE TABLE "OpportunityScore" (
    "id" TEXT NOT NULL,
    "municipalityCode" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "ioc" DOUBLE PRECISION,
    "iocA" DOUBLE PRECISION,
    "iocB" DOUBLE PRECISION,
    "iocC" DOUBLE PRECISION,
    "iocD" DOUBLE PRECISION,
    "iocE" DOUBLE PRECISION,
    "iocF" DOUBLE PRECISION,
    "weightsUsed" TEXT NOT NULL,
    "coverageW" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "dataStatus" TEXT NOT NULL,
    "band" TEXT,
    "resultJson" TEXT NOT NULL,
    "methodologyVersion" TEXT NOT NULL DEFAULT '1.0',
    "runId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpportunityScore_pkey" PRIMARY KEY ("id")
);

-- Unique index per defecte PRISMA: nom, taula i columnes exactes.
CREATE UNIQUE INDEX "OpportunityScore_municipalityCode_period_methodologyVersion_key"
    ON "OpportunityScore"("municipalityCode", "period", "methodologyVersion");

CREATE INDEX "OpportunityScore_period_ioc_idx" ON "OpportunityScore"("period", "ioc");
CREATE INDEX "OpportunityScore_band_idx" ON "OpportunityScore"("band");
CREATE INDEX "OpportunityScore_dataStatus_idx" ON "OpportunityScore"("dataStatus");
CREATE INDEX "OpportunityScore_municipalityCode_idx" ON "OpportunityScore"("municipalityCode");

CREATE TABLE "OpportunityConfig" (
    "id" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "weights" TEXT NOT NULL,
    "thresholds" TEXT NOT NULL,
    "minConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "minCoverage" DOUBLE PRECISION NOT NULL DEFAULT 75,
    "minContracts" INTEGER NOT NULL DEFAULT 10,
    "methodologyVersion" TEXT NOT NULL DEFAULT '1.0',
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpportunityConfig_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OpportunityConfig_active_idx" ON "OpportunityConfig"("active");
