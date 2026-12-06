import { useQuery } from "@tanstack/react-query";
import { MessageSquare, NotebookPen, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { zeitplanApi } from "../../api/endpoints";
import { PROJEKT_PHASEN, projektAkteApi, type ProjektAuftrag } from "../../api/projektAkte";
import { Karte } from "../../components/apple/Karte";
import { Monogramm } from "../../components/apple/Monogramm";
import { ReiterLeiste } from "../../components/apple/ReiterLeiste";
import { StatusPille } from "../../components/apple/StatusPille";
import { SkeletonList } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import type { Projekt } from "../../types";
import { AUFTRAG_STATUS_LABEL, auftragLink, auftragStatusZuToken } from "../../utils/verknuepfung";
import { AMPEL_LABEL, AMPEL_TOKEN, PHASE_TOKEN, datumKurz, geld, zeitraumText } from "./akte/akteDarstellung";
import { AktivitaetKarte, BrauchtDichKarte, MeilensteinListe, ProjektEckdaten } from "./akte/UebersichtReiter";
import { projektSchluessel } from "./projektListe";

export const SCHNELL_REITER = ["ueberblick", "auftraege", "plan", "budget", "dateien", "aktuell"] as const;
export type SchnellReiter = (typeof SCHNELL_REITER)[number];

export function schnellReiterAusParam(wert: string | null, darfBudget: boolean): SchnellReiter {
  const r = SCHNELL_REITER.find((x) => x === wert) ?? "ueberblick";
  return r === "budget" && !darfBudget ? "ueberblick" : r;
}

const PILLE = "inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-fill px-2.5 text-meta font-medium text-label2";

function AuftragZeilen({ auftraege, max }: { auftraege: ProjektAuftrag[]; max?: number }) {
  const navigate = useNavigate();
  if (auftraege.length === 0) return <p className="text-fliess text-label2">Noch keine Aufträge im Projekt.</p>;
  return (
    <ul className="divide-y-[0.5px] divide-sep">
      {auftraege.slice(0, max).map((a) => (
        <li key={a.id}>
          <button type="button" onClick={() => navigate(auftragLink(a.id))} className="flex w-full items-center gap-3 py-2 text-left text-fliess hover:bg-fill">
            <span className="w-16 shrink-0 tabular-nums text-label2">{a.auftragsnummer}</span>
            <span className="min-w-0 flex-1 truncate text-label">{a.titel}</span>
            <span className="shrink-0 tabular-nums text-sekundaer text-label2">
              {a.einsaetze_erledigt ?? 0} / {a.einsaetze_gesamt ?? 0}
            </span>
            <StatusPille status={auftragStatusZuToken(a.status)} label={AUFTRAG_STATUS_LABEL[a.status] ?? a.status} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Laden({ children, bereit }: { children: ReactNode; bereit: boolean }) {
  return bereit ? <>{children}</> : <SkeletonList count={3} />;
}

function PlanKompakt({ projektId, meilensteine }: { projektId: string; meilensteine: Parameters<typeof MeilensteinListe>[0]["meilensteine"] }) {
  const { data } = useQuery({ queryKey: ["projekt-zeitplan", projektId, null], queryFn: () => zeitplanApi.get(projektId, null) });
  const heute = new Date().toLocaleDateString("sv-SE");
  const phasen = (data?.elemente ?? []).filter((e) => e.typ === "phase").sort((a, b) => (a.start_am ?? "").localeCompare(b.start_am ?? ""));
  return (
    <>
      <Karte titel="Phasen">
        <Laden bereit={!!data}>
          {phasen.length === 0 ? (
            <p className="text-fliess text-label2">Keine Phasen im Zeitplan.</p>
          ) : (
            <ul className="space-y-2">
              {phasen.map((p) => {
                const laeuft = !!p.start_am && !!p.ende_am && p.start_am <= heute && heute <= p.ende_am;
                return (
                  <li key={p.id} className="flex items-center gap-2.5 text-fliess">
                    <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${p.erledigt ? "bg-st-erledigt-dot" : laeuft ? "bg-st-arbeit-dot" : "bg-fill2"}`} />
                    <span className={`min-w-0 flex-1 truncate ${laeuft ? "font-semibold text-label" : "text-label"}`}>{p.titel}</span>
                    <span className="tabular-nums text-sekundaer text-label2">
                      {datumKurz(p.start_am)} – {datumKurz(p.ende_am)}
                    </span>
                    <span className="w-12 shrink-0 text-right text-sekundaer text-label2">{p.erledigt ? "fertig" : laeuft ? "läuft" : ""}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Laden>
      </Karte>
      <Karte titel="Meilensteine">
        <MeilensteinListe meilensteine={meilensteine} />
      </Karte>
    </>
  );
}

function BudgetKompakt({ projektId }: { projektId: string }) {
  const { data: b } = useQuery({ queryKey: ["projekt-budget", projektId], queryFn: () => projektAkteApi.budget(projektId) });
  if (!b) return <SkeletonList count={3} />;
  const k = b.kennzahlen;
  const zeilen: [string, string][] = [
    ["Beauftragt", geld(k.beauftragt)],
    ["Nachträge beauftragt", geld(k.nachtrag_beauftragt)],
    ["Kosten bisher", geld(k.kosten_ist)],
    ["Kosten geplant", geld(k.kosten_plan)],
    ["Abgerechnet", geld(k.abgerechnet)],
    ["Noch abzurechnen", geld(k.offen)],
    ["Ergebnis (Prognose)", `${geld(k.ergebnis_prognose)}${k.ergebnis_prozent != null ? ` · ${Math.round(k.ergebnis_prozent)} %` : ""}`],
  ];
  return (
    <>
      <Karte titel="Budget">
        <dl className="divide-y-[0.5px] divide-sep">
          {zeilen.map(([l, w]) => (
            <div key={l} className="flex justify-between gap-3 py-1.5 text-fliess">
              <dt className="text-label2">{l}</dt>
              <dd className="tabular-nums text-label">{w}</dd>
            </div>
          ))}
        </dl>
        {b.kostensatz_fehlt && <p className="mt-2 text-sekundaer text-st-arbeit">Kein Kostensatz je Stunde hinterlegt: Lohnkosten fehlen.</p>}
      </Karte>
      <Karte titel="Je Auftrag">
        {b.auftraege.length === 0 ? (
          <p className="text-fliess text-label2">Noch keine Aufträge im Projekt.</p>
        ) : (
          <ul className="divide-y-[0.5px] divide-sep">
            {b.auftraege.map((a) => (
              <li key={a.auftrag_id} className="flex items-center gap-3 py-2 text-fliess">
                <span className="w-16 shrink-0 tabular-nums text-label2">{a.auftragsnummer}</span>
                <span className="min-w-0 flex-1 truncate text-label">{a.titel}</span>
                <span className="shrink-0 tabular-nums text-sekundaer text-label2">
                  {geld(a.kosten_ist)}
                  {a.kosten_plan ? ` / ${geld(a.kosten_plan)}` : ""}
                </span>
                <StatusPille status={AMPEL_TOKEN[a.ampel]} label={AMPEL_LABEL[a.ampel]} />
              </li>
            ))}
          </ul>
        )}
      </Karte>
    </>
  );
}

function DateienKompakt({ projektId, onAlle }: { projektId: string; onAlle: () => void }) {
  const { data } = useQuery({
    queryKey: ["projekt-dateien", projektId, "zaehler"],
    queryFn: () => projektAkteApi.dateien(projektId, { nur_aktuell: true }),
    staleTime: 60_000,
  });
  const neueste = [...(data?.dateien ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);
  return (
    <Karte titel="Zuletzt abgelegt" aktion={data ? <button type="button" onClick={onAlle} className="btn-ap-ghost">Alle {data.dateien.length}</button> : undefined}>
      <Laden bereit={!!data}>
        {neueste.length === 0 ? (
          <p className="text-fliess text-label2">Noch keine Dateien im Projekt.</p>
        ) : (
          <ul className="divide-y-[0.5px] divide-sep">
            {neueste.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2 text-fliess">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label">{d.dateiname}</span>
                  <span className="block truncate text-sekundaer text-label2">{[d.ordner || "Ohne Ordner", d.auftragsnummer, d.stand].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 tabular-nums text-sekundaer text-label2">{datumKurz(d.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Laden>
    </Karte>
  );
}

/** Schnellansicht eines Projekts neben der Liste (Konzept 6.1a): sechs Reiter als kompakte, lesende Fassung der Akte,
 * unten Schnellaktionen. Der Reiter wird von außen geführt, damit er beim Blättern und in der URL erhalten bleibt. */
export function ProjektSchnellansicht({
  projekt,
  reiter,
  onReiter,
}: {
  projekt: Projekt;
  reiter: SchnellReiter;
  onReiter: (r: SchnellReiter) => void;
}) {
  const navigate = useNavigate();
  const { hatRecht } = useAuth();
  const [kommentarFokus, setKommentarFokus] = useState(false);
  const darfBudget = hatRecht("projekte", "budget_sehen");
  const darfBearbeiten = hatRecht("projekte", "bearbeiten");
  const darfAuftrag = hatRecht("vorgaenge", "erstellen");
  const akte = `/projekte/${projektSchluessel(projekt)}`;

  const { data: u } = useQuery({ queryKey: ["projekt-uebersicht", projekt.id], queryFn: () => projektAkteApi.uebersicht(projekt.id) });
  const { data: auftraege } = useQuery({ queryKey: ["projekt-auftraege", projekt.id], queryFn: () => projektAkteApi.auftraege(projekt.id) });
  const { data: dateien } = useQuery({
    queryKey: ["projekt-dateien", projekt.id, "zaehler"],
    queryFn: () => projektAkteApi.dateien(projekt.id, { nur_aktuell: true }),
    staleTime: 60_000,
  });

  const phase = projekt.phase ?? "umsetzung";
  const phasenLabel = PROJEKT_PHASEN.find((p) => p.wert === phase)?.label ?? phase;
  const zeitraum = zeitraumText(projekt.start_am, projekt.ende_am);
  const waehle = (r: SchnellReiter) => {
    setKommentarFokus(false);
    onReiter(r);
  };

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex-1 space-y-4">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <StatusPille status={PHASE_TOKEN[phase]} label={phasenLabel} />
            {projekt.projektart && <span className={PILLE}>{projekt.projektart}</span>}
            {projekt.projektleiter_name && (
              <span className="inline-flex items-center gap-1.5 text-sekundaer text-label2">
                <Monogramm name={projekt.projektleiter_name} groesse={22} />
                {projekt.projektleiter_name}
              </span>
            )}
          </div>
          <h2 className="ap-heading text-titel-mobil font-semibold text-label">{projekt.name}</h2>
          <p className="mt-1 text-fliess text-label2">{[projekt.kunde_name, zeitraum].filter(Boolean).join(" · ")}</p>
        </div>

        <ReiterLeiste
          ariaLabel="Projekt kompakt"
          aktiv={reiter}
          onWaehle={waehle}
          reiter={[
            { wert: "ueberblick", label: "Überblick" },
            { wert: "auftraege", label: "Aufträge", zaehler: u?.auftraege.gesamt },
            { wert: "plan", label: "Plan" },
            ...(darfBudget ? [{ wert: "budget" as const, label: "Budget" }] : []),
            { wert: "dateien", label: "Dateien", zaehler: dateien?.dateien.length },
            { wert: "aktuell", label: "Aktuell" },
          ]}
        />

        {reiter === "ueberblick" && (
          <Laden bereit={!!u}>
            {u && (
              <>
                <ProjektEckdaten u={u} kompakt />
                <BrauchtDichKarte eintraege={u.braucht_dich} />
                <Karte
                  titel="Aufträge"
                  aktion={
                    <button type="button" onClick={() => waehle("auftraege")} className="btn-ap-ghost">
                      Alle {u.auftraege.gesamt} im Reiter
                    </button>
                  }
                >
                  <Laden bereit={!!auftraege}>{auftraege && <AuftragZeilen auftraege={auftraege.auftraege} max={4} />}</Laden>
                </Karte>
              </>
            )}
          </Laden>
        )}
        {reiter === "auftraege" && (
          <Karte titel="Aufträge">
            <Laden bereit={!!auftraege}>{auftraege && <AuftragZeilen auftraege={auftraege.auftraege} />}</Laden>
          </Karte>
        )}
        {reiter === "plan" && <Laden bereit={!!u}>{u && <PlanKompakt projektId={projekt.id} meilensteine={u.meilensteine} />}</Laden>}
        {reiter === "budget" && darfBudget && <BudgetKompakt projektId={projekt.id} />}
        {reiter === "dateien" && <DateienKompakt projektId={projekt.id} onAlle={() => navigate(`${akte}/dateien`)} />}
        {reiter === "aktuell" && (
          <AktivitaetKarte projektId={projekt.id} darfKommentieren={darfBearbeiten} kommentarFokus={kommentarFokus} onAlle={() => navigate(akte)} />
        )}
      </div>

      <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-2 border-t-[0.5px] border-sep bg-gbg py-3">
        {darfAuftrag && (
          <button type="button" onClick={() => navigate(`/neu?projekt_id=${projekt.id}`)} className="btn-ap">
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
            Auftrag
          </button>
        )}
        <button type="button" onClick={() => navigate(`${akte}/bautagebuch`)} className="btn-ap">
          <NotebookPen size={14} strokeWidth={1.75} aria-hidden="true" />
          Tagebuch
        </button>
        {darfBearbeiten && (
          <button
            type="button"
            onClick={() => {
              onReiter("aktuell");
              setKommentarFokus(true);
            }}
            className="btn-ap"
          >
            <MessageSquare size={14} strokeWidth={1.75} aria-hidden="true" />
            Kommentar
          </button>
        )}
        <span className="ml-auto text-sekundaer text-label3" aria-hidden="true">
          ↑ ↓ blättern
        </span>
      </div>
    </div>
  );
}
