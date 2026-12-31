/**
 * Fase 3 «Eines del llogater» — «Enganxa l'anunci».
 *
 * Funció PURA que corre AL NAVEGADOR: extreu preu, superfície i habitacions
 * del text enganxat d'un anunci, amb expressions regulars català/castellà.
 * No demana ni descarrega cap URL de portals (regla de l'encàrrec): només
 * processa el text que l'usuari enganxa.
 *
 * Regles de l'encàrrec:
 *  - Si hi ha DOS valors possibles per a un camp, no en tria cap (marca
 *    ambiguitat i la UI demana a l'usuari que revisi).
 *  - La fiança, les garanties, els descomptes i les despeses fixades amb
 *    quantitat NO es poden confondre amb la renta (exclusions per context).
 *  - Emplena només camps BUITS (això ho decideix la UI), l'usuari confirma
 *    i mai s'executa la consulta sola.
 */

export interface AnunciExtret {
  /** Preu de la renta (€/mes), o null si no es pot determinar sense dubte. */
  preu: number | null;
  /** Superfície (m²), o null si no es pot determinar sense dubte. */
  superficieM2: number | null;
  /** Habitacions, o null si no es pot determinar sense dubte. */
  habitacions: number | null;
  /** Marcadors d'ambiguitat (la UI els mostra i no emplena el camp). */
  precis: {
    preuAmbigu: boolean;
    superficieAmbigua: boolean;
    habitacionsAmbigues: boolean;
  };
  /** Textos d'avís per a l'usuari (ca i es). */
  avisos: { ca: string[]; es: string[] };
}

/** Paraules que, al voltant d'una xifra amb €, indiquen que NO és la renta:
 *  fiança, garanties, descomptes, costos fixos… (encàrrec, fase 3). */
const EXCLUEIX_PREU_RE =
  /(fian[çc]?a|fianza|garant[ií]a|garanties|garant[ií]as|aval|avalista|dip[oò]sit|dep[oó]sito|descompte|descuento|IBI|comunitat|comunidad|asseguran[çc]a|seguro|trasllat|mudan[çc]a|mudanza|traster|trastero|aparcament|parking|amiant|amianto|despeses\s*[:=]|gastos\s*[:=]|despeses?\s+(?:mensuals|fixes|de)|gastos?\s+(?:mensuales|fijos|de))/i;

/** «75 m²», «75m2», «75 m2», «75 metros cuadrados», «75 metres quadrats». */
const SUPERFICIE_RE =
  /(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:m2|m²|mts?2|mts?²|metres?\s+quadrats|metros?\s+cuadrados)/gi;

/** «3 habitacions», «3 hab.», «3 dormitorios», «2 habitaciones». */
const HABITACIONS_RE =
  /(\d{1,2})\s*(?:habitaci[oòó]ns?|hab\.?|dormitoris|dormitorios)(?![a-zà-ú])/gi;

/** Import amb moneda: «1.200 €/mes», «1200€», «850 €», «950 euros». */
const PREU_RE = /(\d{1,3}(?:\.\d{3})+|\d{2,5})(?:[,.]\d{1,2})?\s*(?:€\s*\/?\s*(?:mes)?|euros?\b|eur\b)/gi;

function normalitzaNum(s: string): number {
  return Number(s.replace(/\./g, "").replace(/,/g, "."));
}

/** Prova si un candidat de preu és plausible per a una renta mensual. */
function esPreuPlausible(n: number): boolean {
  return Number.isFinite(n) && n >= 50 && n <= 20000;
}

/** Segmenta el text en línies/frases (\n, ;, ·, fi de frase amb ". ") per
 *  examinar cada import al seu propi context: així «Fiança: 1.200 € · Renda:
 *  950 €» exclou la fiança però conserva la renta. El punt dins d'un número
 *  (1.200) mai separa: la regla exigeix "." seguit d'espai. */
function segmentes(text: string): Array<{ inici: number; fi: number; txt: string }> {
  const res: Array<{ inici: number; fi: number; txt: string }> = [];
  let inici = 0;
  const re = /[\n;·]|\.\s/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    res.push({ inici, fi: m.index, txt: text.slice(inici, m.index) });
    inici = m.index + m[0].length;
  }
  res.push({ inici, fi: text.length, txt: text.slice(inici) });
  return res;
}

/** Elimina candidats de preu el segment dels quals toca paraules prohibides
 *  (fiança, garanties, despeses fixades amb quantitat…). */
function preusExcluits(text: string, matches: RegExpExecArray[]): RegExpExecArray[] {
  const segs = segmentes(text);
  return matches.filter((m) => {
    const inici = m.index;
    const fi = m.index + m[0].length;
    const seg =
      segs.find((s) => inici >= s.inici && inici < s.fi) ??
      segs.find((s) => fi > s.inici && fi <= s.fi);
    const context = seg?.txt ?? text.slice(Math.max(0, inici - 45), fi + 35);
    return !EXCLUEIX_PREU_RE.test(context);
  });
}

/** Si els candidats en tenen més d'un VALOR distintiu, és ambigu: no es tria
 *  cap (regla de l'encàrrec). Si tots coincideixen, se n'extreu un. */
function decideix(candidats: number[]): { valor: number | null; ambigu: boolean } {
  const valors = Array.from(new Set(candidats));
  if (valors.length === 1) return { valor: valors[0], ambigu: false };
  if (valors.length === 0) return { valor: null, ambigu: false };
  return { valor: null, ambigu: true };
}

/** Extreu preu, superfície i habitacions del text d'un anunci. Pura i
 *  determinista; mai llença (text invàlid → tot null). */
export function extreuAnunci(text: string): AnunciExtret {
  const buit: AnunciExtret = {
    preu: null,
    superficieM2: null,
    habitacions: null,
    precis: { preuAmbigu: false, superficieAmbigua: false, habitacionsAmbigues: false },
    avisos: { ca: [], es: [] },
  };
  if (!text || text.trim().length < 5) return buit;

  // ── preu ──────────────────────────────────────────────────────────────
  const totsPreu: RegExpExecArray[] = [];
  const rePreu = new RegExp(PREU_RE);
  let m: RegExpExecArray | null;
  while ((m = rePreu.exec(text)) !== null) {
    totsPreu.push(m);
    if (rePreu.lastIndex === m.index) rePreu.lastIndex++;
  }
  const candidatsPreu = preusExcluits(text, totsPreu)
    .map((x) => normalitzaNum(x[1]))
    .filter(esPreuPlausible);
  const preu = decideix(candidatsPreu);

  // ── superfície ────────────────────────────────────────────────────────
  const candidatsSup: number[] = [];
  const reSup = new RegExp(SUPERFICIE_RE);
  while ((m = reSup.exec(text)) !== null) {
    const n = normalitzaNum(m[1]);
    if (Number.isFinite(n) && n >= 10 && n <= 999) candidatsSup.push(n);
    if (reSup.lastIndex === m.index) reSup.lastIndex++;
  }
  const sup = decideix(candidatsSup);

  // ── habitacions ───────────────────────────────────────────────────────
  const candidatsHab: number[] = [];
  const reHab = new RegExp(HABITACIONS_RE);
  while ((m = reHab.exec(text)) !== null) {
    const n = Number(m[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 15) candidatsHab.push(n);
    if (reHab.lastIndex === m.index) reHab.lastIndex++;
  }
  const hab = decideix(candidatsHab);

  const avisos: { ca: string[]; es: string[] } = { ca: [], es: [] };
  if (preu.ambigu) {
    avisos.ca.push(
      "El text conté més d'un preu possible: no n'he triat cap. Revisa'l i escriu la renta a mà.",
    );
    avisos.es.push(
      "El texto contiene más de un precio posible: no he elegido ninguno. Revísalo y escribe la renta a mano.",
    );
  }
  if (sup.ambigu) {
    avisos.ca.push(
      "Hi ha més d'una superfície possible al text: no n'he triat cap.",
    );
    avisos.es.push(
      "Hay más de una superficie posible en el texto: no he elegido ninguna.",
    );
  }
  if (hab.ambigu) {
    avisos.ca.push(
      "Hi ha més d'un nombre d'habitacions possible al text: no n'he triat cap.",
    );
    avisos.es.push(
      "Hay más de un número de habitaciones posible en el texto: no he elegido ninguno.",
    );
  }

  return {
    preu: preu.valor,
    superficieM2: sup.valor,
    habitacions: hab.valor,
    precis: {
      preuAmbigu: preu.ambigu,
      superficieAmbigua: sup.ambigu,
      habitacionsAmbigues: hab.ambigu,
    },
    avisos,
  };
}
