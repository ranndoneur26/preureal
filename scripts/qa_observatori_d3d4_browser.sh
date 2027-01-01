#!/bin/bash
# QA navegador D3+D4 Observatori — límits 10/10/5 al servidor + canal in-app.
# Casos: (1) cron canal dual: 2 notificacions + correu sandbox per un mateix fet;
# (2) cron REEXECUTAT: 0 notificacions noves (idempotència real, mai dobles);
# (3) hub PRO: secció Notificacions amb badge «2 no llegides», títols ca;
# (4) clic → marca llegida + navega; (5) «marca-les totes» → 0; (6) API counts
# coherents; (7) D3: 10/10 zones + POST 11a → 400 OBS_ZONES_LIMIT + estrella del
# mapa amb missatge propi; (8) PREMIUM red line: 12a zona OK (il·limitat) i
# /api/observatori 403; (9) mòbil 390x844; (10) 0 errors de consola.
set -u
cd /home/z/my-project
export DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal
unset AUTH_SECRET
PORT=3113
AB="agent-browser"

cleanup() {
  $AB network unroute >/dev/null 2>&1
  $AB close >/dev/null 2>&1
  kill "$SRV" 2>/dev/null
  wait "$SRV" 2>/dev/null
}
trap cleanup EXIT

PASS=0; FAIL=0
check() {
  local desc="$1" cond="$2"
  local out
  out=$($AB eval "Boolean($cond)" 2>/dev/null | tail -1)
  if [ "$out" = "true" ]; then PASS=$((PASS+1)); echo "  ✓ $desc"
  else FAIL=$((FAIL+1)); echo "  ✗ FALLO: $desc (eval→$out)"; fi
}
# espera una condició amb reintent (per a fluxos amb latència externa: ICGC,
# flyTo, lookup): fins a 20 intents d'1 s, mai un sleep fixe fràgil.
waitfor() {
  local desc="$1" cond="$2" i out
  for i in $(seq 1 20); do
    out=$($AB eval "Boolean($cond)" 2>/dev/null | tail -1)
    [ "$out" = "true" ] && { echo "  ✓ $desc (intents: $i)"; PASS=$((PASS+1)); return 0; }
    sleep 1
  done
  echo "  ✗ FALLO: $desc (20 intents)"; FAIL=$((FAIL+1)); return 1
}
checktxt() {
  local desc="$1" txt="$2" pat="$3"
  if echo "$txt" | rg -qi "$pat"; then PASS=$((PASS+1)); echo "  ✓ $desc"
  else FAIL=$((FAIL+1)); echo "  ✗ FALLO: $desc"; fi
}

echo "── [0] servidor next start (port $PORT) ──"
mkdir -p /tmp/qa-obs-d3d4
pkill -f "next-server" 2>/dev/null; sleep 1
npx next start -p "$PORT" >/tmp/qa-obs-d3d4/server.log 2>&1 &
SRV=$!
for i in $(seq 1 40); do
  curl -s "http://127.0.0.1:$PORT/api/health" 2>/dev/null | rg -q '"ok"' && { echo "  servidor llest (intents: $i)"; break; }
  sleep 1
done

echo "── [0b] estat QA idempotent (10/10 zones, baselines, premium 11) ──"
bun run scripts/qa_observatori_d3d4_setup.ts 2>&1 | tail -2

ADMIN_ID=$(DATABASE_URL="$DATABASE_URL" bun -e "const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();db.user.findUnique({where:{email:'admin@preureal.cat'},select:{id:true}}).then(u=>{console.log(u.id);return db.\$disconnect()})")
echo "  admin id: $ADMIN_ID"

echo "── [1] cron canal dual (passada 1): detecció → notificació + correu ──"
CRON1=$(curl -s "http://127.0.0.1:$PORT/api/cron/alertes")
echo "$CRON1" | rg -q '"notificacionsInApp":2' && { echo "  ✓ 2 UserNotification creades (PRICE + TENSE)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO notificacionsInApp → $(echo "$CRON1" | rg -o '"notificacionsInApp":[0-9]+' || echo 'CAP')"; FAIL=$((FAIL+1)); }
echo "$CRON1" | rg -q '"priceEntries":1' && { echo "  ✓ 1 detecció PRICE (2024→2025)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO priceEntries"; FAIL=$((FAIL+1)); }
echo "$CRON1" | rg -q '"tenseEntries":1' && { echo "  ✓ 1 detecció TENSE (0→1)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO tenseEntries"; FAIL=$((FAIL+1)); }
echo "$CRON1" | rg -q '"queued":1' && { echo "  ✓ 1 correu a l'outbox (sandbox, mateix fet)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO queued"; FAIL=$((FAIL+1)); }
echo "$CRON1" | rg -q '"provider":"sandbox"' && { echo "  ✓ provider sandbox (D4: cap proveïdor sense autorització)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO provider"; FAIL=$((FAIL+1)); }

echo "── [2] cron REEXECUTAT (passada 2): idempotència, mai dobles ──"
CRON2=$(curl -s "http://127.0.0.1:$PORT/api/cron/alertes")
echo "$CRON2" | rg -q '"notificacionsInApp":0' && { echo "  ✓ 0 notificacions noves (cap doble)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO idempotència in-app → $CRON2"; FAIL=$((FAIL+1)); }
echo "$CRON2" | rg -q '"priceEntries":0' && { echo "  ✓ 0 deteccions noves (línia base ja al període vigent)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO idempotència PRICE"; FAIL=$((FAIL+1)); }

TOKEN=$(bun -e "
const { SignJWT } = require('jose');
const enc = new TextEncoder().encode('dev-secret-preureal-local');
const t = await new SignJWT({ userId: '$ADMIN_ID', email: 'admin@preureal.cat', role: 'ADMIN', plan: 'PRO', tv: 0 })
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('30d').sign(enc);
console.log(t);
")
$AB set viewport 1280 900
$AB open "http://127.0.0.1:$PORT/"
$AB wait --load networkidle >/dev/null 2>&1
$AB eval "document.cookie='pr_session=$TOKEN; path=/; max-age=2592000';localStorage.setItem('pr_locale','ca');'ok'" >/dev/null
$AB eval "location.hash='#/panell?tab=observatori';'nav'" >/dev/null
sleep 3

echo "── [3] hub PRO: secció Notificacions ──"
TXT=$($AB eval "document.body.innerText")
checktxt "títol hub present" "$TXT" "Observatori del lloguer"
checktxt "secció Notificacions" "$TXT" "Notificacions"
checktxt "badge 2 no llegides" "$TXT" "2\s*no llegides"
checktxt "comptador zones 10/10 (D3)" "$TXT" "10\s*/\s*10"
checktxt "títol notificació PRICE" "$TXT" "Canvi de preu oficial"
checktxt "títol notificació TENSE" "$TXT" "Zona de mercat tensionada"
checktxt "detall amb municipi i períodes" "$TXT" "2024 → 2025"
checktxt "nota anti-dobles" "$TXT" "mai avisos dobles"
# API directa: counts del resum coherents amb el feed
APISUM=$(curl -s -H "Cookie: pr_session=$TOKEN" "http://127.0.0.1:$PORT/api/observatori")
echo "$APISUM" | rg -q '"notificacionsNoLlegides":2' && { echo "  ✓ API resum: 2 no llegides"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO resum no llegides → $APISUM"; FAIL=$((FAIL+1)); }
echo "$APISUM" | rg -q '"comparacioMax":5' && { echo "  ✓ API resum: limits.comparacioMax 5 (D3)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO comparacioMax"; FAIL=$((FAIL+1)); }
APINOT=$(curl -s -H "Cookie: pr_session=$TOKEN" "http://127.0.0.1:$PORT/api/observatori/notificacions?take=10")
echo "$APINOT" | rg -q '"pendents":2' && { echo "  ✓ API notificacions: pendents 2"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO pendents → $APINOT"; FAIL=$((FAIL+1)); }
echo "$APINOT" | rg -q '"url":"/mapa\?mun=080193"' && { echo "  ✓ url interna sense hash (navigate)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO url interna"; FAIL=$((FAIL+1)); }

echo "── [4] clic a una notificació → llegida + navegació al municipi ──"
# (el mapa consumeix ?mun= i NETEJA la URL — v24 —; la prova és que el buscador
#  quedi amb el municipi de la notificació i l'hash sigui el mapa)
$AB eval "(() => { const b=[...document.querySelectorAll('button')].filter(x => /Canvi de preu oficial/.test(x.innerText)); b[0]?.click(); return 'click'; })()" >/dev/null
sleep 3
check "ha navegat al mapa amb BCN (deep-link consumit, buscador = Barcelona)" "location.hash.startsWith('#/mapa') && [...document.querySelectorAll('input')].some(i => i.value === 'Barcelona')"
NOTIF1=$(curl -s -H "Cookie: pr_session=$TOKEN" "http://127.0.0.1:$PORT/api/observatori/notificacions?take=10")
echo "$NOTIF1" | rg -q '"pendents":1' && { echo "  ✓ llegida al servidor (pendents 1)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO pendents després del clic → $NOTIF1"; FAIL=$((FAIL+1)); }

echo "── [5] «marca-les totes» → 0 pendents ──"
$AB eval "location.hash='#/panell?tab=observatori';'nav'" >/dev/null
sleep 3
$AB eval "(() => { const b=[...document.querySelectorAll('button')].find(x => /marca-les totes/i.test(x.innerText)); b?.click(); return 'totes'; })()" >/dev/null
sleep 2
NOTIF2=$(curl -s -H "Cookie: pr_session=$TOKEN" "http://127.0.0.1:$PORT/api/observatori/notificacions?take=10")
echo "$NOTIF2" | rg -q '"pendents":0' && { echo "  ✓ totes llegides al servidor"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO marcar totes → $NOTIF2"; FAIL=$((FAIL+1)); }

echo "── [6] D3: onzena zona → 400 OBS_ZONES_LIMIT (servidor) ──"
CODE12="080155" # Badalona: municipi real amb dada, NO vigilat encara
APICODER=$(curl -s -o /tmp/qa-obs-d3d4/zona12.json -w "%{http_code}" -X POST -H "Cookie: pr_session=$TOKEN" -H "Content-Type: application/json" -d "{\"municipalityCode\":\"$CODE12\",\"label\":\"Badalona\"}" "http://127.0.0.1:$PORT/api/favorites")
[ "$APICODER" = "400" ] && rg -q "OBS_ZONES_LIMIT" /tmp/qa-obs-d3d4/zona12.json && { echo "  ✓ POST 11a zona → 400 OBS_ZONES_LIMIT"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO topall → $APICODER $(cat /tmp/qa-obs-d3d4/zona12.json)"; FAIL=$((FAIL+1)); }
# upsert amable: reintentar una zona que JA té (BCN) no dona error
APICODER2=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Cookie: pr_session=$TOKEN" -H "Content-Type: application/json" -d '{"municipalityCode":"080193","label":"Barcelona"}' "http://127.0.0.1:$PORT/api/favorites")
[ "$APICODER2" = "200" ] && { echo "  ✓ upsert amable: reintentar BCN no compta plaça"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO upsert → $APICODER2"; FAIL=$((FAIL+1)); }

echo "── [7] D3: estrella del mapa amb missatge propi (Badalona, RC real ICGC) ──"
# El panell de consulta amb l'estrella s'obre des del BUSCADOR DE REFERÈNCIA
# CATASTRAL (lookup sense edifici → l'estrella desa la ZONA MUNI): RC 7393201DF3879C
# és una parcel·la REAL de Badalona (ICGC) → el POST topa amb el límit 10/10.
$AB eval "location.hash='#/mapa';'nav'" >/dev/null
sleep 3
$AB eval "(() => { const i=[...document.querySelectorAll('input')].find(x=>/CATASTRAL/i.test(x.placeholder||'')); if(!i) return 'CAP INPUT'; const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(i,'7393201DF3879C'); i.dispatchEvent(new Event('input',{bubbles:true})); return 'omplit'; })()" >/dev/null
$AB eval "(() => { const b=[...document.querySelectorAll('button')].find(x=>/^(cercar|buscar)$/i.test(x.textContent.trim())); b?.click(); return b ? 'cercat' : 'CAP BOTÓ'; })()" >/dev/null
waitfor "panell de consulta amb estrella (municipi Badalona)" "Boolean(document.querySelector('button[title*=\\\"preferits\\\"]'))"
$AB eval "(() => { const b=document.querySelector('button[title*=\\\"preferits\\\"]'); b?.click(); return 'star'; })()" >/dev/null
sleep 2
check "missatge de límit a l'estrella (no error genèric)" "document.body.innerText.includes('Has arribat al límit') && document.body.innerText.includes('Observatori')"

echo "── [8] PREMIUM red line: favorits IL·LIMITATS + Observatori 403 ──"
PREM_ID=$(DATABASE_URL="$DATABASE_URL" bun -e "const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();db.user.findUnique({where:{email:'premium@preureal.cat'},select:{id:true}}).then(u=>{console.log(u.id);return db.\$disconnect()})")
TOKENPREM=$(bun -e "
const { SignJWT } = require('jose');
const enc = new TextEncoder().encode('dev-secret-preureal-local');
const t = await new SignJWT({ userId: '$PREM_ID', email: 'premium@preureal.cat', role: 'USER', plan: 'PREMIUM', tv: 0 })
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1d').sign(enc);
console.log(t);
")
APICODER3=$(curl -s -o /tmp/qa-obs-d3d4/zona12prem.json -w "%{http_code}" -X POST -H "Cookie: pr_session=$TOKENPREM" -H "Content-Type: application/json" -d "{\"municipalityCode\":\"$CODE12\",\"label\":\"Badalona\"}" "http://127.0.0.1:$PORT/api/favorites")
[ "$APICODER3" = "200" ] && { echo "  ✓ PREMIUM: 12a zona OK (favorit publicat il·limitat, D3 el respeta)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO red line Premium → $APICODER3"; FAIL=$((FAIL+1)); }
APICODER4=$(curl -s -o /dev/null -w "%{http_code}" -H "Cookie: pr_session=$TOKENPREM" "http://127.0.0.1:$PORT/api/observatori")
[ "$APICODER4" = "403" ] && { echo "  ✓ PREMIUM: /api/observatori 403 PLAN_REQUIRED"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO gating observatori → $APICODER4"; FAIL=$((FAIL+1)); }
APICODER5=$(curl -s -o /dev/null -w "%{http_code}" -H "Cookie: pr_session=$TOKENPREM" "http://127.0.0.1:$PORT/api/observatori/notificacions")
[ "$APICODER5" = "403" ] && { echo "  ✓ PREMIUM: /api/observatori/notificacions 403"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO gating notificacions → $APICODER5"; FAIL=$((FAIL+1)); }

echo "── [9] mòbil 390x844 (PRO) ──"
$AB eval "document.cookie='pr_session=$TOKEN; path=/; max-age=2592000';'pro'" >/dev/null
$AB eval "location.hash='#/panell?tab=observatori';'nav'" >/dev/null
$AB set viewport 390 844 >/dev/null
sleep 2
$AB reload >/dev/null 2>&1
$AB wait --load networkidle >/dev/null 2>&1
sleep 3
MOB=$($AB eval "document.body.innerText")
echo "$MOB" | rg -q "Observatori del lloguer" && echo "  ✓ hub usable en mòbil" && PASS=$((PASS+1)) || { echo "  ✗ FALLO mòbil"; FAIL=$((FAIL+1)); }
OVF=$($AB eval "document.documentElement.scrollWidth > document.documentElement.clientWidth + 4" 2>/dev/null | tail -1)
[ "$OVF" = "false" ] && echo "  ✓ sense overflow horitzontal" && PASS=$((PASS+1)) || { echo "  ✗ overflow horitzontal!"; FAIL=$((FAIL+1)); }

echo "── [10] errors de consola ──"
ERRS=$($AB errors 2>/dev/null | rg -v "^$" | head -8 || true)
if [ -z "$ERRS" ]; then echo "  ✓ 0 errors de consola"; PASS=$((PASS+1)); else echo "  ✗ errors: $ERRS"; FAIL=$((FAIL+1)); fi

echo ""
echo "══ RESULTAT: $PASS OK · $FAIL FALLOS ══"
[ "$FAIL" = "0" ]
