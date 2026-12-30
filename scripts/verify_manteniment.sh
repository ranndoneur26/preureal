#!/usr/bin/env bash
# v81 — verificación runtime del modo mantenimiento contra el build standalone
# (NODE_ENV=production, MAINTENANCE_MODE=true, MAINTENANCE_KEY=clau-test-dev).
# Uso: bash scripts/verify_manteniment.sh   (servidor ya arrancado en :3000)
set -u
BASE="http://127.0.0.1:3000"

titulo() { echo ""; echo "── $1"; }

# 1. Visitante sin cookie → 307 a /mantenimiento + no-store
titulo "1. GET / sin credenciales (esperado 307 → /mantenimiento, no-store)"
curl -s -o /dev/null -D - "$BASE/" | rg -i "^(HTTP|location|cache-control)"

# 2. Otra página de contenido → mismo bloqueo
titulo "2. GET /guia sin credenciales (esperado 307 → /mantenimiento)"
curl -s -o /dev/null -D - "$BASE/guia" | rg -i "^(HTTP|location)"

# 3. Clave INCORRECTA → bloqueja (no autoriza)
titulo "3. GET /?acceso=incorrecta (esperado 307 → /mantenimiento, SIN cookie)"
curl -s -o /dev/null -D - "$BASE/?acceso=incorrecta" | rg -i "^(HTTP|location|set-cookie)"

# 4. Clave correcta → 307 a ruta limpia + Set-Cookie dev_access=true httpOnly
titulo "4. GET /?acceso=clau-test-dev (esperado 307 → / + Set-Cookie dev_access=true)"
curl -s -o /dev/null -D - "$BASE/?acceso=clau-test-dev" | rg -i "^(HTTP|location|set-cookie)"

# 5. Con la cookie → el lloc real (200) + CSP de producció
titulo "5. GET / con cookie dev_access=true (esperado 200 HTML real + CSP nonce)"
curl -s -o /dev/null -D - -H "Cookie: dev_access=true" "$BASE/" | rg -i "^(HTTP|content-security-policy)" | head -3

# 6. Con la cookie, página interna → 200
titulo "6. GET /guia con cookie (esperado 200)"
curl -s -o /dev/null -w "%{http_code}\n" -H "Cookie: dev_access=true" "$BASE/guia"

# 7. La propia página de mantenimiento → 200 (sin bucle)
titulo "7. GET /mantenimiento (esperado 200 con la página minimalista)"
curl -s "$BASE/mantenimiento" | rg -o "Estem actualitzant la plataforma|Actualitzant · Actualizando|PreuReal" | sort -u
curl -s -o /dev/null -w "status=%{http_code}\n" "$BASE/mantenimiento"

# 8. API nunca bloqueada (webhook Stripe)
titulo "8. GET /api/stripe/webhook (esperado respuesta de la API, NO 307)"
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/api/stripe/webhook"

# 9. /api/health nunca bloqueada
titulo "9. GET /api/health (esperado NO-307; el estado depende de la BD local)"
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/api/health"

# 10. Estáticos: favicon, imagen, robots.txt, sitemap.xml
titulo "10. Estáticos nunca bloqueados"
for p in /favicon.ico /icon.svg /usos/mapa-inquilino.jpg /robots.txt /sitemap.xml; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$p")
  echo "$p → $code"
done
