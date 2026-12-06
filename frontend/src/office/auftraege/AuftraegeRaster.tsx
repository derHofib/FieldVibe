import { useNavigate } from "react-router-dom";

import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { StatusPille } from "../../components/apple/StatusPille";
import { istUeberfaellig } from "../../config/vorgangDarstellung";
import type { Auftrag } from "../../types";
import { formatDatum } from "../../utils/format";
import { AUFTRAG_STATUS_LABEL, auftragLink, auftragStatusZuToken } from "../../utils/verknuepfung";
import { ZustaendigeAvatare } from "./AuftragBausteine";
import { einsaetzeErledigt, einsaetzeGesamt } from "./auftragDarstellung";

/** Kachelraster der Aufträge: dichter als der Feed, ohne Detailspalte. */
export function AuftraegeRaster({ auftraege }: { auftraege: Auftrag[] }) {
  const navigate = useNavigate();
  return (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {auftraege.map((a) => {
        const ueber = istUeberfaellig(a.faelligkeit_am ?? null) && a.status !== "abgerechnet";
        return (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => navigate(auftragLink(a.id))}
              className="card-interactive card-ap flex h-full w-full flex-col p-4 text-left"
              style={ueber ? { borderColor: "var(--st-fehlt-dot)" } : undefined}
            >
              <span className="flex items-center justify-between text-meta text-label3">
                <span className="font-semibold tabular-nums text-label2">{a.auftragsnummer}</span>
                {a.faelligkeit_am && <span className={ueber ? "font-medium text-st-fehlt" : ""}>{formatDatum(a.faelligkeit_am)}</span>}
              </span>
              <span className="mt-1 text-karte font-semibold text-label">{a.titel}</span>
              <span className="mt-0.5 truncate text-sekundaer text-label2">{a.kunde_name ?? "Ohne Kunde"}</span>
              <span className="mt-3 flex items-center gap-1.5">
                <StatusPille status={auftragStatusZuToken(a.status)} label={AUFTRAG_STATUS_LABEL[a.status]} />
                {a.laeuft && <LaeuftPille />}
                <span className="text-meta text-label2 tabular-nums">
                  {einsaetzeErledigt(a)} / {einsaetzeGesamt(a)} Einsätze
                </span>
                <span className="ml-auto">
                  <ZustaendigeAvatare auftrag={a} />
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
