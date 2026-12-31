"use client";

import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/app-context";
import { Calculator, FileDown, Copy, Check, Link2, Wallet, FileText, AlertTriangle } from "lucide-react";
import {
  calculaActualitzacio,
  type ActualitzacioInput,
  type ClausulaUpdate,
  type EstatEina,
  type ResultatActualitzacio,
  type SuperaIndex,
  type TipusContracte,
} from "@/lib/eines/actualitzacio";
import { calculaExces } from "@/lib/eines/exces";
import { TIPUS_CARTA, generaNCarta, AVIS_LEGAL, type IdCarta } from "@/lib/eines/cartes";
import { SERPAVI_URL, NORM_FACTS } from "@/lib/analitza";

/**
 * Fase 1+2 «Eines del llogater» (#/eines, pàgina real /eines indexable).
 *
 *  - Fase 1 «Em poden apujar el lloguer?» — calcula el màxim legal de
 *    l'actualització anual amb calculaActualitzacio (funció pura, font
 *    única NORM_FACTS/IRAV_MONTHLY) i enllaç compartible dins del hash
 *    (#/eines?...): només xifres i enums, mai noms, adreces ni text lliure.
 *  - Fase 2 «Quant he pagat de més» — diferència mensual × mesos complets
 *    amb trams (calculaExces) + esborranys de carta editables amb «Copiar»
 *    i «Descarregar PDF» (import() dinàmic de pdf-lib, ja dependència del
 *    projecte; res nou a package.json).
 *
 * PRIVACITAT (regla de l'encàrrec): cap fetch, cap POST — tot el que
 * l'usuari escriu viu només a l'estat del component i al seu hash local.
 * El menú superior no es toca (decisió de l'encàrrec): l'eina s'enllaça
 * des de la guia i del peu (Producte).
 */

const S = {
  ca: {
    titol: "Eines del llogater",
    intro:
      "Càlculs gratuïts i sense registre. El que escrius no surt del navegador: no s'envia al servidor ni es desa.",
    f1t: "1) Em poden apujar el lloguer?",
    f1intro:
      "Indica la renta, les dates i què diu el contracte. El càlcul segueix l'ordre de les regles legals i explica per què.",
    renta: "Renta mensual actual (€)",
    dataUpd: "Data de l'actualització anual",
    dataSig: "Data de signatura del contracte",
    tipus: "Tipus de contracte",
    tipusOpt: { habitatge: "Habitatge habitual", temporada: "Temporada", habitacio: "Habitació" },
    clausula: "Què diu el contracte sobre l'actualització?",
    clausulaOpt: { IRAV: "Clàusula IRAV", IPC: "Clàusula IPC (o altre índex, amb %)", FIXE: "Percentatge fix", CAP: "No en té cap" },
    pctPactat: "Percentatge pactat (%)",
    supera: "La renta ja supera el màxim de l'índex de referència?",
    superaOpt: { si: "Sí", no: "No", noHoSe: "No ho sé" },
    superaHelp: "El rang oficial per parcel·la només el dóna SERPAVI (MIVAU):",
    pacteNou: "Hi ha un pacte nou entre les parts?",
    siNoOpt: { si: "Sí", no: "No" },
    calcular: "Calcula el màxim",
    estatTxt: { CALCULAT: "Calculat", REVISAR: "A revisar", FORA_ABAST: "Fora d'abast" },
    rentaMaxima: "Renta màxima",
    pctAplicat: "Percentatge màxim",
    font: "Font",
    iravUsat: "IRAV usat",
    condicionalNota:
      "Resultat condicional: no saps si la renta supera el màxim de referència. Si la supera, la pujada seria 0.",
    copiarEnllac: "Copiar enllaç amb aquest càlcul",
    enllacCopiat: "Enllaç copiat",
    enllacNota:
      "L'enllaç només porta xifres i opcions triades: cap nom, cap adreça, cap text lliure.",
    f2t: "2) Quant he pagat de més?",
    f2intro:
      "La diferència entre el que has pagat i el màxim que coneixes, per mesos complets. És una estimació, sense interessos.",
    rentaPagada: "Renta pagada (€/mes)",
    rentaMaximaConeguda: "Renta màxima coneguda (€/mes)",
    mesInici: "Mes inicial",
    mesFi: "Mes final",
    afegirTram: "Afegeix un tram (si la renta màxima va canviar)",
    treureTram: "Elimina aquest tram",
    mesos: "Mesos",
    diferencia: "Diferència mensual",
    excesTram: "Excés del tram",
    total: "Total estimat pagat de més",
    excesNula: "Aquest tram no té excés: la renta pagada no supera el màxim.",
    f2cartesT: "Esborrany de carta",
    f2cartesIntro:
      "Genera un esborrany amb les teves xifres, edita'l i envia'l per un mitjà que deixi constància.",
    carta1: "Resposta a una pujada de la renta",
    carta2: "Reclamació de la devolució de la fiança",
    carta3: "Renda del contracte anterior (zona tensada)",
    carta3Pendent:
      "Necessita que l'habitatge sigui en una zona de mercat residencial tensat i que el propietari pugui ser gran tenidor.",
    preview: "Vista prèvia editable",
    copiar: "Copiar",
    copiat: "Copiat",
    descarregarPDF: "Descarregar PDF",
    pdfNota: "El PDF es genera al teu navegador amb pdf-lib: el text no surt del dispositiu.",
    avis: AVIS_LEGAL.ca,
    dataClaus: "Data d'entrega de les claus",
    fianza: "Fiança entregada (€)",
    garantia: "Garantia addicional (€, opcional)",
    rentaAnterior: "Renta del darrer contracte dels 5 anys anteriors (€/mes, si la saps)",
    rentaOfertada: "Renta que t'ofereixen (€/mes)",
  },
  es: {
    titol: "Herramientas para el inquilino",
    intro:
      "Cálculos gratuitos y sin registro. Lo que escribes no sale del navegador: no se envía al servidor ni se guarda.",
    f1t: "1) ¿Me pueden subir el alquiler?",
    f1intro:
      "Indica la renta, las fechas y qué dice el contrato. El cálculo sigue el orden de las reglas legales y explica por qué.",
    renta: "Renta mensual actual (€)",
    dataUpd: "Fecha de la actualización anual",
    dataSig: "Fecha de firma del contrato",
    tipus: "Tipo de contrato",
    tipusOpt: { habitatge: "Vivienda habitual", temporada: "Temporada", habitacio: "Habitación" },
    clausula: "¿Qué dice el contrato sobre la actualización?",
    clausulaOpt: { IRAV: "Cláusula IRAV", IPC: "Cláusula IPC (u otro índice, con %)", FIXE: "Porcentaje fijo", CAP: "No tiene ninguna" },
    pctPactat: "Porcentaje pactado (%)",
    supera: "¿La renta ya supera el máximo del índice de referencia?",
    superaOpt: { si: "Sí", no: "No", noHoSe: "No lo sé" },
    superaHelp: "El rango oficial por parcela solo lo da SERPAVI (MIVAU):",
    pacteNou: "¿Hay un pacto nuevo entre las partes?",
    siNoOpt: { si: "Sí", no: "No" },
    calcular: "Calcula el máximo",
    estatTxt: { CALCULAT: "Calculado", REVISAR: "A revisar", FORA_ABAST: "Fuera de alcance" },
    rentaMaxima: "Renta máxima",
    pctAplicat: "Porcentaje máximo",
    font: "Fuente",
    iravUsat: "IRAV usado",
    condicionalNota:
      "Resultado condicional: no sabes si la renta supera el máximo de referencia. Si la supera, la subida sería 0.",
    copiarEnllac: "Copiar enlace con este cálculo",
    enllacCopiat: "Enlace copiado",
    enllacNota:
      "El enlace solo lleva cifras y opciones elegidas: ningún nombre, ninguna dirección, ningún texto libre.",
    f2t: "2) ¿Cuánto he pagado de más?",
    f2intro:
      "La diferencia entre lo que has pagado y el máximo que conoces, por meses completos. Es una estimación, sin intereses.",
    rentaPagada: "Renta pagada (€/mes)",
    rentaMaximaConeguda: "Renta máxima conocida (€/mes)",
    mesInici: "Mes inicial",
    mesFi: "Mes final",
    afegirTram: "Añade un tramo (si la renta máxima cambió)",
    treureTram: "Elimina este tramo",
    mesos: "Meses",
    diferencia: "Diferencia mensual",
    excesTram: "Exceso del tramo",
    total: "Total estimado pagado de más",
    excesNula: "Este tramo no tiene exceso: la renta pagada no supera el máximo.",
    f2cartesT: "Borrador de carta",
    f2cartesIntro:
      "Genera un borrador con tus cifras, edítalo y envíalo por un medio que deje constancia.",
    carta1: "Respuesta a una subida de la renta",
    carta2: "Reclamación de la devolución de la fianza",
    carta3: "Renta del contrato anterior (zona tensionada)",
    carta3Pendent:
      "Necesita que la vivienda esté en una zona de mercado residencial tensionado y que el propietario pueda ser gran tenedor.",
    preview: "Vista previa editable",
    copiar: "Copiar",
    copiat: "Copiado",
    descarregarPDF: "Descargar PDF",
    pdfNota: "El PDF se genera en tu navegador con pdf-lib: el texto no sale del dispositivo.",
    avis: AVIS_LEGAL.es,
    dataClaus: "Fecha de entrega de las llaves",
    fianza: "Fianza entregada (€)",
    garantia: "Garantía adicional (€, opcional)",
    rentaAnterior: "Renta del último contrato de los 5 años anteriores (€/mes, si la sabes)",
    rentaOfertada: "Renta que te ofrecen (€/mes)",
  },
} as const;

/** Preemplaça el formulari des de l'enllaç compartit (#/eines?...): només
 *  xifres i enums; res de text lliure (regla de l'encàrrec). */
function llegeixHashQuery(): Partial<{
  rentaActual: number;
  dataActualitzacio: string;
  dataSignatura: string;
  tipus: TipusContracte;
  clausula: ClausulaUpdate;
  pctPactat: number | null;
  superaIndex: SuperaIndex;
  pacteNou: boolean;
}> {
  if (typeof window === "undefined") return {};
  const q = window.location.hash.split("?")[1] || "";
  const p = new URLSearchParams(q);
  const num = (k: string) => {
    const v = p.get(k);
    if (v === null || !/^\d+([.,]\d+)?$/.test(v)) return null;
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const iso = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(p.get(k) || "") ? p.get(k)! : "");
  const en = <T extends string>(k: string, ok: readonly T[]): T | null => {
    const v = p.get(k);
    return v && (ok as readonly string[]).includes(v) ? (v as T) : null;
  };
  const pn = p.get("pn");
  return {
    rentaActual: num("p") ?? undefined,
    dataActualitzacio: iso("du") || undefined,
    dataSignatura: iso("ds") || undefined,
    tipus: en<TipusContracte>("tp", ["habitatge", "temporada", "habitacio"]) ?? undefined,
    clausula: en<ClausulaUpdate>("cl", ["IRAV", "IPC", "FIXE", "CAP"]) ?? undefined,
    pctPactat: num("pp"),
    superaIndex: en<SuperaIndex>("ix", ["si", "no", "noHoSe"]) ?? undefined,
    pacteNou: pn === "0" || pn === "1" ? pn === "1" : undefined,
  };
}

const ESTAT_CLS: Record<EstatEina, string> = {
  CALCULAT: "bg-mintsoft text-green2 border-mintline",
  REVISAR: "bg-ambersoft text-ember2 border-amberline",
  FORA_ABAST: "bg-sand text-stone border-line",
};

const fmtEur = (v: number) => `${v.toFixed(2).replace(".", ",")} €`;
const fmtData = (iso: string) => (iso ? iso.split("-").reverse().join("-") : "");

/** Tram del formulari (camps de text; la funció pura rep números). */
interface TramFormulari {
  rentaPagada: string;
  rentaMaxima: string;
  mesInici: string;
  mesFi: string;
}

export default function EinesView() {
  const { locale } = useApp();
  const ca = locale === "ca";
  const t = S[ca ? "ca" : "es"];

  const [renta, setRenta] = useState("900");
  const [dataUpd, setDataUpd] = useState("");
  const [dataSig, setDataSig] = useState("");
  const [tipus, setTipus] = useState<TipusContracte>("habitatge");
  const [clausula, setClausula] = useState<ClausulaUpdate>("IRAV");
  const [pctPactat, setPctPactat] = useState("");
  const [supera, setSupera] = useState<SuperaIndex>("no");
  const [pacteNou, setPacteNou] = useState(false);
  const [enllacCopiat, setEnllacCopiat] = useState(false);

  // Fase 2: trams d'excés + cartes
  const [trams, setTrams] = useState<TramFormulari[]>([
    { rentaPagada: "", rentaMaxima: "", mesInici: "", mesFi: "" },
  ]);
  const [idCarta, setIdCarta] = useState<IdCarta>("pujada");
  const [editaCarta, setEditaCarta] = useState<{ base: string; text: string } | null>(null);
  const [copiat, setCopiat] = useState(false);
  const [pdfOk, setPdfOk] = useState<boolean | null>(null);
  // dades addicionals que només usen les cartes 2 i 3
  const [dataClaus, setDataClaus] = useState("");
  const [fianca, setFianca] = useState("");
  const [garantia, setGarantia] = useState("");
  const [rentaAnterior, setRentaAnterior] = useState("");
  const [rentaOfertada, setRentaOfertada] = useState("");

  // Preemplaça des de l'enllaç compartit (una sola vegada, al muntar).
  // Diferit amb setTimeout(0), com el restabliment d'idioma d'AppShell: evita
  // setState síncron a l'efecte (regla react-hooks/set-state-in-effect) i el
  // desajust d'hidratació (el SSR renderitza els valors per defecte).
  useEffect(() => {
    const id = setTimeout(() => {
      const q = llegeixHashQuery();
      if (q.rentaActual !== undefined) setRenta(String(q.rentaActual).replace(".", ","));
      if (q.dataActualitzacio) setDataUpd(q.dataActualitzacio);
      if (q.dataSignatura) setDataSig(q.dataSignatura);
      if (q.tipus) setTipus(q.tipus);
      if (q.clausula) setClausula(q.clausula);
      if (q.pctPactat !== null && q.pctPactat !== undefined) setPctPactat(String(q.pctPactat).replace(".", ","));
      if (q.superaIndex) setSupera(q.superaIndex);
      if (q.pacteNou !== undefined) setPacteNou(q.pacteNou);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // Fase 1: càlcul en directe (funció pura, res de xarxa)
  const resultat: ResultatActualitzacio | null = useMemo(() => {
    if (!renta || !dataUpd || !dataSig) return null;
    const rentaNum = Number(renta.replace(",", "."));
    const pp = pctPactat ? Number(pctPactat.replace(",", ".")) : null;
    if (!Number.isFinite(rentaNum) || rentaNum <= 0) return null;
    return calculaActualitzacio({
      rentaActual: rentaNum,
      dataActualitzacio: dataUpd,
      dataSignatura: dataSig,
      tipus,
      clausula,
      pctPactat: pp !== null && Number.isFinite(pp) ? pp : null,
      superaIndex: supera,
      pacteNou,
    });
  }, [renta, dataUpd, dataSig, tipus, clausula, pctPactat, supera, pacteNou]);

  // Fase 2: excés amb trams
  const exces = useMemo(
    () =>
      calculaExces(
        trams.map((tr) => ({
          rentaPagada: Number(tr.rentaPagada.replace(",", ".")),
          rentaMaxima: Number(tr.rentaMaxima.replace(",", ".")),
          mesInici: tr.mesInici,
          mesFi: tr.mesFi,
        })),
      ),
    [trams],
  );

  const copiaEnllac = async () => {
    const p = new URLSearchParams();
    if (Number(renta.replace(",", ".")) > 0) p.set("p", renta.replace(",", "."));
    if (/^\d{4}-\d{2}-\d{2}$/.test(dataUpd)) p.set("du", dataUpd);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dataSig)) p.set("ds", dataSig);
    p.set("tp", tipus);
    p.set("cl", clausula);
    if (pctPactat && Number(pctPactat.replace(",", ".")) > 0) p.set("pp", pctPactat.replace(",", "."));
    p.set("ix", supera);
    p.set("pn", pacteNou ? "1" : "0");
    const url = `${window.location.origin}/#/eines?${p.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setEnllacCopiat(true);
    setTimeout(() => setEnllacCopiat(false), 2500);
  };

  // Cartes: esborrany DERIVAT de les dades (sense efecte ni setState síncron).
  // Si l'usuari edita el text, es recorda mentre l'esborrany generat no canviï;
  // quan les xifres canvien, l'esborrany nou substitueix l'edició (xifres > text).
  const cartaGenerada = useMemo(() => {
    const primer = trams[0];
    const rentaPagada = Number(primer?.rentaPagada?.replace(",", ".") ?? 0);
    const rentaMaxima = Number(primer?.rentaMaxima?.replace(",", ".") ?? 0);
    const rentaNum = Number(renta.replace(",", "."));
    const num = (s: string) => {
      const n = Number(s.replace(",", "."));
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    return generaNCarta(idCarta, ca, {
      rentaActual: Number.isFinite(rentaNum) && rentaNum > 0 ? rentaNum : null,
      rentaMaxima: resultat?.rentaMaxima ?? (Number.isFinite(rentaMaxima) && rentaMaxima > 0 ? rentaMaxima : null),
      rentaPagada: Number.isFinite(rentaPagada) && rentaPagada > 0 ? rentaPagada : null,
      fianca: num(fianca) ?? num(renta),
      garantia: num(garantia) ?? (num(renta) ? num(renta)! * 2 : null),
      dataClaus: fmtData(dataClaus),
      dataAvui: new Date().toLocaleDateString(ca ? "ca-ES" : "es-ES"),
      rentaAnterior: num(rentaAnterior),
      rentaOfertada: num(rentaOfertada) ?? num(renta),
      dataActualitzacio: fmtData(dataUpd),
      dataSignatura: fmtData(dataSig),
      pct: resultat?.pct ?? null,
      iravTxt: resultat?.iravUsat
        ? `${resultat.iravUsat.period} (+${resultat.iravUsat.pct.toFixed(2).replace(".", ",")} %, INE)`
        : "",
      superaIndex: supera,
      clausula,
      totalExces: exces.total > 0 ? fmtEur(exces.total) : "",
    });
  }, [idCarta, ca, resultat, dataUpd, dataSig, supera, clausula, exces.total, trams, renta, dataClaus, fianca, garantia, rentaAnterior, rentaOfertada]);
  // textCarta = l'edició de l'usuari mentre la base generada coincideixi;
  // si la base canvia (altres xifres), es mostra l'esborrany regenerat.
  const textCarta = editaCarta && editaCarta.base === cartaGenerada ? editaCarta.text : cartaGenerada;

  const descarregaPDF = async () => {
    try {
      const { PDFDocument, StandardFonts } = await import("pdf-lib");
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      // CP1252-safe: pdf-lib + WinAnsi no dibuja algunos caracteres tipográficos
      const sanejat = textCarta
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/\u2014/g, "-")
        .replace(/\u2013/g, "-")
        .replace(/\u2026/g, "...")
        .replace(/\u00B7/g, "·")
        .replace(/[^\u0000-\u00FF]/g, " ");
      const pagines: string[] = [];
      const linies = sanejat.split("\n");
      const AMPLE = 84;
      let buf: string[] = [];
      for (const l of linies) {
        const paraules = l.split(" ");
        let linia = "";
        for (const w of paraules) {
          if ((linia + " " + w).trim().length > AMPLE) {
            buf.push(linia.trim());
            linia = w;
          } else {
            linia = (linia + " " + w).trim();
          }
        }
        if (linia) buf.push(linia);
        if (buf.length >= 46) {
          pagines.push(buf.join("\n"));
          buf = [];
        }
      }
      if (buf.length) pagines.push(buf.join("\n"));
      for (const pag of pagines) {
        const page = doc.addPage([595.28, 841.89]);
        page.drawText(pag, {
          x: 50,
          y: 841.89 - 60,
          size: 10.5,
          font: pagines[0] === pag ? bold : font,
          lineHeight: 15,
          maxWidth: 495,
        });
      }
      const bytes = await doc.save();
      const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `preureal-${idCarta}-${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setPdfOk(true);
    } catch {
      setPdfOk(false);
    }
    setTimeout(() => setPdfOk(null), 3000);
  };

  const copiaCarta = async () => {
    try {
      await navigator.clipboard.writeText(textCarta);
      setCopiat(true);
      setTimeout(() => setCopiat(false), 2000);
    } catch {
      /* sense permís de clipboard: l'usuari pot seleccionar i copiar a mà */
    }
  };

  const inputCls =
    "mt-1 w-full px-3 py-2 rounded-lg border border-line text-sm outline-none focus:border-ember bg-card";
  const labelCls = "text-xs text-stone font-medium";

  return (
    <div className="flex-1 max-w-3xl w-full mx-auto px-4 py-12 space-y-4">
      <h1 className="text-3xl font-extrabold flex items-center gap-2 text-pine">
        <Wallet className="w-7 h-7" />
        {t.titol}
      </h1>
      <p className="text-sm text-moss leading-relaxed">{t.intro}</p>

      {/* ── FASE 1 ───────────────────────────────────────────────── */}
      <section className="bg-card rounded-2xl border border-line p-6">
        <h2 className="font-bold text-lg text-pine flex items-center gap-2 mb-3">
          <span className="w-8 h-8 rounded-lg bg-sand flex items-center justify-center shrink-0">
            <Calculator className="w-4 h-4 text-pine" />
          </span>
          {t.f1t}
        </h2>
        <p className="text-sm text-ink2 leading-relaxed">{t.f1intro}</p>

        <div className="mt-4 grid sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls} htmlFor="eines-renta">{t.renta}</label>
            <input
              id="eines-renta"
              inputMode="decimal"
              value={renta}
              onChange={(e) => setRenta(e.target.value.replace(/[^\d.,]/g, "").slice(0, 8))}
              placeholder="900"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="eines-du">{t.dataUpd}</label>
            <input
              id="eines-du"
              type="date"
              value={dataUpd}
              onChange={(e) => setDataUpd(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="eines-ds">{t.dataSig}</label>
            <input
              id="eines-ds"
              type="date"
              value={dataSig}
              onChange={(e) => setDataSig(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="eines-tipus">{t.tipus}</label>
            <select
              id="eines-tipus"
              value={tipus}
              onChange={(e) => setTipus(e.target.value as TipusContracte)}
              className={inputCls}
            >
              {(Object.keys(t.tipusOpt) as TipusContracte[]).map((k) => (
                <option key={k} value={k}>{t.tipusOpt[k]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="eines-cl">{t.clausula}</label>
            <select
              id="eines-cl"
              value={clausula}
              onChange={(e) => setClausula(e.target.value as ClausulaUpdate)}
              className={inputCls}
            >
              {(Object.keys(t.clausulaOpt) as ClausulaUpdate[]).map((k) => (
                <option key={k} value={k}>{t.clausulaOpt[k]}</option>
              ))}
            </select>
          </div>
          {(clausula === "IPC" || clausula === "FIXE") && (
            <div>
              <label className={labelCls} htmlFor="eines-pp">{t.pctPactat}</label>
              <input
                id="eines-pp"
                inputMode="decimal"
                value={pctPactat}
                onChange={(e) => setPctPactat(e.target.value.replace(/[^\d.,]/g, "").slice(0, 6))}
                placeholder={clausula === "IPC" ? "2,5" : "3"}
                className={inputCls}
              />
            </div>
          )}
          <div>
            <label className={labelCls} htmlFor="eines-ix">{t.supera}</label>
            <select
              id="eines-ix"
              value={supera}
              onChange={(e) => setSupera(e.target.value as SuperaIndex)}
              className={inputCls}
            >
              {(Object.keys(t.superaOpt) as SuperaIndex[]).map((k) => (
                <option key={k} value={k}>{t.superaOpt[k]}</option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-stone">
              {t.superaHelp}{" "}
              <a href={SERPAVI_URL} target="_blank" rel="noopener noreferrer" className="text-pine font-semibold hover:underline">
                SERPAVI
              </a>
            </p>
          </div>
          <div>
            <label className={labelCls} htmlFor="eines-pn">{t.pacteNou}</label>
            <select
              id="eines-pn"
              value={pacteNou ? "1" : "0"}
              onChange={(e) => setPacteNou(e.target.value === "1")}
              className={inputCls}
            >
              <option value="0">{t.siNoOpt.no}</option>
              <option value="1">{t.siNoOpt.si}</option>
            </select>
          </div>
        </div>

        {/* resultat */}
        {resultat && (
          <div className="mt-5 rounded-xl border border-line bg-cream p-4">
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold rounded-full px-2.5 py-1 border ${ESTAT_CLS[resultat.estat]}`}>
              {resultat.estat === "REVISAR" && <AlertTriangle className="w-3 h-3" />}
              {t.estatTxt[resultat.estat]}
            </span>
            {resultat.rentaMaxima !== null && resultat.pct !== null && (
              <div className="mt-3 grid sm:grid-cols-2 gap-3 text-center">
                <div className="rounded-lg bg-card border border-line py-2">
                  <div className="font-black text-xl text-pine">{fmtEur(resultat.rentaMaxima)}</div>
                  <div className="text-[10px] text-stone leading-tight">{t.rentaMaxima}</div>
                </div>
                <div className="rounded-lg bg-card border border-line py-2">
                  <div className="font-black text-xl text-pine">+{resultat.pct.toFixed(2).replace(".", ",")} %</div>
                  <div className="text-[10px] text-stone leading-tight">{t.pctAplicat}</div>
                </div>
              </div>
            )}
            <p className="mt-3 text-sm text-ink2 leading-relaxed">{resultat.motiu[ca ? "ca" : "es"]}</p>
            {resultat.condicional && (
              <p className="mt-2 text-[12px] text-ember font-semibold">{t.condicionalNota}</p>
            )}
            <p className="mt-2 text-[11px] text-stone">
              <b>{t.font}:</b> {resultat.pctFont}
            </p>
            {resultat.iravUsat && (
              <p className="mt-1 text-[11px] text-stone">
                <b>{t.iravUsat}:</b> {resultat.iravUsat.period} (+{resultat.iravUsat.pct.toFixed(2).replace(".", ",")} %, INE)
              </p>
            )}
          </div>
        )}

        {/* enllaç compartible: només xifres i enums */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copiaEnllac}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-pine text-pine text-sm font-semibold hover:bg-sand transition-colors"
          >
            {enllacCopiat ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
            {enllacCopiat ? t.enllacCopiat : t.copiarEnllac}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-stone">{t.enllacNota}</p>
      </section>

      {/* ── FASE 2 ───────────────────────────────────────────────── */}
      <section className="bg-card rounded-2xl border border-line p-6">
        <h2 className="font-bold text-lg text-pine flex items-center gap-2 mb-3">
          <span className="w-8 h-8 rounded-lg bg-sand flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-pine" />
          </span>
          {t.f2t}
        </h2>
        <p className="text-sm text-ink2 leading-relaxed">{t.f2intro}</p>

        <div className="mt-4 space-y-3">
          {trams.map((tr, i) => {
            const det = exces.detalls[i];
            return (
              <div key={i} className="rounded-xl border border-line bg-cream p-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} htmlFor={`rp-${i}`}>{t.rentaPagada}</label>
                    <input
                      id={`rp-${i}`}
                      inputMode="decimal"
                      value={tr.rentaPagada}
                      onChange={(e) => {
                        const v = e.target.value.replace(/[^\d.,]/g, "").slice(0, 8);
                        setTrams(trams.map((x, j) => (j === i ? { ...x, rentaPagada: v } : x)));
                      }}
                      placeholder="950"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor={`rm-${i}`}>{t.rentaMaximaConeguda}</label>
                    <input
                      id={`rm-${i}`}
                      inputMode="decimal"
                      value={tr.rentaMaxima}
                      onChange={(e) => {
                        const v = e.target.value.replace(/[^\d.,]/g, "").slice(0, 8);
                        setTrams(trams.map((x, j) => (j === i ? { ...x, rentaMaxima: v } : x)));
                      }}
                      placeholder={resultat?.rentaMaxima ? String(resultat.rentaMaxima).replace(".", ",") : "918"}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor={`mi-${i}`}>{t.mesInici}</label>
                    <input
                      id={`mi-${i}`}
                      type="month"
                      value={tr.mesInici}
                      onChange={(e) => setTrams(trams.map((x, j) => (j === i ? { ...x, mesInici: e.target.value } : x)))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor={`mf-${i}`}>{t.mesFi}</label>
                    <input
                      id={`mf-${i}`}
                      type="month"
                      value={tr.mesFi}
                      onChange={(e) => setTrams(trams.map((x, j) => (j === i ? { ...x, mesFi: e.target.value } : x)))}
                      className={inputCls}
                    />
                  </div>
                </div>
                {det && det.mesos > 0 && (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-card border border-line py-2">
                      <div className="font-black text-pine">{det.mesos}</div>
                      <div className="text-[10px] text-stone leading-tight">{t.mesos}</div>
                    </div>
                    <div className="rounded-lg bg-card border border-line py-2">
                      <div className="font-black text-pine">{fmtEur(det.diferencia)}</div>
                      <div className="text-[10px] text-stone leading-tight">{t.diferencia}</div>
                    </div>
                    <div className="rounded-lg bg-pine text-white py-2">
                      <div className="font-black">{fmtEur(det.exces)}</div>
                      <div className="text-[10px] opacity-80 leading-tight">{t.excesTram}</div>
                    </div>
                  </div>
                )}
                {det && det.mesos > 0 && det.exces === 0 && (
                  <p className="mt-2 text-[11px] text-stone">{t.excesNula}</p>
                )}
                {trams.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setTrams(trams.filter((_, j) => j !== i))}
                    className="mt-2 text-[11px] text-ember hover:underline"
                  >
                    {t.treureTram}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setTrams([...trams, { rentaPagada: "", rentaMaxima: "", mesInici: "", mesFi: "" }])}
          className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-line text-stone text-sm font-medium hover:bg-sand transition-colors"
        >
          + {t.afegirTram}
        </button>

        {exces.total > 0 && (
          <div className="mt-4 rounded-xl bg-pine text-white p-4 text-center">
            <div className="font-black text-2xl">{fmtEur(exces.total)}</div>
            <div className="text-[11px] opacity-80">{t.total}</div>
          </div>
        )}

        {/* cartes */}
        <div className="mt-6 pt-5 border-t border-line">
          <div className="font-semibold text-sm text-pine">{t.f2cartesT}</div>
          <p className="mt-1 text-sm text-ink2">{t.f2cartesIntro}</p>
          <div className="mt-3 flex flex-col gap-2">
            {TIPUS_CARTA.map((c) => (
              <label
                key={c.id}
                className={`flex items-start gap-2 rounded-xl border p-3 cursor-pointer text-sm transition-colors ${
                  idCarta === c.id ? "border-pine bg-cream" : "border-line bg-card hover:bg-sand/50"
                }`}
              >
                <input
                  type="radio"
                  name="carta"
                  className="mt-1"
                  checked={idCarta === c.id}
                  onChange={() => setIdCarta(c.id)}
                />
                <span>
                  <span className="font-semibold text-ink">{ca ? c.t.ca : c.t.es}</span>
                  {c.id === "contracte-anterior" && (
                    <span className="block text-[11px] text-stone mt-0.5">{t.carta3Pendent}</span>
                  )}
                </span>
              </label>
            ))}
          </div>

          <div className="mt-4">
            {/* dades que només usen les cartes 2 i 3 */}
            {idCarta === "fianca" && (
              <div className="grid sm:grid-cols-3 gap-3 mb-4">
                <div>
                  <label className={labelCls} htmlFor="eines-dclaus">{t.dataClaus}</label>
                  <input id="eines-dclaus" type="date" value={dataClaus} onChange={(e) => setDataClaus(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="eines-fianca">{t.fianza}</label>
                  <input id="eines-fianca" inputMode="decimal" value={fianca} onChange={(e) => setFianca(e.target.value.replace(/[^\d.,]/g, "").slice(0, 8))} placeholder={renta || "900"} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="eines-garantia">{t.garantia}</label>
                  <input id="eines-garantia" inputMode="decimal" value={garantia} onChange={(e) => setGarantia(e.target.value.replace(/[^\d.,]/g, "").slice(0, 8))} placeholder={renta && Number(renta.replace(",", ".")) > 0 ? String(Number(renta.replace(",", ".")) * 2).replace(".", ",") : "1800"} className={inputCls} />
                </div>
              </div>
            )}
            {idCarta === "contracte-anterior" && (
              <div className="grid sm:grid-cols-2 gap-3 mb-4">
                <div>
                  <label className={labelCls} htmlFor="eines-rant">{t.rentaAnterior}</label>
                  <input id="eines-rant" inputMode="decimal" value={rentaAnterior} onChange={(e) => setRentaAnterior(e.target.value.replace(/[^\d.,]/g, "").slice(0, 8))} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="eines-rof">{t.rentaOfertada}</label>
                  <input id="eines-rof" inputMode="decimal" value={rentaOfertada} onChange={(e) => setRentaOfertada(e.target.value.replace(/[^\d.,]/g, "").slice(0, 8))} placeholder={renta || "900"} className={inputCls} />
                </div>
              </div>
            )}
            <label className={labelCls} htmlFor="eines-carta">{t.preview}</label>
            <textarea
              id="eines-carta"
              value={textCarta}
              onChange={(e) => setEditaCarta({ base: cartaGenerada, text: e.target.value })}
              rows={14}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-line text-sm outline-none focus:border-ember bg-card font-mono leading-relaxed"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copiaCarta}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-pine text-white text-sm font-semibold hover:bg-pine2 transition-colors"
            >
              {copiat ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiat ? t.copiat : t.copiar}
            </button>
            <button
              type="button"
              onClick={descarregaPDF}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-pine text-pine text-sm font-semibold hover:bg-sand transition-colors"
            >
              <FileDown className="w-4 h-4" />
              {t.descarregarPDF}
            </button>
            {pdfOk === false && (
              <span className="text-[11px] text-ember">PDF: error</span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-stone">{t.pdfNota}</p>
          <p className="mt-2 text-[11px] text-stone flex gap-1.5">
            <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
            {t.avis}
          </p>
          <p className="mt-1 text-[10px] text-stone opacity-70">
            {ca
              ? `Fonts: NORM_FACTS (RDL 29/2026 DF 6a; LAU art. 18 i 36; Llei 12/2023) · límit ${NORM_FACTS.updateCapPct} % entre ${NORM_FACTS.updateCapFrom.split("-").reverse().join("-")} i ${NORM_FACTS.updateCapTo.split("-").reverse().join("-")}`
              : `Fuentes: NORM_FACTS (RDL 29/2026 DF 6ª; LAU art. 18 y 36; Ley 12/2023) · límite ${NORM_FACTS.updateCapPct} % entre ${NORM_FACTS.updateCapFrom.split("-").reverse().join("-")} y ${NORM_FACTS.updateCapTo.split("-").reverse().join("-")}`}
          </p>
        </div>
      </section>
    </div>
  );
}
