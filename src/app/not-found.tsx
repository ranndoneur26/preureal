/**
 * v83 — Pàgina 404 de marca (fi del 404 per defecte de Next).
 *
 * Fins ara qualsevol URL inexistent mostrava el "404" genèric de Next.js:
 * sense marca, en anglès i sense sortida. Aquesta versió el substitueix
 * per una pàgina bilingüe ca/es amb els colors de marca (cream/pine/ember
 * de globals.css), coherent amb la /mantenimiento de v81.
 *
 * Constraints respectats:
 *  - Server component sense cap script inline: la CSP v80 (script-src amb
 *    nonce, sense 'unsafe-inline') s'hi aplica igual que a la resta.
 *  - El root layout no porta cap header global, perquè la pàgina és
 *    autocontinguda i no depèn de res de l'app.
 *  - Amb el mode manteniment actiu, el middleware fa 307 aquí ABANS que
 *    Next resolgui el 404 (la portella precedeix el router), i els fitxers
 *    amb extensió no arriben mai aquí (esFitxerEstatic els deixa passar).
 *
 * Sense export de metadata: Next serveix aquesta pàgina amb estat HTTP 404
 * (no indexable per definició) i el títol cau al default del root layout.
 */

const ENLLAÇOS = [
  { href: "/mapa", ca: "Mapa", es: "Mapa" },
  { href: "/guia", ca: "Guia", es: "Guía" },
  { href: "/faq", ca: "FAQ", es: "FAQ" },
];

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--cream)] px-6 text-center text-[var(--ink)]">
      {/* Marca: monograma PR sobre pine (mateixa família que el favicon i la /mantenimiento). */}
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--pine)] text-base font-bold tracking-tight text-[var(--cream)]">
          PR
        </div>
        <span className="text-xl font-semibold tracking-tight text-[var(--pine)]">
          PreuReal
        </span>
      </div>

      {/* El 404, gran i amb accent ember. */}
      <p className="mt-12 text-7xl font-bold tracking-tight text-[var(--pine)]">
        4<span className="text-[var(--ember)]">0</span>4
      </p>

      <h1 className="mt-6 max-w-xl text-3xl font-semibold tracking-tight text-[var(--pine)]">
        Aquesta pàgina no existeix
      </h1>
      <p className="mt-2 max-w-xl text-lg font-medium text-[var(--stone)]">
        Esta página no existe
      </p>

      <p className="mt-8 max-w-md text-sm leading-relaxed text-[var(--moss)]">
        L&rsquo;adreça que has obert no es troba al mapa. Potser l&rsquo;han
        moguda, s&rsquo;ha escrit malament o mai ha existit.
      </p>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-[var(--stone)]">
        La dirección que has abierto no está en el mapa. Quizás se ha movido,
        se ha escrito mal o nunca ha existido.
      </p>

      {/* CTA principal: tornar a l'inici. */}
      <a
        href="/"
        className="mt-10 inline-flex items-center rounded-xl bg-[var(--pine)] px-6 py-3 text-sm font-semibold text-[var(--cream)] transition-opacity hover:opacity-90"
      >
        Tornar a l&rsquo;inici · Ir al inicio
      </a>

      {/* Sortides alternatives cap a les pàgines principals. */}
      <nav className="mt-6 flex items-center gap-4 text-sm text-[var(--stone)]">
        {ENLLAÇOS.map((e, i) => (
          <span key={e.href} className="flex items-center gap-4">
            {i > 0 && <span aria-hidden="true">·</span>}
            <a href={e.href} className="underline-offset-4 hover:underline">
              {e.ca}
            </a>
          </span>
        ))}
      </nav>
    </main>
  );
}
