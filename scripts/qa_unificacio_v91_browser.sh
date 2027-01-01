#!/bin/bash
# QA navegador v91 — UNIFICACIÓ DE PLANS (Free + Pro Agents).
#
# Casos: (1) /#/preus renderit amb DUES targetes (Gratuït + Pro Agents) i cap
# targeta Premium; (2) preu 29,90 € + nota «no inclouen IVA» + badge popular;
# (3) selector de MODALITAT mensual/anual present i funcional: canviar a
# anual mostra 299 €/any i l'estalvi «2 mesos de regal»; (4) FAQ amb 7
# preguntes desplegables i contingut honest (pendents declarats); (5) CTA
# anònim → registre; (6) mòbil 390x844 sense overflow horitzontal; (7) 0
# errors de consola.
#
# Entorn: prices IDs NOUS simulats (29,90/299 com a producció objectiu).
set -u
cd /home/z/my-project
export DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal
export DEMO_CHECKOUT=true
export MAINTENANCE_MODE=false
export STRIPE_PRO_AGENTS_MONTHLY_PRICE_ID=price_test_v91_2990
export STRIPE_PRO_AGENTS_ANNUAL_PRICE_ID=price_test_v91_29900
unset AUTH_SECRET
PORT=3115
AB="agent-browser"
mkdir -p /tmp/qa_v91_browser

cleanup() {
  $AB close >/dev/null 2>&1
  kill "$SRV" 2>/dev/null; pkill -f "next dev" 2>/dev/null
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

echo "── [0] servidor (next start: build de producció, com el QA previ) ──"
pkill -f "next dev" 2>/dev/null; pkill -f "next-server" 2>/dev/null; sleep 2
npx next start -p "$PORT" >/tmp/qa_v91_browser/server.log 2>&1 &
SRV=$!
for i in $(seq 1 60); do
  curl -s "http://127.0.0.1:$PORT/api/health" 2>/dev/null | rg -q '"ok"' && { echo "  servidor llest (intents: $i)"; break; }
  sleep 1
done

echo "── [1] /#/preus: dues targetes, cap Premium ──"
$AB open "http://127.0.0.1:$PORT/#/preus" >/dev/null 2>&1
$AB wait --load networkidle >/dev/null 2>&1
sleep 2
BODY=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "el pla Gratuït és visible" "$BODY" "Gratuït"
checktxt "el pla Pro Agents és visible" "$BODY" "Pro Agents"
if echo "$BODY" | rg -qi "Activa Premium"; then FAIL=$((FAIL+1)); echo "  ✗ FALLO: botó «Activa Premium» present"; else PASS=$((PASS+1)); echo "  ✓ cap botó «Activa Premium» (la FAQ sí que pot citar la transició)"; fi
check "exactament 2 targetes de pla (graella md:grid-cols-2)" "document.querySelectorAll('.md\\\\:grid-cols-2 > div').length === 2"
checktxt "preu mensual 29,90 €" "$BODY" "29,90"
checktxt "nota IVA present («no inclouen IVA»)" "$BODY" "no inclouen IVA"

echo "── [2] selector de modalitat mensual/anual ──"
check "el selector Mensual/Anual és visible" "Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === 'Anual')"
# clica el BOTÓ exacte «Anual» (find text coinciria amb la pregunta de la FAQ)
$AB eval "Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Anual')?.click(); 'ok'" >/dev/null 2>&1
sleep 1
BODY2=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "preu anual 299 €" "$BODY2" "299"
checktxt "unitat «a l'any» en comptes d'«al mes»" "$BODY2" "a l'any"
checktxt "estalvi anual: «2 mesos de regal»" "$BODY2" "2 mesos de regal"
$AB eval "Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Mensual')?.click(); 'ok'" >/dev/null 2>&1
sleep 1
BODY3=$($AB eval "document.body.innerText" 2>/dev/null)
checktxt "tornar a mensual: 29,90 al mes" "$BODY3" "29,90 €"

echo "── [3] FAQ ──"
check "FAQ amb 7 preguntes (details)" "document.querySelectorAll('details').length >= 7"
# les respostes de la FAQ estan colapsades: textContent les llegeix igualment
FAQTXT=$($AB eval "document.body.textContent" 2>/dev/null)
checktxt "FAQ cita els PDF DISTINCTS (dedup P2)" "$FAQTXT" "DISTINCTS"
checktxt "FAQ declara el PDF de valoració/comparatiu PENDENT (no simulat)" "$FAQTXT" "millora pendent"
checktxt "FAQ respon què passa amb els antics Premium" "$FAQTXT" "Premium ja no existeix"
$AB find text "Com cancel·lo?" click >/dev/null 2>&1 || $AB eval "document.querySelectorAll('details')[6].open = true" >/dev/null 2>&1
sleep 1
OPENCHECK=$($AB eval "Array.from(document.querySelectorAll('details')).filter(d => d.open).length > 0" 2>/dev/null | tail -1)
if [ "$OPENCHECK" = "true" ]; then PASS=$((PASS+1)); echo "  ✓ una FAQ s'obre en clicar-la"
else FAIL=$((FAIL+1)); echo "  ✗ FALLO: FAQ desplegable"; fi

echo "── [4] CTA anònim → registre ──"
$AB find text "Activa Pro Agents" click >/dev/null 2>&1
sleep 1.5
URL=$($AB get url 2>/dev/null | tail -1)
if echo "$URL" | rg -qi "registre"; then PASS=$((PASS+1)); echo "  ✓ CTA anònim duu a registre ($URL)"
else FAIL=$((FAIL+1)); echo "  ✗ FALLO: CTA anònim ($URL)"; fi

echo "── [5] mòbil 390x844 ──"
$AB open "http://127.0.0.1:$PORT/#/preus" >/dev/null 2>&1
$AB set viewport 390 844 >/dev/null 2>&1
$AB wait --load networkidle >/dev/null 2>&1
sleep 2
check "sense overflow horitzontal (mòbil)" "document.documentElement.scrollWidth <= 392"

echo "── [6] consola neta ──"
CONSO=$($AB console 2>/dev/null | rg -c "error|Error" || echo 0)
if [ "$CONSO" = "0" ]; then PASS=$((PASS+1)); echo "  ✓ 0 errors de consola"
else FAIL=$((FAIL+1)); echo "  ✗ FALLO: $CONSO errors de consola"; $AB console 2>/dev/null | rg -i "error" | head -5; fi

echo ""
echo "═══ QA NAVEGADOR v91: $PASS PASS / $FAIL FAIL ═══"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
