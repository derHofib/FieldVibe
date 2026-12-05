import type { ReactNode } from "react";

import wortmarkeAufDunkel from "../assets/brand/wortmarke-dunkel.webp";
import { Logo } from "./brand/Logo";

const TEXTE = {
  app: {
    titel: ["Der ganze Betrieb.", "Ein Blick."],
    text: "Einsätze, Termine, Zeiten und Rechnungen für Handwerksbetriebe, im Büro und auf der Baustelle.",
  },
  portal: {
    titel: ["Ihre Aufträge.", "Immer im Blick."],
    text: "Status, Termine, Angebote und Rechnungen Ihres Handwerksbetriebs an einem Ort.",
  },
} as const;

/** Anmeldeseiten (Konzept Abschnitt 7): links eine Markenfläche in Graphit,
 * rechts das Formular. Die Fläche ist in beiden Modi dunkel (--marke-*), unter
 * 900px entfällt sie und das Logo steht über dem Formular. */
export function AuthLayout({
  variante = "app",
  children,
  fuss,
}: {
  variante?: "app" | "portal";
  children: ReactNode;
  /** Unter dem Formular, z. B. Impressum/Datenschutz. */
  fuss?: ReactNode;
}) {
  const t = TEXTE[variante];
  return (
    <div className="min-h-screen bg-gbg min-[900px]:grid min-[900px]:h-screen min-[900px]:grid-cols-2 min-[900px]:gap-2 min-[900px]:p-2">
      <aside className="hidden flex-col rounded-[var(--radius-ap-blatt)] bg-marke px-11 py-10 text-marke-text min-[900px]:flex dark:shadow-[0_0_0_1px_rgba(255,255,255,0.07)]">
        <img src={wortmarkeAufDunkel} alt="FieldVibe" width={1930} height={350} style={{ height: 26, width: "auto" }} className="self-start" />
        <div className="mt-auto">
          <span className="inline-flex h-[22px] items-center gap-1.5 rounded-[var(--radius-ap-pill)] bg-marke-lime/12 pr-2.5 pl-2 text-meta font-[550] text-marke-lime">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-marke-lime" />
            Läuft
          </span>
          <p className="mt-4 mb-3 text-[40px] leading-[46px] font-semibold tracking-[-0.03em]">
            {t.titel[0]}
            <br />
            {t.titel[1]}
          </p>
          <p className="max-w-[420px] text-[16px] leading-normal text-marke-text2">{t.text}</p>
        </div>
      </aside>
      <main className="flex min-h-screen flex-col items-center justify-center p-4 min-[900px]:min-h-0">
        <div className="w-full max-w-[360px]">
          <div className="mb-8 flex justify-center min-[900px]:hidden">
            <Logo variante="wortmarke" hoehe={30} />
          </div>
          {children}
          {fuss}
        </div>
      </main>
    </div>
  );
}
