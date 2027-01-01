"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/app-context";
import {
  BookOpen, Calculator, Coins, Receipt, CalendarClock, ListChecks,
  HandHeart, ExternalLink, ShieldAlert, Info, Home, ChevronDown,
  Scale, Gavel, WandSparkles, BarChart3,
} from "lucide-react";
import { GUIA_VIVIENDA } from "./guia-vivienda";
import { GUIA_DRETS, GUIA_DESNONAMENT } from "./guia-drets";
import { NORM_FACTS } from "@/lib/analitza";

/**
 * Fase 4 — Guia contextual (#/guia), contingut GRATUÏT per a tots els plans
 * (Taula 8 de la proposta: captació i SEO).
 *
 * Drets i obligacions (LAU), fiança i garanties amb calculadora, despeses,
 * actualització de la renda, checklist de clàusules i ajudes vigents
 * (/api/aid, taula editorial RentalAid amb font oficial i data de revisió).
 *
 * Tot el contingut és orientatiu, amb enllaç a la font oficial i data de
 * revisió; mai no substitueix l'assessorament jurídic.
 */

interface Aid {
  code: string;
  title: string;
  titleEs: string | null;
  description: string;
  descriptionEs: string | null;
  scope: string;
  amount: string | null;
  audience: string | null;
  audienceEs: string | null;
  status: string;
  url: string;
  source: string;
  lastReviewedAt: string;
}

/** Últim valor IRAV per als textos de la guia — font única NORM_FACTS
 *  (src/lib/analitza.ts, taula IRAV_MONTHLY): afegir el mes nou a la taula
 *  actualitza la guia; cap percentatge ni data escrits a mà (auditoria v79). */
const IRAV_VALOR = NORM_FACTS.iravLatestTxt;

/** Data fixa de l'última revisió editorial/legal de la guia: mostra QUAN es va
 *  revisar el contingut (auditoria v79, 30-12-2026), mai el dia en què el
 *  visitant l'obre — abans es feia servir «avui», que era enganyós. */
const DATA_REVISIO_TXT = "30-12-2026";

const S = {
  ca: {
    title: "Guia del lloguer: drets, fiança, despeses i ajudes",
    intro:
      "Tot el que convé tenir clar abans de signar un contracte de lloguer a Catalunya, amb enllaç a les fonts oficials. Informació orientativa amb data de revisió: no substitueix l'assessorament jurídic ni el text vigent de la norma.",
    updated: "Revisió del contingut",
    s1t: "Drets i obligacions bàsiques",
    s1: [
      "El contracte d'arrendament d'habitatge es regeix per la Llei d'Arrendaments Urbans (LAU, Llei 29/1994). Tens dret a un contracte per escrit, a l'ús de l'habitatge com a domicili i a la pròrroga obligatòria fins a 5 anys (7 si el propietari és una empresa) si pagues la renda.",
      "El propietari ha de lliurar l'habitatge en condicions d'habitabilitat i fer les reparacions necessàries per mantenir-lo; tu has de servir-te'n com a domicili i pagar la renda en els termes pactats.",
      "A Catalunya, la fiança s'ha de dipositar a l'Incasòl i els contractes s'han de comunicar al registre; això és una obligació del propietari, no teva.",
      "L'extinció del contracte no permet que el propietari et faci fora de forma immediata ni tallar-te subministraments: només un procediment judicial de desnonament ho pot fer (amb els supòsits legals corresponents).",
    ],
    s2t: "Fiança i garanties: quant es paga i quan es retorna",
    s2: [
      "Fiança legal: 1 mes de renda (la cobreix la llei per a habitatges).",
      "Garanties addicionals (aval, dipòsit extra...): el propietari no pot exigir més de 2 mensualitats addicionals en total per a habitatge habitual (art. 36 LAU).",
      "Devolució: la LAU no fixa un termini per retornar la fiança (art. 36.4): si no es restitueix en el termini d'1 mes des de l'entrega de les claus, el saldo pendent ja genera l'interès legal. La garantia addicional es retorna al termini que hagi pactat el contracte (art. 36.5). Només es poden descomptar deutes degudament justificats.",
      "Els imports de fiança i garanties no es poden actualitzar durant el contracte.",
    ],
    s2calcTitle: "Calculadora de fiança i garanties",
    s2calcRent: "Renda mensual pactada (€)",
    s2calcFianza: "Fiança legal (1 mes)",
    s2calcGarantia: "Garantia addicional màxima (2 mesos)",
    s2calcTotal: "Màxim total a lliurar en signar",
    s2calcNote:
      "Amb la renda introduïda: la llei fixa la fiança en 1 mes; les garanties addicionals no poden passar de 2 mesos. Si et demanen més de 3 mensualitats en total, és il·legal per a un habitatge habitual.",
    s3t: "Despeses: qui paga què",
    s3: [
      "IVA: el lloguer d'habitatge habitual està EXEMPT d'IVA (art. 20.Uno.23.ª de la Llei 37/1992, LIVA): no es factura cap IVA sobre la renda i no t'ho poden cobrar a part. (Excepció: si l'arrendador és una empresa que ha renunciat a l'exempció, el contracte porta IVA — tipus reduït del 10 %, o 4 % en els supòsits de renda reduïda de la Llei 7/2024.)",
      "Comissió immobiliària: a Catalunya, la Llei 13/2023 de la Generalitat fa que els qui contracten el servei el paguin — per regla general, les despeses d'agència les paga el propietari, no l'inquilí.",
      "Subministraments (llum, aigua, gas): els paga l'inquilí si el contracte ho pacta; comprova qui és el titular i si hi ha deute pendent abans de signar.",
      "IBI i altres tributs sobre l'immoble: els paga el propietari, tret que el contracte ho pacti expressament (revisa-ho!).",
    ],
    s4t: "Actualització de la renda",
    s4: [
      "La renda es pot actualitzar un cop l'any en la data que consti al contracte, segons l'índex que s'hi hagi pactat.",
      `Si el contracte no diu res sobre actualització, la renda NO s'actualitza (art. 18.1 LAU): no hi ha cap índex per defecte. Si hi ha clàusula, la pujada anual no pot superar la variació de l'IRAV de l'INE (últim valor: ${IRAV_VALOR.ca}).`,
      "Límit extraordinari (RDL 29/2026, disposició final 6a): per a les anualitats que caiguin entre el 8-10-2026 i el 31-12-2027, si la renda és superior al màxim de l'índex de referència no hi ha cap pujada; en la resta de casos val el que es pacti de nou i, sense nou pacte, màxim +2 %.",
      "Hi ha límits temporals i un índex de referència estatal que poden afectar l'actualització: consulta el text vigent de la LAU i el DOGC/BOE abans d'acceptar una clàusula d'actualització agressiva.",
      "A municipis amb àrea de mercat residencial tensat (resolucions del Departament de Territori) hi ha límits adicionals sobre la renda dels nous contractes.",
    ],
    // v85 fases 1-2 — targetes de les eines (just després d'«Actualització de la
    // renda», amb botó cap a /eines; textos EXACTES de l'encàrrec)
    e1t: "Em poden apujar el lloguer?",
    e1: [
      "Indica la renda, les dates i què diu el contracte. L'eina calcula el màxim i explica per què. Si el cas és dubtós, t'ho diu.",
      "Exemple: amb 900 € i clàusula d'IRAV, una actualització dins del període del límit extraordinari no pot passar de 918 € sense un pacte nou.",
      "Pots copiar un enllaç amb el teu càlcul. No hi van noms ni adreces, però sí les xifres i les dates que has escrit.",
    ],
    e1Cta: "Obre l'eina «Em poden apujar el lloguer?»",
    e2t: "Si has pagat de més o has de reclamar",
    e2: [
      "Calcula la diferència entre el que has pagat i el màxim que coneixes. És una estimació, sense interessos.",
      "Genera un esborrany de carta, revisa'l i envia'l per un mitjà que deixi constància. Les teves dades no surten del navegador.",
      "La mitjana de fiances de l'Incasòl serveix per comparar, no és el màxim legal.",
    ],
    e2Cta: "Obre l'eina «Quant he pagat de més»",
    s5t: "Checklist de clàusules abans de signar",
    s5: [
      "Identitat i titularitat: que qui signa és el propietari (o gestor autoritzat) i que l'habitatge és l'objecte del contracte.",
      "Renda i pagaments annexos: què inclou (comunitat, pàrquing, traster) i què no.",
      "Actualització: índex i límits, i quan s'aplica.",
      "Durada i pròrrogues: contracte mínim 1 any amb pròrroga obligatòria fins a 5/7 anys; revisa les condicions de retirada anticipada (la LAU limita la compensació màx. a 1 mes de renda per any pendent... comprova la clàusula).",
      "Fiança vs garanties: que no t'exigeixin més de 1 mes de fiança + 2 de garanties addicionals.",
      "Obres i estat: inventari amb fotografies, estat del moblament i qui paga cada reparació.",
      "Clàusules abusives: càrrecs per gestió immobiliària a càrrec teu, penals desproporcionats, prohibició de registre d'habitants o de titularitat de subministraments a nom teu.",
    ],
    s6t: "Ajudes vigents al lloguer",
    s6intro:
      "Convocatories i línies d'ajut amb font oficial i data de darrera revisió editorial. Les convocatories tenen terminis i crèdits propis: verifica sempre la font oficial abans de presentar cap sol·licitud.",
    aidStatus: { VIGENTE: "Vigent", CONVOCATORIA_OBERTA: "Convocatòria oberta", CONVOCATORIA_TANCADA: "Convocatòria tancada", FINALIZADA: "Finalitzada" },
    aidRequisits: "A qui va dirigit",
    aidRevisat: "Contingut revisat",
    s7t: "Fonts oficials",
    fonts: [
      { t: "LAU — Llei 29/1994, text consolidat (BOE)", u: "https://www.boe.es/buscar/act.php?id=BOE-A-1994-14703" },
      { t: "RDL 29/2026 — límit extraordinari de l'actualització de la renda (BOE)", u: "https://www.boe.es/eli/es/rdl/2026/10/06/29" },
      { t: "IRAV — índex d'actualització anual de la renda (INE)", u: "https://www.ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&cid=1254746177317" },
      { t: "Incasòl — registre de fiances de lloguer (Gencat)", u: "https://incasol.gencat.cat/" },
      { t: "Agència de l'Habitatge de Catalunya", u: "https://habitatge.gencat.cat/" },
      { t: "Ministerio de Vivienda y Agenda Urbana", u: "https://www.vivienda.gob.es/" },
      { t: "DOGC — diari oficial de la Generalitat", u: "https://dogc.gencat.cat/" },
    ],
    consultorNote:
      "És raonable el preu que et demanen? Amb Pro Agents pots veure la banda de referència P25–P75, la posició del teu preu i l'esforç econòmic del municipi amb dades oficials.",
    consultorCta: "Veure les referències oficials (mapa)",
    // v45 — noves funcions explicades fàcil (analitzador d'una vivenda + anàlisi del mercat)
    novaT: "Noves funcions: analitza abans de signar",
    novaIntro:
      "PreuReal ja no és només el mapa del preu mitjà d'un municipi. Ara pots analitzar UN habitatge concret abans de signar i creuar les sèries oficials del mercat de cada municipi. Les dues eines estan incloses al pla Gratuït (amb el teu registre, fins a 3 consultes detallades al mes).",
    novaA_t: "1) Consulta el preu real registrat — un habitatge concret",
    novaA: [
      "Què és: una eina de consulta que compara el preu de l'anunci amb la referència oficial del municipi (fiances d'Incasòl), tenint en compte les característiques reals de l'habitatge (superfície, estat, habitacions) i l'estat normatiu del municipi on és. És una comparació estadística, no una taxació oficial de l'habitatge.",
      "Com s'usa: prem «Consulta» al menú, escriu el municipi o l'adreça, tria les característiques de l'habitatge i la renda que t'ofereixen. En un segon tens el resultat, sense instal·lar res.",
      "Què obtens (informe A–D): (A) el preu de referència registrat del municipi; (B) una comparativa orientativa segons les característiques de l'habitatge (càlcul estadístic, mai una taxació oficial); (C) la normativa aplicable — si és àrea de mercat residencial tensat, l'índex de referència de lloguers, el gran tenidor (SERPAVI) i l'IRAV; i (D) els serveis propers (transport, escoles, comerç — dades d'OpenStreetMap, aproximades).",
      "Pots enganxar el text de l'anunci perquè s'emplenin preu, superfície i habitacions. Revisa'ls abans de consultar.",
      "Checklist i descàrrega: el resultat porta una llista de comprovacions marcables abans de signar i un informe imprimible que pots desar en PDF o portar imprès a la signatura.",
      "Important: és una referència orientativa amb dades oficials citades. No és una taxació oficial ni una avaluació immobiliària formal ni assessorament jurídic.",
    ],
    novaB_t: "2) Anàlisi del mercat residencial — sèries oficials creuades",
    novaB: [
      "Què és: una eina que creua, per a cada municipi, les tres sèries oficials del mercat: el preu mitjà de les fiances d'Incasòl, el flux anual de contractes amb fiança depositada i la població del Padró continu (IDESCAT), més el contrast del Cens 2021 (% de vivendes principals en lloguer).",
      "Què obtens: quatre gràfics (preu registrat, contractes per any, població i volum de mercat aproximat), variacions a 5 i 10 anys, contractes per cada 1.000 habitants i una lectura escrita de les sèries, sempre descriptiva i sense relacions causals. A més, el panell «Parc d'habitatges i mercat del lloguer» de la fitxa de cada municipi al mapa mostra aquesta evolució de contractes en un gràfic, sense registre.",
      "Comparativa: pots afegir fins a 4 municipis i comparar en una sola taula el preu vigent, el dinamisme de contractes, el volum aproximat i el pes censal del lloguer.",
      "Per a què serveix: per distingir un mercat en expansió (més contractes i població creixent) d'un mercat on el preu puja per escassetat d'oferta — abans de fixar la renda d'un nou contracte o de recomanar una zona a un client.",
      "Cada xifra cita la font oficial i el període; on no hi ha dada, l'eina ho diu explícitament i no inventa cap valor.",
    ],
    novaCta: "Obre la consulta del preu real",
    novaCta2: "Obre l'anàlisi del mercat",
    loadingAids: "Carregant ajudes…",
    aidsError: "Ara mateix no podem carregar les ajudes. Torna-ho a provar més tard.",
    noAids: "No hi ha ajudes publicades ara mateix. Consulta la font oficial.",
  },
  es: {
    title: "Guía del alquiler: derechos, fianza, gastos y ayudas",
    intro:
      "Todo lo que conviene tener claro antes de firmar un contrato de alquiler en Cataluña, con enlace a las fuentes oficiales. Información orientativa con fecha de revisión: no sustituye el asesoramiento jurídico ni el texto vigente de la norma.",
    updated: "Revisión del contenido",
    s1t: "Derechos y obligaciones básicas",
    s1: [
      "El contrato de arrendamiento de vivienda se rige por la Ley de Arrendamientos Urbanos (LAU, Ley 29/1994). Tienes derecho a un contrato por escrito, al uso de la vivienda como domicilio y a la prórroga obligatoria hasta 5 años (7 si el propietario es una empresa) si pagas la renta.",
      "El propietario debe entregar la vivienda en condiciones de habitabilidad y hacer las reparaciones necesarias para mantenerla; tú debes servirte de ella como domicilio y pagar la renta en los términos pactados.",
      "En Cataluña, la fianza debe depositarse en el Incasòl y los contratos deben comunicarse al registro; esa es una obligación del propietario, no tuya.",
      "La extinción del contrato no permite que el propietario te eche de forma inmediata ni que te corte los suministros: solo un procedimiento judicial de desahucio puede hacerlo (con los supuestos legales correspondientes).",
    ],
    s2t: "Fianza y garantías: cuánto se paga y cuándo se devuelve",
    s2: [
      "Fianza legal: 1 mes de renta (la cubre la ley para viviendas).",
      "Garantías adicionales (aval, depósito extra...): el propietario no puede exigir más de 2 mensualidades adicionales en total para vivienda habitual (art. 36 LAU).",
      "Devolución: la LAU no fija un plazo para devolver la fianza (art. 36.4): si no se restituye en el plazo de 1 mes desde la entrega de las llaves, el saldo pendiente ya devenga el interés legal. La garantía adicional se devuelve en el plazo pactado en el contrato (art. 36.5). Solo se pueden descontar las deudas debidamente justificadas.",
      "Los importes de fianza y garantías no se pueden actualizar durante el contrato.",
    ],
    s2calcTitle: "Calculadora de fianza y garantías",
    s2calcRent: "Renta mensual pactada (€)",
    s2calcFianza: "Fianza legal (1 mes)",
    s2calcGarantia: "Garantía adicional máxima (2 meses)",
    s2calcTotal: "Máximo total a entregar al firmar",
    s2calcNote:
      "Con la renta introducida: la ley fija la fianza en 1 mes; las garantías adicionales no pueden pasar de 2 meses. Si te piden más de 3 mensualidades en total, es ilegal para una vivienda habitual.",
    s3t: "Gastos: quién paga qué",
    s3: [
      "IVA: el alquiler de vivienda habitual está EXENTO de IVA (art. 20.Uno.23.ª de la Ley 37/1992, LIVA): no se factura IVA sobre la renta y no te lo pueden cobrar aparte. (Excepción: si el arrendador es una empresa que ha renunciado a la exención, el contrato lleva IVA — tipo reducido del 10 %, o 4 % en los supuestos de renta reducida de la Ley 7/2024.)",
      "Comisión inmobiliaria: en Cataluña, la Ley 13/2023 de la Generalitat hace que quien contrate el servicio lo pague — por regla general, los gastos de agencia de la contratación los paga el propietario, no el inquilino.",
      "Suministros (luz, agua, gas): los paga el inquilino si el contrato lo pacta; comprueba quién es el titular y si hay deuda pendiente antes de firmar.",
      "IBI y otros tributos sobre el inmueble: los paga el propietario, salvo que el contrato lo pacte expresamente (¡revísalo!).",
    ],
    s4t: "Actualización de la renta",
    s4: [
      "La renta se puede actualizar una vez al año en la fecha que conste en el contrato, según el índice que se haya pactado.",
      `Si el contrato no dice nada sobre actualización, la renta NO se actualiza (art. 18.1 LAU): no hay ningún índice por defecto. Si hay cláusula, la subida anual no puede superar la variación del IRAV del INE (último valor: ${IRAV_VALOR.es}).`,
      "Límite extraordinario (RDL 29/2026, disposición final 6ª): para las anualidades que caigan entre el 8-10-2026 y el 31-12-2027, si la renta es superior al máximo del índice de referencia no hay subida; en el resto de casos vale lo que se pacte de nuevo y, sin nuevo pacto, máximo +2 %.",
      "Hay límites temporales y un índice de referencia estatal que pueden afectar la actualización: consulta el texto vigente de la LAU y el DOGC/BOE antes de aceptar una cláusula de actualización agresiva.",
      "En municipios con área de mercado residencial tensionado (resoluciones del Departamento de Territorio) hay límites adicionales sobre la renta de los nuevos contratos.",
    ],
    // v85 fases 1-2 — tarjetas de las herramientas (textos EXACTOS del encargo)
    e1t: "¿Me pueden subir el alquiler?",
    e1: [
      "Indica la renta, las fechas y qué dice el contrato. La herramienta calcula el máximo y explica por qué. Si el caso es dudoso, te lo dice.",
      "Ejemplo: con 900 € y cláusula de IRAV, una actualización dentro del periodo del límite extraordinario no puede pasar de 918 € sin un nuevo pacto.",
      "Puedes copiar un enlace con tu cálculo. No incluye nombres ni direcciones, pero sí las cifras y fechas que has escrito.",
    ],
    e1Cta: "Abre la herramienta «¿Me pueden subir el alquiler?»",
    e2t: "Si has pagado de más o tienes que reclamar",
    e2: [
      "Calcula la diferencia entre lo que has pagado y el máximo que conoces. Es una estimación, sin intereses.",
      "Genera un borrador de carta, revísalo y envíalo por un medio que deje constancia. Tus datos no salen del navegador.",
      "La media de fianzas del Incasòl sirve para comparar, no es el máximo legal.",
    ],
    e2Cta: "Abre la herramienta «¿Cuánto he pagado de más?»",
    s5t: "Checklist de cláusulas antes de firmar",
    s5: [
      "Identidad y titularidad: que quien firma es el propietario (o gestor autorizado) y que la vivienda es el objeto del contrato.",
      "Renta y pagos anexos: qué incluye (comunidad, parking, trastero) y qué no.",
      "Actualización: índice y límites, y cuándo se aplica.",
      "Duración y prórrogas: contrato mínimo 1 año con prórroga obligatoria hasta 5/7 años; revisa las condiciones de retirada anticipada (la LAU limita la compensación máx. a 1 mes de renta por año pendiente... comprueba la cláusula).",
      "Fianza vs garantías: que no te exijan más de 1 mes de fianza + 2 de garantías adicionales.",
      "Obras y estado: inventario con fotografías, estado del mobiliario y quién paga cada reparación.",
      "Cláusulas abusivas: cargos por gestión inmobiliaria a tu cargo, penales desproporcionados, prohibición de registro de habitantes o de titularidad de suministros a tu nombre.",
    ],
    s6t: "Ayudas vigentes al alquiler",
    s6intro:
      "Convocatorias y líneas de ayuda con fuente oficial y fecha de última revisión editorial. Las convocatorias tienen plazos y créditos propios: verifica siempre la fuente oficial antes de presentar cualquier solicitud.",
    aidStatus: { VIGENTE: "Vigente", CONVOCATORIA_OBERTA: "Convocatoria abierta", CONVOCATORIA_TANCADA: "Convocatoria cerrada", FINALIZADA: "Finalizada" },
    aidRequisits: "A quién va dirigido",
    aidRevisat: "Contenido revisado",
    s7t: "Fuentes oficiales",
    fonts: [
      { t: "LAU — Ley 29/1994, texto consolidado (BOE)", u: "https://www.boe.es/buscar/act.php?id=BOE-A-1994-14703" },
      { t: "RDL 29/2026 — límite extraordinario de la actualización de la renta (BOE)", u: "https://www.boe.es/eli/es/rdl/2026/10/06/29" },
      { t: "IRAV — índice de actualización anual de la renta (INE)", u: "https://www.ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&cid=1254746177317" },
      { t: "Incasòl — registro de fianzas de alquiler (Gencat)", u: "https://incasol.gencat.cat/" },
      { t: "Agencia de la Vivienda de Cataluña", u: "https://habitatge.gencat.cat/" },
      { t: "Ministerio de Vivienda y Agenda Urbana", u: "https://www.vivienda.gob.es/" },
      { t: "DOGC — diario oficial de la Generalitat", u: "https://dogc.gencat.cat/" },
    ],
    consultorNote:
      "¿Es razonable el precio que te piden? Con Pro Agents puedes ver la banda de referencia P25–P75, la posición de tu precio y el esfuerzo económico del municipio con datos oficiales.",
    consultorCta: "Ver las referencias oficiales (mapa)",
    // v45 — funciones nuevas explicadas de forma sencilla (analizador + análisis de mercado)
    novaT: "Funciones nuevas: analiza antes de firmar",
    novaIntro:
      "PreuReal ya no es solo el mapa del precio medio de un municipio. Ahora puedes analizar UNA vivienda concreta antes de firmar y cruzar las series oficiales del mercado de cada municipio. Las dos herramientas están incluidas en el plan Gratuito (con tu registro, hasta 3 consultas detalladas al mes).",
    novaA_t: "1) Consulta el precio real registrado — una vivienda concreta",
    novaA: [
      "Qué es: una herramienta de consulta que compara el precio del anuncio con la referencia oficial del municipio (fianzas de Incasòl), teniendo en cuenta las características reales de la vivienda (superficie, estado, habitaciones) y el estado normativo del municipio donde está. Es una comparación estadística, no una tasación oficial de la vivienda.",
      "Cómo se usa: pulsa «Consulta» en el menú, escribe el municipio o la dirección, elige las características de la vivienda y la renta que te ofrecen. En un segundo tienes el resultado, sin instalar nada.",
      "Qué obtienes (informe A–D): (A) el precio de referencia registrado del municipio; (B) una comparativa orientativa según las características de la vivienda (cálculo estadístico, nunca una tasación oficial); (C) la normativa aplicable — si es área de mercado residencial tensionado, el índice de referencia de alquileres, el gran tenedor (SERPAVI) y el IRAV; y (D) los servicios cercanos (transporte, escuelas, comercio — datos de OpenStreetMap, aproximados).",
      "Puedes pegar el texto del anuncio para rellenar precio, superficie y habitaciones. Revísalos antes de consultar.",
      "Checklist y descarga: el resultado incluye una lista de comprobaciones marcables antes de firmar y un informe imprimible que puedes guardar en PDF o llevar impreso a la firma.",
      "Importante: es una referencia orientativa con datos oficiales citados. No es una tasación oficial ni una evaluación inmobiliaria formal ni asesoramiento jurídico.",
    ],
    novaB_t: "2) Análisis del mercado residencial — series oficiales cruzadas",
    novaB: [
      "Qué es: una herramienta que cruza, para cada municipio, las tres series oficiales del mercado: el precio medio de las fianzas de Incasòl, el flujo anual de contratos con fianza depositada y la población del Padrón continuo (IDESCAT), más el contraste del Censo 2021 (% de viviendas principales en alquiler).",
      "Qué obtienes: cuatro gráficos (precio registrado, contratos por año, población y volumen de mercado aproximado), variaciones a 5 y 10 años, contratos por cada 1.000 habitantes y una lectura escrita de las series, siempre descriptiva y sin relaciones causales. Además, el panel «Parque de viviendas y mercado del alquiler» de la ficha de cada municipio en el mapa muestra esta evolución de contratos en un gráfico, sin registro.",
      "Comparativa: puedes añadir hasta 4 municipios y comparar en una sola tabla el precio vigente, el dinamismo de contratos, el volumen aproximado y el peso censal del alquiler.",
      "Para qué sirve: para distinguir un mercado en expansión (más contratos y población creciente) de un mercado donde el precio sube por escasez de oferta — antes de fijar la renta de un nuevo contrato o de recomendar una zona a un cliente.",
      "Cada cifra cita la fuente oficial y el período; donde no hay dato, la herramienta lo dice explícitamente y no inventa ningún valor.",
    ],
    novaCta: "Abre la consulta del precio real",
    novaCta2: "Abre el análisis del mercado",
    loadingAids: "Cargando ayudas…",
    aidsError: "Ahora mismo no podemos cargar las ayudas. Inténtalo más tarde.",
    noAids: "No hay ayudas publicadas ahora mismo. Consulta la fuente oficial.",
  },
} as const;

function Card({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="bg-card rounded-2xl border border-line p-6">
      <h2 className="font-bold text-lg text-pine flex items-center gap-2 mb-3">
        <span className="w-8 h-8 rounded-lg bg-sand flex items-center justify-center shrink-0">{icon}</span>
        {title}
      </h2>
      <div className="space-y-2 text-sm text-ink2 leading-relaxed">{children}</div>
    </section>
  );
}

function Bullets({ items }: { items: readonly string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((b, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-ember shrink-0" />
          <span>{b}</span>
        </li>
      ))}
    </ul>
  );
}

export default function GuiaView() {
  const { locale, navigate } = useApp();
  const ca = locale === "ca";
  const t = S[ca ? "ca" : "es"];
  const v = GUIA_VIVIENDA[ca ? "ca" : "es"];
  const dr = GUIA_DRETS[ca ? "ca" : "es"];
  const dz = GUIA_DESNONAMENT[ca ? "ca" : "es"];
  const [aids, setAids] = useState<Aid[] | null>(null);
  const [aidsError, setAidsError] = useState(false);
  const [rent, setRent] = useState("");
  const [openBlock, setOpenBlock] = useState<number | null>(null);
  const [openDrets, setOpenDrets] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/aid", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!cancelled) setAids(Array.isArray(d.aids) ? d.aids : []); })
      .catch(() => { if (!cancelled) setAidsError(true); });
    return () => { cancelled = true; };
  }, []);

  const rentNum = parseFloat(rent);
  const fianza = Number.isFinite(rentNum) && rentNum > 0 ? rentNum : null;
  const garantia = fianza !== null ? fianza * 2 : null;
  const total = fianza !== null ? fianza + (garantia ?? 0) : null;
  const fmt = (v: number) => `${v.toFixed(0)} €`;

  return (
    <div className="flex-1 max-w-3xl w-full mx-auto px-4 py-12 space-y-4">
      <h1 className="text-3xl font-extrabold flex items-center gap-2 text-pine">
        <BookOpen className="w-7 h-7" />
        {t.title}
      </h1>
      <p className="text-sm text-moss leading-relaxed">{t.intro}</p>

      {/* drets i obligacions */}
      <Card icon={<ShieldAlert className="w-4 h-4 text-pine" />} title={t.s1t}>
        <Bullets items={t.s1} />
      </Card>

      {/* fiança + calculadora */}
      <Card icon={<Calculator className="w-4 h-4 text-pine" />} title={t.s2t}>
        <Bullets items={t.s2} />
        <div className="mt-4 rounded-xl border border-line bg-cream p-4">
          <div className="font-semibold text-sm text-pine mb-3">{t.s2calcTitle}</div>
          <label className="text-xs text-stone">{t.s2calcRent}</label>
          <input
            inputMode="decimal"
            value={rent}
            onChange={(e) => setRent(e.target.value.replace(/[^\d.,]/g, "").slice(0, 8))}
            placeholder="850"
            className="mt-1 w-full max-w-[200px] px-3 py-2 rounded-lg border border-line text-sm outline-none focus:border-ember"
          />
          {fianza !== null && garantia !== null && total !== null && (
            <div className="mt-3 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-card border border-line py-2">
                <div className="font-black text-pine">{fmt(fianza)}</div>
                <div className="text-[10px] text-stone leading-tight">{t.s2calcFianza}</div>
              </div>
              <div className="rounded-lg bg-card border border-line py-2">
                <div className="font-black text-pine">{fmt(garantia)}</div>
                <div className="text-[10px] text-stone leading-tight">{t.s2calcGarantia}</div>
              </div>
              <div className="rounded-lg bg-pine text-white py-2">
                <div className="font-black">{fmt(total)}</div>
                <div className="text-[10px] opacity-80 leading-tight">{t.s2calcTotal}</div>
              </div>
            </div>
          )}
          <p className="mt-3 text-[11px] text-stone flex gap-1.5">
            <Info className="w-3 h-3 mt-0.5 shrink-0" />
            {t.s2calcNote}
          </p>
        </div>
      </Card>

      {/* despeses */}
      <Card icon={<Coins className="w-4 h-4 text-pine" />} title={t.s3t}>
        <Bullets items={t.s3} />
      </Card>

      {/* actualització renda */}
      <Card icon={<CalendarClock className="w-4 h-4 text-pine" />} title={t.s4t}>
        <Bullets items={t.s4} />
      </Card>

      {/* v85 fase 1 — eina «Em poden apujar el lloguer?» (just després de la
          targeta d'actualització; botó cap a l'eina, tal com demana l'encàrrec) */}
      <Card icon={<Calculator className="w-4 h-4 text-pine" />} title={t.e1t}>
        <Bullets items={t.e1} />
        <button
          onClick={() => navigate("/eines")}
          className="mt-3 inline-flex px-4 py-2 rounded-lg bg-pine text-white text-sm font-semibold hover:bg-pine2 transition-colors"
        >
          {t.e1Cta}
        </button>
      </Card>

      {/* v85 fase 2 — eina «Quant he pagat de més» + cartes */}
      <Card icon={<Receipt className="w-4 h-4 text-pine" />} title={t.e2t}>
        <Bullets items={t.e2} />
        <button
          onClick={() => navigate("/eines")}
          className="mt-3 inline-flex px-4 py-2 rounded-lg bg-pine text-white text-sm font-semibold hover:bg-pine2 transition-colors"
        >
          {t.e2Cta}
        </button>
      </Card>

      {/* checklist */}
      <Card icon={<ListChecks className="w-4 h-4 text-pine" />} title={t.s5t}>
        <Bullets items={t.s5} />
      </Card>

      {/* ajudes */}
      <Card icon={<HandHeart className="w-4 h-4 text-pine" />} title={t.s6t}>
        <p className="text-sm text-moss">{t.s6intro}</p>
        {aidsError && <p className="text-sm text-ember3">{t.aidsError}</p>}
        {aids === null && !aidsError && <p className="text-sm text-stone">{t.loadingAids}</p>}
        {aids !== null && aids.length === 0 && !aidsError && <p className="text-sm text-stone">{t.noAids}</p>}
        {aids !== null && aids.length > 0 && (
          <div className="mt-3 space-y-3">
            {aids.map((a) => (
              <div key={a.code} className="rounded-xl border border-line p-4 bg-cream">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-pine">{ca ? a.title : a.titleEs || a.title}</span>
                  <span className={`text-[10px] font-bold rounded-full px-2 py-0.5 border ${
                    a.status === "CONVOCATORIA_OBERTA"
                      ? "bg-mintsoft text-green2 border-mintline"
                      : "bg-sand text-moss border-line"
                  }`}>
                    {t.aidStatus[a.status as keyof typeof t.aidStatus] ?? a.status}
                  </span>
                  {a.amount && <span className="text-xs font-bold text-ember">{a.amount}</span>}
                </div>
                <p className="mt-1.5 text-sm text-ink2">{ca ? a.description : a.descriptionEs || a.description}</p>
                {a.audience && (
                  <p className="mt-1 text-xs text-moss">
                    <b>{t.aidRequisits}:</b> {ca ? a.audience : a.audienceEs || a.audience}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone">
                  <span>
                    {a.source} · {t.aidRevisat}: {new Date(a.lastReviewedAt).toLocaleDateString(ca ? "ca-ES" : "es-ES")}
                  </span>
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1 font-semibold text-pine hover:text-ember"
                  >
                    {ca ? "Font oficial" : "Fuente oficial"} <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* referència oficial del preu (upsell contextual suau) */}
      <section className="rounded-2xl border-2 border-pine p-6 bg-card">
        <h2 className="font-bold text-lg text-pine flex items-center gap-2">
          <Receipt className="w-5 h-5" />
          {ca ? "La referència del preu, al mapa" : "La referencia del precio, en el mapa"}
        </h2>
        <p className="mt-2 text-sm text-ink2">{t.consultorNote}</p>
        <button
          onClick={() => navigate("/mapa")}
          className="mt-3 px-4 py-2 rounded-xl bg-ember text-white text-sm font-bold hover:bg-ember2"
        >
          {t.consultorCta}
        </button>
      </section>

      {/* v45 — noves funcions: analitzador d'una vivenda + anàlisi del mercat */}
      <Card icon={<WandSparkles className="w-4 h-4 text-pine" />} title={t.novaT}>
        <p className="text-sm text-moss">{t.novaIntro}</p>
        <div className="mt-3 font-semibold text-sm text-pine">{t.novaA_t}</div>
        <Bullets items={t.novaA} />
        <div className="mt-4 font-semibold text-sm text-pine flex items-center gap-1.5">
          <BarChart3 className="w-3.5 h-3.5" />
          {t.novaB_t}
        </div>
        <Bullets items={t.novaB} />
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => navigate("/analitza")}
            className="inline-flex px-4 py-2 rounded-lg bg-pine text-white text-sm font-semibold hover:bg-pine2 transition-colors"
          >
            {t.novaCta}
          </button>
          <button
            onClick={() => navigate("/analisi")}
            className="inline-flex px-4 py-2 rounded-lg border border-pine text-pine text-sm font-semibold hover:bg-sand transition-colors"
          >
            {t.novaCta2}
          </button>
        </div>
      </Card>

      {/* fonts */}
      <Card icon={<ExternalLink className="w-4 h-4 text-pine" />} title={t.s7t}>
        <ul className="space-y-1.5">
          {t.fonts.map((f) => (
            <li key={f.u}>
              <a href={f.u} target="_blank" rel="noopener noreferrer nofollow" className="text-pine font-medium hover:text-ember inline-flex items-center gap-1">
                {f.t} <ExternalLink className="w-3 h-3" />
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11px] text-stone">
          {t.updated}: {DATA_REVISIO_TXT} · Preureal no presta assessorament jurídic; aquesta guia és contingut informatiu sobre normativa pública.
        </p>
      </Card>

      {/* drets i deures (v38.5, acordió damunt de «Informació bàsica de l'habitatge») */}
      <Card icon={<Scale className="w-4 h-4 text-pine" />} title={dr.title}>
        <p className="text-sm text-moss leading-relaxed">{dr.intro}</p>
        <div className="space-y-2">
          {dr.sections.map((sec, i) => {
            const open = openDrets === i;
            return (
              <div
                key={i}
                className={`rounded-xl border border-line transition-colors ${open ? "bg-cream" : "bg-card"}`}
              >
                <button
                  type="button"
                  onClick={() => setOpenDrets(open ? null : i)}
                  aria-expanded={open}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left"
                >
                  <span className="w-6 h-6 rounded-full bg-pine text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <span className="font-semibold text-sm text-pine flex-1">{sec.title}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-moss transition-transform ${open ? "rotate-180" : ""}`}
                  />
                </button>
                {open && (
                  <div className="px-4 pb-4 space-y-2.5">
                    <p className="text-sm text-ink2 leading-relaxed">{sec.intro}</p>
                    <Bullets items={sec.bullets} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-4 rounded-xl border border-line bg-cream p-4">
          <div className="font-semibold text-sm text-pine mb-1.5">{dr.legalTitle}</div>
          <p className="text-sm text-ink2 leading-relaxed">{dr.legalText}</p>
          <p className="mt-2 text-sm text-stone">{dr.fontsLead}</p>
          <ul className="mt-1.5 space-y-1.5">
            {dr.fonts.map((f) => (
              <li key={f.u}>
                <a
                  href={f.u}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-pine font-medium hover:text-ember inline-flex items-center gap-1"
                >
                  {f.t} <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* desnonaments (v38.5, sota «Drets i deures en un contracte de lloguer») */}
      <Card icon={<Gavel className="w-4 h-4 text-pine" />} title={dz.title}>
        <p className="text-sm text-moss leading-relaxed">{dz.intro}</p>
        <div className="space-y-4">
          {dz.sections.map((sec, i) => (
            <div key={i}>
              <h3 className="font-semibold text-sm text-pine mb-2">{sec.heading}</h3>
              <div className="space-y-2">
                {sec.blocks.map((b, j) =>
                  b.type === "p" ? (
                    <p key={j} className="text-sm text-ink2 leading-relaxed">{b.text}</p>
                  ) : b.type === "ul" ? (
                    <Bullets key={j} items={b.items} />
                  ) : (
                    <ol key={j} className="space-y-2">
                      {b.items.map((it, k) => (
                        <li key={k} className="flex gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-sand text-pine text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {k + 1}
                          </span>
                          <span className="text-sm text-ink2 leading-relaxed">{it}</span>
                        </li>
                      ))}
                    </ol>
                  ),
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-xl border border-line bg-cream p-4">
          <p className="text-[11px] text-stone flex gap-1.5">
            <Info className="w-3 h-3 mt-0.5 shrink-0" />
            <span>
              {dz.note} {t.updated}: {DATA_REVISIO_TXT}
            </span>
          </p>
          <ul className="mt-2 space-y-1.5">
            {dz.fonts.map((f) => (
              <li key={f.u}>
                <a
                  href={f.u}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-pine font-medium hover:text-ember inline-flex items-center gap-1"
                >
                  {f.t} <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* informació bàsica de l'habitatge (v38.4, acordió després de fonts) */}
      <Card icon={<Home className="w-4 h-4 text-pine" />} title={v.title}>
        <p className="text-sm text-moss">{v.intro}</p>
        <div className="space-y-2">
          {v.blocks.map((b, i) => {
            const open = openBlock === i;
            return (
              <div
                key={i}
                className={`rounded-xl border border-line transition-colors ${open ? "bg-cream" : "bg-card"}`}
              >
                <button
                  type="button"
                  onClick={() => setOpenBlock(open ? null : i)}
                  aria-expanded={open}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left"
                >
                  <span className="w-6 h-6 rounded-full bg-pine text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <span className="font-semibold text-sm text-pine flex-1">{b.title}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-moss transition-transform ${open ? "rotate-180" : ""}`}
                  />
                </button>
                {open && (
                  <div className="px-4 pb-4 space-y-2.5">
                    {b.qa.map(([q, a], j) => (
                      <div key={j} className="text-sm leading-relaxed">
                        <div className="font-semibold text-ink flex gap-1.5">
                          <span className="text-ember shrink-0">·</span>
                          <span>{q}</span>
                        </div>
                        <p className="text-ink2 mt-0.5 pl-4">{a}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-stone flex gap-1.5">
          <Info className="w-3 h-3 mt-0.5 shrink-0" />
          <span>
            {v.note} {t.updated}: {DATA_REVISIO_TXT}
          </span>
        </p>
      </Card>
    </div>
  );
}
