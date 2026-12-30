import type { Metadata } from "next";

/**
 * v81 — Pàgina pública del mode manteniment (redirigida des del
 * middleware quan MAINTENANCE_MODE=true i el visitant no té la cookie
 * dev_access). Minimalista, bilingüe ca/es i amb els colors de marca
 * (cream/pine/ember de globals.css). Sense scripts inline: la CSP v80
 * s'hi aplica igual que a la resta de pàgines.
 *
 * Auto-refresc cada 60 s cap a /: mentre el manteniment dura, el
 * middleware torna a redirigir aquí; quan es desactiva el mode, el
 * refresc mostra el lloc real sense que l'usuari hagi de fer res.
 */

export const metadata: Metadata = {
  title: "Manteniment — Preureal",
  description:
    "Estem actualitzant la plataforma. Tornarem molt aviat amb el mapa del preu real del lloguer a Catalunya.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--cream)] px-6 text-center text-[var(--ink)]">
      {/* Quan el mode s'apaga, aquest refresc carrega el lloc real sol. */}
      <meta httpEquiv="refresh" content="60;url=/" />

      {/* Marca: monograma PR sobre pine (mateixa família que el favicon). */}
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--pine)] text-base font-bold tracking-tight text-[var(--cream)]">
          PR
        </div>
        <span className="text-xl font-semibold tracking-tight text-[var(--pine)]">
          PreuReal
        </span>
      </div>

      {/* Indicador d'activitat: punt ember pulsant. */}
      <div className="mt-10 flex items-center gap-2.5 rounded-full border border-[var(--emberline)] bg-[var(--embersoft)] px-4 py-1.5 text-sm font-medium text-[var(--ember)]">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--ember)]" />
        Actualitzant · Actualizando
      </div>

      <h1 className="mt-6 max-w-xl text-3xl font-semibold tracking-tight text-[var(--pine)]">
        Estem actualitzant la plataforma
      </h1>
      <p className="mt-2 max-w-xl text-lg font-medium text-[var(--stone)]">
        Estamos actualizando la plataforma
      </p>

      <p className="mt-8 max-w-md text-sm leading-relaxed text-[var(--moss)]">
        Ara mateix estem millorant el mapa del preu real del lloguer a
        Catalunya. Tornarem molt aviat.
      </p>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-[var(--stone)]">
        Ahora mismo estamos mejorando el mapa del precio real del alquiler en
        Cataluña. Volvemos muy pronto.
      </p>

      <p className="mt-14 text-xs text-[var(--stone)]">
        La pàgina es recarrega sola — El sitio se recarga solo
      </p>
    </main>
  );
}
