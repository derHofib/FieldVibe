// Anlagen im Arbeitsschein: Auswahl beim Ausfüllen und Tabelle in der Zusammenfassung.
// Die Sonderschlüssel "_anlagen*" liegen in values, sind aber keine Felder und
// tauchen deshalb in keinem Renderer als Feld auf.
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";

import { formSubmissionsApi } from "../../api/endpoints";
import type { SubmissionAnlage, SubmissionAnlagen } from "../../types";

export const ANLAGEN_AUSGESCHLOSSEN_KEY = "_anlagen_ausgeschlossen";

export function ausgeschlosseneIds(values: Record<string, unknown>): string[] {
  const roh = values[ANLAGEN_AUSGESCHLOSSEN_KEY];
  return Array.isArray(roh) ? roh.filter((x): x is string => typeof x === "string") : [];
}

/** Anlagen einer Ausfüllung; nur wenn die Vorlage Anlagen anhängt (sonst gibt es nichts zu laden). */
export function useSubmissionAnlagen(submissionId: string | undefined, aktiv: boolean) {
  return useQuery({
    queryKey: ["form-submission-anlagen", submissionId],
    queryFn: () => formSubmissionsApi.anlagen(submissionId!),
    enabled: !!submissionId && aktiv,
  });
}

function formatDatumZeit(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

function StandHinweis({ stand }: { stand: string | null }) {
  if (!stand) return null;
  return <p className="text-sekundaer text-label2">Stand der Anlagendaten: {formatDatumZeit(stand)}</p>;
}

/** Block "Anlagen im Arbeitsschein": Abwählen gilt nur für diesen Schein. Festgeschrieben = nur lesend. */
export function AnlagenAuswahl({
  daten,
  values,
  onChange,
  readOnly,
}: {
  daten: SubmissionAnlagen;
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  readOnly: boolean;
}) {
  const gesperrt = readOnly || daten.festgeschrieben;
  // Festgeschrieben zählt der Snapshot, sonst der noch ungespeicherte Stand im Formular.
  const ausgeschlossen = daten.festgeschrieben
    ? daten.anlagen.filter((a) => a.ausgeschlossen).map((a) => a.id)
    : ausgeschlosseneIds(values);

  function umschalten(id: string, an: boolean) {
    const rest = ausgeschlossen.filter((x) => x !== id);
    onChange({ ...values, [ANLAGEN_AUSGESCHLOSSEN_KEY]: an ? rest : [...rest, id] });
  }

  return (
    <section aria-labelledby="anlagen-im-schein" className="card-ap p-4">
      <h3 id="anlagen-im-schein" className="mb-2 text-karte font-semibold text-label">
        Anlagen im Arbeitsschein
      </h3>
      {daten.anlagen.length === 0 ? (
        <p className="text-sekundaer text-label2">Dem Einsatz sind noch keine Anlagen zugeordnet.</p>
      ) : (
        <ul className="divide-y-[0.5px] divide-sep">
          {daten.anlagen.map((a) => {
            const an = !ausgeschlossen.includes(a.id);
            return (
              <li key={a.id}>
                <label className={`flex min-h-11 items-center gap-3 py-1.5 ${gesperrt ? "" : "cursor-pointer"}`}>
                  <input
                    type="checkbox"
                    className="peer sr-only"
                    checked={an}
                    disabled={gesperrt}
                    onChange={(e) => umschalten(a.id, e.target.checked)}
                  />
                  <span
                    aria-hidden="true"
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border peer-focus-visible:ring-2 peer-focus-visible:ring-tint ${
                      an ? "border-transparent bg-tint-solid text-tint-on" : "border-sepstrong text-transparent"
                    } ${gesperrt ? "opacity-60" : ""}`}
                  >
                    <Check size={14} strokeWidth={2.5} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-fliess text-label">{a.bezeichnung}</span>
                  {a.anlagentyp && <span className="shrink-0 text-sekundaer text-label2">{a.anlagentyp}</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {daten.festgeschrieben ? (
        <div className="mt-2">
          <StandHinweis stand={daten.stand} />
        </div>
      ) : (
        <p className="mt-2 text-sekundaer text-label2">
          Standardmäßig alle Anlagen des Einsatzes. Abwählen gilt nur für diesen Arbeitsschein.
        </p>
      )}
    </section>
  );
}

function herstellerModell(a: SubmissionAnlage): string {
  return [a.hersteller, a.modell].filter(Boolean).join(" ") || "–";
}

/** Tabelle der (nicht ausgeschlossenen) Anlagen inkl. Typ-Felder-Spalten; null, wenn nichts anzuzeigen ist. */
export function AnlagenTabelle({ daten }: { daten: SubmissionAnlagen }) {
  const sichtbar = daten.anlagen.filter((a) => !a.ausgeschlossen);
  if (sichtbar.length === 0) return null;
  const typfeldLabels: string[] = [];
  for (const a of sichtbar) for (const t of a.typfelder) if (!typfeldLabels.includes(t.label)) typfeldLabels.push(t.label);
  const kopf = "py-1.5 pr-3 font-medium";

  return (
    <section aria-labelledby="anlagen-tabelle">
      <h3 id="anlagen-tabelle" className="mb-1.5 text-zeile font-semibold text-label">
        Anlagen
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-fliess">
          <thead>
            <tr className="border-b border-sepstrong text-left text-meta text-label2">
              <th scope="col" className={kopf}>Bezeichnung</th>
              <th scope="col" className={kopf}>Typ</th>
              <th scope="col" className={kopf}>Hersteller / Modell</th>
              <th scope="col" className={kopf}>Seriennr.</th>
              {typfeldLabels.map((l) => (
                <th key={l} scope="col" className={kopf}>{l}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((a) => (
              <tr key={a.id} className="border-b border-sep align-top">
                <th scope="row" className="py-1.5 pr-3 text-left font-medium text-label">{a.bezeichnung}</th>
                <td className="py-1.5 pr-3 text-label">{a.anlagentyp ?? "–"}</td>
                <td className="py-1.5 pr-3 text-label">{herstellerModell(a)}</td>
                <td className="py-1.5 pr-3 text-label">{a.seriennummer ?? "–"}</td>
                {typfeldLabels.map((l) => (
                  <td key={l} className="py-1.5 pr-3 text-label">{a.typfelder.find((t) => t.label === l)?.wert || "–"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-1.5">
        <StandHinweis stand={daten.festgeschrieben ? daten.stand : null} />
      </div>
    </section>
  );
}
