import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { projektAkteApi, type ProjektPlan } from "../../../api/projektAkte";
import { Karte } from "../../../components/apple/Karte";
import { Monogramm } from "../../../components/apple/Monogramm";
import { FehlerZustand } from "../../../components/FehlerZustand";
import { SkeletonList } from "../../../components/Skeleton";
import type { Projekt } from "../../../types";
import { auftragLink, einsatzLink } from "../../../utils/verknuepfung";
import { ZeitplanTab } from "../zeitplan/ZeitplanTab";
import { AuftraegeZeitachse } from "./AuftraegeZeitachse";
import { auslastungText, auslastungTitel, auslastungTon, startMontag, wochenVersatz, type AuslastungTon } from "./planLogik";

const WOCHEN = 10;
const TON_KLASSE: Record<AuslastungTon, string> = {
  ueber: "bg-st-fehlt-bg font-semibold text-st-fehlt",
  voll: "bg-st-arbeit-bg text-st-arbeit",
  frei: "text-label3",
  abwesend: "text-label3",
  normal: "text-label",
};
// Schraffur für Abwesenheit und Feiertagswochen; die Haarlinienfarbe trägt Hell und Dunkel.
const SCHRAFFUR = { backgroundImage: "repeating-linear-gradient(135deg, var(--sep) 0 2px, transparent 2px 7px)" };

function AuslastungKarte({ plan, montag, onVerschieben }: { plan: ProjektPlan; montag: string; onVerschieben: (w: number) => void }) {
  const heute = startMontag(new Date(), 0);
  const frei = plan.wochen.filter((w) => w.feiertage >= 5);
  return (
    <Karte
      titel={
        <span>
          Auslastung Team <span className="text-sekundaer font-normal text-label2">Std. je Woche, alle Projekte</span>
        </span>
      }
      aktion={
        <>
          {frei.length > 0 && <span className="mr-2 text-sekundaer text-label2">KW {frei.map((w) => w.kw).join(", ")} Feiertage</span>}
          <button type="button" aria-label="Frühere Wochen" onClick={() => onVerschieben(-4)} className="btn-ap-toolbar">
            <ChevronLeft size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Spätere Wochen" onClick={() => onVerschieben(4)} className="btn-ap-toolbar">
            <ChevronRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </>
      }
    >
      {plan.auslastung.length === 0 ? (
        <p className="pb-1 text-fliess text-label2">Noch niemand eingeplant: Projektleitung, Team oder Einsätze mit Zuständigen fehlen.</p>
      ) : (
        <div className="-mx-4 overflow-x-auto">
          <table className="w-full border-collapse text-fliess">
            <caption className="sr-only">Geplante Stunden je Person und Kalenderwoche ab {montag.split("-").reverse().join(".")}</caption>
            <thead>
              <tr className="border-b border-sep">
                <th scope="col" className="px-4 py-2 text-left text-meta font-medium text-label2">Person</th>
                {plan.wochen.map((w) => (
                  <th
                    key={w.montag}
                    scope="col"
                    className={`px-2 py-2 text-center text-meta tabular-nums ${w.montag === heute ? "font-semibold text-label" : "font-medium text-label2"}`}
                  >
                    KW {w.kw}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plan.auslastung.map((p) => (
                <tr key={p.user_id} className="border-b border-sep last:border-b-0">
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    <span className="flex items-center gap-2.5 whitespace-nowrap text-label">
                      <Monogramm name={p.name} groesse={26} />
                      {p.name}
                    </span>
                  </th>
                  {p.zellen.map((z, i) => {
                    const ton = auslastungTon(z);
                    const schraffiert = ton === "abwesend" || plan.wochen[i]?.feiertage >= 5;
                    return (
                      <td
                        key={z.montag}
                        title={auslastungTitel(z)}
                        style={schraffiert ? SCHRAFFUR : undefined}
                        className={`px-2 py-2 text-center tabular-nums ${TON_KLASSE[ton]}`}
                      >
                        {auslastungText(z)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Karte>
  );
}

function NichtEingeplantKarte({ plan }: { plan: ProjektPlan }) {
  const navigate = useNavigate();
  const eintraege = plan.nicht_eingeplant;
  return (
    <Karte titel="Noch nicht eingeplant" aktion={<span className="text-sekundaer tabular-nums text-label2">{eintraege.length}</span>}>
      {eintraege.length === 0 ? (
        <p className="text-fliess text-label2">Alle offenen Einsätze haben einen Termin.</p>
      ) : (
        <ul className="space-y-2">
          {eintraege.map((e) => (
            <li key={`${e.art}-${e.id}`}>
              <button
                type="button"
                onClick={() => navigate(e.art === "einsatz" && e.auftrag_id ? einsatzLink(e.auftrag_id, e.id) : auftragLink(e.auftrag_id ?? e.id))}
                className="w-full rounded-[10px] border-[0.5px] border-sep px-3 py-2 text-left hover:bg-fill"
              >
                <span className="block truncate text-fliess font-medium text-label">{e.titel}</span>
                <span className="block truncate text-sekundaer text-label2">
                  {e.art === "angebot"
                    ? `${e.nummer ?? ""} · Angebot offen`
                    : [e.nummer, e.auftragsnummer, e.zugewiesener_name].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sekundaer text-label2">Termine legst du in der Dispo an; der Plan zeigt sie sofort.</p>
    </Karte>
  );
}

function PlanPruefenKarte({ plan }: { plan: ProjektPlan }) {
  return (
    <Karte titel="Plan prüfen">
      <ul className="space-y-2.5">
        {plan.hinweise.map((h, i) => {
          const Icon = h.ok ? CheckCircle : AlertTriangle;
          return (
            <li key={i} className="flex items-start gap-2 text-fliess text-label">
              <Icon size={16} strokeWidth={1.75} aria-hidden="true" className={`mt-0.5 shrink-0 ${h.ok ? "text-st-erledigt" : "text-st-arbeit"}`} />
              {h.text}
            </li>
          );
        })}
      </ul>
    </Karte>
  );
}

/** Reiter "Plan" (Konzept 6.3, früher "Zeitplan"): Gantt mit Phasen, Schritten und Meilensteinen, darunter die
 * Aufträge als Balken und die Auslastung des Teams über alle Projekte; rechts, was noch keinen Termin hat, und
 * was am Plan nicht stimmt. Termine kommen weiter allein aus der Dispo. */
export function PlanReiter({ projekt }: { projekt: Projekt }) {
  const [montag, setMontag] = useState(() => startMontag());
  const plan = useQuery({
    queryKey: ["projekt-plan", projekt.id, montag],
    queryFn: () => projektAkteApi.plan(projekt.id, { von: montag, wochen: WOCHEN }),
  });
  const auftraege = useQuery({ queryKey: ["projekt-auftraege", projekt.id], queryFn: () => projektAkteApi.auftraege(projekt.id) });

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        <ZeitplanTab projektId={projekt.id} />
        {auftraege.data && auftraege.data.auftraege.length > 0 && <AuftraegeZeitachse auftraege={auftraege.data.auftraege} />}
        {plan.isLoading ? (
          <SkeletonList count={3} />
        ) : plan.error || !plan.data ? (
          <FehlerZustand fehler={plan.error} was="Die Auslastung" onErneut={() => void plan.refetch()} />
        ) : (
          <AuslastungKarte plan={plan.data} montag={montag} onVerschieben={(w) => setMontag((m) => wochenVersatz(m, w))} />
        )}
      </div>
      {plan.data && (
        <div className="min-w-0 space-y-4">
          <NichtEingeplantKarte plan={plan.data} />
          <PlanPruefenKarte plan={plan.data} />
        </div>
      )}
    </div>
  );
}
