import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, CheckCircle, CheckSquare, Clock, Euro, FilePlus, FileText, Flag, Layers, Send, Tag, Trash2, Truck, UserPlus, X, type LucideIcon } from "lucide-react";
import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";

import { partnerApi, usersApi } from "../../../api/endpoints";
import { projektAkteApi, type AktivitaetEintrag, type BrauchtDichEintrag, type ProjektMitglied, type ProjektUebersicht } from "../../../api/projektAkte";
import { EckdatenKachel } from "../../../components/apple/EckdatenKachel";
import { SymbolKachel } from "../../../components/apple/SymbolKachel";
import { Karte } from "../../../components/apple/Karte";
import { Monogramm } from "../../../components/apple/Monogramm";
import { Select } from "../../../components/apple/Select";
import { Sheet } from "../../../components/apple/Sheet";
import { StatusPille } from "../../../components/apple/StatusPille";
import { SearchableSelect } from "../../../components/SearchableSelect";
import { SkeletonList } from "../../../components/Skeleton";
import { useAuth } from "../../../context/AuthContext";
import type { Projekt } from "../../../types";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken } from "../../../utils/verknuepfung";
import { datumKurz, datumLang, geld } from "./akteDarstellung";
import { ProjektWeiteres } from "./ProjektWeiteres";
import type { AkteReiter } from "./akteDarstellung";

const BRAUCHT_ICON: Record<BrauchtDichEintrag["art"], LucideIcon> = {
  behinderung: AlertTriangle,
  etikett: Tag,
  meilenstein_ueberfaellig: Clock,
  angebot_offen: FileText,
  budget_ueberschritten: Euro,
};
/** Etiketten-Einträge tragen den Etikettnamen vor dem " · " im Untertitel: Symbol nach der Art des Etiketts. */
const ETIKETT_ICONS: [RegExp, LucideIcon][] = [
  [/behinder/i, AlertTriangle],
  [/liefer/i, Truck],
  [/nachtrag/i, FilePlus],
  [/abnahme|gewährleist/i, CheckCircle],
  [/überfällig|frist/i, Clock],
];
function brauchtIcon(b: BrauchtDichEintrag): LucideIcon {
  if (b.art === "etikett") {
    const name = (b.untertitel ?? "").split(" · ")[0];
    return ETIKETT_ICONS.find(([muster]) => muster.test(name))?.[1] ?? BRAUCHT_ICON.etikett;
  }
  return BRAUCHT_ICON[b.art] ?? CalendarClock;
}
const MEILENSTEIN_PUNKT: Record<string, string> = {
  erreicht: "bg-st-erledigt-dot",
  laeuft: "bg-st-arbeit-dot",
  offen: "bg-fill2",
  ueberfaellig: "bg-st-fehlt-dot",
};
const MEILENSTEIN_TEXT: Record<string, string> = { erreicht: "erreicht", laeuft: "läuft", offen: "", ueberfaellig: "überfällig" };

const AKTIVITAET_FILTER: { wert: AktivitaetEintrag["art"] | "alle"; label: string }[] = [
  { wert: "alle", label: "Alle" },
  { wert: "kommentar", label: "Kommentare" },
  { wert: "auftrag_verlauf", label: "Aufträge" },
  { wert: "datei", label: "Dateien" },
  { wert: "karte_erledigt", label: "Karten" },
  { wert: "bautagebuch", label: "Bautagebuch" },
];

/** Erklärzeile plus Balken: EckdatenKachel zeigt `extra` statt `zweiteZeile`, beides zugleich muss also hier hinein. */
function ZeileMitBalken({ text, anteil, klasse }: { text: string; anteil: number | null; klasse: string }) {
  return (
    <>
      <div className="mt-0.5 truncate text-meta text-label3">{text}</div>
      {anteil != null && (
        <div aria-hidden="true" className="mt-2 h-[5px] overflow-hidden rounded-[9px] bg-fill2">
          <div className={`h-full rounded-[9px] ${klasse}`} style={{ width: `${anteil}%` }} />
        </div>
      )}
    </>
  );
}

function zeitText(iso: string): string {
  const d = new Date(iso);
  const heute = new Date();
  const gleich = d.toDateString() === heute.toDateString();
  return gleich ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
}

function TeamHinzufuegenSheet({ projektId, onClose }: { projektId: string; onClose: () => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const [art, setArt] = useState<"user" | "partner">("user");
  const [wahl, setWahl] = useState("");
  const [rolle, setRolle] = useState("");
  const { data: users } = useQuery({ queryKey: ["users", "auswahl"], queryFn: () => usersApi.auswahl() });
  const { data: partner } = useQuery({ queryKey: ["partner", "alle"], queryFn: () => partnerApi.list(), enabled: art === "partner" });
  const hinzufuegen = useMutation({
    mutationFn: () => projektAkteApi.teamHinzufuegen(projektId, { ...(art === "user" ? { user_id: wahl } : { partner_id: wahl }), rolle: rolle.trim() || undefined }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projektId] });
      void queryClient.invalidateQueries({ queryKey: ["projekt-team", projektId] });
      onClose();
    },
  });
  const optionen = art === "user" ? (users ?? []).map((u) => ({ value: u.id, label: u.name })) : (partner ?? []).map((p) => ({ value: p.id, label: p.name }));
  return (
    <Sheet
      offen
      onClose={onClose}
      titel="Zum Team hinzufügen"
      links={<button type="button" onClick={onClose} className="btn-ap-ghost">Abbrechen</button>}
      rechts={
        <button type="button" disabled={!wahl || hinzufuegen.isPending} onClick={() => hinzufuegen.mutate()} className="btn-ap-primary">
          Hinzufügen
        </button>
      }
    >
      <div className="space-y-3 p-4">
        <div>
          <label htmlFor={`${uid}-art`} className="mb-1.5 block text-meta font-bold text-label3">Art</label>
          <Select id={`${uid}-art`} value={art} onChange={(e) => { setArt(e.target.value as "user" | "partner"); setWahl(""); }}>
            <option value="user">Mitarbeiter</option>
            <option value="partner">Partner</option>
          </Select>
        </div>
        <div>
          <label htmlFor={`${uid}-wahl`} className="mb-1.5 block text-meta font-bold text-label3">Person / Partner</label>
          <SearchableSelect id={`${uid}-wahl`} value={wahl} onChange={setWahl} placeholder="Auswählen…" options={optionen} />
        </div>
        <div>
          <label htmlFor={`${uid}-rolle`} className="mb-1.5 block text-meta font-bold text-label3">Rolle</label>
          <input id={`${uid}-rolle`} value={rolle} onChange={(e) => setRolle(e.target.value)} placeholder="z. B. Techniker, Bauleitung" className="field-ap" />
        </div>
      </div>
    </Sheet>
  );
}

function TeamKarte({ team, projektId, darfBearbeiten }: { team: ProjektMitglied[]; projektId: string; darfBearbeiten: boolean }) {
  const queryClient = useQueryClient();
  const [offen, setOffen] = useState(false);
  const entfernen = useMutation({
    mutationFn: (mid: string) => projektAkteApi.teamEntfernen(projektId, mid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projektId] }),
  });
  return (
    <Karte
      titel="Team"
      aktion={
        darfBearbeiten ? (
          <button type="button" aria-label="Zum Team hinzufügen" onClick={() => setOffen(true)} className="btn-ap-toolbar">
            <UserPlus size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : undefined
      }
    >
      {team.length === 0 ? (
        <p className="text-fliess text-label2">Noch niemand im Team.</p>
      ) : (
        <ul className="space-y-2">
          {team.map((m, i) => (
            <li key={`${m.art}-${m.id ?? m.user_id ?? m.name}-${i}`} className="flex items-center gap-2.5">
              <Monogramm name={m.name} groesse={30} ringKlasse="ring-card" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-fliess font-medium text-label">{m.name}</p>
                <p className="truncate text-meta text-label2">
                  {m.ist_projektleitung ? "Projektleitung" : m.art === "kontakt" ? "Kontakt vor Ort" : m.art === "partner" ? `Partner${m.rolle ? ` · ${m.rolle}` : ""}` : (m.rolle ?? "")}
                </p>
              </div>
              {m.stunden_woche != null && m.art !== "kontakt" && (
                <span className="text-sekundaer text-label2">{m.stunden_woche.toLocaleString("de-DE", { maximumFractionDigits: 1 })} Std. diese Woche</span>
              )}
              {darfBearbeiten && m.id && m.art !== "kontakt" && (
                <button type="button" aria-label={`${m.name} aus dem Team entfernen`} onClick={() => entfernen.mutate(m.id!)} className="rounded-md p-1 text-label3 hover:text-st-fehlt">
                  <X size={13} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {offen && <TeamHinzufuegenSheet projektId={projektId} onClose={() => setOffen(false)} />}
    </Karte>
  );
}

/** Projektverlauf mit Kommentarfeld; in der Schnellansicht ohne Filter und mit Sprung in die Akte (`onAlle`). */
export function AktivitaetKarte({
  projektId,
  darfKommentieren,
  kommentarFokus = false,
  onAlle,
}: {
  projektId: string;
  darfKommentieren: boolean;
  kommentarFokus?: boolean;
  onAlle?: () => void;
}) {
  const queryClient = useQueryClient();
  const { currentUser, hatRecht } = useAuth();
  const darfAlleLoeschen = hatRecht("projekte", "bearbeiten");
  const navigate = useNavigate();
  const uid = useId();
  const [filter, setFilter] = useState<AktivitaetEintrag["art"] | "alle">("alle");
  const [text, setText] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["projekt-aktivitaet", projektId], queryFn: () => projektAkteApi.aktivitaet(projektId, 20) });
  const senden = useMutation({
    mutationFn: () => projektAkteApi.kommentarAnlegen(projektId, text.trim()),
    onSuccess: () => {
      setText("");
      void queryClient.invalidateQueries({ queryKey: ["projekt-aktivitaet", projektId] });
    },
  });
  const loeschen = useMutation({
    mutationFn: (kid: string) => projektAkteApi.kommentarLoeschen(projektId, kid),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["projekt-aktivitaet", projektId] }),
  });
  const eintraege = (data ?? []).filter((e) => filter === "alle" || e.art === filter);
  return (
    <Karte
      titel="Aktuell im Projekt"
      aktion={
        onAlle ? (
          <button type="button" onClick={onAlle} className="btn-ap-ghost">Projekt öffnen</button>
        ) : (
        <>
          <label htmlFor={`${uid}-filter`} className="sr-only">Aktivität filtern</label>
          <Select id={`${uid}-filter`} groesse="kompakt" className="w-auto" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            {AKTIVITAET_FILTER.map((f) => (
              <option key={f.wert} value={f.wert}>{f.label}</option>
            ))}
          </Select>
        </>
        )
      }
    >
      {isLoading ? (
        <SkeletonList count={3} />
      ) : eintraege.length === 0 ? (
        <p className="text-fliess text-label2">Noch keine Aktivität.</p>
      ) : (
        <ul className="space-y-3">
          {eintraege.map((e, i) => (
            <li key={`${e.zeit}-${i}`} className="text-fliess">
              <div className="flex items-baseline justify-between gap-2">
                <p className="min-w-0 text-label">
                  {e.link ? (
                    <button type="button" onClick={() => navigate(e.link!)} className="link-fein text-left font-medium">{e.titel}</button>
                  ) : (
                    <span className="font-medium">{e.titel}</span>
                  )}
                  {e.autor_name && <span className="text-label2"> · {e.autor_name}</span>}
                  {e.auftragsnummer && <span className="ml-1.5 rounded-[6px] bg-fill px-1.5 text-meta text-label2">{e.auftragsnummer}</span>}
                </p>
                <span className="flex shrink-0 items-center gap-1.5 text-meta text-label3">
                  {zeitText(e.zeit)}
                  {e.art === "kommentar" && e.id && (darfAlleLoeschen || (!!currentUser && e.autor_id === currentUser.id)) && (
                    <button
                      type="button"
                      aria-label="Kommentar löschen"
                      disabled={loeschen.isPending}
                      onClick={() => loeschen.mutate(e.id!)}
                      className="rounded-[6px] p-1 text-label3 hover:bg-fill hover:text-label"
                    >
                      <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </span>
              </div>
              {e.text && <p className="mt-1 rounded-[10px] bg-fill px-3 py-2 text-label">{e.text}</p>}
            </li>
          ))}
        </ul>
      )}
      {darfKommentieren && (
        <form
          className="mt-3 flex items-center gap-2 border-t-[0.5px] border-sep pt-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (text.trim() && !senden.isPending) senden.mutate();
          }}
        >
          <label htmlFor={`${uid}-kommentar`} className="sr-only">Kommentar zum Projekt</label>
          <input id={`${uid}-kommentar`} autoFocus={kommentarFokus} value={text} onChange={(e) => setText(e.target.value)} placeholder="Kommentar zum Projekt…" className="field-ap flex-1" />
          <button type="submit" aria-label="Kommentar senden" disabled={!text.trim() || senden.isPending} className="btn-ap-toolbar">
            <Send size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </form>
      )}
    </Karte>
  );
}

/** Vier Eckdaten der Übersicht; kompakt (Schnellansicht) zweispaltig und mit Fortschritt statt Aufträgen. */
export function ProjektEckdaten({ u, kompakt = false }: { u: ProjektUebersicht; kompakt?: boolean }) {
  const einsatzAnteil = u.einsaetze.gesamt > 0 ? Math.round((u.einsaetze.erledigt / u.einsaetze.gesamt) * 100) : 0;
  const budgetProzent = u.budget?.prozent ?? null;
  // Wie in der Projektliste bleibt ein überfälliger Meilenstein der nächste, bis er erreicht ist.
  const ueberfaellig = u.naechster_meilenstein ? null : u.meilensteine.find((m) => m.status === "ueberfaellig" && m.datum);
  return (
    <div className={`grid grid-cols-2 gap-2.5 ${kompakt ? "" : "xl:grid-cols-4"}`}>
      {kompakt ? (
        <EckdatenKachel
          icon={Layers}
          label="Fortschritt"
          wert={`${einsatzAnteil} %`}
          extra={<ZeileMitBalken text={`${u.einsaetze.erledigt} von ${u.einsaetze.gesamt} Einsätzen erledigt`} anteil={einsatzAnteil} klasse="bg-tint-solid" />}
        />
      ) : (
        <EckdatenKachel
          icon={Layers}
          label="Aufträge"
          wert={<span>{u.auftraege.fertig} <span className="text-sekundaer font-normal text-label2">von {u.auftraege.gesamt} fertig</span></span>}
          extra={<ZeileMitBalken text={`${u.einsaetze.erledigt} von ${u.einsaetze.gesamt} Einsätzen erledigt`} anteil={einsatzAnteil} klasse="bg-st-erledigt-dot" />}
        />
      )}
      {u.budget && (
        <EckdatenKachel
          icon={Euro}
          label={kompakt ? "Kosten / Plan" : "Budget"}
          wert={<span>{geld(u.budget.kosten_ist)} {!kompakt && <span className="text-sekundaer font-normal text-label2">Kosten</span>}</span>}
          extra={<ZeileMitBalken text={`von ${geld(u.budget.kosten_plan)}${kompakt ? "" : " Plan"}${budgetProzent != null ? ` (${Math.round(budgetProzent)} %)` : ""}`} anteil={budgetProzent != null ? Math.min(100, budgetProzent) : null} klasse="bg-tint-solid" />}
        />
      )}
      <EckdatenKachel
        icon={Flag}
        label="Nächster Meilenstein"
        wert={
          u.naechster_meilenstein ? (
            datumLang(u.naechster_meilenstein.datum).slice(0, 6)
          ) : ueberfaellig?.datum ? (
            <span className="text-st-fehlt">{datumLang(ueberfaellig.datum).slice(0, 6)}</span>
          ) : (
            "–"
          )
        }
        zweiteZeile={
          u.naechster_meilenstein
            ? `${u.naechster_meilenstein.titel} · in ${u.naechster_meilenstein.tage_bis} Tagen`
            : ueberfaellig
              ? `${ueberfaellig.titel} · überfällig`
              : "kein Meilenstein geplant"
        }
      />
      <EckdatenKachel
        icon={CheckSquare}
        label="Offene Aufgaben"
        wert={
          <span>
            {u.aufgaben.offen}
            {u.aufgaben.ueberfaellig > 0 && <span className="text-sekundaer font-semibold text-st-fehlt"> · {u.aufgaben.ueberfaellig} überfällig</span>}
          </span>
        }
        zweiteZeile={`auf ${u.aufgaben.boards} ${u.aufgaben.boards === 1 ? "Board" : "Boards"}`}
      />
    </div>
  );
}

export function BrauchtDichKarte({ eintraege }: { eintraege: BrauchtDichEintrag[] }) {
  const navigate = useNavigate();
  return (
    <Karte titel="Braucht dich" aktion={<span className="rounded-[var(--radius-ap-pill)] bg-fill px-2 text-meta font-medium text-label2">{eintraege.length}</span>}>
      {eintraege.length === 0 ? (
        <p className="text-fliess text-label2">Nichts offen, das dich braucht.</p>
      ) : (
        <ul className="space-y-3">
          {eintraege.map((b, i) => {
            const inhalt = (
              <>
                <SymbolKachel icon={brauchtIcon(b)} groesse={32} />
                <span className="min-w-0">
                  <span className="block text-fliess font-medium text-label">{b.titel}</span>
                  {b.untertitel && <span className="block text-sekundaer text-label2">{b.untertitel}</span>}
                </span>
              </>
            );
            return (
              <li key={i}>
                {b.link ? (
                  <button type="button" onClick={() => navigate(b.link!)} className="flex w-full items-start gap-2.5 rounded-[10px] text-left hover:bg-fill">{inhalt}</button>
                ) : (
                  <div className="flex items-start gap-2.5">{inhalt}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Karte>
  );
}

export function MeilensteinListe({ meilensteine }: { meilensteine: ProjektUebersicht["meilensteine"] }) {
  if (meilensteine.length === 0) return <p className="text-fliess text-label2">Keine Meilensteine im Zeitplan.</p>;
  return (
    <ul className="space-y-2">
      {meilensteine.map((m) => (
        <li key={m.id} className="flex items-center gap-2.5 text-fliess">
          <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rotate-45 ${MEILENSTEIN_PUNKT[m.status]}`} />
          <span className="min-w-0 flex-1 truncate text-label">{m.titel}</span>
          <span className="tabular-nums text-label2">{datumKurz(m.datum)}</span>
          <span className={`w-16 shrink-0 text-right text-sekundaer ${m.status === "ueberfaellig" ? "text-st-fehlt" : "text-label2"}`}>{MEILENSTEIN_TEXT[m.status]}</span>
        </li>
      ))}
    </ul>
  );
}

export function UebersichtReiter({ projekt, onReiter }: { projekt: Projekt; onReiter: (r: AkteReiter) => void }) {
  const navigate = useNavigate();
  const { hatRecht } = useAuth();
  const { data: u, isLoading } = useQuery({ queryKey: ["projekt-uebersicht", projekt.id], queryFn: () => projektAkteApi.uebersicht(projekt.id) });
  const { data: auftraege } = useQuery({ queryKey: ["projekt-auftraege", projekt.id], queryFn: () => projektAkteApi.auftraege(projekt.id) });

  if (isLoading || !u) return <SkeletonList count={4} />;

  const darfBearbeiten = hatRecht("projekte", "bearbeiten");

  return (
    <div>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
        <div className="min-w-0 space-y-4">
          <ProjektEckdaten u={u} />

          <Karte titel="Aufträge" aktion={<button type="button" onClick={() => onReiter("auftraege")} className="btn-ap-ghost">Alle {u.auftraege.gesamt}</button>}>
            {!auftraege ? (
              <SkeletonList count={3} />
            ) : auftraege.auftraege.length === 0 ? (
              <p className="text-fliess text-label2">Noch keine Aufträge im Projekt.</p>
            ) : (
              <ul className="divide-y-[0.5px] divide-sep">
                {auftraege.auftraege.slice(0, 5).map((a) => {
                  const anteil = (a.einsaetze_gesamt ?? 0) > 0 ? ((a.einsaetze_erledigt ?? 0) / a.einsaetze_gesamt!) * 100 : 0;
                  return (
                    <li key={a.id}>
                      <button type="button" onClick={() => navigate(`/auftraege/${a.id}`)} className="flex w-full items-center gap-3 py-2 text-left text-fliess hover:bg-fill">
                        <span className="w-16 shrink-0 tabular-nums text-label2">{a.auftragsnummer}</span>
                        <span className="min-w-0 flex-1 truncate text-label">{a.titel}</span>
                        <span className="hidden shrink-0 text-sekundaer text-label2 md:inline">{a.einsaetze_erledigt ?? 0} / {a.einsaetze_gesamt ?? 0} Einsätze</span>
                        <span aria-hidden="true" className="hidden h-[5px] w-[72px] shrink-0 overflow-hidden rounded-[9px] bg-fill2 md:block"><span className="block h-full rounded-[9px] bg-tint-solid" style={{ width: `${anteil}%` }} /></span>
                        <span className="w-20 shrink-0 text-right tabular-nums text-label">{geld(a.auftragswert)}</span>
                        <span className="w-24 shrink-0 text-right"><StatusPille status={auftragStatusZuToken(a.status)} label={AUFTRAG_STATUS_LABEL[a.status] ?? a.status} /></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Karte>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Karte titel="Meilensteine" aktion={<button type="button" onClick={() => onReiter("plan")} className="btn-ap-ghost">Plan</button>}>
              <MeilensteinListe meilensteine={u.meilensteine} />
            </Karte>
            <TeamKarte team={u.team} projektId={projekt.id} darfBearbeiten={darfBearbeiten} />
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <BrauchtDichKarte eintraege={u.braucht_dich} />
          <AktivitaetKarte projektId={projekt.id} darfKommentieren={darfBearbeiten} />
        </div>
      </div>
      <ProjektWeiteres projekt={projekt} />
    </div>
  );
}
