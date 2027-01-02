# FASE 0 — AUDITORÍA
## «Detector de Oportunidades de Captación por Municipio» (módulo PRO — Inteligencia comercial)

**Versión del informe:** 1.0 · **Fecha:** 2027-01-02 · **Estado:** PENDIENTE DE VALIDACIÓN (gate bloqueante — sin código de producción hasta visto bueno explícito del propietario)

**Base auditada:** rama `main` @ `6df431d` (v92 · Simulador de inversión inmobiliaria), árbol de trabajo limpio.

**Método:** lectura directa del código y los tests reales del repo; sondeo SQL de SOLO LECTURA contra el PostgreSQL local del sandbox recargado con el seed real de los 947 municipios (`scripts/seed_municipis_pglocal.ts`, datos Incasòl/DOGC de producción); consulta de los probes públicos de producción (`www.preureal.com/api/indicators/status`, `/api/rental-share*`) el 2027-01-02. Script de sondeo conservado en `scripts/auditoria_fase0_detector_pg.ts` (reproducible). **Cero escrituras, cero DDL.**

---

## 0. Advertencia previa de interpretación (riesgo declarado)

La «spec v1.0 adjunta» referenciada en el encargo **no ha llegado como archivo**: en `upload/` (verificado 2027-01-02 10:15) solo existen `muestra.jpg` (ya usada por v92) y capturas de sesiones anteriores. La auditoría se basa íntegramente en los requisitos contenidos en el propio mensaje del encargo: motor **IOC 0–100** con **indicadores A–F y pesos 25/25/15/15/10/10** (de los cuales el mensaje solo nomina expresamente **B = actividad del mercado, 25 %**, **E = contexto normativo, 10 %** y **F = parque inmobiliario, 10 %**), radar con mapa, ranking, ficha por municipio, comparador de hasta 6, integración con Observatori e informes PDF.

**Consecuencia:** la nominación de A, C y D de la tabla del §2 es una **interpretación** fundamentada en los datos disponibles y en el objetivo de negocio (captación de carteras de alquiler para agentes). Es el primer punto a validar en el gate (decisión D1 del §9). Ninguna parte de esta auditoría inventa funcionalidades de una spec que no se ha podido leer.

Además, el encargo declara 5 huecos de datos («HUECOS DE DATOS CONOCIDOS»). La auditoría los verifica uno a uno contra el estado REAL del repo y de producción, y **corrige el primero con evidencia** (§2.2): la serie anual municipal de contratos con fianza **sí existe** ya importada (StatObservation · INCASOL_CONTRACTES_PERIODE, 2007–2025), cosa que el texto del encargo desconocía. El uso o no de esa serie es una decisión del propietario (D2).

---

## 1. Inventario real de columnas y cobertura por fuente

Periodos, unidades, fechas de actualización y cobertura medidos. Nada de lo que sigue es estimación: cada cifra sale del sondeo a la BD o del probe público de producción.

### 1.1 `Municipality` — 947 filas (fuentes: Incasòl/Gencat, DOGC, Idescat/Gencat, ICGC)

| Columna | Cobertura real | Periodo / observaciones |
|---|---|---|
| `code` (6 díg. Gencat/ICGC) | 947/947 | — |
| `ineCode` (5 díg. INE) | 692 (73,1 %) | El resto se deriva por prefijo `code.slice(0,5)` (convención ya usada por `importIncasolFlux`) |
| `name`, `lat`, `lng` | 947/947 | — |
| `comarca` / `province` | 947/947 · 43 comarcas, 4 provincies (Bcn 311, Giro 221, Lleida 231, Tar 184) | — |
| `rentLatest` (€/mes, fiances Incasòl) | **693 (73,2 %)** | `rentSource = INCASOL` |
| `rentPeriod` | 693 con periodo; **2025: 545 · 2024: 45 · 2023: 26 · ≤2022: 77** | «Año vigente» ≠ año natural en todos los casos (77 municipios con dato 2016–2022: dato no actualizado por fuente) |
| `rentPrevYear` | 611 (64,5 %) | Año anterior al vigente de cada municipio |
| `rentHistory` (JSON anual) | 693; **≥2 años: 634 · ≥5: 564 · ≥10: 465 · máx 21** | Series con huecos; regla del repo: **nunca interpolar** |
| `contractsLatest` (Int) | **945 (99,8 %)** | P25=2 · mediana=8 · P75=42 · máx 30.789 (Barcelona 2025); **<10 contratos: 497 (52,6 %)** · <30: 656 |
| `comarcaRefLatest/Period/History` | 254 (26,8 %) | Todos con periodo **2025**. Media ponderada por contratos de la comarca, marcada como estimación |
| `rentSource` | INCASOL 693 · COMARCA_REF 254 · SENSE_DADA **0** | Los 947 tienen precio municipal o referencia de comarca |
| `isTense` / `tenseList` | **302 municipis (A=118, B=131, C=53)** | A = TER/3739/2026 (DOGC 19-10-2026) · B = TER/2408/2024 (DOGC 3-7-2024) · C = TER/3740/2026 (DOGC 19-10-2026). Por provincia: Bcn 161, Giro 61, Tar 53, Lleida 27. **Estado vigente, sin historial** |
| `boundary` (GeoJSON ICGC) | **0 en el seed** | En producción es caché perezoso por municipio (30 días) que llena `/api/municipalities/[code]` al consultar la ficha → cobertura real = la acumulada por visitas |
| `slug` | 0 en el seed (en producción existen, v37) | — |

### 1.2 `StatObservation` + `DataSource` (INE + Idescat + Incasòl-flujo) — producción, probe 2027-01-02

| Fuente / variable | Nivel | Observaciones | Cobertura municipal | Periodo | Última importación |
|---|---|---|---|---|---|
| INE_IPVA · IPVA_INDICE + IPVA_TASA_ANUAL (índice base 2015, % variación) | ESTATAL / CCAA / PROV / MUNI | 10 / 10 / 40 / **1.222** | **124 municipios** (INE solo publica >10.000 hab) | Serie anual, base 2015 | 2026-12-01 (INE_IPVA:MUNI 2.444 filas) |
| INE_ATLAS_RENTA · RENTA_NETA_MEDIA_HOGAR + _PERSONA (€/año) | ESTATAL / CCAA / PROV / MUNI | 4 / 10 / 40 / **9.240** | **947 municipios (100 %)** | Serie anual | 2026-12-01 (INE_ATLAS_RENTA:17 → 4.368 filas) |
| Idescat padrón · POB_TOTAL/HOMES/DONES + POB_EDAT tramos (hab.) | CAT / COM / MUNI | 12 años · 505 · **11.364** | 947 | Serie anual | cron diario `/api/cron/demografia` |
| Idescat territorio · TERRITORI_SUPERFICIE/DENSITAT | MUNI 947 | — | 947 | — | cron diario |
| Idescat llars · LLARS_MIDA_MITJANA, LLARS_G1…G5_PCT, LLARS_TOTAL | MUNI 913–947 | — | ~947 | Anual | cron diario |
| **Incasòl flujo (SODA qww9-bvhh, periode gener-desembre) · INCASOL_CONTRACTES_PERIODE** (nº contratos con fianza, FLUX anual) | MUNI | **15.297** | ~947 | **Serie anual 2007–2025 verificada en producción** (BCN 19 puntos: 24.162 en 2007 → 57.158 en 2021 → 30.789 en 2025; Abrera 19; Alpens 13 con 4 contratos en 2025) | cron mensual `/api/cron/rental-share` (día 5 20:00) |

**El módulo «Anàlisi» ya cruza estas series** (`src/lib/analisi.ts`: serie de contratos desde `flujoSerie`, crecimiento a 5 años `g5Pct`, contratos por 1.000 habitantes con demografía, crossover precio-contratos-población), y es **público y descriptivo** (`/api/analisi/muni/[code]`, sin gating).

### 1.3 `RentalShareObservation` — indicador compuesto «% alquiler sobre parque»

| Campo | Estado real |
|---|---|
| `censusRentalPercentage` (Cens 2021 tenencia, Idescat censh) | **615 municipios** (65 %), `dataStatus = CENS_REF_ONLY` en producción. Top real: Alp 34,18 %, Ger 33,82 %, Puigcerdà 32,74 %, Barcelona 31,06 %, Manresa 28,34 % |
| `rentalPercentage` (compuesto: stock fiances vigentes / parque catastral) | **Pendiente de fuentes oficiales** (numerador stock no publicado) — ranking `source=estimat` vacío hoy |
| `incasolDepositsPeriod` (FLUX, referencia) | disponible vía StatObservation (serie §1.2) |
| `methodologyVersion` / `dataStatus` | convención existente («1.0» / OK · CENS_REF_ONLY · TIMING_MISMATCH…) |

### 1.4 `Building` — ICGC RTT + Catastro + Incasòl por illa

- Vacío en el seed local; en producción es **caché bajo demanda** de la ficha del mapa (RTT construcciones ICGC).
- `yearBuilt` parcial (`yearSource` = CADASTRE_DNP | IMPORT); `avgRentEurMonth` (fiances por illa/edificio, Fase 9.1) alimenta las bandas P25/mediana/P75 del motor de indicadores con filtro IQR ponderado.
- **El número de edificios NO es el número de viviendas en alquiler** (hueco confirmado).

### 1.5 Otras tablas relevantes

- `RentalAid`: catálogo editorial de ayudas (ESTATAL/CCAA) con `lastReviewedAt`, fuente y estado — utilizable como señal cualitativa de E.
- `ImportRun`: trazabilidad por fuente (INCASOL_MUNICIPIS, RENTAL_SHARE_FLUX, INE_*, IDESCAT_*…).
- `AuditLog`, `RateLimit`, `PlanSetting` (FREE/PRO + fila PREMIUM archivada), `Favorite` (`MUNI:*`/`BUILDING:*`), `UserAlert` (PRICE|TENSE|NORMATIVA), `UserNotification` (PRICE|TENSE|NORMATIVA|DADES|INFORME), `PriceAlertLog`, `MonthlyReport`, `SavedComparison` (`entities` JSON, límite 6 = `PLANS.PRO.comparatorMax`), `SubscriptionUsage` (cuota `PDF_REPORT` 30/mes, clave por informe distinto `PDF_REPORT:<entidad>`).

### 1.6 Actualizaciones (crons vercel.json activos hoy)

Diarios: `demografia`, `entorn`, `emails`, `alertes`, `history-ttl` · Mensual: `rental-share` (día 5, 20:00 UTC) · Trimestral: `ine` (mar/jun/sep/dic, día 1) · Mensual: `observatori-informes` (día 1). `scripts/update_all.sh` refresco trimestral completo.

---

## 2. Clasificación de los indicadores

### 2.1 Taxonomía propuesta (DECISIÓN D1 — validar)

| Letra | Peso | Indicador (interpretación) | Componentes con datos reales |
|---|---|---|---|
| **A** | 25 % | **Nivel y evolución del precio de la renta** | `rentLatest`/`rentPeriod` + `rentPrevYear` (611) + `rentHistory` (693, hasta 21 años) + posición vs mediana comarca/provincia/Catalunya (`territorial.ts`) + ref. comarca (254, marcada) |
| **B** | 25 % | **Actividad del mercado** (nominado) | `contractsLatest` (945) + posición relativa por comarca/tamaño + **serie flujo 2007–2025 (15.297 obs)** si se aprueba D2 |
| **C** | 15 % | **Tensión del mercado** | `isTense`/`tenseList` (302, listas A/B/C vigentes) + `censusRentalPercentage` (615: peso del alquiler en el parque) |
| **D** | 15 % | **Demanda estructural / solvencia** | Serie padrón 12 años (crecimiento poblacional) + `RENTA_NETA_MEDIA_HOGAR` (947) + `EFFORT` existente (renta anual / renta hogar) + tamaño medio de hogar |
| **E** | 10 % | **Contexto normativo** (nominado) | `tenseList` vigente + serie IRAV (`NORM_FACTS`, índice de actualización) + catálogo `RentalAid` (editorial, con fecha de revisión) |
| **F** | 10 % | **Parque inmobiliario** (nominado) | `censusMainRental/Total` (615) + `Building` edad/dispersión (parcial) + `residentialProperties` (pendiente de fuente) |

### 2.2 Verificación de los 5 huecos declarados en el encargo

1. **«No hay serie histórica municipal de contratos» → CORREGIDO con evidencia.** Sí existe, ya importada y servida: `StatObservation.INCASOL_CONTRACTES_PERIODE` (fuente SODA Incasòl qww9-bvhh, 15.297 observaciones MUNI, serie anual 2007–2025; verificada en producción para Barcelona/Abrera/Alpens/Calders). El módulo Anàlisi ya la usa públicamente. **No requiere ninguna ingesta nueva.** El encargo permite solo «volumen vigente y posición relativa» para B → si el propietario mantiene esa restricción, se respeta (opción B-1); si acepta usar la serie ya presente en la BD, la evolución de contratos es calculable con controles de volumen (opción B-2, recomendada: enriquece B sin nueva ingesta). **Decisión D2.**
2. **«tenseList es estado vigente sin historial; no hay log global de cambios normativos» → CONFIRMADO.** «Cambios normativos recientes» solo puede inferirse de la serie IRAV y del estado tensado vigente. No se inventará historial. E puntúa estado vigente + IRAV, con confianza limitada.
3. **«El número de edificios NO es número de viviendas en alquiler» → CONFIRMADO.** F usará el censo 2021 (615) como referencia estructural y declarará el límite.
4. **«Series con huecos, no interpolar» → CONFIRMADO.** 77 municipios INCASOL con periodo ≤2022 (dato no actualizado por la fuente); `rentHistory` con huecos. Se aplicará `rentSource`/`dataStatus` y ventana de comparación homogénea (año común), nunca interpolación.
5. **«Usar rentSource/dataStatus para declarar datos insuficientes y no clasificar» → CONFIRMADO e integrado al diseño** (§3 y §5: `confidence` separada del IOC + `dataStatus` por resultado).

### 2.3 Clasificación final

**Calculables directamente (datos presentes, sin desarrollo adicional):**
- A.1 nivel de renta municipal (947 con Incasòl o ref. comarca marcada)
- A.2 variación interanual (611)
- A.3 posición vs mediana territorial (motor `indicators.ts` ya lo hace)
- B.1 volumen vigente de contratos (945) y posición relativa
- C.1 tensión declarada vigente (302) · C.2 peso censal del alquiler (615)
- D.1 renta neta por hogar (947) · D.2 esfuerzo económico (`EFFORT` existente)
- E.1 estado normativo vigente + IRAV vigente
- F.1 % viviendas principales en alquiler, censo 2021 (615)

**Calculables con desarrollo adicional (motor puro nuevo, sin nueva ingesta):**
- A.4 tendencia robusta multianual sobre `rentHistory` (mediana móvil, saltos controlados)
- B.2 evolución del flujo 2007–2025 + contratos/1.000 hab (**solo con D2 aprobada**)
- B.3 posición relativa por estrato de tamaño de municipio (percentiles dentro de comarca/provincia)
- D.3 crecimiento poblacional a N años (serie padrón, 12 años)
- D.4 derivadas demográficas (tamaño hogar, envejecimiento)
- Normalización IOC: percentiles/z-scores acotados por provincia (947 municipios, escala heterogénea), redistribución proporcional de pesos con ausentes, `confidence` por cobertura y volumen, `methodologyVersion`

**No calculables con los datos actuales (y qué fuente faltaría):**
- Historial global de entrada/salida de municipios en listas tensadas (haría falta un registro histórico DOGC o construirlo con fechas de resolución conocidas — las 3 resoluciones actuales sí se pueden fechar; antes de 2024 no)
- % estimado de alquiler sobre parque catastral (`rentalPercentage` compuesto — pendiente de que Incasòl publique stock vigentes y Catastro el denominador; serie `RENTAL_SHARE_ADMIN`/cron ya preparados)
- Viviendas en alquiler exactas por municipio (Catastro desagregado o Cens posterior a 2021)
- Evolución anual del parque (siguiente censo)
- Precio de venta/compraventa municipal (fuente: Registradores/INE — fuera del alcance del producto actual, solo alquiler)

---

## 3. Municipios sin cobertura suficiente para clasificar

Regla propuesta (Fase 1): el IOC numérico se calcula siempre que exista precio (directo o ref. comarca) — 947/947 — pero la **banda de oportunidad (alta/media/baja) solo se publica con confianza suficiente**, y «datos insuficientes» en caso contrario. Números reales para calibrar los umbrales:

| Situación | Municipios | Tratamiento propuesto |
|---|---|---|
| `INCASOL` directo, periodo 2025 | 545 | Plena elegibilidad |
| `INCASOL` periodo 2024 | 45 | Elegible, penalización leve de confianza (dato con 1 año) |
| `INCASOL` periodo 2023 | 26 | Elegible, penalización de confianza |
| `INCASOL` periodo ≤2022 | 77 | Precio «no actualizado»: A puntúa solo por historia hasta el último año; confianza penalizada; sin banda si además hay poco volumen |
| `COMARCA_REF` (ref. comarca 2025, estimación marcada) | 254 | IOC calculable **marcado como estimación**; 251 de ellos con <10 contratos → B de confianza muy baja |
| `SENSE_DADA` | **0** | — |
| Contratos <10 (tamaño mínimo de muestra en riesgo) | **497 (52,6 %)** | Controles: ventana multianual del flujo (suma 3 años) y/o confianza de B reducida; nunca excluirlos sin decirlo — se muestran con banda neutra o «evidencia insuficiente» |
| Variación interanual no disponible | 336 (947−611) | A puntúa sin componente de evolución (redistribución de pesos) |

Estimación con umbrales propuestos (precio vigente ≥2023 + ≥3 indicadores con dada + contratos ≥10 o ventana multianual ≥30): ~600–650 municipios con banda publicable; ~80–120 «estimación» (ref. comarca con volumen bajo); el resto «evidencia insuficiente». La cifra exacta saldrá del precálculo de la Fase 2 con los pesos validados.

---

## 4. Componentes reutilizables (inventario verificado)

| Componente | Uso en el Detector |
|---|---|
| `src/lib/indicators.ts` + `indicators-data.ts` | Normalización, medias territoriales, bandas, esfuerzo; capa de lectura con caché `cached()` |
| `src/lib/territorial.ts` | `muniSeries`, `aggregateByYear`, `interannualPct`, `medianOf`, `extremesOfYear`, `valueForYear` |
| `src/lib/stats.ts` | `filterWeightedOutliersIqr` (control de atípicos ponderado) |
| `src/lib/analisi.ts` | Patrón de cruce de series (precio + contratos + población) y `g5Pct`, contratos/1.000 hab |
| `src/lib/rental-share.ts` | Lectura del flujo (`flujoSerie`), censo y compuesto |
| `src/lib/simulador-inversio.ts` (v92) | **Patrón de referencia del módulo**: motor 100 % pura, parseo sanitizado, `effectiveRent` fianza→ref. comarca marcada, límite 6, cero escrituras |
| `src/lib/observatori.ts` + rutas `_impl/observatori/*` | Integración favoritos/alertas/notificaciones; patrón de gating PRO + límites por plan |
| `src/lib/plans.ts` | `PLANS.PRO.comparatorMax = 6`, `planAllows`, `getPlanSettings` (features configurables), `normalizePlan` |
| `src/lib/indicators-gating.ts` (`gateIndicators`) | **Patrón de gate servidor**: FREE recibe nulls + teaser |
| `src/lib/consulta-gate.ts` | Gate de sesión/cuota detallada |
| `src/lib/pdf-report.ts` / `pdf-comparison.ts` / `observatori-report.ts` | Identidad PDF (paleta `DARK/ACCENT`, winAnsi exportado), patrón de informe pura bajo demanda |
| `src/components/AppShell.tsx` | Registro de vista `#/oportunitats`, una entrada de menú (desktop+móvil), pie |
| `src/components/views/MapView.tsx` | Leaflet + `L.geoJSON` + `boundary` (ficha); coroplético con `rentBandColor` |
| `src/lib/chart-palette.ts` | `RENT_SCALE`, `rentBandColor/Gradient`, `seriesColor`, tonos de delta |
| `src/components/charts/*` + `src/components/ui/*` | Gráficos y componentes visuales |
| `src/components/views/SimuladorView.tsx` / `ValuationPanel.tsx` | Candau PRO cliente (patrón `useUserPlan().hasProAgentsAccess` + Lock) |
| `src/components/views/ComparadorView.tsx` + `/api/comparator` + `SavedComparison` | Comparador hasta 6 + comparaciones guardadas (POST PRO) |
| `src/components/views/AdminView.tsx` + `/api/admin/plan-settings` | Panel admin de features por plan (checkboxes sobre JSON) |
| `src/lib/i18n.ts` | Claves ca/es, `t()` |
| `src/lib/cache.ts` | `cached()` con coalescing para agregados |
| `src/lib/rate-limit.ts`, `security.ts`, `csp.ts` | Rate limit, request-id, CSP nonce |
| `scripts/gen_api_dispatcher.py` + `check_repo.mjs` | Registro de rutas `_impl` + gate anti-drift del build |
| `src/app/simulador/page.tsx` + `sitemap.ts` | Patrón de página fina indexable (HashBridge + metadata) |
| Tests `tests/simulador_inversio.test.ts` (S1–S7) | Patrón de suite: motor puro, honestidad de nulls, gating de rutas, cableado, cero escrituras |

---

## 5. Plan de modelos nuevos (aditivos) y endpoints

### 5.1 Modelos Prisma nuevos — `prisma/migrations/<ts>_detector_oportunitats/migration.sql` (cabecera «Migració ADDITIVA: cap taula existent no es toca»)

1. **`OpportunityScore`** (resultados precálculo): `municipalityCode`, `period` (p. ej. «2025»), `ioc` (Float, 0–100), `iocA..iocF` (desglose por indicador, Float? con `null` = no disponible), `weightsUsed` (JSON), `confidence` (Float 0–1), `dataStatus` (OK · ESTIMACIO_COMARCA · PREU_NO_ACTUALITZAT · VOLUM_BAIX · DADES_INSUFICIENTS), `signals` (JSON, señales explicables), `methodologyVersion`, `computedAt`, `runId`. Único por `(municipalityCode, period, methodologyVersion)`.
   *Justificación (§7 del contrato BD):* rendimiento (nada pesado por visita), trazabilidad e historial de recálculos, y versionado inmutable de la metodología.
2. **`OpportunityConfig`** (1 fila activa): `weights` (JSON A–F, validado suma 100), `thresholds` (bandas IOC), `minData` (mínimos: contratos, años de serie), `indicatorsEnabled` (JSON), `methodologyVersion`, `updatedAt`, `updatedBy`. Cambios auditados en `AuditLog`; **no retroactivos** (los resultados emitidos conservan su versión).

*Si el propietario decide «cero DDL nuevo» (§7, decisión del propietario):* sin estas dos tablas, calcular on-the-fly sobre los datos fuente con `cached()` (TTL 10 min) — se pierde historial/trazabilidad de recálculos y el coste por instancia calienta ~1–2 s la primera vez; la configuración pasaría a `PlanSetting.features` (menos limpia). **Recomendación: crear las 2 tablas** (es exactamente el caso «rendimiento o trazabilidad lo exigen»).

### 5.2 Endpoints `_impl` (+ regeneración dispatcher + `npm run build` verde)

| Ruta | Método | Gate | Función |
|---|---|---|---|
| `/api/oportunitats` | GET | público (presentación) | Teaser FREE: qué es, metodología, CTA upgrade. **Cero datos de pago** |
| `/api/oportunitats/ranking` | GET | PRO (`oportunitats` flag) | Ranking precargado con filtros provincia/comarca/orden; `Cache-Control` corto |
| `/api/oportunitats/muni/[code]` | GET | PRO | Ficha completa: IOC, desglose A–F con fuente/periodo/valor, confianza, señales, series |
| `/api/oportunitats/comparador` | POST | PRO | Hasta `comparatorMax` (6) municipios, conclusión basada en datos |
| `/api/admin/oportunitats` | GET/PUT | ADMIN | Config (pesos/umbrales/mínimos/activación) + estadísticas + errores de cálculo; `AuditLog` |
| `/api/admin/oportunitats/recalc` | POST | ADMIN (CRON_SECRET) | Recálculo general (lotes, `maxDuration` 60 s) |

El precálculo se dispara además desde `scripts/update_all.sh` (refresco trimestral) y tras cada importación relevante, igual que hace `recalcRentalShare`. No se crean Serverless Functions nuevas: solo handlers `_impl` + dispatcher regenerado. Rate limit + request-id + formato de errores existentes.

### 5.3 Rendimiento

- Radar/ranking/ficha leen SIEMPRE de `OpportunityScore` (precálculo) — nada pesado por visita; comparador lee 6 fichas.
- Recálculo: lecturas set-based (947 municipios + observaciones agregadas en memoria, patrón `recalcRentalShare`), escritura por lotes; divisible por provincia para caber en 60 s.
- Mapa coroplético: `boundary` es perezoso (ICGC, 30 días). El radar no hará 947 fetch: primero pinta círculos proporcionales por `lat/lng` (disponible al 100 %) y carga el GeoJSON del municipio solo al hacer zoom/click (patrón ya existente en la ficha). Alternativa a valorar con el propietario: precarga progresiva en el recálculo (limitada por el plano Hobby).

---

## 6. Plan de UI

- **Menú:** UNA entrada nueva «Oportunitats» (ca) / «Oportunidades» (es) tras «Simulador» en desktop y móvil + pie Producte. Menú plano intacto.
- **Vista hub:** `src/components/views/OportunitatsView.tsx` en `#/oportunitats` con **pestañas internas** (patrón hub del Observatori en `PanelView`):
  - **Radar** — mapa Leaflet de Cataluña: círculos/coroplético por IOC, tooltip (nombre, IOC, confianza, precio), filtros provincia/comarca, leyenda de bandas;
  - **Ranking** — tabla con filtros (provincia, comarca, periodo, orden por IOC/confianza), badges de `dataStatus`;
  - **Ficha** (pestaña/selección) — IOC + desglose A–F trazable (valor, fuente, periodo, unidad), confianza visible, evolución (series existentes), señales «¿Por qué puede ser una oportunidad?», botones: seguir en Observatori (Favorite `MUNI:*`), alerta (UserAlert), informe PDF;
  - **Comparador** — hasta 6 municipios (reutiliza selección de `ComparadorView`, límite `comparatorMax`, guardado con `SavedComparison`), conclusión basada en datos;
  - **Guardados** — municipios vigilados del usuario (Favorite `MUNI:*` + UserAlert): SIN segundo sistema de favoritos.
- **Candau PRO** (patrón v92 `SimuladorView`): FREE/anónimo ve presentación + CTA; el servidor ya no envía IOC.
- **Deep-link/SEO:** página fina `src/app/oportunitats/page.tsx` (patrón `simulador`: HashBridge + metadata) + sitemap +1; enlaces internos desde `#/analisi` y el hub del Observatori.
- **i18n ca/es:** bloque nuevo en `src/lib/i18n.ts` (nav, hub, pestañas, ficha, comparador, admin, PDF). Catalán por defecto.
- **PDF:** `src/lib/oportunitat-report.ts` PURA (pdf-lib) reutilizando la identidad exportada de `pdf-report.ts` (paleta, winAnsi, estructura de sección) — patrón `observatori-report.ts` v89; consume cuota `PDF_REPORT` (30/mes por informe distinto, clave `PDF_REPORT:oportunitat:<code|comparativa>`).

---

## 7. Riesgos (con mitigación)

1. **Municipios pequeños, variaciones extremas** — 497 municipios con <10 contratos; saltos de ±100 % con 1–4 contratos. *Mitigación:* ventana multianual del flujo (3 años), volumen mínimo publicable, cap de contribución de B, `confidence` reducida, banda «evidencia insuficiente».
2. **Discontinuidades y desfase de series** — 77 municipios con precio ≤2022; renta Atlas 2024 vs fiances 2025 vs censo 2021 vs padrón 2025. *Mitigación:* nunca interpolar; comparar en año común (`valueForYear`); mostrar periodo de cada componente; `dataStatus` explícito.
3. **Clasificar «oportunidad alta» con poca evidencia** — el riesgo reputacional central. *Mitigación:* confianza separada del IOC y visible en TODA vista; umbrales mínimos de datos (config admin); señales siempre verificables con fuente; disclaimer «no es una promesa de rentabilidad»; PDF con desglose.
4. **Permisos** — leakage a FREE. *Mitigación:* gate de servidor en TODAS las rutas de datos (patrón `gateIndicators`/v92), teaser sin datos, tests de gating en la suite.
5. **Spec no recibida / interpretación** — taxonomía A–F interpretada. *Mitigación:* gate de Fase 0 (este informe) + D1 antes de codificar.
6. **Desfase del flujo** — el cron `rental-share` corre el día 5; el precálculo debe tolerar series desalineadas (usar el último año común).
7. **Coste ICGC del coroplético** — 947 boundaries bajo demanda. *Mitigación:* círculos primero, GeoJSON por interacción; sin scraping.
8. **Convención del repo** — 3 funciones serverless; drift dispatcher; tests preexistentes de `computeValuation` fallando (2, conocidos, NO se tocan); CI aún no activo en workflows (gate real: build Vercel con `check_repo.mjs`).
9. **Retroactividad admin** — cambios de pesos no pueden reescribir informes emitidos. *Mitigación:* `methodologyVersion` congelada por resultado + config auditada en `AuditLog`.

---

## 8. Plan por fases y estimación

| Fase | Contenido | Entregables | Estimación |
|---|---|---|---|
| **1** | Motor puro IOC: A–F (25/25/15/15/10/10), normalización robusta (percentiles por provincia, z-scores acotados), redistribución proporcional de pesos con ausentes, `confidence`, `methodologyVersion` «1.0», señales puras | `src/lib/oportunitat-ioc.ts` + tests bun con fixtures reales (947 reales + casos límite) | 1 sesión |
| **2** | Migración aditiva `OpportunityScore` + `OpportunityConfig`, script/recalc (admin + `update_all.sh`), caché ranking | SQL versionado + `src/lib/oportunitat-data.ts` + recalc + QA BD | 1 sesión |
| **3** | UI hub con pestañas (Radar mapa, Ranking, Ficha, Comparador ≤6), menú, candau, i18n ca/es, landing fina + sitemap | `OportunitatsView` + cableado AppShell + página fina | 1–2 sesiones |
| **4** | Inteligencia comercial: señales explicables por patrón (crecimiento, actividad elevada, contexto normativo, emergente), «¿Por qué puede ser una oportunidad?» | Generador de señales + tests de explicabilidad | 1 sesión (paralela a 3) |
| **5** | Integración: Observatori (Favorite/UserAlert/UserNotification), `SavedComparison`, PDF con motor existente + cuota `PDF_REPORT` | `oportunitat-report.ts` + rutas + tests | 1 sesión |
| **6** | Admin (pesos que sumen 100 %, umbrales, mínimos, activación, recálculo, municipios sin cobertura, errores, estadísticas) + suite completa (cálculo, permisos, rendimiento, seguridad) + gates + dispatcher + build verde | Panel admin + suite + QA navegador | 1 sesión |

Cada fase cierra con: `tsc` 0 · `eslint` 0 · `check_repo` ✓ (dispatcher sin drift) · `bun test` verde (excepto los 2 tests preexistentes de `computeValuation`) · `next build` ✓. Push → CI/Vercel.

---

## 9. Decisiones que requiere el propietario (gate de Fase 0)

| # | Decisión | Opciones | Recomendación |
|---|---|---|---|
| **D1** | Nominación y definición de los indicadores A, C, D (la spec adjunta no llegó; ver §2.1) | A: nivel+evolución del precio · C: tensión · D: demanda estructural/solvencia — u otra nominación que el propietario corrija | Aprobar la propuesta o enviar la spec v1.0 |
| **D2** | Uso de la serie de flujo de contratos 2007–2025 ya importada para B (corrige el hueco 1) | B-1: solo volumen vigente + posición relativa (según el texto del encargo) · B-2: añadir evolución con controles de volumen | **B-2** (no requiere ingesta nueva; el módulo Anàlisi ya la publica) |
| **D3** | DDL | Crear `OpportunityScore` + `OpportunityConfig` (aditivo, recomendado) · o «cero DDL»: on-the-fly + `cached()` perdiendo trazabilidad | 2 tablas nuevas |
| **D4** | Mapa del radar | Círculos por defecto + GeoJSON al interactuar (recomendado, respeta ICGC/Hobby) · o precarga de boundaries en recálculo | Círculos + GeoJSON por interacción |

---

## 10. Verificación contra los criterios de aceptación del encargo

1. Todos los municipios con datos suficientes, sin lista manual → cubierto (947 analizados, bandas solo con confianza suficiente, §3).
2. No inventar datos; distinguir cero real / no disponible / no actualizado / insuficiente → `dataStatus` + nulls honestos + periodo en cada componente (§2.2, §5.1).
3. IOC reproducible y versionado → motor puro + `methodologyVersion` congelada por resultado (§5.1).
4. Desglose trazable por indicador → `iocA..iocF` + fuente/periodo/unidad (§5.1, §6).
5. Confianza separada y visible → campo `confidence` + UI (§5.1, §6).
6. Ranking, filtros y mapa con datos reales → precálculo + Leaflet (§5.2, §5.3).
7. Ficha completa y enlazable → pestaña + deep-link (§6).
8. Comparador ≤6 con conclusión basada en datos → reutiliza `comparatorMax` + `SavedComparison` (§6).
9. Recomendaciones sin promesas → señales verificables + disclaimers (§7.3, Fase 4).
10. Integración real con Observatori sin duplicar → Favorite/UserAlert/UserNotification existentes (§6).
11. PDF con motor existente y cuota PRO → `oportunitat-report.ts` + `PDF_REPORT` (§6).
12. Admin con pesos 100 %, umbrales, recálculo → `OpportunityConfig` + `AuditLog` (§5.1, Fase 6).
13. FREE bloqueado a nivel de API → gate de servidor en todas las rutas de datos + teaser sin datos (§5.2).
14. `npm run build` pasa `check_repo.mjs` → handlers `_impl` + dispatcher regenerado en cada fase con endpoints (§5.2).
15. `typecheck`/`lint`/`test` verdes (salvo los 2 preexistentes) → criterio de cierre de fase (§8).
16. i18n ca/es completo → §6.
17. Sin cambios destructivos en BD → migración aditiva con cabecera obligatoria (§5.1).
18. Sin degradación de rendimiento → todo desde precálculo/caché, nada por visita (§5.3).

---

**FIN DE LA FASE 0.** No se ha escrito ni una línea de código de producción. Espero validación explícita del propietario (en particular D1–D4) antes de iniciar la Fase 1.
