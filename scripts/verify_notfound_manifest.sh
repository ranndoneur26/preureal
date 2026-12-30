#!/usr/bin/env bash
# v83 — verificación runtime del 404 de marca y del manifest PWA contra el
# build standalone (NODE_ENV=production, MAINTENANCE_MODE sin definir).
# Uso: bash scripts/verify_notfound_manifest.sh   (servidor ya arrancado en :3000)
set -u
BASE="http://127.0.0.1:3000"

titulo() { echo ""; echo "── $1"; }

# 1. URL inexistente → 404 de marca (no el genérico de Next)
titulo "1. GET /pagina-inexistent (esperado HTTP 404 con página de marca)"
curl -s -o /dev/null -D - "$BASE/pagina-inexistent" | rg -i "^HTTP"
curl -s "$BASE/pagina-inexistent" | rg -o "Aquesta pàgina no existeix|Esta página no existe|Tornar a l'inici|PreuReal" | sort -u

# 2. Ruta anidada inexistente → mismo 404
titulo "2. GET /ruta/inexistent/anidada (esperado 404 + CSP)"
curl -s -o /dev/null -D - "$BASE/ruta/inexistent/anidada" | rg -i "^(HTTP|content-security-policy)" | head -2

# 3. Sin huellas del 404 genérico de Next
titulo "3. Sin texto del 404 por defecto de Next"
curl -s "$BASE/pagina-inexistent" | rg -c "This page could not be found" || echo "OK: no aparece el 404 genérico"

# 4. Manifest PWA servido como JSON con los colores de marca
titulo "4. GET /manifest.webmanifest (esperado 200 application/manifest+json)"
curl -s -o /dev/null -D - "$BASE/manifest.webmanifest" | rg -i "^(HTTP|content-type)"
curl -s "$BASE/manifest.webmanifest" | python3 -c "import json,sys; m=json.load(sys.stdin); print('name:',m['name']); print('theme_color:',m['theme_color']); print('background_color:',m['background_color']); print('icons:',len(m['icons']))"

# 5. El <head> de la home referencia el manifest
titulo "5. GET / (esperado <link rel=\"manifest\">)"
curl -s "$BASE/" | rg -o '<link rel="manifest"[^>]*>' | head -1

# 6. Los enlaces del 404 apuntan a páginas reales
titulo "6. Enlaces del 404 (mapa/guia/faq, esperados 200)"
for p in /mapa /guia /faq /; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$p")
  echo "$p → $code"
done

# 7. /api/health sigue viva
titulo "7. GET /api/health (esperado 200)"
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/api/health"
