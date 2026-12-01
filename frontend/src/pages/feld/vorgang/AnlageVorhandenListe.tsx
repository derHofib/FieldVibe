import type { Anlage } from "../../../types";

function Zeile({ anlage, gewaehlt, onToggle }: { anlage: Anlage; gewaehlt: boolean; onToggle: () => void }) {
  const unter = [anlage.anlagentyp, [anlage.hersteller, anlage.modell].filter(Boolean).join(" "), anlage.seriennummer && `SN ${anlage.seriennummer}`]
    .filter(Boolean)
    .join(" · ");
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 active:bg-fill">
      <input
        type="checkbox"
        checked={gewaehlt}
        onChange={onToggle}
        className="h-5 w-5 shrink-0 accent-[var(--tint-solid)]"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-fliess font-medium text-label">{anlage.bezeichnung}</span>
        {unter && <span className="block truncate text-sekundaer text-label2">{unter}</span>}
      </span>
    </label>
  );
}

/** Auswahl vorhandener Kundenanlagen: Anlagen des Standorts zuerst, darunter die übrigen. */
export function AnlageVorhandenListe({
  anlagen,
  standortId,
  standortName,
  gewaehlt,
  onToggle,
  laedt,
  fehler,
}: {
  /** Bereits gefiltert: aktiv und noch nicht im Vorgang. */
  anlagen: Anlage[];
  standortId: string | null;
  standortName: string | null;
  gewaehlt: Set<string>;
  onToggle: (id: string) => void;
  laedt: boolean;
  fehler: boolean;
}) {
  if (laedt) return <p className="text-fliess text-label2">Anlagen werden geladen…</p>;
  if (fehler)
    return (
      <p role="alert" className="text-fliess text-st-fehlt">
        Anlagen konnten nicht geladen werden. Ohne Verbindung lässt sich nur eine neue Anlage erfassen.
      </p>
    );
  if (anlagen.length === 0)
    return <p className="text-fliess text-label2">Keine weiteren aktiven Anlagen des Kunden vorhanden.</p>;

  const amStandort = standortId ? anlagen.filter((a) => a.standort_id === standortId) : [];
  const weitere = standortId ? anlagen.filter((a) => a.standort_id !== standortId) : anlagen;

  const gruppe = (titel: string, liste: Anlage[]) =>
    liste.length > 0 && (
      <section aria-label={titel}>
        <h3 className="mb-1.5 px-1 text-sekundaer font-medium text-label2">{titel}</h3>
        <div className="divide-y-[0.5px] divide-sep overflow-hidden rounded-[var(--radius-ap-card)] bg-cell shadow-[inset_0_0_0_0.5px_var(--sep)]">
          {liste.map((a) => (
            <Zeile key={a.id} anlage={a} gewaehlt={gewaehlt.has(a.id)} onToggle={() => onToggle(a.id)} />
          ))}
        </div>
      </section>
    );

  return (
    <div className="space-y-4">
      {gruppe(standortName ? `Anlagen am Standort ${standortName}` : "Anlagen dieses Standorts", amStandort)}
      {gruppe(standortId ? "Weitere Anlagen des Kunden" : "Anlagen des Kunden", weitere)}
    </div>
  );
}
