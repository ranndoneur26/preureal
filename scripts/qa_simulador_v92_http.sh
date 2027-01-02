#!/usr/bin/env bash
# QA HTTP v92 — Simulador d'inversió inmobiliària (mòdul PRO). Tot el flux en
# UNA execució (el sandbox mata processos entre comandes): arrenca next dev
# contra el PG local sembrat (947 municipis REALS), executa els curls i apaga.
# DEMO_CHECKOUT=true (sense Stripe). CAP escriptura a la BD pel simulador
# (es verifica: events i municipis iguals abans i després de les crides).
set -uo pipefail
cd /home/z/my-project
export DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal"
export DEMO_CHECKOUT=true
export MAINTENANCE_MODE=false

PASS=0; FAIL=0
ok() { if [ "$1" = "1" ]; then PASS=$((PASS+1)); echo "  ✓ $2"; else FAIL=$((FAIL+1)); echo "  ✗ $2"; fi }
J() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)" 2>/dev/null; }

pkill -f "next dev" 2>/dev/null; pkill -f "next-server" 2>/dev/null; sleep 2
npx next dev -p 3111 > /tmp/nextdev_qa92.log 2>&1 &
NEXT_PID=$!
cleanup() { kill $NEXT_PID 2>/dev/null; pkill -f "next dev" 2>/dev/null; wait $NEXT_PID 2>/dev/null; }
trap cleanup EXIT

for i in $(seq 1 90); do
  if curl -s -o /dev/null --max-time 3 http://127.0.0.1:3111/api/health; then break; fi
  sleep 1
done

echo "── A) /api/plans: flag simuladorInversio (PRO sí, FREE no) ──"
PLANS=$(curl -s http://127.0.0.1:3111/api/plans)
FSIM=$(echo "$PLANS" | J "[p['features'].get('simuladorInversio') for p in d['plans'] if p['id']=='FREE'][0]")
PSIM=$(echo "$PLANS" | J "[p['features'].get('simuladorInversio') for p in d['plans'] if p['id']=='PRO'][0]")
ok "$([ "$FSIM" = "False" ] && echo 1 || echo 0)" "FREE: simuladorInversio=false ($FSIM)"
ok "$([ "$PSIM" = "True" ] && echo 1 || echo 0)" "PRO: simuladorInversio=true ($PSIM)"

echo "── B) sessió: 401 sense sessió; registre FREE → 403 PLAN_REQUIRED ──"
R=$(curl -s -o /dev/null -w "%{http_code}" -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":180000,"monthlyRent":950}')
ok "$([ "$R" = "401" ] && echo 1 || echo 0)" "POST /api/simulador sense sessió → 401 (hi ha $R)"

EMAIL="qa_v92_sim_$(date +%s)@test.local"
curl -s -X POST http://127.0.0.1:3111/api/auth/register -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"password\":\"Test1234!pass\",\"name\":\"QA v92\",\"locale\":\"ca\"}" > /dev/null
curl -s -c /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"password\":\"Test1234!pass\"}" > /dev/null
DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal" bun -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.user.update({where:{email:'$EMAIL'},data:{emailVerifiedAt:new Date()}}).then(()=>{return db.\$disconnect()}).catch(e=>{console.error(e);process.exit(1)})"

R=$(curl -s -o /tmp/q92_free.json -w "%{http_code}" -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":180000,"monthlyRent":950}')
E=$(cat /tmp/q92_free.json | J "d.get('error','')")
ok "$([ "$R" = "403" ] && [ "$E" = "PLAN_REQUIRED" ] && echo 1 || echo 0)" "FREE verificat → 403 PLAN_REQUIRED ($R/$E)"
P=$(cat /tmp/q92_free.json | J "d.get('plan','')")
ok "$([ "$P" = "PRO" ] && echo 1 || echo 0)" "el pla exigit al payload és PRO ($P)"

echo "── C) checkout DEMO → PRO → mode manual (exemple exacte de la mostra) ──"
CO=$(curl -s -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/stripe/checkout -H "Content-Type: application/json" -d '{"plan":"PRO"}')
DMODE=$(echo "$CO" | J "d.get('mode','')")
ok "$([ "$DMODE" = "DEMO" ] && echo 1 || echo 0)" "checkout DEMO actiu ($DMODE)"
# línia base d'events DESPRÉS del checkout (el registre/login/checkout sí escriuen)
EV0=$(DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal" bun -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.event.count().then(n=>{console.log(n);return db.\$disconnect()})")
MUNI0=$(DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal" bun -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.municipality.count().then(n=>{console.log(n);return db.\$disconnect()})")

R=$(curl -s -o /tmp/q92_man.json -w "%{http_code}" -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":180000,"monthlyRent":950,"renovation":10000,"annualExpenses":1800}')
ok "$([ "$R" = "200" ] && echo 1 || echo 0)" "mode manual → 200 ($R)"
G=$(cat /tmp/q92_man.json | J "d['calc']['grossYieldPct']")
N=$(cat /tmp/q92_man.json | J "d['calc']['netYieldPct']")
ok "$([ "$G" = "6" ] && echo 1 || echo 0)" "yield bruta = 6,00 % de la mostra ($G)"
ok "$([ "$N" = "5.05" ] && echo 1 || echo 0)" "yield neta = 5,05 % de la mostra ($N)"
MODE=$(cat /tmp/q92_man.json | J "d['rent']['mode']")
ok "$([ "$MODE" = "MANUAL" ] && echo 1 || echo 0)" "rent.mode=MANUAL ($MODE)"
TI=$(cat /tmp/q92_man.json | J "d['calc']['totalInvestment']")
ok "$([ "$TI" = "190000" ] && echo 1 || echo 0)" "inversió total 190.000 = compra+reforma ($TI)"

echo "── D) mode municipi: renta REGISTRADA real de Manresa (081136) ──"
R=$(curl -s -o /tmp/q92_muni.json -w "%{http_code}" -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":180000,"municipalityCode":"081136","renovation":10000,"annualExpenses":1800}')
ok "$([ "$R" = "200" ] && echo 1 || echo 0)" "mode municipi Manresa → 200 ($R)"
RV=$(cat /tmp/q92_muni.json | J "d['rent']['value']")
ok "$([ "$RV" = "584.7" ] && echo 1 || echo 0)" "renta registrada de Manresa = 584,7 €/mes, la de la BD ($RV)"
RM=$(cat /tmp/q92_muni.json | J "d['rent']['mode']")
ok "$([ "$RM" = "MUNICIPAL" ] && echo 1 || echo 0)" "rent.mode=MUNICIPAL ($RM)"
RP=$(cat /tmp/q92_muni.json | J "d['municipality']['rentPeriod']")
ok "$([ "$RP" = "2025" ] && echo 1 || echo 0)" "període 2025 ($RP)"
VAR=$(cat /tmp/q92_muni.json | J "d['municipality']['variationPct']")
ok "$([ "$VAR" = "5.8" ] && echo 1 || echo 0)" "variació interanual +5,8 % (584,7 vs 552,8) ($VAR)"
G2=$(cat /tmp/q92_muni.json | J "d['calc']['grossYieldPct']")
ok "$([ "$G2" = "3.69" ] && echo 1 || echo 0)" "yield de referència amb la renta oficial: 3,69 % ($G2)"

echo "── E) validacions honestes: BAD_PRICE, NO_MODE, 404, comarca ref ──"
R=$(curl -s -o /tmp/q92_bad.json -w "%{http_code}" -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":0,"monthlyRent":950}')
E=$(cat /tmp/q92_bad.json | J "d.get('error','')")
ok "$([ "$R" = "400" ] && [ "$E" = "BAD_PRICE" ] && echo 1 || echo 0)" "preu 0 → 400 BAD_PRICE ($R/$E)"
R=$(curl -s -o /tmp/q92_nomode.json -w "%{http_code}" -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":100000}')
E=$(cat /tmp/q92_nomode.json | J "d.get('error','')")
ok "$([ "$R" = "400" ] && [ "$E" = "NO_MODE" ] && echo 1 || echo 0)" "cap mode → 400 NO_MODE ($R/$E)"
R=$(curl -s -o /tmp/q92_404.json -w "%{http_code}" -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":180000,"municipalityCode":"999999"}')
ok "$([ "$R" = "404" ] && echo 1 || echo 0)" "municipi inexistent → 404 ($R)"
# municipi amb referència de comarca (Bassella 250447, ref 612): camí marcat
R=$(curl -s -o /tmp/q92_ref.json -w "%{http_code}" -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":180000,"municipalityCode":"250447"}')
REFV=$(cat /tmp/q92_ref.json | J "d['rent']['value']")
REFC=$(cat /tmp/q92_ref.json | J "d['rent']['isComarcaRef']")
ok "$([ "$R" = "200" ] && [ "$REFV" = "612" ] && [ "$REFC" = "True" ] && echo 1 || echo 0)" "Bassella → ref de comarca 612 marcada com a estimació ($R/$REFV/$REFC)"

echo "── F) comparativa: mateixa inversió, rendes oficials, ordenada per neta ──"
R=$(curl -s -o /tmp/q92_comp.json -w "%{http_code}" -b /tmp/qa92_cookies.txt -X POST http://127.0.0.1:3111/api/simulador -H "content-type: application/json" -d '{"purchasePrice":180000,"municipalityCode":"081136","renovation":10000,"annualExpenses":1800,"compareCodes":["080193","170792","250447"]}')
ok "$([ "$R" = "200" ] && echo 1 || echo 0)" "comparativa 4 municipis → 200 ($R)"
CN=$(cat /tmp/q92_comp.json | J "len(d['comparison'])")
ok "$([ "$CN" = "4" ] && echo 1 || echo 0)" "4 files de comparativa ($CN)"
FIRST=$(cat /tmp/q92_comp.json | J "d['comparison'][0]['name']")
ok "$([ "$FIRST" = "Barcelona" ] && echo 1 || echo 0)" "la millor yield neta és Barcelona ($FIRST)"
BAR=$(cat /tmp/q92_comp.json | J "[r for r in d['comparison'] if r['name']=='Barcelona'][0]['rent']")
ok "$([ "$BAR" = "1134.6" ] && echo 1 || echo 0)" "Barcelona amb la seva renta oficial registrada ($BAR)"
BNET=$(cat /tmp/q92_comp.json | J "[r for r in d['comparison'] if r['name']=='Barcelona'][0]['netYieldPct']")
ok "$([ "$BNET" = "6.22" ] && echo 1 || echo 0)" "BCN yield neta 6,22 % ((1134,6×12−1.800)/190.000) ($BNET)"
REFROW=$(cat /tmp/q92_comp.json | J "[r for r in d['comparison'] if r['name']=='Bassella'][0]['isComarcaRef']")
ok "$([ "$REFROW" = "True" ] && echo 1 || echo 0)" "fila de Bassella marcada com a referència de comarca ($REFROW)"

echo "── G) CAP escriptura a la BD pel simulador (events i municipis intactes) ──"
EV1=$(DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal" bun -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.event.count().then(n=>{console.log(n);return db.\$disconnect()})")
MUNI1=$(DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal" bun -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.municipality.count().then(n=>{console.log(n);return db.\$disconnect()})")
ok "$([ "$EV1" = "$EV0" ] && echo 1 || echo 0)" "files Event iguals després de TOTES les crides al simulador ($EV0 → $EV1)"
ok "$([ "$MUNI1" = "$MUNI0" ] && [ "$MUNI0" = "947" ] && echo 1 || echo 0)" "947 municipis intactes ($MUNI0 → $MUNI1)"

echo "── H) landing /simulador renderit (HashBridge + metadata) ──"
H=$(curl -s -o /tmp/q92_page.html -w "%{http_code}" "http://127.0.0.1:3111/simulador")
T=$(grep -o "<title>[^<]*</title>" /tmp/q92_page.html | head -1)
ok "$([ "$H" = "200" ] && echo 1 || echo 0)" "GET /simulador → 200 ($H)"
ok "$(echo "$T" | grep -qi "Simulador" && echo 1 || echo 0)" "title amb «Simulador» ($T)"

echo ""
echo "════ RESULTAT: $PASS ✓ · $FAIL ✗ ════"
[ "$FAIL" = "0" ]
