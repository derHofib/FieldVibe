import { abweichung, formatWert } from "../format";
import type { DarstellungProps } from "./gemeinsam";

// Das Backend nennt das Bezugsdatum als Spaltenname; nur bekannte Namen werden als Hinweis gezeigt.
const DATUMSBEZUG: Record<string, string> = {
  erstellt_am: "nach Erstelldatum",
  abgeschlossen_am: "nach Abschlussdatum",
};

/** Gesamtwert groß, darunter die Abweichung zur Vorperiode. Gut/schlecht färbt nur bei Kennzahlen mit klarer
 * Richtung (siehe richtungFuer); der Pfeil steht zusätzlich als Text im Satz. */
export function Zahl({ daten, vergleich, vorLabel }: Pick<DarstellungProps, "daten" | "vergleich" | "vorLabel">) {
  const abw = vergleich
    ? abweichung(daten.kennzahl, daten.einheit, daten.gesamt, daten.vorperiode_gesamt, vorLabel)
    : null;
  const bezug = daten.datumsbezug ? DATUMSBEZUG[daten.datumsbezug] : undefined;
  const farbe =
    abw?.gut === true
      ? "bg-st-erledigt-bg text-st-erledigt"
      : abw?.gut === false
        ? "bg-st-fehlt-bg text-st-fehlt"
        : "bg-fill text-label2";

  return (
    <div className="flex flex-col items-start gap-1.5">
      <p className="ap-heading text-[28px] leading-[34px] font-semibold tracking-[-0.025em] tabular-nums text-label">
        {formatWert(daten.gesamt, daten.einheit)}
      </p>
      {abw && <p className={`rounded-[6px] px-1.5 py-px text-meta font-semibold ${farbe}`}>{abw.text}</p>}
      {bezug && <p className="text-sekundaer text-label2">{bezug}</p>}
    </div>
  );
}
