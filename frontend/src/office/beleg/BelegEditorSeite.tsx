import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  Copy,
  Download,
  Eye,
  FileCode,
  FileText,
  Heading,
  Percent,
  Receipt,
  Trash2,
  Undo2,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { angeboteApi, auftraegeApi, kundenApi, rechnungenApi } from "../../api/endpoints";
import { AktionsMenue, type AktionsMenueEintrag } from "../../components/AktionsMenue";
import { AngebotAbrechnung } from "../../components/angebot/AngebotAbrechnung";
import { AngebotLvUebernahme } from "../../components/angebot/AngebotLvUebernahme";
import { AngebotNachweis } from "../../components/angebot/AngebotNachweis";
import { Sheet } from "../../components/apple/Sheet";
import { StatusPille } from "../../components/apple/StatusPille";
import { StatusSchritte } from "../../components/apple/StatusSchritte";
import type { StatusKey } from "../../components/apple/status";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { EmailSection } from "../../components/EmailSection";
import { EmptyState } from "../../components/EmptyState";
import { FehlerMeldung } from "../../components/Hinweiskasten";
import { GutschriftSheet } from "../../components/rechnung/GutschriftSheet";
import { SteuerAuswahl } from "../../components/rechnung/SteuerAuswahl";
import { VorgangHinzufuegen } from "../../components/rechnung/VorgangHinzufuegen";
import { DetailSkeleton } from "../../components/Skeleton";
import { useZuletztGeoeffnetMerken } from "../../components/suche/zuletztGeoeffnet";
import { useAuth } from "../../context/AuthContext";
import type { Angebot, AngebotStatus, PositionsTreffer, Rechnung, RechnungStatus } from "../../types";
import { ANGEBOT_STATUS_LABEL, ANGEBOT_STATUS_TOKEN } from "../../utils/angebot";
import { RECHNUNG_STATUS_LABEL } from "../../utils/buchhaltung";
import { downloadBlob } from "../../utils/download";
import { heuteIso } from "../../utils/format";
import { openPdfBlob } from "../../utils/pdf";
import { RECHNUNGSART_LABEL, kannGutschriftErstellen, rechnungsartVon } from "../../utils/rechnungsart";
import { optionZuFelder, positionZuEingabe, validiereSteuer, vorbelegung, type SteuerEingabe } from "../../utils/steuer";
import { AngebotRandspalte, angebotPruefpunkte } from "./AngebotRandspalte";
import { BelegKopf } from "./BelegKopf";
import { speicherZeit, type BelegArt, type BelegZeile } from "./belegZeilen";
import { NeueZeile, type NeueZeileHandle } from "./NeueZeile";
import { PositionsTabelle, type ZeilenAktionen } from "./PositionsTabelle";
import { PruefenUndSendenDialog } from "./PruefenUndSendenDialog";
import { RechnungRandspalte } from "./RechnungRandspalte";
import { useBelegEditor, type NeuePosition } from "./useBelegEditor";

const RECHNUNG_STATUS_TOKEN: Record<RechnungStatus, StatusKey> = {
  entwurf: "geplant",
  versendet: "neu",
  teilweise_bezahlt: "arbeit",
  bezahlt: "erledigt",
  storniert: "fehlt",
};

function rechnungSchritt(status: RechnungStatus): number | null {
  switch (status) {
    case "entwurf":
      return 0;
    case "versendet":
    case "teilweise_bezahlt":
      return 1;
    case "bezahlt":
      return 3;
    default:
      return null;
  }
}

function angebotSchritt(angebot: Angebot): number | null {
  const status: AngebotStatus = angebot.status;
  if (status === "entwurf") return 0;
  if (status === "versendet") return 1;
  if (status === "angenommen") return angebot.schlussrechnung_id || angebot.rechnung_id ? 4 : 2;
  return null;
}

function istEingabeFokussiert(): boolean {
  const el = document.activeElement;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);
}

/** Beleg-Editor der Office-Ansicht für Rechnung und Angebot (Konzept Bedienung
 * Kernseiten, Abschnitt 4): Blatt mit Kopf, Positionstabelle und Summen, rechts
 * Prüfliste und Zusammenhang. Der Entwurf speichert jede Änderung sofort. */
export function BelegEditorSeite({ art }: { art: BelegArt }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const bestaetigen = useBestaetigung();
  const { currentUser, hatRecht } = useAuth();
  const editor = useBelegEditor(art, id);
  const { beleg, zeilen } = editor;
  const rechnung = art === "rechnung" && beleg ? (beleg as Rechnung) : null;
  const angebot = art === "angebot" && beleg ? (beleg as Angebot) : null;
  const entwurf = beleg?.status === "entwurf";
  const heute = heuteIso();

  const neueZeile = useRef<NeueZeileHandle>(null);
  const [sendenOffen, setSendenOffen] = useState(false);
  const [lvOffen, setLvOffen] = useState(false);
  const [einsatzOffen, setEinsatzOffen] = useState(false);
  const [gutschriftOffen, setGutschriftOffen] = useState(false);
  const [steuerZeile, setSteuerZeile] = useState<{ zeile: BelegZeile; eingabe: SteuerEingabe } | null>(null);
  const [fokusNach, setFokusNach] = useState<{ id: string; feld: "menge" | "beschreibung" } | null>(null);

  const { data: kunde } = useQuery({
    queryKey: ["kunde", beleg?.kunde_id],
    queryFn: () => kundenApi.get(beleg!.kunde_id),
    enabled: !!beleg,
  });
  const auftragId = beleg?.auftrag_id ?? null;
  const { data: auftrag } = useQuery({
    queryKey: ["auftrag", auftragId],
    queryFn: () => auftraegeApi.get(auftragId!),
    enabled: !!auftragId,
    retry: false,
  });
  const { data: angebotZurRechnung } = useQuery({
    queryKey: ["angebot", rechnung?.angebot_id],
    queryFn: () => angeboteApi.get(rechnung!.angebot_id!),
    enabled: !!rechnung?.angebot_id,
    retry: false,
  });
  const { data: pruefung } = useQuery({
    queryKey: ["rechnung-pruefung", id],
    queryFn: () => rechnungenApi.pruefung(id!),
    enabled: !!rechnung && entwurf,
    retry: false,
  });

  const nummer = rechnung?.rechnungsnummer ?? angebot?.angebotsnummer ?? "";
  useZuletztGeoeffnetMerken(
    beleg ? { kategorie: art, id: beleg.id, titel: nummer, untertitel: kunde?.name ?? "", status: beleg.status } : null,
  );

  const { rueckgaengig, kannRueckgaengig } = editor;
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !istEingabeFokussiert()) {
        if (!kannRueckgaengig) return;
        e.preventDefault();
        void rueckgaengig();
      }
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [rueckgaengig, kannRueckgaengig]);

  // Nach dem Übernehmen eines Treffers geht der Fokus in die Menge der neuen
  // Zeile, weil das fast immer die nächste Eingabe ist; bei einem neuen Titel in dessen Text.
  useEffect(() => {
    if (!fokusNach) return;
    const feld = document.querySelector<HTMLInputElement>(`tr[data-zeilen-id="${fokusNach.id}"] input[data-feld="${fokusNach.feld}"]`);
    if (feld) {
      feld.focus();
      feld.select();
      setFokusNach(null);
    }
  }, [fokusNach, zeilen]);

  const fokusNeueZeile = useCallback(() => neueZeile.current?.fokus(), []);

  const nachStatus = (neu: Rechnung | Angebot) => {
    editor.ersetzen(neu);
    queryClient.invalidateQueries({ queryKey: [art === "rechnung" ? "rechnungen" : "angebote"] });
    queryClient.invalidateQueries({ queryKey: [art === "rechnung" ? "rechnung-emails" : "angebot-emails", id] });
  };

  const statusMutation = useMutation({
    meta: { erfolg: "Status geändert" },
    mutationFn: (status: string) =>
      art === "rechnung" ? rechnungenApi.updateStatus(id!, status) : angeboteApi.updateStatus(id!, status),
    onSuccess: nachStatus,
  });
  const stornoMutation = useMutation({
    meta: { erfolg: "Storniert" },
    mutationFn: () => rechnungenApi.storno(id!),
    onSuccess: (storno) => {
      queryClient.invalidateQueries({ queryKey: ["rechnungen"] });
      queryClient.invalidateQueries({ queryKey: ["rechnung", id] });
      navigate(`/rechnungen/${storno.id}`);
    },
  });
  const loeschMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => (art === "rechnung" ? rechnungenApi.remove(id!) : angeboteApi.remove(id!)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [art === "rechnung" ? "rechnungen" : "angebote"] });
      navigate(art === "rechnung" ? "/rechnungen" : "/angebote");
    },
  });
  const pdfMutation = useMutation({
    mutationFn: () => (art === "rechnung" ? rechnungenApi.pdf(id!) : angeboteApi.pdf(id!)),
    onSuccess: openPdfBlob,
  });
  const pdfLadenMutation = useMutation({
    mutationFn: () => (art === "rechnung" ? rechnungenApi.pdf(id!) : angeboteApi.pdf(id!)),
    onSuccess: (blob) => downloadBlob(blob, `${nummer}.pdf`),
  });
  const xmlMutation = useMutation({
    mutationFn: () => rechnungenApi.xml(id!),
    onSuccess: (blob) =>
      downloadBlob(blob, rechnung?.e_rechnung_profil === "xrechnung" ? `${nummer}-xrechnung.xml` : "factur-x.xml"),
  });

  if (editor.abfrage.isError) {
    const e = editor.abfrage.error;
    return (
      <EmptyState
        icon={art === "rechnung" ? Receipt : FileText}
        text={e instanceof ApiError ? e.message : "Der Beleg konnte nicht geladen werden."}
      />
    );
  }
  if (!beleg) return <DetailSkeleton />;

  const kannAbrechnen = hatRecht("abrechnung", "erstellen");
  const kannLoeschen = currentUser?.role === "loesch_operativ";
  const listeLabel = art === "rechnung" ? "Rechnungen" : "Angebote";
  const belegName = rechnung ? RECHNUNGSART_LABEL[rechnungsartVon(rechnung)] : "Angebot";

  const neuAusTreffer = (t: PositionsTreffer): NeuePosition => {
    const basis = { beschreibung: t.bezeichnung, menge: "1", einheit: t.einheit, einzelpreis: t.einzelpreis };
    if (art === "rechnung") return basis;
    return {
      ...basis,
      artikelnummer: t.kennung ?? undefined,
      positionstyp: t.ist_stundensatz ? "arbeitszeit" : "material",
      einzelpreis_lohn: t.einzelpreis_lohn ?? undefined,
      einzelpreis_material: t.einzelpreis_material ?? undefined,
    };
  };

  const hinzufuegen = async (neu: NeuePosition, nachId?: string, fokusFeld?: "menge" | "beschreibung") => {
    try {
      const neueId = await editor.hinzufuegen(neu, nachId);
      if (neueId && fokusFeld) setFokusNach({ id: neueId, feld: fokusFeld });
    } catch {
      // Meldung steht in editor.fehler.
    }
  };

  const ignorieren = (p: Promise<unknown>): Promise<void> => p.then(
    () => undefined,
    () => undefined,
  );

  const loeschen = async (z: BelegZeile) => {
    if (z.typ === "abzug") {
      const ok = await bestaetigen({
        titel: "Abzug entfernen?",
        text: "Die Anrechnung der Abschlagsrechnung wird aufgehoben.",
        bestaetigenLabel: "Entfernen",
      });
      if (!ok) return;
    } else if (z.typ === "position" && !z.mengeAenderbar) {
      const ok = await bestaetigen({
        titel: "Übernommene Position entfernen?",
        text: "Zeiten bzw. Material werden wieder als nicht abgerechnet geführt.",
        bestaetigenLabel: "Entfernen",
      });
      if (!ok) return;
    }
    void ignorieren(editor.loeschen(z));
  };

  const zeilenMenue = (z: BelegZeile): (AktionsMenueEintrag | "trenner")[] => {
    const eintraege: (AktionsMenueEintrag | "trenner")[] = [];
    const frei = z.typ === "titel" || (z.typ === "position" && z.mengeAenderbar);
    if (frei) {
      eintraege.push({
        label: "Duplizieren",
        icon: Copy,
        onClick: () =>
          hinzufuegen(
            {
              beschreibung: z.beschreibung,
              menge: z.menge,
              einheit: z.einheit,
              einzelpreis: z.einzelpreis,
              zeilentyp: z.typ === "titel" ? "titel" : "position",
              ebene: z.ebene,
              artikelnummer: z.angebotPosition?.artikelnummer ?? undefined,
              positionstyp: z.angebotPosition?.positionstyp,
              einzelpreis_lohn: z.angebotPosition?.einzelpreis_lohn ?? undefined,
              einzelpreis_material: z.angebotPosition?.einzelpreis_material ?? undefined,
            },
            z.id,
          ),
      });
    }
    if (art === "rechnung" && z.typ === "position" && z.rechnungPosition) {
      const p = z.rechnungPosition;
      eintraege.push({
        label: "Steuer ändern",
        icon: Percent,
        onClick: () => setSteuerZeile({ zeile: z, eingabe: positionZuEingabe(p) ?? vorbelegung(rechnung?.mwst_satz) }),
      });
    }
    if (z.typ === "titel") {
      eintraege.push({
        label: z.ebene === 1 ? "Als Untertitel" : "Als Haupttitel",
        icon: Heading,
        onClick: () => ignorieren(editor.aendern(z, { ebene: z.ebene === 1 ? 2 : 1 })),
      });
    }
    if (z.typ !== "abzug") {
      eintraege.push(
        { label: "Nach oben", icon: ArrowUp, onClick: () => ignorieren(editor.verschieben(z, -1)) },
        { label: "Nach unten", icon: ArrowDown, onClick: () => ignorieren(editor.verschieben(z, 1)) },
      );
    }
    if (eintraege.length > 0) eintraege.push("trenner");
    eintraege.push({
      label: z.typ === "abzug" ? "Abzug entfernen" : "Löschen",
      icon: Trash2,
      destruktiv: true,
      onClick: () => loeschen(z),
    });
    return eintraege;
  };

  const aktionen: ZeilenAktionen = {
    onFeld: (z, feld, wert) => void ignorieren(editor.aendern(z, { [feld]: wert })),
    onVerschieben: (z, richtung) => void ignorieren(editor.verschieben(z, richtung)),
    onZiehen: (zeileId, zielId) => void ignorieren(editor.ziehen(zeileId, zielId)),
    onEnter: fokusNeueZeile,
    menue: zeilenMenue,
  };

  const mehrMenue: (AktionsMenueEintrag | "trenner")[] = [
    { label: "PDF herunterladen", icon: Download, onClick: () => pdfLadenMutation.mutate(), disabled: pdfLadenMutation.isPending },
  ];
  if (rechnung?.xml_object_key) {
    mehrMenue.push({ label: "E-Rechnung (XML) herunterladen", icon: FileCode, onClick: () => xmlMutation.mutate() });
  }
  if (rechnung && kannAbrechnen && kannGutschriftErstellen(rechnung)) {
    mehrMenue.push({ label: "Gutschrift erstellen", icon: Receipt, onClick: () => setGutschriftOffen(true) });
  }
  if (rechnung && (rechnung.status === "versendet" || rechnung.status === "teilweise_bezahlt") && rechnungsartVon(rechnung) !== "gutschrift") {
    mehrMenue.push({ label: "Als bezahlt markieren", icon: Wallet, onClick: () => statusMutation.mutate("bezahlt") });
  }
  if (rechnung && !rechnung.ist_storno && ["versendet", "teilweise_bezahlt", "bezahlt"].includes(rechnung.status)) {
    mehrMenue.push("trenner", {
      label: "Stornieren",
      icon: Ban,
      destruktiv: true,
      onClick: async () => {
        if (
          await bestaetigen({
            titel: `${belegName} stornieren?`,
            text: "Es wird eine Stornorechnung mit eigener Nummer erzeugt.",
            bestaetigenLabel: "Stornieren",
          })
        )
          stornoMutation.mutate();
      },
    });
  }
  if (entwurf) {
    mehrMenue.push("trenner");
    if (rechnung) {
      // Ein Rechnungsentwurf hat schon eine Nummer; „storniert“ schließt die
      // Lücke in der Nummernfolge sauber, Löschen bleibt der Löschrolle vorbehalten.
      mehrMenue.push({
        label: "Entwurf verwerfen",
        icon: Ban,
        destruktiv: true,
        onClick: async () => {
          if (await bestaetigen({ titel: "Entwurf verwerfen?", text: "Die Rechnung wird als storniert geführt.", bestaetigenLabel: "Verwerfen" }))
            statusMutation.mutate("storniert");
        },
      });
    }
    if (kannLoeschen) {
      mehrMenue.push({
        label: `${belegName} löschen`,
        icon: Trash2,
        destruktiv: true,
        onClick: async () => {
          if (await bestaetigen({ titel: `${belegName} löschen?`, text: "Es wandert in den Papierkorb.", bestaetigenLabel: "Löschen" }))
            loeschMutation.mutate();
        },
      });
    }
  }

  const statusPille = rechnung ? (
    <StatusPille
      status={rechnung.ist_ueberfaellig ? "fehlt" : RECHNUNG_STATUS_TOKEN[rechnung.status]}
      label={rechnung.ist_ueberfaellig ? "Überfällig" : RECHNUNG_STATUS_LABEL[rechnung.status]}
    />
  ) : (
    <StatusPille status={ANGEBOT_STATUS_TOKEN[angebot!.status]} label={ANGEBOT_STATUS_LABEL[angebot!.status]} />
  );
  const schritt = rechnung ? rechnungSchritt(rechnung.status) : angebotSchritt(angebot!);
  const schritte = rechnung ? ["Entwurf", "Versendet", "Bezahlt"] : ["Entwurf", "Versendet", "Angenommen", "Abgerechnet"];
  const titel = auftrag?.titel ?? kunde?.name ?? "…";
  const auftragKurz = auftrag ? { id: auftrag.id, nummer: auftrag.auftragsnummer ?? "Auftrag", titel: auftrag.titel } : null;

  const angebotPunkte = angebot ? angebotPruefpunkte(angebot, kunde, heute) : [];
  const sendePunkte = rechnung ? (pruefung?.punkte ?? []) : angebotPunkte;
  const bereit = rechnung ? !!pruefung?.bereit : angebotPunkte.every((p) => p.ok || !p.pflicht);

  const aktionsFehler = [statusMutation, stornoMutation, loeschMutation, pdfMutation, pdfLadenMutation, xmlMutation]
    .map((m) => (m.error instanceof ApiError ? m.error.message : m.isError ? "Aktion fehlgeschlagen" : null))
    .find(Boolean);

  return (
    <div className="@container">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sekundaer text-label2">
          <Link to={art === "rechnung" ? "/rechnungen" : "/angebote"} className="hover:text-label">
            ← {listeLabel}
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-label">{nummer}</span>
          {entwurf && (
            <span role="status" className="text-label3">
              {editor.speichert ? "Speichert …" : editor.gespeichertUm ? `Gespeichert ${speicherZeit(editor.gespeichertUm)}` : "Entwurf"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {entwurf && (
            <button
              type="button"
              onClick={() => void rueckgaengig()}
              disabled={!kannRueckgaengig || editor.speichert}
              className="btn-ap gap-1 px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
              title="Rückgängig (Strg+Z)"
            >
              <Undo2 size={14} strokeWidth={2} /> Rückgängig
            </button>
          )}
          <button
            type="button"
            onClick={() => pdfMutation.mutate()}
            disabled={pdfMutation.isPending}
            className="btn-ap gap-1 px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
          >
            <Eye size={14} strokeWidth={2} /> Vorschau
          </button>
          {angebot?.status === "versendet" && (
            <>
              <button
                type="button"
                onClick={() => statusMutation.mutate("abgelehnt")}
                disabled={statusMutation.isPending}
                className="btn-ap px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
              >
                Abgelehnt
              </button>
              <button
                type="button"
                onClick={() => statusMutation.mutate("angenommen")}
                disabled={statusMutation.isPending || angebot.ist_abgelaufen}
                className="btn-ap-primary px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
              >
                Angenommen
              </button>
            </>
          )}
          <AktionsMenue label="Weitere Aktionen" eintraege={mehrMenue} />
          {entwurf && (
            <button
              type="button"
              onClick={() => setSendenOffen(true)}
              disabled={editor.speichert}
              className="btn-ap-primary px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
            >
              Prüfen und senden
            </button>
          )}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            {statusPille}
            <span className="inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-fill px-2 text-meta font-[550] text-label2">
              {belegName}
            </span>
          </div>
          <h1 className="ap-heading truncate text-titel-desktop font-semibold text-label">{titel}</h1>
        </div>
        {schritt !== null && (
          <StatusSchritte
            schritte={schritte}
            aktuell={schritt}
            status={rechnung?.status === "teilweise_bezahlt" ? "arbeit" : "neu"}
            ariaLabel={`Fortschritt ${belegName}`}
            className="w-full max-w-[420px]"
          />
        )}
      </div>

      {(editor.fehler || aktionsFehler) && (
        <div className="mb-3">
          <FehlerMeldung alsKasten meldung={editor.fehler ?? aktionsFehler!} />
        </div>
      )}

      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-2">
          <div className="card-ap overflow-hidden">
            <BelegKopf
              art={art}
              aenderbar={entwurf}
              kunde={kunde}
              empfaengerZusatz={
                kunde?.e_rechnung_format === "xrechnung" || kunde?.leitweg_id ? "E-Rechnung (XRechnung)" : null
              }
              auftrag={auftragKurz}
              bezugZusatz={
                rechnung?.angebot_id ? (
                  <Link to={`/angebote/${rechnung.angebot_id}`} className="link-fein text-label">
                    Angebot {angebotZurRechnung?.angebotsnummer ?? ""}
                  </Link>
                ) : rechnung?.bezug_rechnung_id ? (
                  <Link to={`/rechnungen/${rechnung.bezug_rechnung_id}`} className="link-fein text-label">
                    Zur Ursprungsrechnung
                  </Link>
                ) : null
              }
              kundenReferenz={beleg.kunden_referenz}
              leistungsort={beleg.leistungsort}
              belegDatum={beleg.created_at.slice(0, 10)}
              leistungsdatum={rechnung?.leistungsdatum}
              faelligAm={rechnung?.faellig_am}
              gueltigBis={angebot?.gueltig_bis}
              mwstSatz={angebot?.mwst_satz}
              speichern={editor.kopfAendern}
            />
            <div className="overflow-x-auto border-t border-sep">
              <PositionsTabelle
                zeilen={zeilen}
                aenderbar={entwurf}
                aktionen={aktionen}
                leerText={entwurf ? "Noch keine Positionen. Unten tippen, um zu suchen oder frei anzulegen." : "Keine Positionen."}
                fuss={
                  entwurf ? (
                    <NeueZeile
                      ref={neueZeile}
                      kundeId={beleg.kunde_id}
                      beschaeftigt={editor.speichert}
                      onTreffer={(t) => void hinzufuegen(neuAusTreffer(t), undefined, "menge")}
                      onFrei={(text) =>
                        void hinzufuegen(
                          {
                            beschreibung: text,
                            menge: "1",
                            einheit: "Stk",
                            einzelpreis: "0",
                            ...(art === "angebot" ? { positionstyp: "material" as const } : {}),
                          },
                          undefined,
                          "menge",
                        )
                      }
                      onTitel={(text) =>
                        void hinzufuegen({
                          beschreibung: text || "Neuer Titel",
                          menge: "0",
                          einheit: "",
                          einzelpreis: "0",
                          zeilentyp: "titel",
                          ebene: 1,
                        }, undefined, "beschreibung")
                      }
                      onLeistungsverzeichnis={art === "angebot" ? () => setLvOffen(true) : undefined}
                      onAusEinsatz={art === "rechnung" ? () => setEinsatzOffen(true) : undefined}
                    />
                  ) : undefined
                }
              />
            </div>
          </div>
          {entwurf && (
            <p className="px-1 text-meta text-label3">
              Enter übernimmt · Tab nächstes Feld · ↑/↓ Zeile wechseln · Alt+↑/↓ verschieben · Esc verwirft · Strg+Z
              rückgängig
            </p>
          )}
        </div>

        <div className="space-y-4">
          {rechnung ? (
            <RechnungRandspalte rechnung={rechnung} pruefung={pruefung} onPositionenFokus={fokusNeueZeile} />
          ) : (
            <>
              <AngebotRandspalte
                angebot={angebot!}
                kunde={kunde}
                auftragNummer={auftrag?.auftragsnummer ?? null}
                heute={heute}
                onPositionenFokus={fokusNeueZeile}
                zeigeKalkulation
              />
              <AngebotNachweis angebot={angebot!} />
              {angebot!.status === "angenommen" && (
                <AngebotAbrechnung
                  angebot={angebot!}
                  kannErstellen={kannAbrechnen}
                  onRechnung={(r) => navigate(`/rechnungen/${r.id}`)}
                />
              )}
            </>
          )}
          {!entwurf && (
            <EmailSection
              queryKey={[art === "rechnung" ? "rechnung-emails" : "angebot-emails", id]}
              listEmails={() => (art === "rechnung" ? rechnungenApi.emails(id!) : angeboteApi.emails(id!))}
              sendEmail={(body) => (art === "rechnung" ? rechnungenApi.sendEmail(id!, body) : angeboteApi.sendEmail(id!, body))}
              defaultEmpfaenger={kunde?.ansprechpartner.find((a) => a.email)?.email ?? undefined}
              betreffPflicht={false}
              hinweis={`${art === "rechnung" ? "Die Rechnung" : "Das Angebot"} wird als PDF-Anhang mitgesendet.`}
            />
          )}
        </div>
      </div>

      {sendenOffen && (
        <PruefenUndSendenDialog
          art={art}
          beleg={beleg}
          kunde={kunde}
          punkte={sendePunkte}
          bereit={bereit}
          bezug={auftrag?.auftragsnummer ?? null}
          onClose={() => setSendenOffen(false)}
          onGesendet={(neu) => {
            nachStatus(neu);
            if (art === "rechnung") queryClient.invalidateQueries({ queryKey: ["rechnung-pruefung", id] });
          }}
        />
      )}
      {lvOffen && angebot && (
        <AngebotLvUebernahme angebotId={angebot.id} kundeId={angebot.kunde_id} onClose={() => setLvOffen(false)} />
      )}
      {rechnung && (
        <VorgangHinzufuegen
          rechnungId={rechnung.id}
          kundeId={rechnung.kunde_id}
          offen={einsatzOffen}
          onClose={() => setEinsatzOffen(false)}
        />
      )}
      {gutschriftOffen && rechnung && (
        <GutschriftSheet
          rechnung={rechnung}
          onClose={() => setGutschriftOffen(false)}
          onErstellt={(g) => {
            setGutschriftOffen(false);
            navigate(`/rechnungen/${g.id}`);
          }}
        />
      )}
      {steuerZeile && rechnung && (
        <Sheet
          offen
          onClose={() => setSteuerZeile(null)}
          titel="Steuer der Position"
        >
          <p className="mb-3 text-sekundaer text-label2">{steuerZeile.zeile.beschreibung}</p>
          <SteuerAuswahl
            wert={steuerZeile.eingabe}
            onChange={(eingabe) => setSteuerZeile((s) => (s ? { ...s, eingabe } : s))}
            kunde={kunde}
            leistungsdatum={rechnung.leistungsdatum}
          />
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setSteuerZeile(null)} className="btn-ap px-3 py-1.5 text-sekundaer font-semibold">
              Abbrechen
            </button>
            <button
              type="button"
              disabled={!!validiereSteuer(steuerZeile.eingabe)}
              onClick={() => {
                const { zeile, eingabe } = steuerZeile;
                setSteuerZeile(null);
                void ignorieren(editor.steuerAendern(zeile, optionZuFelder(eingabe.option, eingabe.text)));
              }}
              className="btn-ap-primary px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
            >
              Übernehmen
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
