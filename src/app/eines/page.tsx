import type { Metadata } from "next";
import HashBridge from "@/components/HashBridge";

/**
 * v85 fase 1 «Eines del llogater» — pàgina real indexable (mateix patró
 * que /com-funciona): contingut GRATUÏT i sense registre (regla de
 * l'encàrrec), la UI viu al hash-router (#/eines) dins d'AppShell i les
 * eines s'enllacen des de la guia i del peu (mai el menú superior).
 */
export const metadata: Metadata = {
  title: "Eines del lloguer: em poden apujar la renta? Pagat de més?",
  description:
    "Càlculs gratuïts i sense registre: quin és el màxim legal d'actualització de la teva renta de lloguer (IRAV, clàusula del contracte i límit extraordinari del RDL 29/2026), quant has pagat de més per mesos complets, i esborranys de carta editables (devolució de la fiança, resposta a una pujada, renta del contracte anterior en zona tensada). Tot al navegador: les teves dades no s'envien al servidor.",
  robots: { index: true },
};

export default function Page() {
  return <HashBridge to="/#/eines" />;
}
