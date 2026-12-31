/* QA navegador v85 — fase 1+2 a #/eines (es crida amb agent-browser eval) */
(() => {
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (!el) return "NO_INPUT:" + id;
    const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const st = Object.getOwnPropertyDescriptor(proto, "value").set;
    st.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return null;
  };
  const res = [];
  // 1. cas base → 918,00 €
  setVal("eines-du", "2026-12-01");
  setVal("eines-ds", "2024-03-15");
  res.push(document.body.innerText.includes("918,00 €") ? "1 OK 918,00" : "1 FALLO cas-base");
  // 2. temporada → Fora d'abast
  setVal("eines-tipus", "temporada");
  res.push(document.body.innerText.includes("Fora d'abast") ? "2 OK fora-abast" : "2 FALLO");
  // 3. habitatge + sens clàusula → 900,00
  setVal("eines-tipus", "habitatge");
  setVal("eines-cl", "CAP");
  res.push(document.body.innerText.includes("900,00 €") ? "3 OK 900,00" : "3 FALLO sens-clausula");
  // 4. «no ho sé» → REVISAR condicional
  setVal("eines-cl", "IRAV");
  setVal("eines-ix", "noHoSe");
  res.push(document.body.innerText.includes("A revisar") ? "4 OK revisar" : "4 FALLO no-ho-se");
  setVal("eines-ix", "no");
  // 5. carta 2 (fiança) amb art. 36.4
  const radios = [...document.querySelectorAll('input[name="carta"]')];
  const rFianca = radios[1];
  if (!rFianca) { res.push("5 FALLO sense-radio"); }
  else {
    rFianca.click();
    const txt = document.getElementById("eines-carta")?.value ?? "";
    res.push(txt.includes("devolució de la fiança") && txt.includes("36.4") ? "5 OK carta2" : "5 FALLO carta2");
    // 6. carta 3 amb condició gran tenidor
    radios[2].click();
    const txt3 = document.getElementById("eines-carta")?.value ?? "";
    res.push(txt3.includes("gran tenidor") && txt3.includes("art. 17.2") ? "6 OK carta3" : "6 FALLO carta3");
  }
  return res.join(" | ");
})()
