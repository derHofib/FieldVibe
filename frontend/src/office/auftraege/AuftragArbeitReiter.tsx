import { useQueries, useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, CopyPlus, Maximize2, Plus } from "lucide-react";
import { Fragment, useState } from "react";
import { useNavigate } from "react-router-dom";

import { leistungsverzeichnisApi, materialApi, usersApi, zeiterfassungApi } from "../../api/endpoints";
import { FilterChip } from "../../components/apple/FilterChip";
import { Karte } from "../../components/apple/Karte";
import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { Monogramm } from "../../components/apple/Monogramm";
import { VorgangStatusPille } from "../../components/VorgangStatusPille";
import type { AuftragDetail, EinsatzKurz, Zeiterfassung } from "../../types";
import { formatMenge } from "../../utils/format";
import { einsatzLink } from "../../utils/verknuepfung";
import { AuftragAnlagenKarte } from "./AuftragAnlagenKarte";
import { EinsatzTermin } from "./AuftragBausteine";
import { formatMinuten } from "./auftragDarstellung";

type Filter = "alle" | "offen" | "ohne_termin";

const istOffen = (e: EinsatzKurz) => !["abgeschlossen", "abgerechnet", "storniert"].includes(e.status);

function minuten(z: Zeiterfassung): number {
  if (!z.ende_at) return 0;
  return Math.max(0, Math.round((new Date(z.ende_at).getTime() - new Date(z.start_at).getTime()) / 60_000));
}

/** Gebuchte Arbeits- und Fahrzeit (wie die Auftragssumme), laufende Zeiten zählen erst nach dem Stopp. */
const zaehlt = (z: Zeiterfassung) => !!z.ende_at && (z.kategorie === "auftrag" || z.kategorie === "fahrzeit");

export interface ZeitJePerson {
  techniker_id: string;
  minuten: number;
}

/** Zeit je Person über alle geladenen Buchungen und der nicht abrechenbare Anteil. */
export function zeitAuswerten(buchungen: Zeiterfassung[]): { gesamt: number; jePerson: ZeitJePerson[]; nichtAbrechenbar: number } {
  const je = new Map<string, number>();
  let gesamt = 0;
  let nichtAbrechenbar = 0;
  for (const z of buchungen) {
    if (!zaehlt(z)) continue;
    const m = minuten(z);
    gesamt += m;
    if (!z.abrechenbar) nichtAbrechenbar += m;
    je.set(z.techniker_id, (je.get(z.techniker_id) ?? 0) + m);
  }
  const jePerson = [...je].map(([techniker_id, m]) => ({ techniker_id, minuten: m })).sort((a, b) => b.minuten - a.minuten);
  return { gesamt, jePerson, nichtAbrechenbar };
}

/** Zeitbuchungen je Kalendertag, mit den beteiligten Personen. */
export function zeitJeTag(buchungen: Zeiterfassung[]): { tag: string; minuten: number; personen: string[] }[] {
  const tage = new Map<string, { minuten: number; personen: Set<string> }>();
  for (const z of buchungen) {
    if (!zaehlt(z)) continue;
    const tag = new Date(z.start_at).toLocaleDateString("sv-SE");
    const eintrag = tage.get(tag) ?? { minuten: 0, personen: new Set<string>() };
    eintrag.minuten += minuten(z);
    eintrag.personen.add(z.techniker_id);
    tage.set(tag, eintrag);
  }
  return [...tage]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tag, e]) => ({ tag, minuten: e.minuten, personen: [...e.personen] }));
}

function tagText(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
}

function EinsatzAufgeklappt({
  auftragId,
  einsatz,
  buchungen,
  name,
  darfAnlegen,
}: {
  auftragId: string;
  einsatz: EinsatzKurz;
  buchungen: Zeiterfassung[] | undefined;
  name: (id: string) => string;
  darfAnlegen: boolean;
}) {
  const navigate = useNavigate();
  // Erst beim Aufklappen laden: je Einsatz zwei Requests wären für alle Einsätze auf einmal zu viel.
  const material = useQuery({ queryKey: ["material-verwendungen", einsatz.id], queryFn: () => materialApi.verwendungen(einsatz.id) });
  const lv = useQuery({ queryKey: ["lv-verwendungen", einsatz.id], queryFn: () => leistungsverzeichnisApi.verwendungen(einsatz.id) });
  const tage = zeitJeTag(buchungen ?? []);
  const taetigkeiten = [...new Set((buchungen ?? []).map((b) => b.taetigkeit?.trim()).filter((t): t is string => !!t))];
  const vorname = (id: string) => name(id).split(" ")[0];

  return (
    <div className="border-t-[0.5px] border-sep bg-fill/40">
      <div className="grid grid-cols-1 divide-sep md:grid-cols-3 md:divide-x-[0.5px]">
        <div className="px-5 py-3">
          <h4 className="mb-1.5 text-sekundaer font-semibold text-label2">Tätigkeiten</h4>
          {taetigkeiten.length === 0 ? (
            <p className="text-sekundaer text-label3">Keine Tätigkeiten erfasst.</p>
          ) : (
            <ul className="space-y-1 text-fliess text-label">
              {taetigkeiten.map((t) => (
                <li key={t} className="truncate">{t}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="px-5 py-3">
          <h4 className="mb-1.5 text-sekundaer font-semibold text-label2">Zeit {formatMinuten(einsatz.zeit_minuten)} Std.</h4>
          {!buchungen ? (
            <p className="text-sekundaer text-label3">Lädt…</p>
          ) : tage.length === 0 ? (
            <p className="text-sekundaer text-label3">Keine Zeit gebucht.</p>
          ) : (
            <ul className="space-y-1 text-fliess">
              {tage.map((t) => (
                <li key={t.tag} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-label">
                    {tagText(t.tag)} <span className="text-label3">{t.personen.map(vorname).join(", ")}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-label">{formatMinuten(t.minuten)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="px-5 py-3">
          <h4 className="mb-1.5 text-sekundaer font-semibold text-label2">Dazu erfasst</h4>
          {!material.data || !lv.data ? (
            <p className="text-sekundaer text-label3">Lädt…</p>
          ) : material.data.length === 0 && lv.data.length === 0 ? (
            <p className="text-sekundaer text-label3">Kein Material und keine Leistungen.</p>
          ) : (
            <ul className="space-y-1 text-fliess">
              {lv.data.map((p) => (
                <li key={p.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-label">{p.lv_bezeichnung}</span>
                  <span className="shrink-0 tabular-nums text-label2">{formatMenge(p.menge)} {p.lv_einheit}</span>
                </li>
              ))}
              {material.data.map((m) => (
                <li key={m.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-label">{m.material_bezeichnung}</span>
                  <span className="shrink-0 tabular-nums text-label2">{formatMenge(m.menge)} {m.material_einheit}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t-[0.5px] border-sep px-5 py-2.5">
        <button type="button" onClick={() => navigate(einsatzLink(auftragId, einsatz.id))} className="btn-ap">
          <Maximize2 size={14} strokeWidth={1.75} aria-hidden="true" />
          Einsatz öffnen
        </button>
        {darfAnlegen && (
          <button type="button" onClick={() => navigate(`/neu?auftrag_id=${auftragId}`)} className="btn-ap-ghost">
            <CopyPlus size={14} strokeWidth={1.75} aria-hidden="true" />
            Folgeeinsatz anlegen
          </button>
        )}
      </div>
    </div>
  );
}

/** Reiter "Arbeit" (Konzept 5.0): Einsätze als aufklappbare Tabelle, rechts Zeit im Auftrag und Anlagen. Eine
 * Sollzeit je Einsatz und der Arbeitsschein-Stand fehlen im Backend; die Spalten zeigen daher nur den Ist-Wert. */
export function AuftragArbeitReiter({ auftrag, darfAnlegen }: { auftrag: AuftragDetail; darfAnlegen: boolean }) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("alle");
  const [offen, setOffen] = useState<ReadonlySet<string>>(new Set());
  const einsaetze = auftrag.einsaetze ?? [];
  const sichtbar = einsaetze.filter((e) => !e.nur_kurz);

  const buchungen = useQueries({
    queries: sichtbar.map((e) => ({
      queryKey: ["zeiterfassung", "vorgang", e.id],
      queryFn: () => zeiterfassungApi.list(e.id),
    })),
  });
  const je = new Map(sichtbar.map((e, i) => [e.id, buchungen[i]?.data]));
  const alle = buchungen.flatMap((b) => b.data ?? []);
  const zeit = zeitAuswerten(alle);
  const { data: nutzer } = useQuery({ queryKey: ["users", "auswahl"], queryFn: usersApi.auswahl });
  const name = (id: string) => nutzer?.find((u) => u.id === id)?.name ?? "Mitarbeiter";

  const ohneTermin = einsaetze.filter((e) => istOffen(e) && !e.nur_kurz && !e.naechster_termin_start);
  const liste = filter === "offen" ? einsaetze.filter(istOffen) : filter === "ohne_termin" ? ohneTermin : einsaetze;
  const umschalten = (id: string) =>
    setOffen((alt) => {
      const neu = new Set(alt);
      if (neu.has(id)) neu.delete(id);
      else neu.add(id);
      return neu;
    });

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip label="Alle" anzahl={einsaetze.length} aktiv={filter === "alle"} onClick={() => setFilter("alle")} />
          <FilterChip label="Offen" anzahl={einsaetze.filter(istOffen).length} aktiv={filter === "offen"} onClick={() => setFilter(filter === "offen" ? "alle" : "offen")} />
          <FilterChip
            label="Ohne Termin"
            anzahl={ohneTermin.length}
            status={ohneTermin.length > 0 ? "fehlt" : undefined}
            aktiv={filter === "ohne_termin"}
            onClick={() => setFilter(filter === "ohne_termin" ? "alle" : "ohne_termin")}
          />
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={() => navigate("/dispo")} className="btn-ap">
              <CalendarDays size={14} strokeWidth={1.75} aria-hidden="true" />
              In Dispo planen
            </button>
            {darfAnlegen && (
              <button type="button" onClick={() => navigate(`/neu?auftrag_id=${auftrag.id}`)} className="btn-ap">
                <Plus size={14} strokeWidth={2} aria-hidden="true" />
                Einsatz
              </button>
            )}
          </span>
        </div>

        <div className="card-ap overflow-hidden">
          {liste.length === 0 ? (
            <p className="px-4 py-6 text-center text-fliess text-label2">
              {einsaetze.length === 0 ? "Noch kein Einsatz angelegt." : "Keine Einsätze für diesen Filter."}
            </p>
          ) : (
            <table className="w-full text-left text-fliess">
              <thead>
                <tr className="text-sekundaer text-label3">
                  <th scope="col" className="w-8" />
                  <th scope="col" className="py-2.5 font-medium">Einsatz</th>
                  <th scope="col" className="py-2.5 font-medium">Wer</th>
                  <th scope="col" className="py-2.5 font-medium">Termin</th>
                  <th scope="col" className="py-2.5 text-right font-medium">Zeit</th>
                  <th scope="col" className="py-2.5 pr-4 pl-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {liste.map((e) => {
                  const aufgeklappt = offen.has(e.id);
                  return (
                    <Fragment key={e.id}>
                      <tr className={`border-t-[0.5px] border-sep ${aufgeklappt ? "bg-fill/40" : ""}`}>
                        <td className="pl-2">
                          {!e.nur_kurz && (
                            <button
                              type="button"
                              aria-expanded={aufgeklappt}
                              aria-label={`${e.vorgangsnummer} ${aufgeklappt ? "zuklappen" : "aufklappen"}`}
                              onClick={() => umschalten(e.id)}
                              className="rounded-full p-1 text-label3 hover:bg-fill hover:text-label"
                            >
                              <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className={`transition-transform ${aufgeklappt ? "rotate-90" : ""}`} />
                            </button>
                          )}
                        </td>
                        <td className="max-w-0 py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() => (e.nur_kurz ? undefined : umschalten(e.id))}
                            className="flex w-full min-w-0 items-baseline gap-2 text-left"
                          >
                            <span className="shrink-0 text-sekundaer text-label3 tabular-nums">{e.vorgangsnummer}</span>
                            <span className="truncate font-semibold text-label">{e.titel}</span>
                          </button>
                        </td>
                        <td className="py-2.5 pr-3">{e.zugewiesener_name ? <Monogramm name={e.zugewiesener_name} groesse={26} ringKlasse="ring-card" /> : <span className="text-label3">–</span>}</td>
                        <td className="py-2.5 pr-3 text-sekundaer whitespace-nowrap">
                          <EinsatzTermin einsatz={e} />
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-label">{e.zeit_minuten > 0 ? formatMinuten(e.zeit_minuten) : "–"}</td>
                        <td className="py-2.5 pr-4 pl-4">
                          <span className="flex items-center gap-1.5">
                            {e.laeuft && <LaeuftPille />}
                            <VorgangStatusPille status={e.status} />
                          </span>
                        </td>
                      </tr>
                      {aufgeklappt && (
                        <tr>
                          <td colSpan={6} className="p-0">
                            <EinsatzAufgeklappt auftragId={auftrag.id} einsatz={e} buchungen={je.get(e.id)} name={name} darfAnlegen={darfAnlegen} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="min-w-0 space-y-4 xl:sticky xl:top-5">
        <Karte titel="Zeit im Auftrag">
          <p className="text-fliess text-label2">
            <span className="text-[26px] leading-8 font-semibold text-label tabular-nums">{formatMinuten(auftrag.summen?.zeit_minuten ?? zeit.gesamt)}</span> Std. erfasst
          </p>
          {zeit.jePerson.length > 0 && (
            <ul className="mt-3 divide-y-[0.5px] divide-sep">
              {zeit.jePerson.map((p) => (
                <li key={p.techniker_id} className="flex items-center gap-2.5 py-2 text-fliess">
                  <Monogramm name={name(p.techniker_id)} groesse={24} ringKlasse="ring-card" />
                  <span className="min-w-0 flex-1 truncate text-label">{name(p.techniker_id)}</span>
                  <span className="tabular-nums text-label">{formatMinuten(p.minuten)}</span>
                </li>
              ))}
            </ul>
          )}
          {zeit.nichtAbrechenbar > 0 && (
            <p className="mt-2 flex justify-between border-t-[0.5px] border-sep pt-2 text-fliess text-label2">
              <span>davon nicht abrechenbar</span>
              <span className="tabular-nums">{formatMinuten(zeit.nichtAbrechenbar)}</span>
            </p>
          )}
        </Karte>
        <Karte>
          <AuftragAnlagenKarte auftragId={auftrag.id} />
        </Karte>
      </div>
    </div>
  );
}
