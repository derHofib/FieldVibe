import { useNavigate } from "react-router-dom";

import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { STATUS_ZUSTAND_FLAECHE } from "../../components/apple/status";
import { istUeberfaellig, tageSeit } from "../../config/vorgangDarstellung";
import type { Auftrag } from "../../types";
import { AUFTRAG_STATUS_LABEL, auftragLink, auftragStatusZuToken } from "../../utils/verknuepfung";
import { ZustaendigeAvatare } from "./AuftragBausteine";
import { AUFTRAG_STATUS_REIHENFOLGE, einsaetzeErledigt, einsaetzeGesamt } from "./auftragDarstellung";

/** Spalten je Auftragsstatus. Der Status folgt den Einsätzen und ist nicht per Ziehen setzbar, deshalb nur Ansicht. */
export function AuftraegeKanban({ auftraege }: { auftraege: Auftrag[] }) {
  const navigate = useNavigate();
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
      {AUFTRAG_STATUS_REIHENFOLGE.map((status) => {
        const spalte = auftraege.filter((a) => a.status === status);
        return (
          <section key={status} aria-label={AUFTRAG_STATUS_LABEL[status]} className="min-w-0 rounded-[14px] bg-fill/70 px-2 py-2.5">
            <div className="mb-2.5 flex items-center gap-2 px-1">
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${STATUS_ZUSTAND_FLAECHE[auftragStatusZuToken(status)]}`} />
              <span className="min-w-0 truncate text-sekundaer font-semibold text-label">{AUFTRAG_STATUS_LABEL[status]}</span>
              <span className="text-meta text-label3 tabular-nums">{spalte.length}</span>
            </div>
            <div className="min-h-[64px] space-y-2">
              {spalte.map((a) => {
                const ueber = istUeberfaellig(a.faelligkeit_am ?? null) && status !== "abgerechnet";
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => navigate(auftragLink(a.id))}
                    className="card-interactive card-ap block w-full p-3 text-left"
                    style={ueber ? { borderColor: "var(--st-fehlt-dot)" } : undefined}
                  >
                    <p className="text-meta font-bold text-label2">{a.auftragsnummer}</p>
                    <p className="mt-0.5 text-sekundaer font-semibold text-label">{a.titel}</p>
                    <p className="mt-2 truncate text-meta text-label2">{a.kunde_name}</p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-meta text-label2 tabular-nums">
                        {einsaetzeErledigt(a)} / {einsaetzeGesamt(a)}
                        {ueber && a.faelligkeit_am && (
                          <span className="rounded-full bg-st-fehlt-bg px-2 py-0.5 font-semibold text-st-fehlt">{tageSeit(a.faelligkeit_am)} Tage</span>
                        )}
                        {a.laeuft && <LaeuftPille />}
                      </span>
                      <ZustaendigeAvatare auftrag={a} groesse={20} />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
