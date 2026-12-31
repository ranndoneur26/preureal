/**
 * Fase 1 «Eines del llogater» — guardes de «Em poden apujar el lloguer?».
 *
 * Casos de test de l'encàrrec (renta 900 €, actualització 1-12-2026,
 * contracte 2024, habitatge, clàusula IRAV, no supera l'índex, sense pacte;
 * IRAV disponible superior al 2 %) + dates límit (7 i 8-10-2026;
 * 31-12-2027 i 1-1-2028) + guardes de cablejament (AppShell, sitemap,
 * peu, menú superior INTACTE) i d'entrada al CI.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  DATA_LLEI_12_2023,
  calculaActualitzacio,
  iravDisponible,
  type ActualitzacioInput,
} from "../src/lib/eines/actualitzacio";

const readSrc = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const codeOnly = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.replace(/\/\/.*$/, ""))
    .join("\n");

/** Cas base de l'encàrrec; cada variació canvia una sola entrada. */
const BASE: ActualitzacioInput = {
  rentaActual: 900,
  dataActualitzacio: "2026-12-01",
  dataSignatura: "2024-03-15",
  tipus: "habitatge",
  clausula: "IRAV",
  pctPactat: null,
  superaIndex: "no",
  pacteNou: false,
};

describe("fase 1 — calculaActualitzacio (casos de l'encàrrec)", () => {
  test("cas base: 918,00 € (IRAV disponible superior al 2 %, lliga el 2 %)", () => {
    const r = calculaActualitzacio(BASE);
    expect(r.estat).toBe("CALCULAT");
    expect(r.rentaMaxima).toBe(918);
    expect(r.pct).toBe(2);
    expect(r.condicional).toBe(false);
    expect(r.motiu.ca.length).toBeGreaterThan(0);
    expect(r.motiu.es.length).toBeGreaterThan(0);
  });

  test("sense clàusula: 900,00 € (art. 18.1 LAU — 0 %)", () => {
    const r = calculaActualitzacio({ ...BASE, clausula: "CAP" });
    expect(r.estat).toBe("CALCULAT");
    expect(r.rentaMaxima).toBe(900);
    expect(r.pct).toBe(0);
    expect(r.pctFont).toContain("18.1");
  });

  test("supera l'índex de referència: 900,00 € (0 %, DF 6a)", () => {
    const r = calculaActualitzacio({ ...BASE, superaIndex: "si" });
    expect(r.estat).toBe("CALCULAT");
    expect(r.rentaMaxima).toBe(900);
    expect(r.pct).toBe(0);
    expect(r.pctFont).toContain("RDL 29/2026");
  });

  test("percentatge fix 1 %: 909,00 €", () => {
    const r = calculaActualitzacio({ ...BASE, clausula: "FIXE", pctPactat: 1 });
    expect(r.estat).toBe("CALCULAT");
    expect(r.rentaMaxima).toBe(909);
    expect(r.pct).toBe(1);
  });

  test("temporada: FORA_ABAST", () => {
    const r = calculaActualitzacio({ ...BASE, tipus: "temporada" });
    expect(r.estat).toBe("FORA_ABAST");
    expect(r.rentaMaxima).toBeNull();
  });

  test("habitació: FORA_ABAST", () => {
    const r = calculaActualitzacio({ ...BASE, tipus: "habitacio" });
    expect(r.estat).toBe("FORA_ABAST");
  });

  test("contracte 2022: 918,00 € i REVISAR (dubte IRAV topall)", () => {
    const r = calculaActualitzacio({ ...BASE, dataSignatura: "2022-06-01" });
    expect(r.estat).toBe("REVISAR");
    expect(r.rentaMaxima).toBe(918);
    expect(r.pct).toBe(2);
  });

  test("pacte nou: REVISAR sense cap màxim calculat", () => {
    const r = calculaActualitzacio({ ...BASE, pacteNou: true });
    expect(r.estat).toBe("REVISAR");
    expect(r.rentaMaxima).toBeNull();
    expect(r.pct).toBeNull();
  });

  test("«no ho sé» a l'índex de referència: resultat condicional i REVISAR", () => {
    const r = calculaActualitzacio({ ...BASE, superaIndex: "noHoSe" });
    expect(r.estat).toBe("REVISAR");
    expect(r.condicional).toBe(true);
    expect(r.motiu.ca).toContain("SERPAVI");
    expect(r.motiu.es).toContain("SERPAVI");
  });

  test("clàusula IPC sense percentatge: REVISAR (mai inventem el %)", () => {
    const r = calculaActualitzacio({ ...BASE, clausula: "IPC", pctPactat: null });
    expect(r.estat).toBe("REVISAR");
    expect(r.rentaMaxima).toBeNull();
    expect(r.motiu.ca).toContain("IPC");
  });

  test("clàusula IPC amb 4 %: lliga el 2 % del RDL 29/2026", () => {
    const r = calculaActualitzacio({ ...BASE, clausula: "IPC", pctPactat: 4 });
    expect(r.estat).toBe("CALCULAT");
    expect(r.rentaMaxima).toBe(918);
    expect(r.pct).toBe(2);
  });
});

describe("fase 1 — dates límit del període del límit extraordinari", () => {
  const d = (dataActualitzacio: string) =>
    calculaActualitzacio({ ...BASE, dataActualitzacio });

  test("7-10-2026 → FORA_ABAST (abans del 8-10-2026)", () => {
    expect(d("2026-10-07").estat).toBe("FORA_ABAST");
  });

  test("8-10-2026 → NO fora d'abast (dins del període)", () => {
    const r = d("2026-10-08");
    expect(r.estat).not.toBe("FORA_ABAST");
    // sense IRAV publicat abans d'aquesta data → màxim provisional + REVISAR
    expect(r.estat).toBe("REVISAR");
    expect(r.rentaMaxima).toBe(918);
  });

  test("31-12-2027 → NO fora d'abast (darrer dia del període)", () => {
    const r = d("2027-12-31");
    expect(r.estat).not.toBe("FORA_ABAST");
    expect(r.rentaMaxima).toBe(918);
    expect(r.pct).toBe(2);
  });

  test("1-1-2028 → FORA_ABAST (després del 31-12-2027)", () => {
    expect(d("2028-01-01").estat).toBe("FORA_ABAST");
  });
});

describe("fase 1 — iravDisponible (darrer IRAV publicat abans de la data)", () => {
  test("1-12-2026 → setembre 2026 (novembre es publica el 15-12, encara no)", () => {
    const r = iravDisponible("2026-12-01");
    expect(r?.period).toBe("setembre 2026");
    expect(r?.pct).toBe(2.54);
  });

  test("31-12-2026 → novembre 2026 (publicat el 15-12-2026)", () => {
    const r = iravDisponible("2026-12-31");
    expect(r?.period).toBe("novembre 2026");
    expect(r?.publishedAt).toBe("2026-12-15");
  });

  test("8-10-2026 → null (setembre es considera disponible el 31-10; regla conservadora)", () => {
    expect(iravDisponible("2026-10-08")).toBeNull();
  });

  test("1-11-2026 → setembre 2026 (fi de mes 30-9 + 31 dies)", () => {
    expect(iravDisponible("2026-11-01")?.period).toBe("setembre 2026");
  });
});

describe("fase 1 — data de tall Llei 12/2023", () => {
  test("la talla de l'encàrrec és el 26-5-2023", () => {
    expect(DATA_LLEI_12_2023).toBe("2023-05-26");
  });
});

describe("fase 1 — cablejament (AppShell, peu, menú, pàgina, sitemap, CI)", () => {
  test("AppShell monta /eines i el peu hi enllaça (Producte)", () => {
    const appshell = codeOnly(readSrc("../src/components/AppShell.tsx"));
    expect(appshell).toContain('import EinesView from "@/components/views/EinesView"');
    expect(appshell).toContain('{view === "/eines" && <EinesView />}');
    expect(appshell).toContain('footLink("/eines"');
  });

  test("el menú superior NO conté /eines (decisió de l'encàrrec)", () => {
    const appshell = codeOnly(readSrc("../src/components/AppShell.tsx"));
    // el header només navega via link("/ruta", ...): cap link("/eines") al nav
    const navBlock = appshell.slice(appshell.indexOf("<nav"), appshell.indexOf("</nav>"));
    const mobileBlock = appshell.slice(
      appshell.indexOf('id="mobile-nav"'),
      appshell.indexOf("</div>", appshell.indexOf('id="mobile-nav"')),
    );
    expect(navBlock).not.toContain('"/eines"');
    expect(mobileBlock).not.toContain('"/eines"');
  });

  test("pàgina real indexable amb HashBridge a /#/eines", () => {
    const page = codeOnly(readSrc("../src/app/eines/page.tsx"));
    expect(page).toContain('HashBridge to="/#/eines"');
    expect(page).toContain("index: true");
    expect(page).toContain("export const metadata");
  });

  test("sitemap conté /eines", () => {
    const sitemap = codeOnly(readSrc("../src/app/sitemap.ts"));
    expect(sitemap).toContain(`${"${base}"}/eines`);
  });

  test("tests/eines.test.ts és a la llista del CI", () => {
    const ci = readSrc("../.github/workflows/ci.yml");
    expect(ci).toContain("for f in datos_fuentes unit eines");
  });

  test("res no s'envia al servidor: la vista no fa fetch ni POST", () => {
    const view = codeOnly(readSrc("../src/components/views/EinesView.tsx"));
    expect(view).not.toContain("fetch(");
    expect(view).not.toContain("XMLHttpRequest");
    expect(view).not.toContain("navigator.sendBeacon");
  });
});
