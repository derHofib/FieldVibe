import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { kundeTypLabel } from "../../config/kundeDarstellung";
import { CalendarDays, Download, FolderOpen, MoreHorizontal, Trash2, User, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { kundenApi, standorteApi } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { PulldownMenu, type PulldownItem } from "../../components/apple/PulldownMenu";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { Karte } from "../../components/apple/Karte";
import { Monogramm } from "../../components/apple/Monogramm";
import { ReiterLeiste } from "../../components/apple/ReiterLeiste";
import { useAuth } from "../../context/AuthContext";
import { istModulAktiv } from "../../utils/module";
import { downloadBlob } from "../../utils/download";
import type { Anlage } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { useZuletztGeoeffnetMerken } from "../../components/suche/zuletztGeoeffnet";
import { DetailSkeleton } from "../../components/Skeleton";
import { KundeUebersichtTab } from "./kunde/KundeUebersichtTab";
import { KundeKommunikationTab } from "./kunde/KundeKommunikationTab";
import { KundeAnlagenTab } from "./kunde/KundeAnlagenTab";
import { KundeVorgaengeTab } from "./kunde/KundeVorgaengeTab";
import { KundeVorOrtTab } from "./kunde/KundeVorOrtTab";

type KundeTab = "uebersicht" | "vorgaenge" | "anlagen" | "vorort" | "kommunikation";
const KUNDE_TABS: KundeTab[] = ["uebersicht", "vorgaenge", "anlagen", "vorort", "kommunikation"];

/** `id`/`eingebettet` nur für das Detailpanel der Office-Kundenliste
 * (office/kunden): dort fehlt die Route, und "Zurück" ergibt keinen Sinn. */
export function KundeProfilePage({
  id: idProp,
  eingebettet = false,
}: { id?: string; eingebettet?: boolean } = {}) {
  const { id: idParam } = useParams<{ id: string }>();
  const id = idProp ?? idParam;
  const bestaetigen = useBestaetigung();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser, hatRecht } = useAuth();
  // Im Office-Panel steht der Seitentitel (h1) schon in SeitenKopf.
  const Titel = eingebettet ? "h2" : "h1";
  const [anlageFilter, setAnlageFilter] = useState("");
  // Aktiver Tab im Query-Parameter, damit Reload/Deep-Link denselben Tab zeigen.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: KundeTab = KUNDE_TABS.includes(tabParam as KundeTab) ? (tabParam as KundeTab) : "uebersicht";

  const kundenverwaltungAktiv = istModulAktiv(currentUser, "kundenverwaltung");

  const { data: profil, isLoading: profilLoading, error: profilFehler, refetch: profilNeu } = useQuery({
    queryKey: ["kunde-profil", id],
    queryFn: () => kundenApi.profil(id!),
    enabled: !!id && kundenverwaltungAktiv,
  });

  const { data: kunde, isLoading: kundeLoading } = useQuery({
    queryKey: ["kunde", id],
    queryFn: () => kundenApi.get(id!),
    enabled: !!id && !kundenverwaltungAktiv,
  });
  const kundeFuerVerlauf = profil ?? kunde;
  useZuletztGeoeffnetMerken(
    kundeFuerVerlauf
      ? {
          kategorie: "kunde",
          id: kundeFuerVerlauf.id,
          titel: kundeFuerVerlauf.name,
          untertitel: kundeFuerVerlauf.kundennummer,
        }
      : null,
  );

  const { data: standorteFuerAnlagen } = useQuery({
    queryKey: ["standorte", id],
    queryFn: () => standorteApi.list(id!),
    enabled: !!id && kundenverwaltungAktiv,
  });

  const anlageNameById = useMemo(
    () => new Map((profil?.anlagen ?? []).map((a: Anlage) => [a.id, a.bezeichnung])),
    [profil?.anlagen]
  );
  const sichtbareVorgaenge = useMemo(
    () =>
      anlageFilter
        ? (profil?.vorgaenge ?? []).filter((v) => v.anlage_id === anlageFilter)
        : profil?.vorgaenge ?? [],
    [profil?.vorgaenge, anlageFilter]
  );

  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => kundenApi.remove(id!),
    onSuccess: () => navigate("/kunden"),
    onError: (err) => setDeleteError(err instanceof ApiError ? err.message : "Löschen fehlgeschlagen"),
  });

  const datenexportMutation = useMutation({
    mutationFn: () => kundenApi.datenexport(id!),
    onSuccess: (blob) => downloadBlob(blob, `Datenexport-${kunde?.name ?? profil?.name ?? id}.json`),
  });

  if (!kundenverwaltungAktiv) {
    if (kundeLoading || !kunde) return <DetailSkeleton />;
    return (
      <div className="space-y-4">
        {!eingebettet && (
          <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
            ← Zurück
          </button>
        )}
        <Karte>
          <div className="text-meta text-label2">{kunde.kundennummer}</div>
          <Titel className="text-zeile font-bold text-label">{kunde.name}</Titel>
          {kunde.typ && <span className="text-sekundaer text-label2">{kundeTypLabel(kunde.typ)}</span>}
        </Karte>
      </div>
    );
  }

  if (profilFehler && !profil)
    return <FehlerZustand fehler={profilFehler} was="Der Kunde" zurueck onErneut={() => void profilNeu()} className="py-6" />;
  if (profilLoading || !profil) return <DetailSkeleton />;

  const kannVerwalten = hatRecht("kunden", "bearbeiten");
  const kannLoeschen = hatRecht("kunden", "loeschen");
  const menueEintraege: PulldownItem[] = [
    ...(kannVerwalten
      ? [
          {
            label: "Datenexport (DSGVO)",
            icon: Download,
            onSelect: () => datenexportMutation.mutate(),
          },
        ]
      : []),
    ...(kannLoeschen
      ? [
          ...(kannVerwalten ? ["trenner" as const] : []),
          {
            label: "Kunde löschen",
            icon: Trash2,
            destruktiv: true,
            onSelect: async () => {
              if (await bestaetigen({ titel: `${profil.name} löschen?`, text: `Das kann nicht rückgängig gemacht werden.`, bestaetigenLabel: "Löschen" })) {
                deleteMutation.mutate();
              }
            },
          },
        ]
      : []),
  ];

  const offeneVorgaenge = profil.vorgaenge.filter((v) => !["abgeschlossen", "abgerechnet", "storniert"].includes(v.status));
  const inArbeit = offeneVorgaenge.filter((v) => v.status === "in_arbeit").length;
  const hauptbetreuer = (profil.betreuung ?? []).find((b) => b.hauptbetreuer) ?? (profil.betreuung ?? [])[0];

  return (
    <div className="space-y-4 @container">
      {!eingebettet && (
        <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
          ← Zurück
        </button>
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <Monogramm name={profil.name} groesse={56} ringKlasse="ring-card" />
          <div className="min-w-0">
            <Titel className="font-heading text-titel-desktop font-semibold text-label">{profil.name}</Titel>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sekundaer text-label2">
              <span className="tabular-nums">{profil.kundennummer}</span>
              {profil.typ && (
                <span className="rounded-[var(--radius-ap-pill)] bg-fill px-2 py-0.5 text-meta font-medium text-label">{kundeTypLabel(profil.typ)}</span>
              )}
              {profil.tags.map((t) => (
                <span key={t.id} className="rounded-[var(--radius-ap-pill)] border border-sep px-2 py-0.5 text-meta text-label">
                  #{t.label}
                </span>
              ))}
            </div>
          </div>
        </div>
        {menueEintraege.length > 0 && (
          <PulldownMenu
            ariaLabel="Weitere Aktionen"
            items={menueEintraege}
            trigger={({ offen, toggeln, triggerRef }) => (
              <button
                ref={triggerRef}
                type="button"
                onClick={toggeln}
                aria-haspopup="menu"
                aria-expanded={offen}
                aria-label="Weitere Aktionen"
                className="btn-touch flex items-center justify-center text-label2"
              >
                <MoreHorizontal size={20} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          />
        )}
      </div>
      {deleteError && <p className="text-fliess text-st-fehlt">{deleteError}</p>}

      <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-4">
        <EckdatenKachel
          icon={FolderOpen}
          label="Offene Vorgänge"
          wert={String(offeneVorgaenge.length)}
          zweiteZeile={inArbeit > 0 ? `${inArbeit} in Arbeit` : `${profil.vorgaenge.length} insgesamt`}
        />
        <EckdatenKachel
          icon={Zap}
          label="Anlagen"
          wert={String(profil.anlagen.length)}
          zweiteZeile="Betriebsmittel beim Kunden"
        />
        <EckdatenKachel
          icon={User}
          label="Betreuung"
          wert={<span className="truncate">{hauptbetreuer?.name ?? "Nicht zugewiesen"}</span>}
          zweiteZeile={
            (profil.betreuung ?? []).length > 1
              ? `und ${(profil.betreuung ?? []).length - 1} weitere`
              : hauptbetreuer
                ? "Hauptbetreuer"
                : "Kein Betreuer hinterlegt"
          }
        />
        <EckdatenKachel
          icon={CalendarDays}
          label="Kunde seit"
          wert={new Date(profil.created_at).toLocaleDateString("de-DE", { month: "long", year: "numeric" })}
          zweiteZeile={`Angelegt am ${new Date(profil.created_at).toLocaleDateString("de-DE")}`}
        />
      </div>

      <ReiterLeiste
        ariaLabel="Kundenprofil"
        aktiv={tab}
        reiter={[
          { wert: "uebersicht", label: "Übersicht" },
          { wert: "vorgaenge", label: "Vorgänge", zaehler: profil.vorgaenge.length > 0 ? profil.vorgaenge.length : undefined },
          { wert: "anlagen", label: "Anlagen", zaehler: profil.anlagen.length > 0 ? profil.anlagen.length : undefined },
          { wert: "vorort", label: "Vor Ort" },
          { wert: "kommunikation", label: "Kontakt" },
        ]}
        onWaehle={(key) => setSearchParams(key === "uebersicht" ? {} : { tab: key }, { replace: true })}
      />

      {tab === "uebersicht" && (
      <KundeUebersichtTab
        id={id}
        profil={profil}
        kannVerwalten={kannVerwalten}
      />
      )}

      {tab === "kommunikation" && (
      <KundeKommunikationTab
        profil={profil}
        kannVerwalten={kannVerwalten}
        id={id}
        queryClient={queryClient}
        currentUser={currentUser}
      />
      )}

      {tab === "anlagen" && (
      <KundeAnlagenTab
        id={id}
        kannVerwalten={kannVerwalten}
        profil={profil}
        navigate={navigate}
        standorteFuerAnlagen={standorteFuerAnlagen}
      />
      )}

      {tab === "vorort" && <KundeVorOrtTab kundeId={profil.id} kundeTyp={profil.typ} kannVerwalten={kannVerwalten} />}

      {tab === "vorgaenge" && (
      <KundeVorgaengeTab
        kannVerwalten={kannVerwalten}
        id={id}
        profil={profil}
        anlageFilter={anlageFilter}
        setAnlageFilter={setAnlageFilter}
        sichtbareVorgaenge={sichtbareVorgaenge}
        navigate={navigate}
        anlageNameById={anlageNameById}
      />
      )}
    </div>
  );
}
