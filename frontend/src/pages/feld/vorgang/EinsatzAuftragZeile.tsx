import { Folder, Layers } from "lucide-react";

import type { Vorgang } from "../../../types";
import { einsatzPositionText } from "../auftrag/einsatz";
import { VerknuepfungPfad } from "./VerknuepfungPfad";

type EinsatzBezug = Pick<
  Vorgang,
  | "projekt_id"
  | "projekt_name"
  | "auftrag_id"
  | "auftrag_titel"
  | "auftragsnummer"
  | "einsatz_position"
  | "auftrag_einsaetze_gesamt"
  | "verknuepfung_eigenstaendig"
>;

/** Auftragsbezug über der Einsatznummer. Feld: "Einsatz 2 von 4 · A-00051 Titel" als Link zum Auftrag
 * (die Feld-Auftragsseite). Office (`layout="dicht"`): nur "Einsatz 2 von 4", der Auftrag ist dort schon
 * der Rahmen. Eigenständig geführt, ohne Auftragstitel (fehlendes Recht) oder von einem älteren Server
 * ohne Einsatzzählung bleibt der bisherige Pfad. Beim einzigen Einsatz gibt es keinen Link: die
 * Auftragsseite würde flach auf diesen Einsatz zurückleiten. */
export function EinsatzAuftragZeile({
  vorgang,
  layout,
  linksAktiv,
  navigate,
  className = "",
}: {
  vorgang: EinsatzBezug;
  layout: "kompakt" | "dicht";
  /** Bisheriger Projekt/Auftrag-Pfad klickbar (nur Rückfall, siehe VerknuepfungPfad). */
  linksAktiv: boolean;
  navigate: (to: string) => void;
  className?: string;
}) {
  const gesamt = vorgang.auftrag_einsaetze_gesamt;
  const einsatz = einsatzPositionText(vorgang.einsatz_position, gesamt);
  const titel = vorgang.auftrag_titel ?? null;

  if (vorgang.verknuepfung_eigenstaendig || gesamt == null || !titel) {
    return <VerknuepfungPfad vorgang={vorgang} linksAktiv={linksAktiv} navigate={navigate} className={className} />;
  }

  if (layout === "dicht") {
    return gesamt > 1 && einsatz ? <span className={`text-label2 ${className}`}>{einsatz}</span> : null;
  }

  const auftrag = [vorgang.auftragsnummer, titel].filter(Boolean).join(" ");
  const text = gesamt > 1 && einsatz ? `${einsatz} · ${auftrag}` : auftrag;
  const verlinkt = gesamt > 1 && !!vorgang.auftrag_id;
  return (
    <nav aria-label="Zuordnung" className={`mb-1 flex min-w-0 flex-col gap-0.5 text-sekundaer ${className}`}>
      {vorgang.projekt_name && (
        <span className="inline-flex min-w-0 items-center gap-1.5 text-label3">
          <Folder size={13} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{vorgang.projekt_name}</span>
        </span>
      )}
      <span className="inline-flex min-w-0 items-center gap-1.5 text-label2">
        <Layers size={13} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
        {verlinkt ? (
          <button
            type="button"
            onClick={() => navigate(`/auftraege/${vorgang.auftrag_id}`)}
            className="min-w-0 truncate text-left text-tint-text underline underline-offset-2"
          >
            {text}
          </button>
        ) : (
          <span className="min-w-0 truncate">{text}</span>
        )}
      </span>
    </nav>
  );
}
