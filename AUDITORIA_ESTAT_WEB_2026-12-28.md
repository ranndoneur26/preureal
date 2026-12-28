# AUDITORÍA DEL ESTADO DE LA WEB — preureal.com — 28-12-2026

**Tipo**: auditoría delta + verificación en vivo + re-scan de código muerto.
**Cubre**: las **22 versiones posteriores a la última auditoría** (v54 → v75, `9ad52e2`) + re-verificación de los P2 de [`AUDITORIA.md`](./AUDITORIA.md) (17-11-2026, v50–v53) + sondas reales de producción del día de hoy.
**Método**: `tsc` / `eslint` / 413 tests / escáner propio de exports (`scripts/audit_deadcode.ts`) / `npm audit` / 20+ peticiones reales a `https://www.preureal.com` / lectura completa de `AUDITORIA.md`, `TASKS.md`, `CHANGES.md`, middleware, CI y rutas nuevas.
**Naturaleza**: solo lectura. Ningún cambio estructural. Todo lo accionable queda en el plan del §10 para tu validación.

---

## 1. Resumen ejecutivo

| Área | Veredicto | Evidencia |
|---|---|---|
| Repo ↔ Producción | **OK** | producción = v75 (`9ad52e2`), misma versión que `origin/main`; sondas confirman rutas y flags de v54–v75 en vivo |
| Seguridad | **Sólida** | HSTS preload + CSP + XCTO/XFO/RP/PP en vivo · gates 401/403/405 correctos · rate limit en `register` (8/min) y `magic-link` (5/min) · `email_probe` con comparación en tiempo constante y sin fugas |
| Types / Lint | **Limpios** | `tsc` 0 errores · `eslint` **0 problemas** (los 20 de la era v38 quedaron corregidos en v54–v75) |
| Tests | **Verdes con matices** | 413 tests en 27 ficheros: **100 % pass en aislamiento**; en un solo proceso `bun test` fallan 11 por fuga de `mock.module` — CI lo maneja (un proceso por fichero) pero **9 ficheros no están en la lista de CI** (P1) |
| Dependencias | Casi limpias | `npm audit --omit=dev`: **1 moderada** (`semver` ReDoS transitiva de Next, GHSA-rfgr-cjwv-66j6) — era 0 el 17-11 |
| Código muerto | Bajo, con 6 símbolos nuevos | 6 `MORT` + ~30 `EXPORT-SOBRANT` (cosmético) · 0 dependencias muertas · 21 modelos Prisma todos usados · 0 ficheros `src` sin referencia |
| P2 del 17-11 | 3 cerradas, 5 abiertas | F-3, B-3 y E-2 cerradas en v54–v75; favicon, preconnect, CSP-nonce, `clearEmailFirstDraft` y guarda rateLimit siguen abiertas |
| Incidente emails altas | **Sigue pendiente del propietario** | los 3 pasos de `TASKS.md` (secret `DATABASE_URL` de Actions → Resend dominio → Vercel env) no están hechos; el canario lleva alerta A7-db MEDIA desde el 24-11 |

**P0: 0 · P1: 1 (proceso, no producto) · P2: 8 · P3: 6.** Detalle y plan en §9–§10.

---

## 2. Sincronización repo ↔ producción (hallazgo de partida)

El sandbox de trabajo estaba clonado en **v38** (`32824e1`, 11-11) mientras `origin/main` había avanzado hasta **v75** (`9ad52e2`, 27-11): **47 commits, 195 ficheros tocados, +29.293 líneas**. Antes de auditar se hizo `git merge --ff-only origin/main` (sin commits locales que perder) y **se re-auditó todo sobre v75**, que es lo que sirve producción.

Lo que llegó en v54–v75 y hoy está verificado en vivo:

- **SEO**: 21 páginas reales (`/lloguer` + `/lloguer/[slug]` ×947, `/analitza`, `/estima`, `/estat`, `/com-funciona`, `/preus`, `/faq`, `/metodologia`…), sitemap dinámico (`src/app/sitemap.ts`) con **952 URLs, todas 200** (muestra aleatoria verificada), `robots.ts` dinámico, middleware de dominio canónico (apex y `*.preureal.cat` → `www.preureal.com`, 301).
- **Auth ampliada**: 2FA TOTP, passkeys (WebAuthn), magic-link — 405/401 correctos en vivo.
- **Buscador invers + zonas ZMRT** (v67–v69): `/api/zones?muni=08019` → 200 (302 ZMRT: A 118 · B 131 · C 53), `/api/geo/illes` → 200.
- **Mantenimiento de datos** (v70–v72): canario diario + DOGC watch + staging con puerta C11/C12 (GitHub Actions, `mantenimiento.yml`).
- **FASE 2 de planes publicada** (v≈60): Premium/Pro con **Valora v2 ilimitado (`valoracionsMonth: -1`)**, historial ilimitado, normativa completa y alertes — verificado idéntico en `plans.ts` (línea 81), en BD (`/api/plans` en vivo devuelve `-1`) y en los tests de `plans_fase2.test.ts`. **No es una desviación: es el plan publicado y aprobado.**
- Dispatcher regenerado: **106 rutas** con drift-check en build; 7 crons en `vercel.json`.

---

## 3. Verificación en vivo de producción (28-12-2026)

| Comprobación | Resultado |
|---|---|
| `preureal.com` | 308 → `https://www.preureal.com/` ✓ |
| `GET /` | 200 · title correcto · brotli/edge cache ✓ |
| Cabeceras seguridad | HSTS `max-age=63072000; includeSubDomains; preload` · CSP completa (`frame-ancestors 'self'`) · XCTO · XFO · RP · PP ✓ |
| `GET /api/health` | 200 · `database.ok=true` · 947 municipios · ICGC ok · Catastro ok · Stripe configurado ✓ |
| `GET /api/plans` | FREE todo `false`/`0` · PREMIUM/PRO `evolucioTemporal/comparativaTerritorial/valoracio=true`, `valoracionsMonth: -1` (= FASE 2 publicada) ✓ |
| `POST /api/valuation` sin sesión | 401 `UNAUTHENTICATED` ✓ (GET → 405) |
| `GET /api/indicators/muni/080193` sin sesión | 401 ✓ |
| `GET /api/analitza` / `/api/estima` | 405 method_not_allowed ✓ (POST-only) |
| `GET /api/admin/stats` · `/api/admin/datos-fuentes` | 403 `FORBIDDEN` ✓ |
| `GET /api/auth/2fa/setup` | 405 ✓ |
| `GET /api/health?email_probe=<falso>` | `{"ok":false,"problem":"token incorrecte"}` — gate en tiempo constante, sin sondeo ni fuga ✓ |
| `GET /api/zones?muni=08019` | 200 · payload 303 KB (ver §8) |
| `GET /api/geo/illes?muni=08019` | 200 · payload 346 KB |
| `GET /estat` | 200 (página de estado con sondas) ✓ |
| `/robots.txt` + `/sitemap.xml` | 200 · 952 URLs · muestra de 6 `/lloguer/*` aleatorias → todas 200 ✓ |
| Secrets en repo | 0 · nunca se committeó un `.env` con credenciales reales (el del commit inicial era un DSN SQLite `file:`) ✓ |

---

## 4. Quality gates (sobre v75)

| Gate | Resultado |
|---|---|
| `npx tsc --noEmit` | **0 errores** (tras `prisma generate`; sin él, errores falsos por client viejo) |
| `npx eslint .` | **0 problemas** (la config ya no silencia `no-unused-vars`; los 20 errores pre-v38 fueron corregidos por el flujo v54–v75) |
| `bun test` (proceso único) | 413 tests · **11 fail** — todos falsos, ver §5 |
| `bun test` por fichero (aislado) | **0 fail en los 27 ficheros** |
| `npm audit --omit=dev` | 1 moderada: `semver` 7.0.0–7.8.5 ReDoS (`next/node_modules/semver`, GHSA-rfgr-cjwv-66j6). Fix con `npm audit fix` (P3; riesgo real bajo: parsing de rangos server-side) |
| Dispatcher | 106 rutas, todas las `_impl` registradas; `check_repo.mjs` en build |

---

## 5. Tests: la única P1 (proceso, no producto)

**Síntoma**: `bun test` (todos los ficheros en un proceso) → 11 fallos: 7 de `unit.test.ts` (security) + 4 de `plans_fase2.test.ts` (FASE 2).

**Causa raíz demostrada** (bisección con pares de ficheros): bun `mock.module()` es global al proceso y no se restaura entre ficheros. `tests/form_contract_v48.test.ts` hace `mock.module("@/lib/security", …)` con `escapeHtml: (s) => s` (identidad) — y contamina `unit.test.ts` (7 fails en pareja, 0 en aislamiento). `tests/geo.test.ts` contamina a `plans_fase2.test.ts` (1 error y aborta en pareja).

**CI ya lo sabe**: `.github/workflows/ci.yml` corre «un procés per fitxer» con comentario que documenta exactamente este problema. PERO la lista manual de CI incluye solo **18 de 27 ficheros**. Los 9 fuera de CI (todos verificados hoy: **pass en aislamiento**):

```
entorn · features_v60 · geo · how_full_v59 · plans_fase1 · plans_fase2 · stats_v60 · uiux_v60 · zones_buscador
```

Riesgo real: una regresión futura en plans FASE 2, zonas ZMRT, buscador invers, stats o UI no rompería CI.

---

## 6. Código muerto (matriz v75, escáner `scripts/audit_deadcode.ts`)

**Muertos reales (6)** — eliminar es trivial y sin riesgo:

| Símbolo | Fichero | Nota |
|---|---|---|
| `quotaForPlan` | `src/lib/plans.ts` | superviviente de v23, ninguna referencia |
| `seriesColor`, `deltaTone`, `deltaChipCls` | `src/lib/chart-palette.ts` | nacieron muertos con el módulo |
| `hasCoberturaZones` | `src/lib/zones.ts` | sin referencias |
| `clearEmailFirstDraft` | `src/lib/email-first.ts` | **CONSERVADO por decisión de producto** (P2 C-2 del 17-11: definir cuándo se limpia el borrador email-first) — no tocar sin esa decisión |
| `RENT_SCALE`, `rentBandColor` | `src/lib/chart-palette.ts` | usados solo internamente (export sobrante) |

**Export sobrante (~30)**: `export` innecesario, uso solo interno del propio fichero (`round2`, `icgcGet`, `normName`, `MIN_POOL_*`, `RS_*_SOURCE`, `gather*` de `report-data.ts`, etc.). Cosmético; se puede limpiar en un PR único de bajo riesgo o dejar como está (el 17-11 decidió lo mismo: «cosmético, no acción»).

**Sin muertos**: 0 componentes sin uso · 0 dependencias sin uso (`leaflet` y `qrcode`/passkeys van por `import()` dinámico) · 21 modelos Prisma con delegados usados · 0 ficheros `src` huérfanos · 0 TODO/FIXME · 1 `console.log` legítimo (`instrumentation.ts`, arranque).

---

## 7. Estado de los P2 de la auditoría del 17-11

| Ref | Ítem | Estado hoy |
|---|---|---|
| F-3 | `aria-live` en resultados asíncronos | **CERRADO** ✓ (5+ vistas lo usan: Comparador, Analisi, Entorn, Demografia, RentalShare) |
| B-3 | rate limit en registro/magic-link | **CERRADO** ✓ (`register` 8/min IP, `magic-link` 5/min IP) |
| E-2 | noindex `/design` | **CERRADO** ✓ (`robots: { index: false }` en la página) |
| C-1 | favicon + og:image | **ABIERTO** — sigue sin `favicon.ico` ni `icon.svg`; 404 en cada visita y shares sin previsualización |
| D-2 | `preconnect` a `geoserveis.icgc.cat` | **ABIERTO** — 0 usos |
| F-C1 | CSP con nonce (hoy `'unsafe-inline'` en script-src) | **ABIERTO** (verificado en vivo hoy) |
| C-2 | `clearEmailFirstDraft` nunca invocado | **ABIERTO** (decisión de producto pendiente) |
| B-2 | guarda de test que exige `rateLimit` en `_impl` públicas | **ABIERTO** — no localizada ninguna guarda; hoy cubierto a mano (verificado en register/magic-link/valuation/buildings) |
| D-1 / D-3 | bundle por ruta · CWV medidos | ABIERTOS (no medidos desde este entorno) |
| H-1 / H-2 | alertado externo | **CUBIERTO por v70–v72** (canario diario + DOGC watch + emails de alerta vía Actions) — queda el refinamiento de logging estructurado |
| I-1…I-7 | duplicaciones estructurales | ABIERTAS (sin riesgo, propuesta del 17-11 sigue vigente) |

---

## 8. Observaciones de rendimiento y payloads

- `/api/zones?muni=08019` = **303 KB** y `/api/geo/illes?muni=08019` = **346 KB** en un solo JSON (sin paginar). Funcional, pero para móvil lento convendría paginar/recortar campos o cache edge (P2, cuando toque iterar el buscador invers).
- HTML portada comprime a ~9,4 KB brotli (medido el 17-11; hoy igual de ágil en sondas).
- Cau de 10 min de las 947 filas de fiances (v38) sigue activo en `indicators-data.ts`.

---

## 9. Seguridad — verificaciones de hoy

- Gates server-side correctos en vivo: 401 sin sesión (valuation, indicators, analitza), 403 admin, 405 métodos.
- `email_probe`: comparación en tiempo constante (`timingSafeEqual`), sin sondeo con token erróneo, nunca devuelve claves ✓.
- `middleware.ts`: solo redirects canónicos; no toca hosts de preview (RP ID WebAuthn intacto) ✓.
- Rate limits: `valuation` 10/min, `register` 8/min, `magic-link` 5/min, `buildings` propio; rate-limit compartido vía PostgreSQL con fallback en memoria ✓.
- Secrets: 0 en repo; `.env` nunca publicado con valores reales ✓.
- `npm audit`: 1 moderada transitiva (P3).

---

## 10. Pendientes del PROPIETARIO (bloqueantes para el incidente de emails)

Según `TASKS.md` (sección v73/v74/v75), **las altas de la web siguen con emails degradados** hasta que hagas estos 3 pasos (15 min en total):

1. **GitHub → Secret `DATABASE_URL`**: poner el DSN **Session pooler** (`aws-0-eu-west-2.pooler.supabase.com:5432/...`). El actual apunta a la conexión directa (solo IPv6, inalcanzable desde runners) → alerta A7-db MEDIA desde el 24-11.
2. **Resend**: verificar el dominio `preureal.com` (Domains → Add domain → DNS → Verify) + secret `MAIL_FROM` = `PreuReal Datos <datos@preureal.com>`.
3. **Vercel → Settings → Environment Variables**: actualizar `RESEND_API_KEY` (key `preureal-canario`) y añadir `MAIL_FROM` → **Redeploy** de Production.

Verificación tras los pasos: `GET /api/health?email_probe=<CRON_SECRET>` debe devolver `emailProbe.ok=true`; y completar los pendientes visuales de TASKS (portada con buscador, mapa 302 ZMRT, `#/estima`).

---

## 11. Hallazgos menores (P3)

1. `.env.production.example` no documenta `ADMIN_BOOTSTRAP_CODE` (usado por `#/admin` y la ruta bootstrap) — añadir una línea con su explicación.
2. `package-lock.json` (190 KB) convive con `bun.lock` — el proyecto estandarizó bun y CI usa `npm install --legacy-peer-deps` + `bun`; evaluar unificar para evitar drift.
3. `npm audit fix` para la `semver` moderada.
4. Los 6 muertos del §6 (excepto `clearEmailFirstDraft`).
5. Páginas SEO: añadir favicon/og:image cuando se haga C-1 (misma PR natural).
6. B-2: crear la guarda de test que exija `rateLimit` (o comentario justificado) en cada `_impl` pública — evita olvidos futuros.

---

## 12. Plan de acción priorizado (espera tu validación)

| Prioridad | Acción | Ref | Esfuerzo |
|---|---|---|---|
| **Tú (ahora)** | Los 3 pasos del incidente email (§10) | TASKS | 15 min |
| **P1 (yo, PR pequeño)** | Añadir los 9 ficheros de test a la lista de `ci.yml` (un proceso por fichero, igual que los actuales) | §5 | S |
| P2 | favicon + og:image (C-1) | 17-11 | S |
| P2 | `preconnect` ICGC (D-2) | 17-11 | S |
| P2 | paginar/recortar `/api/zones` y `/api/geo/illes` | §8 | M |
| P2 | guarda de rateLimit en CI (B-2) | 17-11 | S |
| P2 | decisión de producto: cuándo limpiar `clearEmailFirstDraft` (C-2) | 17-11 | S |
| P2 | CSP con nonce (F-C1) | 17-11 | M |
| P3 | limpieza de 6 símbolos muertos + export sobrante en un PR | §6 | S |
| P3 | `npm audit fix` + `.env.production.example` + lockfiles | §11 | S |
| P3 | refactor duplicaciones I-1…I-7 (17-11) | 17-11 | M |

**Nada de lo anterior toca diseño visual, BD ni textos legales** — salvo la decisión de producto C-2, que necesitará tu palabra.

---

## Anexo — comandos reproducibles (28-12-2026)

- `curl -s https://www.preureal.com/api/plans | jq '.plans[].features | {valoracionsMonth, valoracio, evolucioTemporal}'`
- `curl -s -o /dev/null -w "%{http_code}" https://www.preureal.com/api/valuation -X POST -d '{}'` → 401
- `curl -s "https://www.preureal.com/api/health?email_probe=falso" | jq .emailProbe` → `{"ok":false,"problem":"token incorrecte"}`
- `curl -s https://www.preureal.com/sitemap.xml | grep -c "<url>"` → 952
- `bun test tests/form_contract_v48.test.ts tests/unit.test.ts` → 7 fails · `bun test tests/unit.test.ts` → 0 fails (prueba de la contaminación)
- `bun scripts/audit_deadcode.ts` (escáner del repo, incluido en este commit)
