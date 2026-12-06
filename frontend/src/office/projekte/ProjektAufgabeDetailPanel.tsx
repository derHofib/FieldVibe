import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronLeft, ExternalLink, Link2, MapPin, Plus, Trash2, Users, X } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  anlagenApi,
  auftraegeApi,
  kundenApi,
  projektAufgabenApi,
  standorteApi,
  usersApi,
  vorgaengeApi,
} from "../../api/endpoints";
import { SearchableSelect } from "../../components/SearchableSelect";
import { SymbolKachel, type KachelFarbe } from "../../components/apple/SymbolKachel";
import type { ChecklistenPunkt, ProjektAufgabe, ProjektAufgabePrioritaet, ProjektSpalte } from "../../types";
import { useAuth } from "../../context/AuthContext";
import { Select } from "../../components/apple/Select";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { AktionsMenue } from "../../components/AktionsMenue";
import { istOfficeHost } from "../hostname";
import { AufgabeGehoertZu } from "./AufgabeGehoertZu";
import type { BoardEtikett } from "../../api/projektAkte";
import { ETIKETT_PILLE_KLASSE } from "./akte/akteDarstellung";

const PRIORITAET_OPTIONEN: { wert: ProjektAufgabePrioritaet; label: string }[] = [
  { wert: "niedrig", label: "Niedrig" },
  { wert: "mittel", label: "Mittel" },
  { wert: "hoch", label: "Hoch" },
];

const PRIORITAET_AKTIV_KLASSE: Record<ProjektAufgabePrioritaet, string> = {
  niedrig: "bg-card text-label shadow-[0_1px_3px_rgba(0,0,0,.12)]",
  mittel: "bg-card text-st-arbeit shadow-[0_1px_3px_rgba(0,0,0,.12)]",
  hoch: "bg-card text-st-fehlt shadow-[0_1px_3px_rgba(0,0,0,.12)]",
};

/** Kompakte Verknuepfungszeile fuer Vorgang/Anlage/Kunde/Standort -- zeigt
 * entweder die gewaehlte Verknuepfung als Chip (mit Klick zum Navigieren)
 * oder eine SearchableSelect zum Aendern. Rein referenziell, kein
 * Status-Sync in irgendeine Richtung. */
function VerknuepfungsZeile({
  icon: Icon,
  farbe,
  label,
  anzeige,
  onEntfernen,
  route,
  navigate,
  suchOptionen,
  onWaehlen,
  platzhalter,
  extraAktion,
}: {
  icon: typeof Link2;
  farbe: KachelFarbe;
  label: string;
  anzeige: string | null | undefined;
  onEntfernen: () => void;
  route: string | null;
  navigate: (route: string) => void;
  suchOptionen: { value: string; label: string }[];
  onWaehlen: (id: string) => void;
  platzhalter: string;
  extraAktion?: ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-meta font-bold text-label3">{label}</label>
      {anzeige ? (
        <div className="flex items-center gap-2.5 rounded-md bg-fill px-2.5 py-2">
          <SymbolKachel icon={Icon} farbe={farbe} groesse={26} />
          <button
            onClick={() => route && navigate(route)}
            disabled={!route}
            className="min-w-0 flex-1 truncate text-left text-sekundaer font-bold text-label"
          >
            {anzeige}
          </button>
          <button
            onClick={onEntfernen}
            title="Verknüpfung entfernen"
            className="shrink-0 rounded-md p-1 text-label3 hover:bg-card"
          >
            <X size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          <SearchableSelect value="" onChange={onWaehlen} placeholder={platzhalter} options={suchOptionen} />
          {extraAktion}
        </>
      )}
    </div>
  );
}

/** Neu-Anlage (aufgabe=null) und Bearbeiten teilen sich dieses Panel --
 * unterscheiden sich nur im Titel/Speichern-Verhalten und darin, dass beim
 * Bearbeiten zusaetzlich "Loeschen" und (fuer eigenstaendige Aufgaben) die
 * Unteraufgaben-Liste erscheinen. projektId fehlt -> private Aufgabe (kein
 * Kanban-Board, keine Spalte -- siehe app/models/projekt.py).
 *
 * Standard ist das ueberlagernde Panel (Kanban-Board). `eingebettet` rendert
 * dieselben Felder als Flaeche in einer Seite (Split in "Meine Aufgaben",
 * Ganze Seite) mit "Zurueck"/"Ganze Seite" im Kopf. */
export function ProjektAufgabeDetailPanel({
  projektId,
  spalten,
  aufgabe,
  vorbelegteSpalteId,
  vorbelegteElternId,
  vorbelegterVorgangId,
  vorbelegterAuftragId,
  boardId,
  boardEtiketten,
  eingebettet = false,
  ganzeSeite = false,
  onGanzeSeite,
  onClose,
}: {
  projektId?: string;
  spalten: ProjektSpalte[];
  aufgabe: ProjektAufgabe | null;
  vorbelegteSpalteId?: string;
  vorbelegteElternId?: string;
  /** Neu-Anlage aus Vorgang bzw. Auftrag: der Bezug ist schon gesetzt. */
  vorbelegterVorgangId?: string;
  vorbelegterAuftragId?: string;
  /** Kanban-Board der Projektakte: Neu-Anlage landet darauf, Etiketten stammen von dort. */
  boardId?: string;
  boardEtiketten?: BoardEtikett[];
  eingebettet?: boolean;
  /** Ganze Seite: Rücksprung und Seitentitel liegen im DetailKopf der Seite, hier bleibt nur das Formular. */
  ganzeSeite?: boolean;
  /** Nur eingebettet: zeigt "Ganze Seite" im Kopf. */
  onGanzeSeite?: () => void;
  onClose: () => void;
}) {
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const istNeu = aufgabe === null;
  const istPrivat = !projektId;
  const istEigenstaendig = !(aufgabe?.eltern_aufgabe_id ?? vorbelegteElternId);

  const [titel, setTitel] = useState(aufgabe?.titel ?? "");
  const [beschreibung, setBeschreibung] = useState(aufgabe?.beschreibung ?? "");
  const [spalteId, setSpalteId] = useState(aufgabe?.spalte_id ?? vorbelegteSpalteId ?? spalten[0]?.id ?? "");
  const [faelligkeitAm, setFaelligkeitAm] = useState(aufgabe?.faelligkeit_am ?? "");
  const [prioritaet, setPrioritaet] = useState<ProjektAufgabePrioritaet>(aufgabe?.prioritaet ?? "mittel");
  const [zugewiesenAn, setZugewiesenAn] = useState(aufgabe?.zugewiesen_an ?? "");
  const [erledigt, setErledigt] = useState(!!aufgabe?.erledigt_am);
  const [vorgangId, setVorgangId] = useState(aufgabe?.vorgang_id ?? vorbelegterVorgangId ?? "");
  const [auftragId, setAuftragId] = useState(aufgabe?.auftrag_id ?? vorbelegterAuftragId ?? "");
  const [anlageId, setAnlageId] = useState(aufgabe?.anlage_id ?? "");
  const [kundeId, setKundeId] = useState(aufgabe?.kunde_id ?? "");
  const [standortId, setStandortId] = useState(aufgabe?.standort_id ?? "");
  const [checkliste, setCheckliste] = useState<ChecklistenPunkt[]>(aufgabe?.checkliste ?? []);
  const [etikettIds, setEtikettIds] = useState<string[]>(aufgabe?.etiketten ?? []);
  const [neuerPunkt, setNeuerPunkt] = useState("");
  const [neueUnteraufgabe, setNeueUnteraufgabe] = useState("");

  const { hatRecht } = useAuth();
  const { data: users } = useQuery({ queryKey: ["users", "auswahl"], queryFn: () => usersApi.auswahl(), enabled: hatRecht("mitarbeiterverwaltung", "sehen") });
  const { data: alleVorgaenge } = useQuery({ queryKey: ["vorgaenge-alle"], queryFn: () => vorgaengeApi.list() });
  const { data: alleKunden } = useQuery({ queryKey: ["kunden-alle"], queryFn: () => kundenApi.list() });
  const { data: alleAnlagen } = useQuery({ queryKey: ["anlagen-alle"], queryFn: () => anlagenApi.list() });
  const { data: alleStandorte } = useQuery({ queryKey: ["standorte-alle"], queryFn: () => standorteApi.list() });
  // Aufträge sieht nur, wer projekte/sehen hat; ohne das Recht bleibt die Suche auf Vorgänge beschränkt.
  const darfAuftraegeSehen = hatRecht("projekte", "sehen");
  const { data: alleAuftraege } = useQuery({
    queryKey: ["auftraege-alle"],
    queryFn: () => auftraegeApi.list(),
    enabled: darfAuftraegeSehen,
  });
  const { data: unteraufgaben } = useQuery({
    queryKey: ["projekt-aufgaben", "unteraufgaben", aufgabe?.id],
    queryFn: () => projektAufgabenApi.list({ eltern_aufgabe_id: aufgabe!.id }),
    enabled: !istNeu && istEigenstaendig,
  });

  const kundeAnzeige =
    kundeId === aufgabe?.kunde_id ? aufgabe?.kunde_name : alleKunden?.find((k) => k.id === kundeId)?.name;
  const anlageAnzeige =
    anlageId === aufgabe?.anlage_id
      ? aufgabe?.anlage_name
      : alleAnlagen?.find((a) => a.id === anlageId)?.bezeichnung;
  const standortAnzeige =
    standortId === aufgabe?.standort_id
      ? aufgabe?.standort_name
      : alleStandorte?.find((s) => s.id === standortId)?.bezeichnung;
  const projektLinksAktiv = istOfficeHost() && darfAuftraegeSehen;

  const invalidateBoard = () => {
    queryClient.invalidateQueries({ queryKey: ["projekt-aufgaben"] });
  };

  const speichern = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () => {
      const body = {
        spalte_id: istPrivat ? undefined : spalteId || undefined,
        titel,
        beschreibung: beschreibung || undefined,
        faelligkeit_am: faelligkeitAm || null,
        prioritaet,
        zugewiesen_an: zugewiesenAn || null,
        erledigt,
        vorgang_id: vorgangId || null,
        // Vorgang und Auftrag zugleich lehnt der Server mit 422 ab: der genauere Bezug (Vorgang) gewinnt.
        auftrag_id: vorgangId ? null : auftragId || null,
        anlage_id: anlageId || null,
        kunde_id: kundeId || null,
        standort_id: standortId || null,
        checkliste,
        ...(boardEtiketten ? { etiketten: etikettIds } : {}),
      };
      return istNeu
        ? projektAufgabenApi.create({
            projekt_id: projektId,
            board_id: boardId,
            eltern_aufgabe_id: vorbelegteElternId,
            ...body,
          })
        : projektAufgabenApi.update(aufgabe!.id, body);
    },
    onSuccess: () => {
      invalidateBoard();
      // Eingebettet bleibt eine bearbeitete Aufgabe offen (Liste daneben), nur "Neu" schliesst.
      if (!eingebettet || istNeu) onClose();
    },
  });

  const loeschen = useMutation({
    mutationFn: () => projektAufgabenApi.remove(aufgabe!.id),
    onSuccess: () => {
      invalidateBoard();
      onClose();
    },
  });

  const unteraufgabeErstellen = useMutation({
    mutationFn: (titelText: string) =>
      projektAufgabenApi.create({
        projekt_id: aufgabe?.projekt_id ?? undefined,
        eltern_aufgabe_id: aufgabe!.id,
        titel: titelText,
      }),
    onSuccess: () => {
      setNeueUnteraufgabe("");
      queryClient.invalidateQueries({ queryKey: ["projekt-aufgaben", "unteraufgaben", aufgabe?.id] });
      invalidateBoard();
    },
  });

  const unteraufgabeUmschalten = useMutation({
    mutationFn: ({ id, erledigt: neu }: { id: string; erledigt: boolean }) =>
      projektAufgabenApi.update(id, { erledigt: neu }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projekt-aufgaben", "unteraufgaben", aufgabe?.id] });
      invalidateBoard();
    },
  });

  const unteraufgabeLoeschen = useMutation({
    mutationFn: (id: string) => projektAufgabenApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projekt-aufgaben", "unteraufgaben", aufgabe?.id] });
      invalidateBoard();
    },
  });

  const checklistePunktHinzufuegen = () => {
    if (!neuerPunkt.trim()) return;
    setCheckliste((bisher) => [...bisher, { text: neuerPunkt.trim(), erledigt: false }]);
    setNeuerPunkt("");
  };

  const rahmen = (kinder: React.ReactNode) =>
    eingebettet ? (
      <div>{kinder}</div>
    ) : (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-6" onClick={onClose}>
        <div
          onClick={(e) => e.stopPropagation()}
          className="max-h-full w-full max-w-xl overflow-y-auto rounded-xl border-[0.5px] border-sepstrong bg-card"
        >
          {kinder}
        </div>
      </div>
    );

  return rahmen(
    <>
        {eingebettet && !ganzeSeite && (
          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <button type="button" onClick={onClose} className="flex items-center gap-1 text-sekundaer font-medium text-tint-text">
              <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
              Zurück
            </button>
            <div className="flex items-center gap-1.5">
              {onGanzeSeite && !istNeu && (
                <button type="button" onClick={onGanzeSeite} className="btn-ap flex items-center gap-1.5 text-sekundaer">
                  <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
                  Ganze Seite
                </button>
              )}
              {!istNeu && (
                <AktionsMenue
                  label="Weitere Aktionen"
                  eintraege={[
                    {
                      label: "Aufgabe löschen",
                      icon: Trash2,
                      destruktiv: true,
                      onClick: async () => {
                        if (await bestaetigen({ titel: "Aufgabe löschen?", bestaetigenLabel: "Löschen" })) loeschen.mutate();
                      },
                    },
                  ]}
                />
              )}
            </div>
          </div>
        )}
        <div className={`flex items-start justify-between gap-3 px-5 py-4 ${ganzeSeite ? "" : "border-b-[0.5px] border-sep"}`}>
          <div className="flex flex-1 items-start gap-2.5">
            {!istNeu && (
              <input
                type="checkbox"
                checked={erledigt}
                onChange={(e) => setErledigt(e.target.checked)}
                title="Als erledigt markieren"
                className="mt-1.5 h-4 w-4 shrink-0 rounded border-sepstrong text-tint"
              />
            )}
            <input
              value={titel}
              onChange={(e) => setTitel(e.target.value)}
              placeholder="Titel der Aufgabe"
              className={`w-full border-none bg-transparent p-0 text-zeile font-bold outline-none ${
                erledigt ? "text-label3 line-through" : "text-label"
              }`}
            />
          </div>
          {!eingebettet && (
            <button
              onClick={onClose}
              className="btn-touch flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-label2 hover:bg-fill"
            >
              <X size={16} strokeWidth={2} />
            </button>
          )}
          {ganzeSeite && !istNeu && (
            <AktionsMenue
              label="Weitere Aktionen"
              eintraege={[
                {
                  label: "Aufgabe löschen",
                  icon: Trash2,
                  destruktiv: true,
                  onClick: async () => {
                    if (await bestaetigen({ titel: "Aufgabe löschen?", bestaetigenLabel: "Löschen" })) loeschen.mutate();
                  },
                },
              ]}
            />
          )}
        </div>

        <div className="space-y-4 px-5 py-4">
          <AufgabeGehoertZu
            aufgabe={aufgabe}
            vorgangId={vorgangId}
            auftragId={auftragId}
            vorgaenge={alleVorgaenge}
            auftraege={alleAuftraege}
            // Vorgang wählen leert den Auftrag, Auftrag wählen den Vorgang: höchstens ein direkter Bezug.
            onWaehleVorgang={(id) => {
              setVorgangId(id);
              setAuftragId("");
            }}
            onWaehleAuftrag={(id) => {
              setAuftragId(id);
              setVorgangId("");
            }}
            onEntfernen={() => {
              setVorgangId("");
              setAuftragId("");
            }}
            linksAktiv={projektLinksAktiv}
            navigate={navigate}
            extraAktion={
              // Nur fuer bereits gespeicherte Aufgaben (aufgabe.id noetig, um den
              // neuen Vorgang nach dem Anlegen zurueck zu verknuepfen -- siehe
              // NewVorgangPage.tsx, aufgabe_id-Query-Param). Titel/Kunde/Anlage/
              // Standort werden vorbelegt, damit sie nicht doppelt erfasst werden.
              !istNeu && !vorgangId ? (
                <button
                  type="button"
                  onClick={() => {
                    const params = new URLSearchParams();
                    if (kundeId) params.set("kunde_id", kundeId);
                    if (anlageId) params.set("anlage_id", anlageId);
                    if (standortId) params.set("standort_id", standortId);
                    if (titel) params.set("titel", titel);
                    if (beschreibung) params.set("beschreibung", beschreibung);
                    params.set("aufgabe_id", aufgabe!.id);
                    navigate(`/neu?${params.toString()}`);
                  }}
                  className="text-sekundaer font-medium text-tint-text hover:underline"
                >
                  + Neuen Vorgang aus dieser Aufgabe anlegen
                </button>
              ) : undefined
            }
          />

          <div>
            <label htmlFor={`${uid}-0`} className="mb-1.5 block text-meta font-bold text-label3">
              Beschreibung
            </label>
            <textarea id={`${uid}-0`}
              value={beschreibung}
              onChange={(e) => setBeschreibung(e.target.value)}
              rows={3}
              className="w-full resize-none field-ap h-auto py-1.5 text-zeile"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uid}-1`} className="mb-1.5 block text-meta font-bold text-label3">
                Fälligkeit
              </label>
              <input id={`${uid}-1`}
                type="date"
                value={faelligkeitAm}
                onChange={(e) => setFaelligkeitAm(e.target.value)}
                className="w-full field-ap h-auto py-1.5 text-zeile"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-meta font-bold text-label3">
                Priorität
              </label>
              <div className="flex gap-0.5 rounded-lg bg-fill p-0.5">
                {PRIORITAET_OPTIONEN.map((option) => (
                  <button
                    key={option.wert}
                    onClick={() => setPrioritaet(option.wert)}
                    className={`flex-1 rounded-md px-2 py-1.5 text-sekundaer font-semibold ${
                      prioritaet === option.wert
                        ? PRIORITAET_AKTIV_KLASSE[option.wert]
                        : "text-label2 hover:text-label"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {!istPrivat && istEigenstaendig && (
            <div>
              <label htmlFor={`${uid}-2`} className="mb-1.5 block text-meta font-bold text-label3">
                Spalte
              </label>
              <Select id={`${uid}-2`}
                value={spalteId}
                onChange={(e) => setSpalteId(e.target.value)}
              >
                {spalten.map((spalte) => (
                  <option key={spalte.id} value={spalte.id}>
                    {spalte.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <label htmlFor={`${uid}-3`} className="mb-1.5 block text-meta font-bold text-label3">
              Zuständiger
            </label>
            <SearchableSelect id={`${uid}-3`}
              value={zugewiesenAn}
              onChange={setZugewiesenAn}
              placeholder="Nicht zugewiesen"
              options={(users ?? []).map((u) => ({ value: u.id, label: u.name }))}
            />
          </div>

          {boardEtiketten && boardEtiketten.length > 0 && (
            <div>
              <span id={`${uid}-etiketten`} className="mb-1.5 block text-meta font-bold text-label3">
                Etiketten
              </span>
              <div role="group" aria-labelledby={`${uid}-etiketten`} className="flex flex-wrap gap-1.5">
                {boardEtiketten.map((e) => {
                  const an = etikettIds.includes(e.id);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      aria-pressed={an}
                      onClick={() => setEtikettIds((bisher) => (an ? bisher.filter((x) => x !== e.id) : [...bisher, e.id]))}
                      className={`rounded-[var(--radius-ap-pill)] px-2.5 py-1 text-meta font-medium ${
                        an ? ETIKETT_PILLE_KLASSE[e.farbe] : "bg-fill text-label3 hover:text-label"
                      }`}
                    >
                      {e.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Rein referenzielle Schnellzugriffe -- kein Status-Sync in
              irgendeine Richtung, siehe app/models/projekt.py. */}
          <VerknuepfungsZeile
            icon={Users}
            farbe="green"
            label="Verknüpfter Kunde"
            anzeige={kundeAnzeige}
            onEntfernen={() => setKundeId("")}
            route={kundeId ? `/kunden/${kundeId}` : null}
            navigate={navigate}
            suchOptionen={(alleKunden ?? []).map((k) => ({ value: k.id, label: k.name }))}
            onWaehlen={setKundeId}
            platzhalter="Kunde suchen…"
          />

          <VerknuepfungsZeile
            icon={Building2}
            farbe="orange"
            label="Verknüpfte Anlage"
            anzeige={anlageAnzeige}
            onEntfernen={() => setAnlageId("")}
            route={anlageId ? `/anlagen/${anlageId}` : null}
            navigate={navigate}
            suchOptionen={(alleAnlagen ?? []).map((a) => ({ value: a.id, label: a.bezeichnung }))}
            onWaehlen={setAnlageId}
            platzhalter="Anlage suchen…"
          />

          <VerknuepfungsZeile
            icon={MapPin}
            farbe="red"
            label="Verknüpfter Standort"
            anzeige={standortAnzeige}
            onEntfernen={() => setStandortId("")}
            route={standortId ? `/standorte/${standortId}` : null}
            navigate={navigate}
            suchOptionen={(alleStandorte ?? []).map((s) => ({ value: s.id, label: s.bezeichnung }))}
            onWaehlen={setStandortId}
            platzhalter="Standort suchen…"
          />

          <div>
            <label className="mb-1.5 block text-meta font-bold text-label3">
              Checkliste{checkliste.length > 0 && ` · ${checkliste.filter((p) => p.erledigt).length}/${checkliste.length}`}
            </label>
            <div className="space-y-0.5">
              {checkliste.map((punkt, index) => (
                <div key={index} className="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    checked={punkt.erledigt}
                    onChange={() =>
                      setCheckliste((bisher) =>
                        bisher.map((p, i) => (i === index ? { ...p, erledigt: !p.erledigt } : p)),
                      )
                    }
                    className="h-4 w-4 rounded border-sepstrong text-tint"
                  />
                  <span
                    className={`flex-1 text-sekundaer ${
                      punkt.erledigt
                        ? "text-label3 line-through"
                        : "text-label"
                    }`}
                  >
                    {punkt.text}
                  </span>
                  <button
                    onClick={() => setCheckliste((bisher) => bisher.filter((_, i) => i !== index))}
                    className="shrink-0 rounded-md p-1 text-label3 hover:text-st-fehlt"
                  >
                    <X size={13} strokeWidth={2} />
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-2 py-1">
                <Plus size={14} strokeWidth={2} className="shrink-0 text-label2" />
                <input
                  value={neuerPunkt}
                  onChange={(e) => setNeuerPunkt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      checklistePunktHinzufuegen();
                    }
                  }}
                  onBlur={checklistePunktHinzufuegen}
                  placeholder="Punkt hinzufügen"
                  className="flex-1 border-none bg-transparent p-0 text-zeile text-label2 outline-none placeholder:text-label3"
                />
              </div>
            </div>
          </div>

          {!istNeu && istEigenstaendig && (
            <div>
              <label className="mb-1.5 block text-meta font-bold text-label3">
                Unteraufgaben
                {unteraufgaben && unteraufgaben.length > 0 &&
                  ` · ${unteraufgaben.filter((u) => u.erledigt_am).length}/${unteraufgaben.length}`}
              </label>
              <div className="space-y-0.5">
                {(unteraufgaben ?? []).map((u) => (
                  <div key={u.id} className="flex items-center gap-2 py-1">
                    <input
                      type="checkbox"
                      checked={!!u.erledigt_am}
                      onChange={() => unteraufgabeUmschalten.mutate({ id: u.id, erledigt: !u.erledigt_am })}
                      className="h-4 w-4 rounded border-sepstrong text-tint"
                    />
                    <span
                      className={`flex-1 text-sekundaer ${
                        u.erledigt_am
                          ? "text-label3 line-through"
                          : "text-label"
                      }`}
                    >
                      {u.titel}
                    </span>
                    <button
                      onClick={() => unteraufgabeLoeschen.mutate(u.id)}
                      className="shrink-0 rounded-md p-1 text-label3 hover:text-st-fehlt"
                    >
                      <X size={13} strokeWidth={2} />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2 py-1">
                  <Plus size={14} strokeWidth={2} className="shrink-0 text-label2" />
                  <input
                    value={neueUnteraufgabe}
                    onChange={(e) => setNeueUnteraufgabe(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && neueUnteraufgabe.trim()) {
                        e.preventDefault();
                        unteraufgabeErstellen.mutate(neueUnteraufgabe.trim());
                      }
                    }}
                    placeholder="Unteraufgabe hinzufügen"
                    className="flex-1 border-none bg-transparent p-0 text-zeile text-label2 outline-none placeholder:text-label3"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t-[0.5px] border-sep px-5 py-4">
          {istNeu || eingebettet ? (
            <span />
          ) : (
            <button
              onClick={async () => {
                if (await bestaetigen({ titel: "Aufgabe löschen?", bestaetigenLabel: "Löschen" })) loeschen.mutate();
              }}
              disabled={loeschen.isPending}
              className="text-sekundaer font-medium text-label2 hover:text-st-fehlt disabled:opacity-50"
            >
              Aufgabe löschen
            </button>
          )}
          <div className="flex gap-2">
            <button onClick={onClose} className="btn-ap">
              Abbrechen
            </button>
            <button
              onClick={() => speichern.mutate()}
              disabled={!titel.trim() || (!istPrivat && istEigenstaendig && !spalteId) || speichern.isPending}
              className="btn-ap-primary"
            >
              Speichern
            </button>
          </div>
        </div>
    </>,
  );
}
