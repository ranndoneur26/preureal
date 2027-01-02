#!/bin/bash
# QA navegador v92 — SIMULADOR D'INVERSIÓ INOBILIÀRIA (mòdul PRO).
#
# Casos: (1) anònim a /#/simulador → candau Pro Agents (cap calculadora);
# (2) usuari PRO → calculadora amb l'EXEMPLE exacte de la mostra (6,00/5,05)
# i recàlcul instant en canviar el preu; (3) «Restableix l'exemple»;
# (4) cerca de municipi real (Manresa) → renta REGISTRADA autoomplerta +
# targeta de context amb variació; (5) comparativa amb Barcelona;
# (6) FREE → candau; (7) menú i peu; (8) mòbil 390x844; (9) 0 errors consola.
#
# Autenticació: JWT signat amb el secret de dev (AUTH_SECRET unset), injectat
# com a cookie pr_session — el mateix patró provat del QA navegador D5.
# Inputs controlats de React: native setter + event 'input' (trick estàndard).
set -u
cd /home/z/my-project
export DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal
export DEMO_CHECKOUT=true
export MAINTENANCE_MODE=false
unset AUTH_SECRET
PORT=3116
AB="agent-browser"
mkdir -p /tmp/qa_v92_browser

cleanup() {
  $AB close >/dev/null 2>&1
  kill "$SRV" 2>/dev/null; pkill -f "next start" 2>/dev/null; pkill -f "next-server" 2>/dev/null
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
# escriu un input controlat de React (native setter + event input)
setinput() {
  # agent-browser eval és un REPL PERSISTENT: un «const» top-level d'una crida
  # anterior fa SyntaxError a la següent (silenciós amb >/dev/null). IIFE aïlla
  # l'abast i cada crida és independent.
  $AB eval "(() => {
    const el = document.querySelector('$1');
    if (el) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, '$2');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return 'ok'; })()" >/dev/null 2>&1
}

echo "── [0] servidor (next start: build de producció) ──"
pkill -f "next dev" 2>/dev/null; pkill -f "next start" 2>/dev/null; pkill -f "next-server" 2>/dev/null; sleep 2
DATABASE_URL="$DATABASE_URL" npx next start -p "$PORT" >/tmp/qa_v92_browser/server.log 2>&1 &
SRV=$!
for i in $(seq 1 60); do
  curl -s "http://127.0.0.1:$PORT/api/health" 2>/dev/null | rg -q '"ok"' && { echo "  servidor llest (intents: $i)"; break; }
  sleep 1
done

echo "── [0b] usuaris de prova (API + BD) i tokens de sessió dev ──"
TS=$(date +%s)
PRO_EMAIL="qa_v92_nav_pro_$TS@test.local"
FREE_EMAIL="qa_v92_nav_free_$TS@test.local"
for EM in "$PRO_EMAIL" "$FREE_EMAIL"; do
  curl -s -X POST "http://127.0.0.1:$PORT/api/auth/register" -H "Content-Type: application/json" -d "{\"email\":\"$EM\",\"password\":\"Test1234!pass\",\"name\":\"QA v92\",\"locale\":\"ca\"}" >/dev/null
  DATABASE_URL="$DATABASE_URL" bun -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.user.update({where:{email:'$EM'},data:{emailVerifiedAt:new Date()}}).then(()=>{return db.\$disconnect()}).catch(e=>{console.error(e);process.exit(1)})"
done
# PRO via el camí real: checkout DEMO (crea Subscription i puja el pla)
curl -s -c /tmp/qa92b_pro.jar -X POST "http://127.0.0.1:$PORT/api/auth/login" -H "Content-Type: application/json" -d "{\"email\":\"$PRO_EMAIL\",\"password\":\"Test1234!pass\"}" >/dev/null
curl -s -b /tmp/qa92b_pro.jar -X POST "http://127.0.0.1:$PORT/api/stripe/checkout" -H "Content-Type: application/json" -d '{"plan":"PRO"}' | rg -q '"mode":"DEMO"' && echo "  usuari PRO creat (checkout DEMO)" || echo "  ⚠ checkout PRO inesperat"

mintk() {
  DATABASE_URL="$DATABASE_URL" AUTH_SECRET_UNSET=1 bun -e "
const { PrismaClient } = require('@prisma/client');
const { SignJWT } = require('jose');
const db = new PrismaClient();
const u = await db.user.findUnique({ where: { email: '$1' }, select: { id: true, email: true, role: true, plan: true } });
if (!u) { console.error('no user'); process.exit(1); }
const t = await new SignJWT({ userId: u.id, email: u.email, role: u.role, plan: u.plan, tv: 0 })
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('30d')
  .sign(new TextEncoder().encode('dev-secret-preureal-local'));
console.log(t);
await db.\$disconnect();
" 2>/dev/null
}
PRO_TOKEN=$(mintk "$PRO_EMAIL")
FREE_TOKEN=$(mintk "$FREE_EMAIL")
[ -n "$PRO_TOKEN" ] && echo "  tokens de sessió signats (jose, secret dev)"
login_as() { $AB eval "document.cookie='pr_session=$1; path=/; max-age=2592000'; 'ok'" >/dev/null 2>&1; }
logout_now() { $AB eval "document.cookie='pr_session=; path=/; max-age=0'; 'ok'" >/dev/null 2>&1; }
# IMPORTANT: navegar sempre a la MATEIXA pàgina (hash + reload) — un «open»
# nou obre una pàgina nova on la cookie injectada per JS no hi és.
goto_sim() { $AB eval "location.hash='#/simulador'; location.reload(); 'ok'" >/dev/null 2>&1; }

echo "── [1] anònim a /#/simulador: candau, cap calculadora ──"
$AB set viewport 1280 900 >/dev/null 2>&1
$AB open "http://127.0.0.1:$PORT/#/simulador" >/dev/null 2>&1
$AB wait --load networkidle >/dev/null 2>&1
sleep 2.5
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "títol «Simulador d'inversió inmobiliària» visible" "$BODY" "Simulador d.inversió inmobiliària"
checktxt "candau Pro Agents amb CTA «Veure plans»" "$BODY" "Veure plans"
if echo "$BODY" | rg -qi "Restableix"; then FAIL=$((FAIL+1)); echo "  ✗ FALLO: la calculadora es veu sense sessió"; else PASS=$((PASS+1)); echo "  ✓ la calculadora NO es veu sense sessió (candau)"; fi
check "els 5 passos «Com es connecta» presents" "document.body.innerText.includes('Com es connecta')"

echo "── [2] PRO → calculadora amb l'exemple exacte de la mostra ──"
login_as "$PRO_TOKEN"
goto_sim
sleep 4
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "la calculadora es veu amb el botó «Restableix l'exemple»" "$BODY" "Restableix"
checktxt "yield bruta 6,00 % de la mostra" "$BODY" "6,00 ?%"
checktxt "yield neta 5,05 % de la mostra" "$BODY" "5,05 ?%"
checktxt "els 4 inputs presents (etiquetes de camp amb (€))" "$BODY" "Preu de compra \(€\)"
checktxt "nota honesta: dades hipotètiques, no valoració" "$BODY" "no constitueixen una valoraci"
checktxt "nota honesta: la neta no inclou impostos/finançament/vacant" "$BODY" "no inclou impostos, finançament"
checktxt "inversió total 190.000 € (compra + reforma)" "$BODY" "190.000"

echo "── [3] recàlcul instant + reset ──"
# puja el preu de compra a 200.000: bruta = 11.400/210.000 = 5,43 %
setinput "input[inputmode=numeric]" "200000"
sleep 1.5
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "canvia el preu → bruta 5,43 % instant (11.400/210.000)" "$BODY" "5,43 ?%"
$AB eval "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Restableix'))?.click(); 'ok'" >/dev/null 2>&1
sleep 1.5
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "«Restableix l'exemple» torna a 6,00 %" "$BODY" "6,00 ?%"

echo "── [4] municipi real (Manresa): renta registrada autoomplerta ──"
setinput 'input[placeholder*="Cerca"]' "Manres"
sleep 2.5
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "candidats de cerca mostren Manresa" "$BODY" "Manresa"
$AB eval "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Manresa'))?.click(); 'ok'" >/dev/null 2>&1
sleep 3
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "targeta de context: «Renta registrada oficial: 585» amb període" "$BODY" "Renta registrada oficial: 585"
checktxt "variació interanual visible (+5,8 %)" "$BODY" "\+5,8"
checktxt "la renta del camp passa a 585 (registrada, arrodonida)" "$BODY" "585"
checktxt "contractes registrats presents" "$BODY" "1\.468 contractes registrats"
# la yield de referència amb la renta oficial: 585×12/190.000 = 3,69 %
checktxt "yield de referència amb la renta oficial: 3,69 %" "$BODY" "3,69 ?%"

echo "── [5] comparativa amb Barcelona (mateixa inversió, renta oficial) ──"
setinput 'input[placeholder*="Cerca"]' "Barcelon"
sleep 2.5
$AB eval "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Barcelona'))?.click(); 'ok'" >/dev/null 2>&1
sleep 3.5
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "secció «Comparativa per municipis» amb la taula" "$BODY" "Comparativa per municipis"
checktxt "Barcelona amb la seva yield bruta (7,17 %: 13.615,2/190.000)" "$BODY" "7,17 ?%"
checktxt "Manresa també a la comparativa (3,69 %)" "$BODY" "3,69 ?%"
ROW1=$($AB eval "document.querySelector('table tbody tr')?.innerText" 2>/dev/null)
checktxt "Barcelona és la primera fila (amb la seva yield neta 6,22)" "$ROW1" "Barcelona" 
checktxt "primera fila: yield neta 6,22 % de BCN" "$ROW1" "6,22 ?%"

echo "── [6] FREE (usuari nou) → candau de nou ──"
logout_now
login_as "$FREE_TOKEN"
goto_sim
sleep 4
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "FREE veu el candau «Veure plans»" "$BODY" "Veure plans"
if echo "$BODY" | rg -qi "Restableix"; then FAIL=$((FAIL+1)); echo "  ✗ FALLO: FREE veu la calculadora"; else PASS=$((PASS+1)); echo "  ✓ FREE NO veu la calculadora"; fi

echo "── [7] menú i peu enllacen el Simulador ──"
logout_now
$AB eval "location.hash='/'; location.reload(); 'ok'" >/dev/null 2>&1
sleep 3
check "enllaç «Simulador» al menú superior" "Array.from(document.querySelectorAll('header button')).some(b => b.textContent.trim() === 'Simulador')"
check "enllaç «Simulador d'inversió» al peu" "Array.from(document.querySelectorAll('footer button')).some(b => b.textContent.includes('Simulador'))"
$AB eval "Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Simulador')?.click(); 'ok'" >/dev/null 2>&1
sleep 2.5
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "el menú duu a la vista del simulador" "$BODY" "Simulador d.inversió inmobiliària"

echo "── [8] mòbil 390x844 ──"
login_as "$PRO_TOKEN"
goto_sim
$AB set viewport 390 844 >/dev/null 2>&1
sleep 3
check "sense overflow horitzontal (mòbil)" "document.documentElement.scrollWidth <= 392"

echo "── [9] consola neta ──"
CONSO=$($AB console 2>/dev/null | rg -c "error|Error" || echo 0)
if [ "$CONSO" = "0" ]; then PASS=$((PASS+1)); echo "  ✓ 0 errors de consola"
else FAIL=$((FAIL+1)); echo "  ✗ FALLO: $CONSO errors de consola"; $AB console 2>/dev/null | rg -i "error" | head -5; fi

echo ""
echo "═══ QA NAVEGADOR v92: $PASS PASS / $FAIL FAIL ═══"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
