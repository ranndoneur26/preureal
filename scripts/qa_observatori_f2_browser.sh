#!/bin/bash
# QA navegador F2 Observatori (D1+D2) — hub «Observatori» a #/panell?tab=observatori.
# Casos: (1) ca PRO amb dades reals (resum, zones BCN+Manresa, vivenda RC);
# (2) POST vivenda per refcat (andana idempotent + vàlida desconeguda + invàlida);
# (3) àlies editable PATCH; (4) esborrar zona; (5) es; (6) PREMIUM → teaser
# blocat; (7) mòbil 390x844; (8) errors de consola 0.
set -u
cd /home/z/my-project
export DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal
unset AUTH_SECRET
PORT=3112
AB="agent-browser"
ADMIN_ID="cmybyverx00c9q926ngrr9ew6"

cleanup() {
  $AB network unroute >/dev/null 2>&1
  $AB close >/dev/null 2>&1
  kill "$SRV" 2>/dev/null
  wait "$SRV" 2>/dev/null
}
trap cleanup EXIT

PASS=0; FAIL=0
check() { # check "desc" "condición-eval-js" → evalua TRUE/FALSE al navegador
  local desc="$1" cond="$2"
  local out
  out=$($AB eval "Boolean($cond)" 2>/dev/null | tail -1)
  if [ "$out" = "true" ]; then PASS=$((PASS+1)); echo "  ✓ $desc"
  else FAIL=$((FAIL+1)); echo "  ✗ FALLO: $desc (eval→$out)"; fi
}

echo "── [0] servidor next start (port $PORT) ──"
mkdir -p /tmp/qa-obs
pkill -f "next-server" 2>/dev/null; sleep 1
npx next start -p "$PORT" >/tmp/qa-obs/server.log 2>&1 &
SRV=$!
for i in $(seq 1 40); do
  curl -s "http://127.0.0.1:$PORT/api/health" 2>/dev/null | rg -q '"ok"' && { echo "  servidor llest (intents: $i)"; break; }
  sleep 1
done

echo "── [0b] estat de dades QA idempotent (zones Manresa+BCN, vivenda RC, alertes) ──"
bun run scripts/qa_observatori_f2_setup.ts 2>&1 | tail -3

echo "── [1] sessió admin PRO local ──"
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

echo "── [2] hub ca (PRO) ──"
TXT=$($AB eval "document.body.innerText")
echo "$TXT" | rg -q "Observatori del lloguer" && PASS=$((PASS+1)) && echo "  ✓ títol hub" || { FAIL=$((FAIL+1)); echo "  ✗ FALLO títol hub"; }
echo "$TXT" | rg -q "Zones vigilades" && echo "  ✓ resum: zones" && PASS=$((PASS+1)) || { echo "  ✗ FALLO resum zones"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -q "2\s*/\s*10" && echo "  ✓ comptador zones 2/10" && PASS=$((PASS+1)) || { echo "  ✗ FALLO comptador zones"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -q "1\s*/\s*10" && echo "  ✓ comptador vivendes 1/10" && PASS=$((PASS+1)) || { echo "  ✗ FALLO comptador vivendes"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -q "Alertes actives" && echo "  ✓ resum: alertes" && PASS=$((PASS+1)) || { echo "  ✗ FALLO resum alertes"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -q "Barcelona" && echo "  ✓ zona Barcelona" && PASS=$((PASS+1)) || { echo "  ✗ FALLO zona Barcelona"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -qi "zona tensionada" && echo "  ✓ badge zona tensionada (BCN, uppercase CSS)" && PASS=$((PASS+1)) || { echo "  ✗ FALLO badge tensionada"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -q "Manresa" && echo "  ✓ zona Manresa" && PASS=$((PASS+1)) || { echo "  ✗ FALLO zona Manresa"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -q "584,7" && echo "  ✓ preu Manresa 584,7 €/mes (2025, reial)" && PASS=$((PASS+1)) || { echo "  ✗ FALLO preu Manresa"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -q "9921306DF2892B" && echo "  ✓ vivenda RC real (ICGC)" && PASS=$((PASS+1)) || { echo "  ✗ FALLO vivenda RC"; FAIL=$((FAIL+1)); }
echo "$TXT" | rg -q "mitjana MUNICIPAL registrada" && echo "  ✓ nota honesta preu municipal per vivenda" && PASS=$((PASS+1)) || { echo "  ✗ FALLO nota municipal"; FAIL=$((FAIL+1)); }
# Última dada: hi ha ImportRun RENTAL_SHARE_FLUX real (importat en viu abans del QA)
LASTDATA=$($AB eval "(() => { const m = document.body.innerText.match(/Última dada\s*\n\s*([^\n]+)/); return m ? m[1].trim() : 'CAP'; })()" 2>/dev/null | tail -1)
if [ "$LASTDATA" != "CAP" ] && [ "$LASTDATA" != "—" ]; then echo "  ✓ última dada amb data real ($LASTDATA)"; PASS=$((PASS+1)); else echo "  ✗ FALLO última dada → $LASTDATA"; FAIL=$((FAIL+1)); fi

echo "── [3] POST vivenda per refcat ──"
# 3a. refcat invàlid → missatge d'error honest
$AB eval "(() => { const i=[...document.querySelectorAll('input')].find(x=>/CATASTRAL/i.test(x.placeholder||''));if(i){const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'123');i.dispatchEvent(new Event('input',{bubbles:true}));[...document.querySelectorAll('button')].find(b=>/^(vigila|vigilar)$/i.test(b.textContent.trim()))?.click();return 'enviat'} })()" >/dev/null
sleep 2
check "refcat invàlid avisa" "document.body.innerText.includes('Referència catastral no vàlida')"
# 3b. refcat vàlid de format però inexistent → NOT_FOUND honest
$AB eval "(() => { const i=[...document.querySelectorAll('input')].find(x=>/CATASTRAL/i.test(x.placeholder||''));if(i){const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'1234567XY9999Z');i.dispatchEvent(new Event('input',{bubbles:true}));[...document.querySelectorAll('button')].find(b=>/^(vigila|vigilar)$/i.test(b.textContent.trim()))?.click();return 'enviat'} })()" >/dev/null
sleep 4
check "refcat inexistent avisa (sense inventar)" "document.body.innerText.includes('no trobada')"
# 3c. refcat ja vigilat (upsert idempotent, cap error ni plaça extra)
$AB eval "(() => { const i=[...document.querySelectorAll('input')].find(x=>/CATASTRAL/i.test(x.placeholder||''));if(i){const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'9921306DF2892B');i.dispatchEvent(new Event('input',{bubbles:true}));[...document.querySelectorAll('button')].find(b=>/^(vigila|vigilar)$/i.test(b.textContent.trim()))?.click();return 'enviat'} })()" >/dev/null
sleep 2
check "upsert idempotent (cap error)" "!document.body.innerText.includes('No s\\'ha pogut desar')"

echo "── [4] àlies editable (PATCH Favorite.label) ──"
$AB eval "const p=[...document.querySelectorAll('button[title*=\\\"Edita\\\"]')];p[0]?.click();'click'" >/dev/null
sleep 1
$AB eval "(() => { const i=[...document.querySelectorAll('input')].find(x=>/ALIES|ÀLIES/i.test(x.placeholder||''));if(i){const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'Pis de prova del Eixample');i.dispatchEvent(new Event('input',{bubbles:true}));return 'omplit'} })()" >/dev/null
sleep 1
$AB eval "const ok=[...document.querySelectorAll('button[title*=\\\"Desa\\\"]')];ok[0]?.click();'desat'" >/dev/null
sleep 2
check "àlies desat i visible" "document.body.innerText.includes('Pis de prova del Eixample')"

echo "── [5] esborrar zona Manresa ──"
$AB eval "(() => { const cards=[...document.querySelectorAll('div.border-sand2')].filter(c=>c.innerText.includes('Manresa'));const b=[...cards[0].querySelectorAll('button')].find(x=>/Esborra/.test(x.textContent));b?.click();return 'esborrat' })()" >/dev/null
sleep 2
check "Manresa ja no hi és" "!document.body.innerText.includes('Manresa')"
check "comptador zones ara 1/10" "document.body.innerText.match(/1\\s*\\/\\s*10/) !== null"

echo "── [6] es ──"
$AB eval "localStorage.setItem('pr_locale','es');'es'" >/dev/null
$AB reload >/dev/null 2>&1
$AB wait --load networkidle >/dev/null 2>&1
sleep 2
TXTES=$($AB eval "document.body.innerText")
echo "$TXTES" | rg -q "Observatorio del alquiler" && echo "  ✓ títol hub es" && PASS=$((PASS+1)) || { echo "  ✗ FALLO títol es"; FAIL=$((FAIL+1)); }
echo "$TXTES" | rg -q "Mis zonas vigiladas" && echo "  ✓ secció zones es" && PASS=$((PASS+1)) || { echo "  ✗ FALLO zones es"; FAIL=$((FAIL+1)); }
echo "$TXTES" | rg -q "Viviendas y edificios vigilados" && echo "  ✓ secció vivendes es" && PASS=$((PASS+1)) || { echo "  ✗ FALLO vivendes es"; FAIL=$((FAIL+1)); }
echo "$TXTES" | rg -qi "zona tensionada" && echo "  ✓ badge tensionada es" && PASS=$((PASS+1)) || { echo "  ✗ FALLO badge es"; FAIL=$((FAIL+1)); }
$AB eval "localStorage.setItem('pr_locale','ca');'ca'" >/dev/null

echo "── [7] PREMIUM → teaser blocat (gating Pro exclusiu) ──"
DATABASE_URL="$DATABASE_URL" bun -e "
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
(async () => {
  const bcrypt = require('bcryptjs');
  let u = await db.user.findUnique({ where: { email: 'premium@preureal.cat' } });
  if (!u) {
    u = await db.user.create({ data: { email: 'premium@preureal.cat', passwordHash: bcrypt.hashSync('provapremium1', 10), emailVerifiedAt: new Date(), plan: 'PREMIUM' } });
  } else {
    await db.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date(), plan: 'PREMIUM' } });
  }
  await db.subscription.deleteMany({ where: { userId: u.id } });
  const end = new Date(Date.now() + 30 * 24 * 3600 * 1000);
  await db.subscription.create({ data: { userId: u.id, plan: 'PREMIUM', status: 'active', demo: true, currentPeriodStart: new Date(), currentPeriodEnd: end } });
  console.log('premium ok', u.id);
})().finally(() => db.\$disconnect());
" 2>&1 | tail -1
TOKENPREM=$(bun -e "
const { SignJWT } = require('jose');
const enc = new TextEncoder().encode('dev-secret-preureal-local');
const t = await new SignJWT({ userId: '$(DATABASE_URL="$DATABASE_URL" bun -e "const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();db.user.findUnique({where:{email:'premium@preureal.cat'},select:{id:true}}).then(u=>{console.log(u.id);return db.\$disconnect()})")', email: 'premium@preureal.cat', role: 'USER', plan: 'PREMIUM', tv: 0 })
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1d').sign(enc);
console.log(t);
")
$AB eval "document.cookie='pr_session=$TOKENPREM; path=/; max-age=86400';'prem'" >/dev/null
$AB reload >/dev/null 2>&1
$AB wait --load networkidle >/dev/null 2>&1
sleep 3
TXTP=$($AB eval "document.body.innerText")
echo "$TXTP" | rg -q "L'Observatori és del pla Pro" && echo "  ✓ teaser blocat Premium" && PASS=$((PASS+1)) || { echo "  ✗ FALLO teaser Premium"; FAIL=$((FAIL+1)); }
echo "$TXTP" | rg -q "Veure Pro" && echo "  ✓ CTA upgrade" && PASS=$((PASS+1)) || { echo "  ✗ FALLO CTA"; FAIL=$((FAIL+1)); }
# API directa: 403 PLAN_REQUIRED amb plan exigit (gating real al servidor)
APICODE=$(curl -s -o /dev/null -w "%{http_code}" -H "Cookie: pr_session=$TOKENPREM" "http://127.0.0.1:$PORT/api/observatori")
[ "$APICODE" = "403" ] && { echo "  ✓ API 403 PLAN_REQUIRED per Premium"; PASS=$((PASS+1)); } || { echo "  ✗ FALLO API gating → $APICODE"; FAIL=$((FAIL+1)); }
# tornem a la sessió PRO
$AB eval "document.cookie='pr_session=$TOKEN; path=/; max-age=2592000';'pro'" >/dev/null
$AB reload >/dev/null 2>&1
$AB wait --load networkidle >/dev/null 2>&1
sleep 3

echo "── [8] mòbil 390x844 ──"
$AB set viewport 390 844 >/dev/null
sleep 1
MOB=$($AB eval "document.body.innerText")
echo "$MOB" | rg -q "Observatori del lloguer" && echo "  ✓ hub usable en mòbil" && PASS=$((PASS+1)) || { echo "  ✗ FALLO mòbil"; FAIL=$((FAIL+1)); }
OVF=$($AB eval "document.documentElement.scrollWidth > document.documentElement.clientWidth + 4" 2>/dev/null | tail -1)
[ "$OVF" = "false" ] && echo "  ✓ sense overflow horitzontal" && PASS=$((PASS+1)) || { echo "  ✗ overflow horitzontal!"; FAIL=$((FAIL+1)); }

echo "── [9] errors de consola ──"
ERRS=$($AB errors 2>/dev/null | rg -v "^$" | head -8 || true)
if [ -z "$ERRS" ]; then echo "  ✓ 0 errors de consola"; PASS=$((PASS+1)); else echo "  ✗ errors: $ERRS"; FAIL=$((FAIL+1)); fi

echo ""
echo "══ RESULTAT: $PASS OK · $FAIL FALLOS ══"
[ "$FAIL" = "0" ]
