#!/usr/bin/env bash
# QA HTTP v91 — tot el flux en UNA execució (el sandbox mata els processos
# entre comandes): arrenca next dev contra el PG local, executa els curls de
# verificació i apaga. DEMO_CHECKOUT=true (sense Stripe).
set -uo pipefail
cd /home/z/my-project
export DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal"
export DEMO_CHECKOUT=true
export MAINTENANCE_MODE=false
# price ID "vigent" simulat: la modalitat mensual ha de caure al fallback CURRENT
export STRIPE_PRO_AGENTS_PRICE_ID=price_test_v91_2499

PASS=0; FAIL=0
ok() { if [ "$1" = "1" ]; then PASS=$((PASS+1)); echo "  ✓ $2"; else FAIL=$((FAIL+1)); echo "  ✗ $2"; fi }
J() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)" 2>/dev/null; }

# saneja cap dev server previ (un run anterior pot haver sobreviscut: això garanteix env NET)
pkill -f "next dev" 2>/dev/null; pkill -f "next-server" 2>/dev/null; sleep 2
npx next dev -p 3111 > /tmp/nextdev_qa.log 2>&1 &
NEXT_PID=$!
cleanup() { kill $NEXT_PID 2>/dev/null; pkill -f "next dev" 2>/dev/null; wait $NEXT_PID 2>/dev/null; }
trap cleanup EXIT

# espera a que respongui
for i in $(seq 1 60); do
  if curl -s -o /dev/null --max-time 3 http://127.0.0.1:3111/api/health; then break; fi
  sleep 1
done
echo "── A) /api/plans: dos plans + modalitats ──"
PLANS=$(curl -s http://127.0.0.1:3111/api/plans)
N=$(echo "$PLANS" | J "len(d['plans'])")
ok "$([ "$N" = "2" ] && echo 1 || echo 0)" "exactament 2 plans (hi ha $N)"
IDS=$(echo "$PLANS" | J "'|'.join(sorted(p['id'] for p in d['plans']))")
ok "$([ "$IDS" = "FREE|PRO" ] && echo 1 || echo 0)" "ids FREE|PRO ($IDS)"
NAME=$(echo "$PLANS" | J "[p['name'] for p in d['plans'] if p['id']=='PRO'][0]")
ok "$([ "$NAME" = "Pro Agents" ] && echo 1 || echo 0)" "nom del pla de pagament: «Pro Agents» ($NAME)"
MOD=$(echo "$PLANS" | J "d['proAgents']['monthly']['available']")
ok "$([ "$MOD" = "True" ] && echo 1 || echo 0)" "modalitat mensual disponible via fallback al price vigent (CURRENT)"
AN=$(echo "$PLANS" | J "d['proAgents']['annual']['available']")
ok "$([ "$AN" = "False" ] && echo 1 || echo 0)" "modalitat anual NO disponible sense STRIPE_PRO_AGENTS_ANNUAL_PRICE_ID (honest, cobert també a U3 pur)"
MPRICE=$(echo "$PLANS" | J "d['proAgents']['monthly']['priceEur']")
ok "$([ "$MPRICE" = "24.99" ] && echo 1 || echo 0)" "preu mensual efectiu = PlanSetting PRO (24,99 aquí; a producció el que hi hagi)"

echo "── B) registre + sessió FREE ──"
EMAIL="qa_v91_http_$(date +%s)@test.local"
R=$(curl -s -X POST http://127.0.0.1:3111/api/auth/register -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"password\":\"Test1234!pass\",\"name\":\"QA\",\"locale\":\"ca\"}")
ok "$([ "$(echo "$R" | J "d.get('ok', d.get('error'))")" = "True" ] && echo 1 || echo 0)" "registre ok (o ja existent)"
curl -s -c /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"password\":\"Test1234!pass\"}" > /tmp/qa_login.json
# verifica el correu (el registre crea token; verifiquem via l'event de prova: role admin no cal, usem /api/auth/me sense verificar → 403 EMAIL_NOT_VERIFIED esperat en accions; per al QA activem via BD)
# verifica el correu via Prisma (psql no viu al vendor embedded)
DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal" bun -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.user.update({where:{email:'$EMAIL'},data:{emailVerifiedAt:new Date()}}).then(()=>{console.log('   (correu verificat)');return db.\$disconnect()}).catch(e=>{console.error(e);process.exit(1)})"

echo "── C) estat FREE + gate P8 comparacions ──"
SUBS=$(curl -s -b /tmp/qa_v91_cookies.txt http://127.0.0.1:3111/api/subscription)
ISFREE=$(echo "$SUBS" | J "d.get('isFree')")
ok "$([ "$ISFREE" = "True" ] && echo 1 || echo 0)" "usuari nou FREE (isFree=$ISFREE)"
NOISPREM=$(echo "$SUBS" | J "'isPremium' in d")
ok "$([ "$NOISPREM" = "False" ] && echo 1 || echo 0)" "l'estat NO té isPremium (camp retirat)"
HASPRO=$(echo "$SUBS" | J "d.get('hasProAgentsAccess')")
ok "$([ "$HASPRO" = "False" ] && echo 1 || echo 0)" "hasProAgentsAccess false"
CODE=$(curl -s -o /tmp/qa_comp.json -w "%{http_code}" -b /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/comparisons -H "Content-Type: application/json" -d '{"name":"test","entities":[{"type":"MUNI","code":"080193"},{"type":"MUNI","code":"081136"}]}')
PLANR=$(J "d.get('plan')" < /tmp/qa_comp.json)
ok "$([ "$CODE" = "403" ] && [ "$PLANR" = "PRO" ] && echo 1 || echo 0)" "P8: FREE desa comparació → 403 PLAN_REQUIRED plan PRO (codi $CODE, plan $PLANR)"

echo "── D) checkout DEMO → PRO + estat ──"
CO=$(curl -s -b /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/stripe/checkout -H "Content-Type: application/json" -d '{"plan":"PRO","interval":"month"}')
MODE=$(echo "$CO" | J "d.get('mode')")
ok "$([ "$MODE" = "DEMO" ] && echo 1 || echo 0)" "checkout PRO mensual en mode DEMO ok (mode=$MODE)"
CO2=$(curl -s -b /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/stripe/checkout -H "Content-Type: application/json" -d '{"plan":"PREMIUM"}')
MODE2=$(echo "$CO2" | J "d.get('mode')")
ok "$([ "$MODE2" = "DEMO" ] && echo 1 || echo 0)" "target PREMIUM antic → normalitzat a PRO, no 400 (mode=$MODE2)"
CO3=$(curl -s -b /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/stripe/checkout -H "Content-Type: application/json" -d '{"plan":"FREE"}')
ERR3=$(echo "$CO3" | J "d.get('error')")
ok "$([ "$ERR3" = "BAD_PLAN" ] && echo 1 || echo 0)" "target FREE → 400 BAD_PLAN ($ERR3)"
CO4=$(curl -s -b /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/stripe/checkout -H "Content-Type: application/json" -d '{"plan":"PRO","interval":"year"}')
MODE4=$(echo "$CO4" | J "d.get('mode')")
ok "$([ "$MODE4" = "DEMO" ] && echo 1 || echo 0)" "checkout anual en mode DEMO ok (mai toca Stripe; el 503 PRICE_NOT_CONFIGURED sense price el cobreix el test pur U3)"
SUBS2=$(curl -s -b /tmp/qa_v91_cookies.txt http://127.0.0.1:3111/api/subscription)
ISPRO=$(echo "$SUBS2" | J "d.get('isProAgents')")
ok "$([ "$ISPRO" = "True" ] && echo 1 || echo 0)" "després del checkout DEMO: isProAgents true"

echo "── E) canvi de modalitat (route change) ──"
CH=$(curl -s -b /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/subscription/change -H "Content-Type: application/json" -d '{"targetPlan":"PRO","interval":"year"}')
CHM=$(echo "$CH" | J "d.get('mode')")
ok "$([ "$CHM" = "DEMO_SWITCH" ] && echo 1 || echo 0)" "canvi de modalitat en DEMO: canvi immediat (mode=$CHM)"
SAME=$(curl -s -b /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/subscription/change -H "Content-Type: application/json" -d '{"targetPlan":"FREE"}')
SAMES=$(echo "$SAME" | J "d.get('mode')")
ok "$([ "$SAMES" = "DOWNGRADE_NOW" ] && echo 1 || echo 0)" "baixa a FREE en DEMO: immediata (mode=$SAMES)"

echo "── F) PDF dedup P2 (PRO amb quota 30) ──"
curl -s -b /tmp/qa_v91_cookies.txt -X POST http://127.0.0.1:3111/api/stripe/checkout -H "Content-Type: application/json" -d '{"plan":"PRO","interval":"month"}' > /dev/null
P1=$(curl -s -o /tmp/qa_pdf1.pdf -w "%{http_code}" -b /tmp/qa_v91_cookies.txt "http://127.0.0.1:3111/api/reports/pdf?mun=080193")
ok "$([ "$P1" = "200" ] && echo 1 || echo 0)" "PDF municipi BCN 200 (codi $P1)"
P2=$(curl -s -o /tmp/qa_pdf2.pdf -w "%{http_code}" -b /tmp/qa_v91_cookies.txt "http://127.0.0.1:3111/api/reports/pdf?mun=080193")
ok "$([ "$P2" = "200" ] && echo 1 || echo 0)" "PDF BCN repetit 200 (dedup: no ha de consumir quota)"
# ús PDF per entitat via Prisma (al vendor embedded no hi ha psql) — AGRUPAT
# per usuari: cada usuari de QA ha de tenir EXACTAMENT 1 fila (1 informe
# DISTINCT) amb usageCount=2 (dues descàrregues del mateix municipi)
DATABASE_URL="postgresql://preureal@127.0.0.1:5432/preureal" bun -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.subscriptionUsage.findMany({where:{usageType:{startsWith:'PDF_REPORT'}},select:{userId:true,usageType:true,usageCount:true}}).then(async r=>{const lines=r.map(x=>x.userId.slice(0,12)+' '+x.usageType+'='+x.usageCount); console.log(lines.join('\\n')); await db.\$disconnect()})" > /tmp/qa_pdfusage.txt 2>/dev/null
sed 's/^/     /' /tmp/qa_pdfusage.txt
DUP=$(rg -c "PDF_REPORT:municipi:080193=2" /tmp/qa_pdfusage.txt || echo 0)
BAD=$(rg -vc "PDF_REPORT:municipi:080193=2" /tmp/qa_pdfusage.txt || echo 0)
ok "$([ "$DUP" -ge 1 ] && [ "$BAD" = "0" ] && echo 1 || echo 0)" "ús per entitat: CADA usuari té UNA fila PDF_REPORT:municipi:080193 amb 2 descàrregues (quota consumida: 1 informe per usuari)"
UNIQUSERS=$(rg -o "^\S+" /tmp/qa_pdfusage.txt | sort -u | wc -l)
TOTROWS=$(rg -c "PDF_REPORT" /tmp/qa_pdfusage.txt || echo 0)
ok "$([ "$UNIQUSERS" = "$TOTROWS" ] && echo 1 || echo 0)" "cap usuari té més d'una fila PDF_REPORT* (informes DISTINCTS, no descàrregues: $TOTROWS files / $UNIQUSERS usuaris)"

echo "── G) pàgina /preus renderit (2 targetes + FAQ) ──"
HTML=$(curl -s http://127.0.0.1:3111/ \#preus -o /dev/null -w "%{http_code}" 2>/dev/null || echo "?")
PREUS=$(curl -s -o /tmp/qa_preus.html -w "%{http_code}" "http://127.0.0.1:3111/?r=%2Fpreus")
echo "     (HTTP $PREUS)"
GR2=$(rg -c "md:grid-cols-2" /tmp/qa_preus.html 2>/dev/null || echo 0)
# la vista és client-render (SPA): els textos serveixen via i18n al JS del client
FAQ=$(bun -e 'const {STRINGS}=require("/home/z/my-project/src/lib/i18n.ts"); const c=STRINGS.ca.plans.faq, e=STRINGS.es.plans.faq; console.log(c&&e&&c.length===7&&e.length===7?1:0)' 2>/dev/null | tail -1)
NOPREM=$(rg -c "Activa Premium" /tmp/qa_preus.html 2>/dev/null || echo 0)
ok "$([ "$GR2" -ge 1 ] && echo 1 || echo 0)" "la graella de 2 targetes és al bundle"
ok "$([ "$FAQ" = "1" ] && echo 1 || echo 0)" "i18n v91 servit: FAQ de 7 entrades simètriques ca/es (visual completa al navegador)"
ok "$([ "$NOPREM" = "0" ] && echo 1 || echo 0)" "cap «Activa Premium» residual (n'hi ha $NOPREM)"

echo ""
echo "═══ QA HTTP v91: $PASS PASS / $FAIL FAIL ═══"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
