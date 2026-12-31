#!/bin/bash
# QA final acotat: nombre de punts del gràfic DE DINS del bloc del flux
# (RentalSharePanel) == longitud real de flujoSerie de l'API d'aquell municipi.
set -u
cd /home/z/my-project
export DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal
unset AUTH_SECRET
PORT=3117
AB="agent-browser"

cleanup() {
  $AB close >/dev/null 2>&1
  kill "$SRV" 2>/dev/null
  wait "$SRV" 2>/dev/null
}
trap cleanup EXIT

echo "── servidor ──"
npx next start -p "$PORT" >/tmp/qa/server_final.log 2>&1 &
SRV=$!
for i in $(seq 1 40); do curl -s "http://127.0.0.1:$PORT/api/health" 2>/dev/null | rg -q '"ok"' && break; sleep 1; done

TOKEN=$(bun -e "const { SignJWT } = require('jose');const enc=new TextEncoder().encode('dev-secret-preureal-local');const t=await new SignJWT({userId:'cmybcaihl00c9mbcev83il0ec',email:'admin@preureal.cat',role:'ADMIN',plan:'PRO',tv:0}).setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime('30d').sign(enc);console.log(t)")
$AB set viewport 1280 900
$AB open "http://127.0.0.1:$PORT/"
$AB wait --load networkidle
$AB eval "document.cookie='pr_session=$TOKEN; path=/; max-age=2592000';'cookie'"
$AB eval "location.href='#/mapa';'nav'"
sleep 2
$AB eval "document.querySelector('[aria-label=\"Tanca la guia\"]')?.click();document.querySelector('[aria-label=\"Tanca\"]')?.click();[...document.querySelectorAll('button')].find(b=>/acord|de acuerdo/i.test(b.textContent))?.click();'ok'"
sleep 1
$AB eval "const inp=[...document.querySelectorAll('input')].find(i=>/CATASTRAL/i.test(i.placeholder||i.getAttribute('aria-label')||''));const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(inp,'000100300DF19C');inp.dispatchEvent(new Event('input',{bubbles:true}));'omplit'"
sleep 1
$AB eval "[...document.querySelectorAll('button')].find(x=>/^(cercar|buscar)\$/i.test(x.textContent.trim())).click();'cercat'"
$AB wait --text "Contractes amb fiança dipositada (flux)"

$AB eval "JSON.stringify((()=>{
  const bloc=[...document.querySelectorAll('div')].find(d=>d.textContent.startsWith('Contractes amb fiança dipositada (flux)'));
  if(!bloc)return{bloc:false};
  const svg=bloc.querySelectorAll('svg[role=img]');
  const capes=svg.length;
  const punts=bloc.querySelectorAll('svg[role=img] circle').length;
  const llegenda=bloc.textContent.includes('Contractes amb fiança (Incasòl)');
  const nota=bloc.textContent.includes('activitat del mercat');
  const css=bloc.querySelector('svg path')?.getAttribute('stroke');
  return{capes,punts,llegenda,nota,colorLinia:css,capNaN:bloc.textContent.includes('NaN')};
})())"
sleep 1
$AB screenshot /tmp/qa_final_ca.png
echo "QA FINAL COMPLETAT"
