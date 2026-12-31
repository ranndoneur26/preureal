/**
 * Fase 3 «Eines del llogater» — guardes de «Enganxa l'anunci».
 *
 * Tests mínims de l'encàrrec: «1.200 €/mes», «1200€», «75 m²», «75m2»,
 * «3 habitacions», «3 hab.», i la fiança o les despeses que NO s'han de
 * confondre amb la renta. Més ambiguitat: dos valors possibles → cap valor.
 * Integració AnalitzaForm: camp opcional al pas 1, només camps buits, mai
 * executar la consulta sola (guarda estàtica).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { extreuAnunci } from "../src/lib/eines/anunci";

const readSrc = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const codeOnly = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.replace(/\/\/.*$/, ""))
    .join("\n");

describe("fase 3 — extreuAnunci: preu", () => {
  test("«1.200 €/mes» → 1200", () => {
    expect(extreuAnunci("Pis lluminós de 1.200 €/mes al centre de Girona.").preu).toBe(1200);
  });

  test("«1200€» → 1200", () => {
    expect(extreuAnunci("Pis al casco antic, 1200€, dos balcons.").preu).toBe(1200);
  });

  test("«850 €» amb milers i decimals", () => {
    expect(extreuAnunci("Renda: 850 € mensuals.").preu).toBe(850);
  });

  test("sense preu → null (mai inventat)", () => {
    expect(extreuAnunci("Pis molt lluminós amb ascensor i terrassa al sud.").preu).toBeNull();
  });
});

describe("fase 3 — extreuAnunci: superfície i habitacions", () => {
  test("«75 m²» → 75", () => {
    expect(extreuAnunci("Habitatge de 75 m² molt lluminós.").superficieM2).toBe(75);
  });

  test("«75m2» → 75", () => {
    expect(extreuAnunci("Pis de 75m2 reformat.").superficieM2).toBe(75);
  });

  test("«75 metros cuadrados» → 75", () => {
    expect(extreuAnunci("Vivienda de 75 metros cuadrados.").superficieM2).toBe(75);
  });

  test("«3 habitacions» → 3", () => {
    expect(extreuAnunci("Lloguer d'un pis amb 3 habitacions a Terrassa.").habitacions).toBe(3);
  });

  test("«3 hab.» → 3", () => {
    expect(extreuAnunci("Pis exterior de 3 hab. i 2 banys.").habitacions).toBe(3);
  });

  test("«3 dormitorios» → 3", () => {
    expect(extreuAnunci("Piso con 3 dormitorios en Badalona.").habitacions).toBe(3);
  });
});

describe("fase 3 — fiança i despeses mai confoses amb la renta", () => {
  test("«Fiança: 1.200 € · Renda: 950 €» → preu 950 (no 1200)", () => {
    const r = extreuAnunci("Fiança: 1.200 € · Renda mensual: 950 € · disponible l'1 de febrer");
    expect(r.preu).toBe(950);
  });

  test("«Despeses: 80 €/mes. Renda: 900 €» → preu 900", () => {
    const r = extreuAnunci("Despeses: 80 €/mes (llum i aigua). Renda: 900 €/mes.");
    expect(r.preu).toBe(900);
  });

  test("«Fianza: 1100€» sola → preu null (tot exclos)", () => {
    const r = extreuAnunci("Fianza: 1100€. Disponible 1 de marzo.");
    expect(r.preu).toBeNull();
  });

  test("aval i garanties exclosos del preu", () => {
    const r = extreuAnunci("Aval de 900 € no necessary. Garantía: 1.800 €. Renta: 910 €.");
    expect(r.preu).toBe(910);
  });
});

describe("fase 3 — ambiguitat: dos valors possibles → cap valor", () => {
  test("dos preus possibles → preu null + avís", () => {
    const r = extreuAnunci(
      "850 €/mes fins al juny; 900 €/mes a partir de juliol. 75 m², 3 hab.",
    );
    expect(r.preu).toBeNull();
    expect(r.precis.preuAmbigu).toBe(true);
    expect(r.avisos.ca.length).toBeGreaterThan(0);
    expect(r.avisos.es.length).toBeGreaterThan(0);
    expect(r.superficieM2).toBe(75);
    expect(r.habitacions).toBe(3);
  });

  test("superfície doble → ambigua", () => {
    const r = extreuAnunci("Pis de 70 m2 construïts, 62 m2 útils, 900 €.");
    expect(r.superficieM2).toBeNull();
    expect(r.precis.superficieAmbigua).toBe(true);
    expect(r.preu).toBe(900);
  });
});

describe("fase 3 — integració AnalitzaForm (regles de l'encàrrec)", () => {
  test("camp opcional al PRIMER pas; només camps buits; mai consulta sola", () => {
    const form = codeOnly(readSrc("../src/components/analitza/AnalitzaForm.tsx"));
    expect(form).toContain('extreuAnunci(txt)');
    expect(form).toContain('prev.priceEurMonth === ""');
    expect(form).toContain('prev.surfaceM2 === ""');
    expect(form).toContain('prev.rooms === ""');
    // el camp viu dins del bloc step === 1 (abans del botó «Continua»)
    const pas1 = form.slice(form.indexOf("{step === 1 && ("), form.indexOf("{step === 2 && ("));
    expect(pas1).toContain('id="analitza-anunci"');
    // cap efecte que executi la consulta des del camp enganxat
    expect(form).not.toMatch(/onChange[^}]*executeQuery/);
  });

  test("no descarrega ni demana cap URL de portals (tot local)", () => {
    const lib = codeOnly(readSrc("../src/lib/eines/anunci.ts"));
    expect(lib).not.toContain("fetch(");
    expect(lib).not.toContain("http");
  });
});
