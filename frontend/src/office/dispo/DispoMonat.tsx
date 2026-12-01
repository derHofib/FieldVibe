import { useMemo } from "react";

import { Monogramm } from "../../components/apple/Monogramm";
import type { AbwesenheitKalenderEintrag, Termin } from "../../types";
import { ABWESENHEIT_ART_LABEL } from "../../utils/abwesenheit";
import { ABWESENHEIT_STREIFEN } from "./dispoDarstellung";
import type { DispoTechniker } from "./DispoWoche";
import { abwesenheitAmTag, addTage, datumKey, formatStunden, geplanteStunden, tageImMonat } from "./dispoZeit";

const WOCHENTAG_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

// Auslastung nur über neutrale Flächen-Token; ab einem vollen Tag der Akzent-Ton.
function auslastungKlasse(h: number): string {
  if (h <= 0) return "";
  if (h >= 8) return "bg-acc-soft font-semibold text-label";
  if (h >= 4) return "bg-fill2 text-label";
  return "bg-fill text-label2";
}

/** Monatsübersicht: Zeilen = Techniker, Spalten = Tage, Zelle = geplante Stunden.
 * Kein Drag&Drop; Klick springt in die Tagesansicht. */
export function DispoMonat({
  tag,
  technikers,
  termine,
  abwesenheiten,
  onTagWaehlen,
}: {
  tag: Date;
  technikers: DispoTechniker[];
  termine: Termin[];
  abwesenheiten: AbwesenheitKalenderEintrag[] | undefined;
  onTagWaehlen: (tag: Date) => void;
}) {
  const tage = useMemo(() => tageImMonat(tag), [tag]);
  const heute = datumKey(new Date());

  return (
    <div className="overflow-x-auto">
      <div
        className="grid"
        style={{ gridTemplateColumns: `176px repeat(${tage.length}, 36px)`, minWidth: 176 + tage.length * 36 }}
      >
        <div className="sticky left-0 z-10 border-b border-sep bg-card" />
        {tage.map((d) => {
          const wochenende = d.getDay() === 0 || d.getDay() === 6;
          const istHeute = datumKey(d) === heute;
          return (
            <div
              key={datumKey(d)}
              className={`border-b border-l border-sep py-1.5 text-center text-meta ${
                wochenende ? "text-label3" : "text-label2"
              } ${istHeute ? "bg-acc-soft" : ""}`}
            >
              <span className="block">{WOCHENTAG_KURZ[(d.getDay() + 6) % 7]}</span>
              <span
                className={`inline-block tabular-nums ${
                  istHeute ? "rounded-full bg-tint-solid px-1 font-semibold text-tint-on" : "font-semibold"
                }`}
              >
                {d.getDate()}
              </span>
            </div>
          );
        })}

        {technikers.map((t) => (
          <div key={t.id} className="contents">
            <div className="sticky left-0 z-10 flex items-center gap-2 border-b border-sep bg-card px-3 py-2">
              <Monogramm name={t.name} groesse={28} />
              <span className="min-w-0 truncate text-sekundaer font-medium text-label">{t.name}</span>
            </div>
            {tage.map((d) => {
              const h = geplanteStunden(termine, t.id, d, addTage(d, 1));
              const abw = abwesenheitAmTag(abwesenheiten, t.id, d);
              const wochenende = d.getDay() === 0 || d.getDay() === 6;
              const titel = abw
                ? `${ABWESENHEIT_ART_LABEL[abw.art]}${abw.halb ? " (halber Tag)" : ""}`
                : `${formatStunden(h)} Std. geplant`;
              return (
                <button
                  key={datumKey(d)}
                  type="button"
                  title={titel}
                  aria-label={`${t.name}, ${d.toLocaleDateString("de-DE")}: ${titel}`}
                  onClick={() => onTagWaehlen(d)}
                  className={`flex h-12 items-center justify-center border-b border-l border-sep text-meta tabular-nums hover:ring-1 hover:ring-inset hover:ring-sepstrong ${
                    abw ? ABWESENHEIT_STREIFEN : auslastungKlasse(h) || (wochenende ? "bg-fill/60" : "")
                  } ${datumKey(d) === heute && !abw && h <= 0 ? "bg-acc-soft" : ""}`}
                >
                  {!abw && h > 0 ? formatStunden(h) : ""}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
