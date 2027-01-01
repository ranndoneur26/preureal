/**
 * D5 (Observatori PRO) — tests PURS de l'informe mensual personalitzat:
 * períodes (mes tancat), seccions A-F, estat SENSE_NOVETATS, comparació amb
 * l'anterior, lectura segura del summaryJson i el PDF (regenerat sota demanda
 * amb el mateix motor que l'informe de 10 pàgines). CAP BD ni auth — per això
 * la lògica viu a lib/observatori-informe.ts i lib/observatori-report.ts
 * (funcions pures), i el muntatge de dades (lib/observatori-generate.ts) només
 * l'importen les rutes.
 *
 * Execució: bun test tests/observatori_d5.test.ts
 */
import { describe, expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import {
  esPeriode,
  periodeInforme,
  periodeBounds,
  periodePrev,
  periodeLabel,
  dataText,
  fetDetail,
  buildInforme,
  parseInformeSummary,
  resumAnterior,
  type InformeInput,
  type InformeZona,
  type InformeFet,
} from "../src/lib/observatori-informe";
import { buildMonthlyReportPdf } from "../src/lib/observatori-report";
import { informeMail } from "../src/lib/mail";

// ── Fixtures ─────────────────────────────────────────────────────────────────

const zona = (over: Partial<InformeZona> = {}): InformeZona => ({
  code: "080193",
  name: "Barcelona",
  comarca: "Barcelonès",
  rentLatest: 1134.2,
  rentPeriod: "2025",
  rentSource: "INCASOL",
  rentPrevYear: 1080,
  isTense: true,
  contractsLatest: 25340,
  incorporada: "2026-06-01T00:00:00.000Z",
  ...over,
});

const fetsFixture: InformeFet[] = [
  {
    kind: "PRICE",
    entityKey: "MUNI:080193",
    municipi: "Barcelona",
    period: "2025",
    prevValue: 1080,
    newValue: 1134.2,
    notifiedAt: "2026-12-10T03:15:00.000Z",
  },
  {
    kind: "TENSE",
    entityKey: "MUNI:082271",
    municipi: "Olesa de Montserrat",
    period: "DOGC 19-10-2026#1",
    prevValue: 0,
    newValue: 1,
    notifiedAt: "2026-12-12T03:15:00.000Z",
  },
];

const inputAmbFets: InformeInput = {
  periode: "2026-12",
  locale: "ca",
  generat: "2027-01-01T04:30:00.000Z",
  maskEmail: "ma***@preureal.cat",
  planLabel: "Pro (agents)",
  zones: [
    zona(),
    zona({
      code: "081260",
      name: "Manresa",
      comarca: "Bages",
      rentLatest: 660.5,
      rentPrevYear: 640,
      isTense: false,
      contractsLatest: null,
    }),
    zona({ code: "170079", name: "Girona", rentLatest: null, rentPeriod: null, rentPrevYear: null, isTense: false }),
  ],
  vivendes: [
    {
      alias: "Casa de la iaia",
      refcat: "0801901DF3851E",
      adreca: "Carrer de la Rosa 12",
      anyConstruccio: 1932,
      municipi: "Barcelona",
      municipiRent: 1134.2,
      municipiPeriode: "2025",
      municipiTense: true,
    },
  ],
  fets: fetsFixture,
  anterior: { periode: "2026-11", zones: 2, vivendes: 1, fets: 0, lloguerMitja: 880 },
};

// ── Períodes ────────────────────────────────────────────────────────────────

describe("D5 — períodes de l'informe (mes TANCAT)", () => {
  test("periodeInforme: el mes que ha acabat, mai el corrent", () => {
    expect(periodeInforme(new Date("2027-01-15T10:00:00Z"))).toBe("2026-12");
    expect(periodeInforme(new Date("2027-01-01T00:00:01Z"))).toBe("2026-12");
    expect(periodeInforme(new Date("2026-12-31T23:59:59Z"))).toBe("2026-11");
    expect(periodeInforme(new Date("2026-05-02T04:30:00Z"))).toBe("2026-04");
  });

  test("periodeBounds: [inici, fi) UTC exactes del període", () => {
    const b = periodeBounds("2026-12");
    expect(b.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(b.end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    const b2 = periodeBounds("2027-01");
    expect(b2.start.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(b2.end.toISOString()).toBe("2027-02-01T00:00:00.000Z");
  });

  test("periodePrev: pas de any (2026-01 → 2025-12)", () => {
    expect(periodePrev("2026-01")).toBe("2025-12");
    expect(periodePrev("2026-12")).toBe("2026-11");
  });

  test("periodeLabel i dataText: llengua de l'usuari", () => {
    expect(periodeLabel("2026-12", "ca")).toBe("desembre de 2026");
    expect(periodeLabel("2026-12", "es")).toBe("diciembre de 2026");
    expect(periodeLabel("2027-01", "es")).toBe("enero de 2027");
    expect(dataText("2027-01-01T04:30:00.000Z", "ca")).toBe("1 de gener de 2027");
    expect(dataText("2027-01-01T04:30:00.000Z", "es")).toBe("1 de enero de 2027");
  });

  test("esPeriode: només YYYY-MM vàlid", () => {
    expect(esPeriode("2026-12")).toBe(true);
    expect(esPeriode("2026-00")).toBe(false);
    expect(esPeriode("2026-13")).toBe(false);
    expect(esPeriode("202612")).toBe(false);
    expect(esPeriode(null)).toBe(false);
    expect(esPeriode("")).toBe(false);
  });
});

// ── Seccions A-F i estat SENSE_NOVETATS ─────────────────────────────────────

describe("D5 — buildInforme (seccions A-F, SENSE_NOVETATS explícit)", () => {
  test("amb fets: status OK, resum amb recompte i comparació amb l'anterior", () => {
    const s = buildInforme(inputAmbFets);
    expect(s.status).toBe("OK");
    expect(s.periode).toBe("2026-12");
    expect(s.comptadors).toEqual({ zones: 3, vivendes: 1, fets: 2 });
    // mitjana simple de Barcelona i Manresa (Girona sense dada no hi compta)
    expect(s.lloguerMitja).toBeCloseTo((1134.2 + 660.5) / 2, 0);
    expect(s.resumExecutiu.join(" ")).toContain("1 canvi de preu oficial");
    expect(s.resumExecutiu.join(" ")).toContain("1 canvi de zona tensionada");
    expect(s.resumExecutiu.join(" ")).toContain("Respecte a l'informe de novembre de 2026");
    expect(s.resumExecutiu.join(" ")).toContain("+1 zones");
    expect(s.fets[0].label).toBe("Barcelona");
    expect(s.fets[0].detail).toContain("1134 €/mes");
    expect(s.fets[0].detail).toContain("1080 €/mes");
  });

  test("sense fets: SENSE_NOVETATS i text explícit, mai farciment", () => {
    const s = buildInforme({ ...inputAmbFets, fets: [] });
    expect(s.status).toBe("SENSE_NOVETATS");
    expect(s.resumExecutiu.join(" ")).toContain("NO ha detectat cap novetat");
    expect(s.fets).toHaveLength(0);
  });

  test("res vigilat: missatge honest, sense informes fantasma", () => {
    const s = buildInforme({ ...inputAmbFets, zones: [], vivendes: [], fets: [] });
    expect(s.comptadors).toEqual({ zones: 0, vivendes: 0, fets: 0 });
    expect(s.lloguerMitja).toBeNull();
    expect(s.resumExecutiu.join(" ")).toContain("no vigiles cap zona ni cap vivenda");
  });

  test("primer informe (sense anterior): ho diu, no inventa comparació", () => {
    const s = buildInforme({ ...inputAmbFets, anterior: null });
    expect(s.anterior).toBeNull();
    expect(s.resumExecutiu.join(" ")).toContain("primer informe");
  });

  test("variació interanual per zona i arrodoniment", () => {
    const s = buildInforme(inputAmbFets);
    const bcn = s.zones.find((z) => z.code === "080193")!;
    expect(bcn.varAnualPct).toBeCloseTo(5, 0); // 1134.2/1080 - 1 ≈ +5.0%
    const girona = s.zones.find((z) => z.code === "170079")!;
    expect(girona.varAnualPct).toBeNull(); // sense parella de períodes
    expect(girona.rentLatest).toBeNull();
  });

  test("es: textos localitzats (fet i resum)", () => {
    const s = buildInforme({ ...inputAmbFets, locale: "es" });
    expect(s.locale).toBe("es");
    expect(s.resumExecutiu.join(" ")).toContain("1 cambio de precio oficial");
    expect(s.resumExecutiu.join(" ")).toContain("media simple");
    const d = fetDetail(fetsFixture[1], "es");
    expect(d.detail).toContain("área de mercado residencial tensionado");
  });
});

// ── Lectura segura (històric) ────────────────────────────────────────────────

describe("D5 — parseInformeSummary i resumAnterior (històric immutable)", () => {
  test("round-trip: buildInforme → JSON → parseInformeSummary", () => {
    const s = buildInforme(inputAmbFets);
    const p = parseInformeSummary(JSON.stringify(s));
    expect(p).not.toBeNull();
    expect(p!.periode).toBe("2026-12");
    expect(p!.comptadors.fets).toBe(2);
    expect(p!.zones).toHaveLength(3);
  });

  test("JSON invàlid o llegat → null, MAI llançament", () => {
    expect(parseInformeSummary(null)).toBeNull();
    expect(parseInformeSummary("no sóc json")).toBeNull();
    expect(parseInformeSummary("{}")).toBeNull();
    expect(parseInformeSummary(JSON.stringify({ v: 2, periode: "2026-12" }))).toBeNull();
    expect(parseInformeSummary(JSON.stringify({ v: 1, periode: "2026-12", zones: 1, fets: [], resumExecutiu: [] }))).toBeNull();
  });

  test("resumAnterior: extreu el que necessita la comparació F", () => {
    const s = buildInforme(inputAmbFets);
    const a = resumAnterior(s);
    expect(a).toEqual({ periode: "2026-12", zones: 3, vivendes: 1, fets: 2, lloguerMitja: s.lloguerMitja });
  });
});

// ── PDF (regenerat sota demanda, motor i identitat PreuReal) ──────────────────

describe("D5 — buildMonthlyReportPdf (PDF pur, sense BD)", () => {
  test("PDF vàlid amb contingut: capçalera %PDF i pàgines completes", async () => {
    const s = buildInforme(inputAmbFets);
    const bytes = await buildMonthlyReportPdf(s);
    expect(bytes.length).toBeGreaterThan(3000);
    const head = Buffer.from(bytes.slice(0, 5)).toString("latin1");
    expect(head).toBe("%PDF-");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(3);
    expect(pdf.getPageCount()).toBeLessThan(30);
  });

  test("PDF en es també es genera (bilingüe sense trencar res)", async () => {
    const s = buildInforme({ ...inputAmbFets, locale: "es" });
    const bytes = await buildMonthlyReportPdf(s);
    expect(Buffer.from(bytes.slice(0, 5)).toString("latin1")).toBe("%PDF-");
  });

  test("PDF SENSE_NOVETATS es genera igualment (el PRD mana dir-ho expressament)", async () => {
    const s = buildInforme({ ...inputAmbFets, fets: [] });
    expect(s.status).toBe("SENSE_NOVETATS");
    const bytes = await buildMonthlyReportPdf(s);
    expect(Buffer.from(bytes.slice(0, 5)).toString("latin1")).toBe("%PDF-");
  });
});

// ── Correu resum (canal D4: enllaç a l'Observatori, mai adjunts amb dades) ────

describe("D5 — informeMail (resum amb enllaç, no adjunt)", () => {
  test("ca: títol amb període, CTA al panell i estat sense novetats", () => {
    const m = informeMail(
      { periodeText: "desembre de 2026", zones: 3, vivendes: 1, fets: 0, lloguerMitja: 897.35, senseNovetats: true },
      "ca"
    );
    expect(m.subject).toContain("desembre de 2026");
    expect(m.html).toContain("/#/panell?tab=observatori");
    expect(m.html).toContain("no ha detectat cap novetat");
    expect(m.html).toContain("897 €/mes");
    expect(m.html).not.toContain("data:application/pdf"); // mai PDF adjunt
  });

  test("es: títol i text localitzats", () => {
    const m = informeMail(
      { periodeText: "diciembre de 2026", zones: 2, vivendes: 0, fets: 3, lloguerMitja: null, senseNovetats: false },
      "es"
    );
    expect(m.subject).toContain("diciembre de 2026");
    expect(m.html).toContain("3 hechos");
    expect(m.html).toContain("/#/panell?tab=observatori");
  });
});
