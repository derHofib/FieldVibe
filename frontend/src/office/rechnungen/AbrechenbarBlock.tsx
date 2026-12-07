import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Receipt } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router-dom";

import { auftraegeApi } from "../../api/endpoints";
import { Karte } from "../../components/apple/Karte";
import { SearchableSelect } from "../../components/SearchableSelect";
import type { AbrechenbarerAuftrag } from "../../types";
import { auftragLink } from "../../utils/verknuepfung";
import { formatEuroBetrag } from "../beleg/belegZeilen";
import { formatMinuten } from "../auftraege/auftragDarstellung";
import { fertigSeitText } from "./rechnungListe";

const PILLE = "inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-fill px-2.5 text-meta font-medium text-label2";

function zustandText(a: AbrechenbarerAuftrag): string {
  if (a.einsaetze_fertig > 1) return `${a.einsaetze_fertig} Einsätze fertig`;
  return fertigSeitText(a.fertig_seit);
}

/** Block "Fertig und noch nicht abgerechnet" (Konzept 5.3) über der Rechnungsliste. `alle` zeigt jede Zeile
 * (Kachel "Abrechenbar"), sonst die ersten drei mit Sprung "Alle n". */
export function AbrechenbarBlock({
  auftraege,
  alle,
  darfErstellen,
  onAlle,
  onRechnung,
}: {
  auftraege: AbrechenbarerAuftrag[];
  alle: boolean;
  darfErstellen: boolean;
  onAlle: () => void;
  onRechnung: (auftragId: string) => void;
}) {
  if (auftraege.length === 0) {
    return alle ? (
      <Karte titel="Fertig und noch nicht abgerechnet">
        <p className="text-fliess text-label2">Alles abgerechnet. Sobald Einsätze fertig sind, erscheinen ihre Aufträge hier.</p>
      </Karte>
    ) : null;
  }
  const sichtbar = alle ? auftraege : auftraege.slice(0, 3);
  return (
    <Karte
      titel={
        <span>
          Fertig und noch nicht abgerechnet <span className="ml-1 font-normal text-label2">Aufträge mit abgeschlossenen Einsätzen</span>
        </span>
      }
      innen={false}
      aktion={
        !alle &&
        auftraege.length > sichtbar.length && (
          <button type="button" onClick={onAlle} className="btn-ap-ghost">
            Alle {auftraege.length}
            <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        )
      }
    >
      <ul>
        {sichtbar.map((a) => (
          <li key={a.auftrag_id} className="flex items-center gap-4 border-t-[0.5px] border-sep px-4 py-2.5 text-fliess">
            <Link to={auftragLink(a.auftrag_id)} className="w-20 shrink-0 font-semibold tabular-nums text-label hover:underline">
              {a.auftragsnummer}
            </Link>
            <span className="min-w-0 flex-1 truncate">
              <span className="font-semibold text-label">{a.titel}</span>
              {a.kunde_name && <span className="text-label2"> · {a.kunde_name}</span>}
            </span>
            <span className="shrink-0 text-label2 max-lg:hidden">{zustandText(a)}</span>
            <span className={`${PILLE} shrink-0 max-md:hidden`}>{a.hat_angebot ? "nach Angebot" : "nach Aufwand"}</span>
            <span className="w-28 shrink-0 text-right">
              <span className="block font-semibold tabular-nums text-label">{formatEuroBetrag(a.netto)}</span>
              {Number(a.stunden_ohne_satz) > 0 && (
                <span className="block text-meta text-label3 tabular-nums">+ {formatMinuten(Number(a.stunden_ohne_satz) * 60)} Std.</span>
              )}
            </span>
            {darfErstellen && (
              <button type="button" onClick={() => onRechnung(a.auftrag_id)} className="btn-ap shrink-0">
                <Receipt size={14} strokeWidth={1.75} aria-hidden="true" />
                Rechnung erstellen
              </button>
            )}
          </li>
        ))}
      </ul>
    </Karte>
  );
}

/** Erster Schritt von "Neue Rechnung": Auftrag wählen (dann Assistent) oder bewusst ohne Auftrag weiter. */
export function NeueRechnungStart({
  abrechenbar,
  onAuftrag,
  onOhneAuftrag,
  onAbbrechen,
}: {
  abrechenbar: AbrechenbarerAuftrag[];
  onAuftrag: (auftragId: string) => void;
  onOhneAuftrag: () => void;
  onAbbrechen: () => void;
}) {
  const uid = useId();
  const [auftragId, setAuftragId] = useState("");
  const { data: auftraege } = useQuery({
    queryKey: ["auftraege", "liste", { rechnungStart: true }],
    queryFn: () => auftraegeApi.list({ limit: 200 }),
  });
  return (
    <div className="space-y-4 p-4">
      {abrechenbar.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-sekundaer font-semibold text-label2">Fertig und noch nicht abgerechnet</h3>
          <ul className="divide-y-[0.5px] divide-sep rounded-[var(--radius-ap-md)] border-[0.5px] border-sep">
            {abrechenbar.slice(0, 5).map((a) => (
              <li key={a.auftrag_id}>
                <button type="button" onClick={() => onAuftrag(a.auftrag_id)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-fliess hover:bg-fill">
                  <span className="shrink-0 font-semibold tabular-nums text-label">{a.auftragsnummer}</span>
                  <span className="min-w-0 flex-1 truncate text-label">{a.titel}</span>
                  <span className="shrink-0 tabular-nums text-label2">{formatEuroBetrag(a.netto)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div>
        <label htmlFor={`${uid}-auftrag`} className="mb-1 block text-fliess font-medium text-label">
          Auftrag
        </label>
        <SearchableSelect
          id={`${uid}-auftrag`}
          value={auftragId}
          onChange={setAuftragId}
          placeholder="Auftrag suchen…"
          options={(auftraege ?? []).map((a) => ({ value: a.id, label: [a.auftragsnummer, a.titel, a.kunde_name].filter(Boolean).join(" · ") }))}
        />
        <p className="mt-1 text-sekundaer text-label3">Der Assistent übernimmt Zeiten und Material aus den Einsätzen.</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onOhneAuftrag} className="btn-ap-ghost -ml-2">
          Ohne Auftrag
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={onAbbrechen} className="btn-ap">
            Abbrechen
          </button>
          <button type="button" disabled={!auftragId} onClick={() => onAuftrag(auftragId)} className="btn-ap-primary disabled:opacity-50">
            Weiter
          </button>
        </div>
      </div>
    </div>
  );
}
