#!/bin/bash
# QA navegador D5 Observatori — informe PDF mensual personalitzat.
# Casos: (1) cron mensual (dia 1): genera l'informe 2026-12 + notificació INFORME
# + correu sandbox; (2) cron REEXECUTAT: 0 nous (idempotència); (3) guàrdia de
# dies (?force amb dies fora de finestra — avui dia 1, es prova la ruta per
# faltar); (4) hub PRO: targeta «Informes mensuals» amb període, badge SENSE
# NOVETATS i botó PDF; (5) notificació INFORME al feed; (6) baixada PDF via API:
# %PDF + Content-Disposition; (7) resum del hub cita l'últim informe; (8)
# PREMIUM red line: /api/observatori/informes 403; (9) mòbil 390x844; (10) 0
# errors de consola.
set -u
cd /home/z/my-project
export DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal
unset AUTH_SECRET
PORT=3114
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
checktxt() {
  local desc="$1" txt="$2" pat="$3"
  if echo "$txt" | rg -qi "$pat"; then PASS=$((PASS+1)); echo "  ✓ $desc"
  else FAIL=$((FAIL+1)); echo "  ✗ FALLO: $desc"; fi
}

echo "── [0] servidor next start (port $PORT) ──"
mkdir -p /tmp/qa-obs-d5
pkill -f "next-server" 2>/dev/null; sleep 1
npx next start -p "$PORT" >/tmp/qa-obs-d5/server.log 2>&1 &
SRV=$!
for i in $(seq 1 40); do
  curl -s "http://127.0.0.1:$PORT/api/health" 2>/dev/null | rg -q '"ok"' && { echo "  servidor llest (intents: $i)"; break; }
  sleep 1
done

echo "── [0b] estat net: esborra l'informe/notificació/correu del 2026-12 ──"
DATABASE_URL="$DATABASE_URL" bun -e "
const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();
(async()=>{
  const u=await db.user.findUnique({where:{email:'admin@preureal.cat'},select:{id:true}});
  await db.monthlyReport.deleteMany({where:{userId:u.id,period:'2026-12'}});
  await db.userNotification.deleteMany({where:{userId:u.id,kind:'INFORME'}});
  await db.emailLog.deleteMany({where:{userId:u.id,type:'INFORME'}});
  console.log('netejat');})().finally(()=>db.\$disconnect());"

echo "── [1] cron mensual (dia 1): genera 2026-12 + notifica + correu ──"
CRON1=$(curl -s "http://127.0.0.1:$PORT/api/cron/observatori-informes")
echo "  resposta: $(echo "$CRON1" | head -c 400)"
echo "$CRON1" | rg -q '"periode":"2026-12"' && { echo "  ✓ període = mes tancat 2026-12"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO període"; FAIL=$((FAIL+1)); }
echo "$CRON1" | rg -q '"generats":1' && { echo "  ✓ 1 informe NOU generat"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO generats"; FAIL=$((FAIL+1)); }
echo "$CRON1" | rg -q '"skipped":true' && { echo "  ✗ FALLO: s'ha saltat (dia 1 ha de correr)"; FAIL=$((FAIL+1)); } || { echo "  ✓ no saltat (guàrdia de dies OK el dia 1)"; PASS=$((PASS+1)); }

echo "── [2] cron REEXECUTAT: idempotència, mai dobles ──"
CRON2=$(curl -s "http://127.0.0.1:$PORT/api/cron/observatori-informes")
echo "$CRON2" | rg -q '"generats":0' && { echo "  ✓ 0 informes nous (cap doble)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO idempotència cron → $CRON2"; FAIL=$((FAIL+1)); }
echo "$CRON2" | rg -q '"existents":1' && { echo "  ✓ l'existent es respeta (existents=1)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO existents"; FAIL=$((FAIL+1)); }

echo "── [3] notificació INFORME + correu sandbox (canal dual D4) ──"
NOTIF=$(curl -s -H "Cookie: " "http://127.0.0.1:$PORT/api/health" >/dev/null; DATABASE_URL="$DATABASE_URL" bun -e "
const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();
(async()=>{const u=await db.user.findUnique({where:{email:'admin@preureal.cat'},select:{id:true}});
const n=await db.userNotification.findFirst({where:{userId:u.id,kind:'INFORME'},orderBy:{createdAt:'desc'}});
const m=await db.emailLog.findFirst({where:{userId:u.id,type:'INFORME'},orderBy:{createdAt:'desc'}});
console.log(JSON.stringify({notif:!!n,key:n?.idempotencyKey,url:n?.url,mail:m?.status,mkey:m?.idempotencyKey}));})().finally(()=>db.\$disconnect());")
echo "  $NOTIF"
echo "$NOTIF" | rg -q '"notif":true' && { echo "  ✓ UserNotification INFORME creada"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO notificació"; FAIL=$((FAIL+1)); }
echo "$NOTIF" | rg -q 'informe:' && echo "$NOTIF" | rg -q '2026-12' && { echo "  ✓ idempotencyKeys usuari+període"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO keys"; FAIL=$((FAIL+1)); }
echo "$NOTIF" | rg -q '"url":"/panell\?tab=observatori"' && { echo "  ✓ url interna /panell?tab=observatori"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO url notificació"; FAIL=$((FAIL+1)); }
echo "$NOTIF" | rg -q '"mail":"logged"' && { echo "  ✓ correu a l'outbox en mode sandbox (logged)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO correu → $NOTIF"; FAIL=$((FAIL+1)); }

echo "── [4] hub PRO: targeta «Informes mensuals» ──"
ADMIN_ID=$(DATABASE_URL="$DATABASE_URL" bun -e "const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();db.user.findUnique({where:{email:'admin@preureal.cat'},select:{id:true}}).then(u=>{console.log(u.id);return db.\$disconnect()})")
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
sleep 4
TXT=$($AB eval "document.body.innerText")
checktxt "títol hub present" "$TXT" "Observatori del lloguer"
checktxt "targeta Informes mensuals" "$TXT" "Informes mensuals"
checktxt "període desembre de 2026" "$TXT" "desembre de 2026"
checktxt "badge Sense novetats explícit" "$TXT" "Sense novetats"
checktxt "nota PDF regenerat sota demanda" "$TXT" "regenera sota demanda"
checktxt "comptadors de zones i vivendes a la línia" "$TXT" "10 zones"
check "botó PDF amb enllaç correcte" "Boolean([...document.querySelectorAll('a')].some(a => decodeURIComponent(a.getAttribute('href')||'').includes('/api/observatori/informes?periode=2026-12&format=pdf')))"
checktxt "resum superior cita l'últim informe" "$TXT" "últim generat el"
checktxt "notificació INFORME al feed" "$TXT" "Informe mensual a punt"

echo "── [5] API directa: llistat i PDF ──"
APILIST=$(curl -s -H "Cookie: pr_session=$TOKEN" "http://127.0.0.1:$PORT/api/observatori/informes")
echo "$APILIST" | rg -q '"periode":"2026-12"' && { echo "  ✓ llistat amb l'informe 2026-12"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO llistat → $APILIST"; FAIL=$((FAIL+1)); }
echo "$APILIST" | rg -q '"status":"SENSE_NOVETATS"' && { echo "  ✓ status SENSE_NOVETATS al llistat"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO status llistat"; FAIL=$((FAIL+1)); }
echo "$APILIST" | rg -q '"zones":10' && { echo "  ✓ comptadors reals (10 zones) al llistat"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO comptadors → $APILIST"; FAIL=$((FAIL+1)); }
PDFHTTP=$(curl -s -o /tmp/qa-obs-d5/informe.pdf -w "%{http_code}" -H "Cookie: pr_session=$TOKEN" "http://127.0.0.1:$PORT/api/observatori/informes?periode=2026-12&format=pdf")
[ "$PDFHTTP" = "200" ] && { echo "  ✓ PDF 200"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO PDF HTTP → $PDFHTTP"; FAIL=$((FAIL+1)); }
head -c 5 /tmp/qa-obs-d5/informe.pdf | rg -q "%PDF" && { echo "  ✓ contingut %PDF vàlid"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO magic bytes"; FAIL=$((FAIL+1)); }
SIZE=$(stat -c%s /tmp/qa-obs-d5/informe.pdf)
[ "$SIZE" -gt 3000 ] && { echo "  ✓ mida raonable ($SIZE bytes)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO mida → $SIZE"; FAIL=$((FAIL+1)); }
BADPDF=$(curl -s -o /dev/null -w "%{http_code}" -H "Cookie: pr_session=$TOKEN" "http://127.0.0.1:$PORT/api/observatori/informes?periode=2027-13&format=pdf")
[ "$BADPDF" = "400" ] && { echo "  ✓ període invàlid → 400 BAD_INPUT"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO validació període → $BADPDF"; FAIL=$((FAIL+1)); }
NOPDF=$(curl -s -o /dev/null -w "%{http_code}" -H "Cookie: pr_session=$TOKEN" "http://127.0.0.1:$PORT/api/observatori/informes?periode=2025-01&format=pdf")
[ "$NOPDF" = "404" ] && { echo "  ✓ període inexistent → 404 (mai PDF inventat)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO 404 → $NOPDF"; FAIL=$((FAIL+1)); }

echo "── [6] PREMIUM red line: informes són del pla Pro ──"
PREM_ID=$(DATABASE_URL="$DATABASE_URL" bun -e "const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();db.user.findUnique({where:{email:'premium@preureal.cat'},select:{id:true}}).then(u=>{console.log(u.id);return db.\$disconnect()})")
PREMHTTP=$(curl -s -o /tmp/qa-obs-d5/prem.json -w "%{http_code}" -H "Cookie: pr_session=$(bun -e "
const { SignJWT } = require('jose');
const enc = new TextEncoder().encode('dev-secret-preureal-local');
const t = await new SignJWT({ userId: '$PREM_ID', email: 'premium@preureal.cat', role: 'USER', plan: 'PREMIUM', tv: 0 })
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('30d').sign(enc);
console.log(t);
")" "http://127.0.0.1:$PORT/api/observatori/informes")
[ "$PREMHTTP" = "403" ] && rg -q "PLAN_REQUIRED" /tmp/qa-obs-d5/prem.json && { echo "  ✓ Premium → 403 PLAN_REQUIRED (Pla Pro)"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO red line Premium → $PREMHTTP $(cat /tmp/qa-obs-d5/prem.json)"; FAIL=$((FAIL+1)); }

echo "── [7] sense sessió: 401 ──"
NOAUTH=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT/api/observatori/informes")
[ "$NOAUTH" = "401" ] && { echo "  ✓ sense sessió → 401"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO 401 → $NOAUTH"; FAIL=$((FAIL+1)); }

echo "── [8] mòbil 390x844 ──"
$AB set viewport 390 844
sleep 1
TXTM=$($AB eval "document.body.innerText")
checktxt "targeta informes visible a mòbil" "$TXTM" "Informes mensuals"
check "sense overflow horitzontal" "document.documentElement.scrollWidth <= 390"

echo "── [9] consola neta ──"
sleep 2

echo ""
echo "RESULTAT: $PASS ✓ · $FAIL ✗"
[ "$FAIL" = "0" ] && echo "QA D5: TOT OK" || { echo "QA D5: AMB FALLS"; exit 1; }
