#!/bin/bash
# QA fase 4 (v86) — gràfic d'evolució del flux de contractes a RentalSharePanel.
# Accés: fitxa completa = sessió verificada → JWT admin local (secret de dev)
# injectat com a cookie. Obertura de la fitxa: referència catastral de test
# (08001 · Barcelona, flux 2007-2025) → la app fa runLookup ella mateixa.
# Casos: (1) BCN ca (19 anys, cercles == API); (2) es; (3) sèrie d'1 any via
# mock de xarxa (comportament del component amb punt únic); (4) mòbil.
set -u
cd /home/z/my-project
export DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal
unset AUTH_SECRET
PORT=3111
AB="agent-browser"
RC="000100300DF19C"

cleanup() {
  $AB network unroute >/dev/null 2>&1
  $AB close >/dev/null 2>&1
  kill "$SRV" 2>/dev/null
  wait "$SRV" 2>/dev/null
}
trap cleanup EXIT

mkdir -p /tmp/qa

dismiss_overlays() {
  $AB eval "document.querySelector('[aria-label=\"Tanca la guia\"]')?.click();document.querySelector('[aria-label=\"Tanca\"]')?.click();[...document.querySelectorAll('button')].find(b=>/acord|de acuerdo/i.test(b.textContent))?.click();'ok'"
  sleep 1
}
# l'ADMIN té pla FREE a efectes de consultes (decisió de producte) → quota 3/mes;
# netegem el comptador abans de cada consulta perquè cada cas tingui la seva
reset_quota() {
  DATABASE_URL="$DATABASE_URL" bun -e "const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();(async()=>{const r=await db.subscriptionUsage.deleteMany({where:{userId:'cmybcaihl00c9mbcev83il0ec'}});console.log('  quota netejada ('+r.count+' files)')})().finally(()=>db.\$disconnect())"
}
# omple la referència catastral (input React, setter natiu) i prem Cercar
cercar_rc() {
  reset_quota
  $AB eval "const inp=[...document.querySelectorAll('input')].find(i=>/CATASTRAL/i.test(i.placeholder||i.getAttribute('aria-label')||''));if(!inp){'no input'}else{const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(inp,'$RC');inp.dispatchEvent(new Event('input',{bubbles:true}));'omplit'}"
  sleep 1
  $AB eval "const b=[...document.querySelectorAll('button')].find(x=>/^(cercar|buscar)$/i.test(x.textContent.trim()));if(b){b.click();'cercat'}else{'no botó'}"
  sleep 2
}

echo "── [0] servidor next start ──"
pkill -f "next-server" 2>/dev/null; pkill -f "next start" 2>/dev/null 2>/dev/null && sleep 2 && echo "  servidor antic eliminat del port $PORT"
npx next start -p "$PORT" >/tmp/qa/server.log 2>&1 &
SRV=$!
for i in $(seq 1 40); do
  if curl -s "http://127.0.0.1:$PORT/api/health" 2>/dev/null | rg -q '"ok"'; then
    echo "servidor llest (intents: $i)"; break
  fi
  sleep 1
done
curl -s "http://127.0.0.1:$PORT/api/health" | head -c 80; echo

echo "── [1] sessió admin local ──"
TOKEN=$(bun -e "
const { SignJWT } = require('jose');
const enc = new TextEncoder().encode('dev-secret-preureal-local');
const t = await new SignJWT({ userId: 'cmybcaihl00c9mbcev83il0ec', email: 'admin@preureal.cat', role: 'ADMIN', plan: 'PRO', tv: 0 })
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('30d').sign(enc);
console.log(t);
")
echo "token: ${TOKEN:0:20}..."
$AB set viewport 1280 900
$AB open "http://127.0.0.1:$PORT/"
$AB wait --load networkidle
$AB eval "document.cookie='pr_session=$TOKEN; path=/; max-age=2592000';'cookie ok'"
# l'admin local pot haver quedat en FREE (syncUserPlan P1.4 sincronitza amb
# subscripcions vigents) → li creem una subscripció PRO activa (demo, +1 any)
DATABASE_URL="$DATABASE_URL" bun -e "const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();(async()=>{const end=new Date();end.setFullYear(end.getFullYear()+1);await db.subscription.deleteMany({where:{userId:'cmybcaihl00c9mbcev83il0ec'}});const s=await db.subscription.create({data:{userId:'cmybcaihl00c9mbcev83il0ec',plan:'PRO',status:'active',currentPeriodStart:new Date(),currentPeriodEnd:end,demo:true}});await db.user.update({where:{email:'admin@preureal.cat'},data:{plan:'PRO'}});console.log('  subscripcio PRO:',s.id.slice(0,10))})().finally(()=>db.\$disconnect())"
$AB reload
$AB wait --load networkidle
$AB eval "location.href='#/mapa';'nav'"
sleep 2
$AB eval "JSON.stringify({sessio: !document.querySelector('a[href=\"#/entrada\"]')})"

echo "── [2] RC de test en ca (municipi resolt per ICGC) ──"
dismiss_overlays
cercar_rc
$AB wait --text "Contractes amb fiança dipositada (flux)"
MUNI=$($AB network requests 2>/dev/null | rg -o 'rental-share\?muni=[0-9]+' | head -1 | sed 's/.*muni=//')
echo "  municipi de la fitxa: $MUNI"
API_N=$(curl -s "http://127.0.0.1:$PORT/api/rental-share?muni=$MUNI" | bun -e "const j=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log((j.flujoSerie||[]).length)")
$AB eval "JSON.stringify({
  titol: document.body.textContent.includes('Contractes amb fiança dipositada (flux)'),
  svg: document.querySelectorAll('svg[role=img]').length,
  cercles: document.querySelectorAll('svg[role=img] circle').length,
  esperats: $API_N,
  llegenda: [...document.querySelectorAll('span')].filter(s=>s.textContent.includes('Contractes amb fiança (Incasòl)')).length,
  capNaN: [...document.querySelectorAll('svg text')].filter(t=>t.textContent==='NaN').length,
  darrerAny: !!document.body.textContent.match(/flux\)\s*:?\s*\d{4}\s*:?\s*\d/)
})"
$AB eval "const el=[...document.querySelectorAll('div')].find(d=>d.textContent.startsWith('Contractes amb fiança dipositada (flux)'));el&&el.scrollIntoView({block:'center'});'ok'"
sleep 1
$AB screenshot /tmp/qa_ca.png

echo "── [3] en es ──"
$AB eval "localStorage.setItem('pr_locale','es');'ok'"
$AB reload
$AB wait --load networkidle
dismiss_overlays
cercar_rc
$AB wait --text "Contratos con fianza depositada (flujo)"
$AB eval "JSON.stringify({
  titolEs: document.body.textContent.includes('Contratos con fianza depositada (flujo)'),
  cerclesEs: document.querySelectorAll('svg[role=img] circle').length,
  llegendaEs: [...document.querySelectorAll('span')].filter(s=>s.textContent.includes('Contratos con fianza (Incasòl)')).length
})"
$AB screenshot /tmp/qa_es.png

echo "── [4] sèrie d'1 any (mock de xarxa) ──"
$AB network route "**/api/rental-share*" --body '{"ok":true,"muni":{"code":"080193","name":"Barcelona"},"current":null,"flujoSerie":[{"year":"2024","contractes":37}],"catalunyaCensus":null}'
$AB reload
$AB wait --load networkidle
dismiss_overlays
cercar_rc
$AB wait --text "Contratos con fianza depositada (flujo)" || sleep 3
$AB eval "JSON.stringify({
  cercles1: document.querySelectorAll('svg[role=img] circle').length,
  capRang: !document.body.textContent.match(/· \d{4}–\d{4}/),
  darrer2024: document.body.textContent.includes('2024: 37')
})"
$AB screenshot /tmp/qa_serie_curta.png
$AB network unroute >/dev/null 2>&1

echo "── [5] mòbil (iPhone 14) ──"
$AB set device "iPhone 14"
$AB reload
$AB wait --load networkidle
dismiss_overlays
cercar_rc
$AB wait --text "Contractes amb fiança dipositada (flux)" || sleep 3
$AB eval "JSON.stringify({
  mobilPx: window.innerWidth,
  svgMobil: document.querySelectorAll('svg[role=img]').length,
  titolMobil: document.body.textContent.includes('Contractes amb fiança dipositada (flux)') || document.body.textContent.includes('Contratos con fianza depositada (flujo)')
})"
$AB screenshot /tmp/qa_mobil.png

echo "── [6] errors de consola ──"
$AB errors | head -8
echo "QA COMPLETAT"
