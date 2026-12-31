/**
 * Fase 2 «Eines del llogater» — guardes de «Quant he pagat de més» i de les
 * tres cartes.
 *
 * Cas de test de l'encàrrec: 950 − 918 durant 6 mesos = 192 €. Trams si la
 * renta màxima canvia dins del període. Mai negatiu, mai interessos.
 *
 * PROHIBICIONS de l'encàrrec verificades a les cartes: mai s'afirma que una
 * renta és il·legal perquè supera la mitjana de fiances de l'Incasòl; les
 * cartes només usen dades que introdueixi l'usuari (marcadors [ ]); cada
 * carta porta l'avís de no assessorament jurídic; ca i es simètrics.
 */
import { describe, expect, test } from "bun:test";
import { calculaExces, mesosComplets } from "../src/lib/eines/exces";
import {
  AVIS_LEGAL,
  TIPUS_CARTA,
  generaNCarta,
  type DadesCarta,
} from "../src/lib/eines/cartes";

const DADES: DadesCarta = {
  rentaActual: 900,
  rentaMaxima: 918,
  rentaPagada: 950,
  fianca: 900,
  garantia: 1800,
  dataClaus: "15-11-2026",
  rentaAnterior: 850,
  rentaOfertada: 990,
  dataActualitzacio: "01-12-2026",
  dataSignatura: "15-03-2024",
  dataAvui: "31-12-2026",
  pct: 2,
  iravTxt: "setembre 2026 (+2,54 %, INE)",
  superaIndex: "no",
  clausula: "IRAV",
  totalExces: "192,00 €",
};

describe("fase 2 — mesosComplets", () => {
  test("rang inclusiu: 2026-07 → 2026-12 són 6 mesos", () => {
    expect(mesosComplets("2026-07", "2026-12")).toBe(6);
  });

  test("un sol mes", () => {
    expect(mesosComplets("2026-01", "2026-01")).toBe(1);
  });

  test("rang invertit o invàlid → 0 (mai explota)", () => {
    expect(mesosComplets("2026-12", "2026-07")).toBe(0);
    expect(mesosComplets("gat", "2026-07")).toBe(0);
    expect(mesosComplets("", "")).toBe(0);
  });
});

describe("fase 2 — calculaExces", () => {
  test("cas de l'encàrrec: 950 − 918 × 6 mesos = 192 €", () => {
    const r = calculaExces([
      { rentaPagada: 950, rentaMaxima: 918, mesInici: "2026-07", mesFi: "2026-12" },
    ]);
    expect(r.detalls[0].mesos).toBe(6);
    expect(r.detalls[0].diferencia).toBe(32);
    expect(r.detalls[0].exces).toBe(192);
    expect(r.total).toBe(192);
  });

  test("mai negatiu: renta per sota del màxim → 0", () => {
    const r = calculaExces([
      { rentaPagada: 850, rentaMaxima: 918, mesInici: "2026-07", mesFi: "2026-12" },
    ]);
    expect(r.total).toBe(0);
    expect(r.detalls[0].exces).toBe(0);
  });

  test("trams: la renta màxima canvia a mig període", () => {
    const r = calculaExces([
      { rentaPagada: 950, rentaMaxima: 918, mesInici: "2026-07", mesFi: "2026-09" },
      { rentaPagada: 990, rentaMaxima: 918, mesInici: "2026-10", mesFi: "2026-12" },
    ]);
    expect(r.detalls[0].exces).toBe(96); // 32 × 3
    expect(r.detalls[1].exces).toBe(216); // 72 × 3
    expect(r.total).toBe(312);
  });

  test("entrades invàlides no exploten (0, NaN, mesos buits)", () => {
    const r = calculaExces([
      { rentaPagada: Number.NaN, rentaMaxima: 918, mesInici: "", mesFi: "" },
      { rentaPagada: 0, rentaMaxima: 0, mesInici: "2026-01", mesFi: "2026-03" },
    ]);
    expect(r.total).toBe(0);
  });
});

describe("fase 2 — cartes (ca i es)", () => {
  test("TIPUS_CARTA: les 3 plantilles amb títols ca/es", () => {
    expect(TIPUS_CARTA.map((c) => c.id)).toEqual(["pujada", "fianca", "contracte-anterior"]);
    for (const c of TIPUS_CARTA) {
      expect(c.t.ca.length).toBeGreaterThan(5);
      expect(c.t.es.length).toBeGreaterThan(5);
    }
  });

  for (const id of ["pujada", "fianca", "contracte-anterior"] as const) {
    test(`carta ${id}: ca/es amb avís legal i marcadors [ ]`, () => {
      const caTxt = generaNCarta(id, true, DADES);
      const esTxt = generaNCarta(id, false, DADES);
      expect(caTxt).toContain(AVIS_LEGAL.ca);
      expect(esTxt).toContain(AVIS_LEGAL.es);
      // marcadors: cap nom/adreça inventada
      expect(caTxt).toMatch(/\[(?:El teu nom|Tu nombre)\]/);
      expect(caTxt).toContain("[adreça de l'habitatge]");
      expect(esTxt).toContain("[dirección de la vivienda]");
      // la carta 1 cita les fonts verificades; mai l'IPC com a límit actual
      if (id === "pujada") {
        expect(caTxt).toContain("RDL 29/2026");
        expect(caTxt).toContain("art. 18.1");
        expect(caTxt).toContain("IRAV");
      }
      if (id === "fianca") {
        expect(caTxt).toContain("36.4");
        expect(caTxt).toContain("interès legal");
        expect(esTxt).toContain("interés legal");
      }
      if (id === "contracte-anterior") {
        expect(caTxt).toContain("art. 17.2");
        expect(caTxt).toContain("Llei 12/2023");
        expect(caTxt).toContain("gran tenidor");
        expect(esTxt).toContain("gran tenedor");
      }
    });

    test(`carta ${id}: només dades de l'usuari (sense xifres inventades)`, () => {
      const buida = generaNCarta(id, true, {
        ...DADES,
        rentaActual: null,
        rentaMaxima: null,
        rentaPagada: null,
        fianca: null,
        garantia: null,
        rentaAnterior: null,
        rentaOfertada: null,
        iravTxt: "",
        totalExces: "",
      });
      // sense dades, els valors esdevenen marcadors [€] (mai una xifra feta per nosaltres)
      expect(buida).toContain("[€]");
    });
  }

  test("PROHIBIT: cap carta declara il·legalitat per la mitjana d'Incasòl", () => {
    for (const id of ["pujada", "fianca", "contracte-anterior"] as const) {
      const txt = generaNCarta(id, true, DADES) + generaNCarta(id, false, DADES);
      // Incasòl només hi pot aparèixer com a context de fiances, mai com a màxim legal
      expect(txt).not.toMatch(/Incas[oò]l[^.]{0,80}(màxim legal|max legal|màximo legal)/i);
      expect(txt).not.toMatch(/(màxim legal|max legal|màximo legal)[^.]{0,80}Incas[oò]l/i);
    }
  });

  test("carta 3 condiciona el límit a gran tenidor i al rang oficial si 5 anys sense llogar", () => {
    const caTxt = generaNCarta("contracte-anterior", true, DADES);
    expect(caTxt).toContain("gran tenidor (LAU art. 2)");
    expect(caTxt).toContain("cinc anys anteriors");
    expect(caTxt).toContain("serpavi.mivau.gob.es");
  });
});
