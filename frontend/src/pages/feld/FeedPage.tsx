import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { heuteIso, statusMetaZeile } from "../../utils/format";
import { Bell, CheckCircle2, Clock, Inbox, MapPin, Map as MapIcon, MessageCircle, Navigation, Play, Plus, Repeat, ScanLine, Search, Star, UserPlus, Users } from "lucide-react";
import { Suspense, lazy, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { anlagenApi, kundenApi, storiesApi, vorgaengeApi } from "../../api/endpoints";
import Blueprint from "../../components/Blueprint";
import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { FilterChip } from "../../components/apple/FilterChip";
import { FeldAbschnitt } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { LaufendeZeitKarte } from "../../components/feld/LaufendeZeitKarte";
import { RundKnopf } from "../../components/feld/RundKnopf";
import { StatusPille } from "../../components/apple/StatusPille";
import { statusDotFarbe, vorgangStatusZuToken } from "../../components/apple/status";
import { EmptyState } from "../../components/EmptyState";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import { QrScanner } from "../../components/QrScanner";
import type { FeedMapPunkt } from "../../components/MapboxFeedMap";
import { SkeletonList } from "../../components/Skeleton";
import { VorgaengeSortierMenue } from "../../components/VorgaengeSortierMenue";
import { GRUPPEN_LABEL, STATUS_LABEL, gruppiereNachFaelligkeit } from "../../config/vorgangDarstellung";
import { ALLE_STATUS, OFFENE_STATUS_FILTER, PERSON_ICH, alteVorlageUmrechnen } from "../../config/vorgaengeFilter";
import { useAuth } from "../../context/AuthContext";
import { useAlleSeitenLaden, useVorgangsListe } from "../../hooks/useVorgangsListe";
import { useVorgaengeFilter } from "../../hooks/useVorgaengeFilter";
import { istModulAktiv } from "../../utils/module";
import { feedOrtZeile } from "../../utils/vorOrt";
import type { FilterBedingung } from "../../components/filter/typen";
import type { FeedCard, StoryItem, VorgangStatus } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { HauptkontaktZeile } from "./vorOrt/HauptkontaktZeile";
import { feedAuftragZeile, feedKartenMeta } from "./auftrag/einsatz";

// Lazy statt statisch importiert: mapbox-gl allein ist ~1.8 MB und soll nur
// geladen werden, wenn die Kartenansicht tatsaechlich geoeffnet wird (siehe
// gleiche Begruendung bei MapboxMap.tsx in der Vorgang-Detailseite).
const MapboxFeedMap = lazy(() =>
  import("../../components/MapboxFeedMap").then((m) => ({ default: m.MapboxFeedMap })),
);

const LEISTUNGSTYP_LABEL: Record<string, string> = {
  installation: "Installation",
  pruefung: "Prüfung",
  wartung: "Wartung",
  stoerung: "Störung",
  beratung: "Beratung",
  planung: "Planung",
};

// Ampel-Symbol der Story-Kacheln -- kein Vorgangs-Status, sondern eine
// eigene Dringlichkeits-Ampel (siehe stories-Endpoint), deshalb ueber die
// Status-Kreis-Farben (nicht -Token) abgebildet statt eigener Paletten.
const AMPEL_VAR: Record<string, string> = {
  gruen: "var(--st-erledigt-dot)",
  gelb: "var(--st-arbeit-dot)",
  rot: "var(--st-fehlt-dot)",
};

const STORY_ZIEL_PFAD: Record<StoryItem["ziel_typ"], (id: string) => string> = {
  vorgang: (id) => `/vorgaenge/${id}`,
  anlage: (id) => `/anlagen/${id}`,
  // Pruefmittel hat keine eigene Detailseite -- die Verwaltungsliste ist
  // das naechstbeste Ziel (besser als eine falsche ID in eine fremde
  // Detailroute zu stecken).
  pruefmittel: () => "/pruefmittel",
};

function StoryChip({ item }: { item: StoryItem }) {
  const navigate = useNavigate();
  const path = STORY_ZIEL_PFAD[item.ziel_typ](item.ziel_id);
  return (
    <button onClick={() => navigate(path)} className="btn-touch w-[120px] shrink-0 text-left">
      <Blueprint
        className="px-2.5 py-2.5"
        // .card-ap setzt den Rahmen als CSS-Shorthand (alle vier Seiten)
        // ausserhalb jedes @layer -- eine Tailwind-Randfarb-/-breiten-
        // Utility fuer nur die linke Kante koennte das nicht ueberschreiben.
        style={{ borderLeftWidth: 2, borderLeftColor: item.ampel ? AMPEL_VAR[item.ampel] : "var(--sepstrong)" }}
      >
        <span className="line-clamp-2 text-sekundaer font-semibold leading-tight text-label">{item.titel}</span>
        {item.subtitel && <span className="mt-0.5 block text-meta text-label2">{item.subtitel}</span>}
      </Blueprint>
    </button>
  );
}

function faelligkeitsFarbe(iso: string): string {
  const heute = heuteIso();
  if (iso < heute) return "text-st-fehlt";
  if (iso <= heuteIso(3)) return "text-st-arbeit";
  return "text-label2";
}

// "3 Tage überfällig" statt reinem Datum -- auf einen Blick erfassbar ohne
// Kopfrechnen (siehe Design-Vorschlag "Feed neu gedacht").
function tageUeberfaellig(iso: string): number {
  const heute = new Date(heuteIso());
  const faellig = new Date(iso);
  return Math.round((heute.getTime() - faellig.getTime()) / (1000 * 60 * 60 * 24));
}

const OFFENE_STATUS: VorgangStatus[] = ["neu", "geplant"];

type Schnellfilter = "heute" | "woche" | "meine" | "ueberfaellig";
const ALLE_SCHNELL: Schnellfilter[] = ["heute", "woche", "meine", "ueberfaellig"];
const FAELLIGKEITS_FILTER: Schnellfilter[] = ["heute", "woche", "ueberfaellig"];

function schnellfilterBedingung(art: Schnellfilter): FilterBedingung {
  if (art === "meine") return { feld: "zugewiesen", op: "ist", wert: PERSON_ICH };
  return { feld: "faellig", op: "relativ", wert: { relativ: art } };
}

// Erkennt die Chip-Bedingungen auch nach dem Rundlauf über die URL (dort kann
// aus dem String eine Liste werden).
function istSchnellfilter(b: FilterBedingung, art: Schnellfilter): boolean {
  if (art === "meine") return b.feld === "zugewiesen" && JSON.stringify(b.wert).includes(PERSON_ICH);
  const relativ = (b.wert as { relativ?: string } | undefined)?.relativ;
  return b.feld === "faellig" && b.op === "relativ" && relativ === art;
}

function tagesgruss(): string {
  const h = new Date().getHours();
  return h < 11 ? "Guten Morgen" : h < 18 ? "Guten Tag" : "Guten Abend";
}

function FeedCardView({ card }: { card: FeedCard }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const faelligkeitIso = card.faelligkeit_am?.slice(0, 10);
  // last_activity_at ist nur naeherungsweise der Zeitpunkt des Events (kein eigenes Feld im Feed).
  const statusMeta = statusMetaZeile(card.letztes_event_vorschau, card.last_activity_at);

  const invalidateFeed = () => queryClient.invalidateQueries({ queryKey: ["feed"] });
  const zuweisenMutation = useMutation({
    mutationFn: () => vorgaengeApi.uebernehmen(card.id),
    onSuccess: invalidateFeed,
  });
  const statusMutation = useMutation({
    meta: { erfolg: "Status geändert" },
    mutationFn: (status: VorgangStatus) => vorgaengeApi.update(card.id, { status }),
    onSuccess: invalidateFeed,
  });

  // Genau eine Schnellaktion pro Karte -- der naechste sinnvolle Schritt im
  // Ablauf Uebernehmen -> Starten -> Fertig melden, statt aller theoretisch
  // moeglichen Optionen auf einmal (siehe Design-Vorschlag). "Starten" nur
  // bei bereits zugewiesenen Karten -- ein noch niemandem zugewiesener
  // Vorgang soll erst uebernommen werden, bevor jemand "startet".
  const zeigeUebernehmen = !card.zugewiesener_name && OFFENE_STATUS.includes(card.status);
  const zeigeStarten = !!card.zugewiesener_name && OFFENE_STATUS.includes(card.status);
  const zeigeFertigMelden = card.status === "in_arbeit";
  const zeigeNachfragen = card.status === "wartet_kunde";
  const aktionLaeuft = zuweisenMutation.isPending || statusMutation.isPending;
  const aktionFehlerQuelle = zuweisenMutation.error ?? statusMutation.error;
  const aktionFehlerText =
    zuweisenMutation.isError || statusMutation.isError
      ? aktionFehlerQuelle instanceof ApiError
        ? aktionFehlerQuelle.message
        : "Keine Verbindung — bitte erneut versuchen"
      : null;

  const ueberfaellig = !!faelligkeitIso && faelligkeitIso < heuteIso() && !["abgeschlossen", "abgerechnet", "storniert"].includes(card.status);
  const ort = feedOrtZeile(card);
  const routeZiel = card.geo_lat != null && card.geo_lng != null ? `${card.geo_lat},${card.geo_lng}` : ort || null;
  const hauptaktion = zeigeUebernehmen
    ? { icon: UserPlus, label: "Übernehmen", los: () => zuweisenMutation.mutate() }
    : zeigeStarten
      ? { icon: Play, label: "Starten", los: () => statusMutation.mutate("in_arbeit" as VorgangStatus) }
      : zeigeFertigMelden
        ? { icon: CheckCircle2, label: "Fertig melden", los: () => statusMutation.mutate("abgeschlossen" as VorgangStatus) }
        : zeigeNachfragen
          ? { icon: Bell, label: "Nachfragen", los: () => navigate(`/vorgaenge/${card.id}#email`) }
          : null;
  const fbtn = "inline-flex h-[38px] shrink-0 items-center gap-[7px] rounded-[12px] px-3.5 text-[14.5px] font-semibold";

  return (
    <Blueprint className={`card-feld ${card.status === "storniert" ? "opacity-60 grayscale" : ""}`}>
      <button
        onClick={() => navigate(`/vorgaenge/${card.id}`)}
        className="flex w-full flex-col px-4 pt-3.5 pb-3.5 text-left"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="pt-0.5 text-sekundaer font-medium text-label3">
            {feedKartenMeta(card, LEISTUNGSTYP_LABEL[card.leistungstyp] ?? card.leistungstyp)}
          </span>
          <span className="flex flex-wrap items-center justify-end gap-1.5">
            {card.timer_laeuft && <LaeuftPille groesse="feld" />}
            {card.dauerauftrag_id && (
              <span title="Dauerauftrag" className="text-label2">
                <Repeat size={14} strokeWidth={1.75} aria-hidden="true" />
                <span className="sr-only">Dauerauftrag</span>
              </span>
            )}
            {ueberfaellig && <StatusPille groesse="feld" status="fehlt" label="Überfällig" />}
            <StatusPille groesse="feld" status={vorgangStatusZuToken(card.status)} label={STATUS_LABEL[card.status]} />
          </span>
        </div>
        <span className="mt-1.5 block text-zeile leading-[22px] font-[650] tracking-[-0.015em] text-label">{card.titel}</span>
        <span className="block text-[14.5px] text-label2">{feedAuftragZeile(card)}</span>
        {card.anlage_bezeichnung && <span className="block text-[14.5px] text-label2">{card.anlage_bezeichnung}</span>}
        {ort && (
          <span className="mt-1.5 flex items-start gap-1.5 text-[13.5px] text-label3">
            <MapPin size={15} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{ort}</span>
          </span>
        )}
        {ueberfaellig && faelligkeitIso && (
          <span className="mt-1.5 flex items-center gap-1.5 text-sekundaer font-medium text-st-fehlt">
            <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
            {tageUeberfaellig(faelligkeitIso)} {tageUeberfaellig(faelligkeitIso) === 1 ? "Tag" : "Tage"} überfällig
          </span>
        )}
        {!ueberfaellig && card.status === "wartet_kunde" && (
          <span className="mt-1.5 flex items-center gap-1.5 text-sekundaer text-label2">
            <MessageCircle size={14} strokeWidth={1.75} aria-hidden="true" /> Wartet auf Rückmeldung
          </span>
        )}
        {!ueberfaellig && card.status !== "wartet_kunde" && faelligkeitIso && (
          <span className={`mt-1.5 text-sekundaer font-medium ${faelligkeitsFarbe(faelligkeitIso)}`}>
            Fällig: {new Date(faelligkeitIso).toLocaleDateString("de-DE")}
          </span>
        )}
        {!["abgeschlossen", "abgerechnet", "storniert"].includes(card.status) && (
          <span className="mt-1 text-sekundaer text-label3">
            {card.zugewiesener_name ? `Zugewiesen: ${card.zugewiesener_name}` : "Nicht zugewiesen"}
            {card.ersteller_name ? ` · von ${card.ersteller_name}` : ""}
          </span>
        )}
        {statusMeta ? (
          <span className="mt-1 text-sekundaer text-label3">{statusMeta}</span>
        ) : (
          card.letztes_event_vorschau &&
          card.letztes_event_vorschau !== "Status geändert" && (
            <span className="mt-2 line-clamp-2 rounded-[10px] bg-fill px-2.5 py-1.5 text-sekundaer text-label2">
              {card.letztes_event_vorschau}
            </span>
          )
        )}
        {card.tags.length > 0 && (
          <span className="mt-2 flex flex-wrap gap-1">
            {card.tags.map((tag) => (
              <span key={tag} className="rounded-[6px] bg-fill px-2 py-0.5 text-meta text-label2">
                #{tag}
              </span>
            ))}
          </span>
        )}
      </button>
      <HauptkontaktZeile kontakt={card.hauptkontakt_vor_ort} />
      {(hauptaktion || routeZiel) && (
        <div className="mx-4 flex flex-wrap items-center gap-2 border-t border-sep py-3">
          {aktionFehlerText && <span role="alert" className="w-full text-sekundaer text-st-fehlt">{aktionFehlerText}</span>}
          {routeZiel && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(routeZiel)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${fbtn} bg-fill text-label`}
            >
              <Navigation size={17} strokeWidth={1.75} aria-hidden="true" /> Route
            </a>
          )}
          <span className="grow" />
          {hauptaktion && (
            <button
              type="button"
              onClick={hauptaktion.los}
              disabled={aktionLaeuft}
              className={`${fbtn} bg-tint-solid text-tint-on disabled:opacity-50`}
            >
              <hauptaktion.icon size={17} strokeWidth={1.75} aria-hidden="true" /> {hauptaktion.label}
            </button>
          )}
        </div>
      )}
    </Blueprint>
  );
}

export function FeedPage() {
  const navigate = useNavigate();
  const { currentUser, hatRecht } = useAuth();
  const { felder, zustand, parameter, hatStatusBedingung, sortierung, setSortierung } = useVorgaengeFilter();
  const [ansicht, setAnsicht] = useState<"liste" | "karte">("liste");
  const [zeigeScanner, setZeigeScanner] = useState(false);
  const [scanFehler, setScanFehler] = useState<string | null>(null);

  const { data: stories } = useQuery({ queryKey: ["stories"], queryFn: storiesApi.get });
  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list(), enabled: hatRecht("kunden", "sehen") });

  // Erledigte Vorgänge (abgeschlossen/abgerechnet/storniert) verdrängen sonst die offenen aus dem oberen
  // Feed-Bereich; ohne Status-Bedingung zeigt der Feed deshalb nur offene.
  const wirksamerFilter = useMemo(
    () => (hatStatusBedingung ? parameter : { ...parameter, status: OFFENE_STATUS_FILTER }),
    [parameter, hatStatusBedingung],
  );

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading, error: ladeFehler, refetch: neuLaden } =
    useVorgangsListe(wirksamerFilter);

  const alleStatusZeigen = () => zustand.hinzufuegen({ feld: "status", op: "ist", wert: [...ALLE_STATUS] });
  const suchtext = zustand.sucheVerzoegert.trim();
  const nurOffene = !hatStatusBedingung;

  async function handleScan(code: string) {
    setZeigeScanner(false);
    setScanFehler(null);
    try {
      const anlage = await anlagenApi.byQrCode(code);
      navigate(`/anlagen/${anlage.id}`);
    } catch {
      setScanFehler(`Keine Anlage mit dem Code "${code}" gefunden.`);
    }
  }

  // Die Liste zeigt bewusst nur Seite fuer Seite ("Mehr laden"), aber die
  // Kartenansicht braucht alle zum aktuellen Filter passenden Vorgaenge auf
  // einmal, sonst wuerden Pins fehlen, die einfach noch nicht nachgeladen
  // wurden.
  useAlleSeitenLaden(ansicht === "karte", hasNextPage, fetchNextPage);

  const storyGroups = stories
    ? [...stories.wartet_kunde, ...stories.heute, ...stories.fristen]
    : [];
  const cards = data?.pages.flatMap((p) => p.items) ?? [];
  const punkte: FeedMapPunkt[] = cards
    .filter((c) => c.geo_lat != null && c.geo_lng != null)
    .map((c) => ({
      id: c.id,
      lng: c.geo_lng as number,
      lat: c.geo_lat as number,
      farbe: statusDotFarbe(vorgangStatusZuToken(c.status)),
    }));
  const ohneKoordinatenAnzahl = cards.length - punkte.length;


  const schnellAktiv = (art: Schnellfilter) => zustand.bedingungen.some((b) => istSchnellfilter(b, art));
  // "Heute", "Diese Woche" und "Überfällig" sind alles Fälligkeitsfilter und schließen sich aus; null = alle Chips aus.
  const schnellFilter = (art: Schnellfilter | null) => {
    const war = art !== null && schnellAktiv(art);
    const rest = zustand.bedingungen.filter((b) => !(art === null ? ALLE_SCHNELL : art === "meine" ? ["meine" as const] : FAELLIGKEITS_FILTER).some((k) => istSchnellfilter(b, k)));
    zustand.setBedingungen(art !== null && !war ? [...rest, schnellfilterBedingung(art)] : rest);
  };
  const heuteAktiv = schnellAktiv("heute");
  const datumHeute = new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  const gruss = tagesgruss();
  const vorname = currentUser?.name?.split(" ")[0];

  const keinKundeZugewiesen =
    !!currentUser?.nur_zugewiesene_kunden && kunden !== undefined && kunden.length === 0;

  return (
    <div className="space-y-4 px-1">
      <FeldSeitenkopf
        ueber={heuteAktiv ? datumHeute : undefined}
        titel={heuteAktiv ? `${gruss}${vorname ? `, ${vorname}` : ""}` : "Einsätze"}
        aktionen={
          <>
            <RundKnopf icon={Search} label="Suchen" to="/suche" />
            {hatRecht("vorgaenge", "erstellen") && <RundKnopf icon={Plus} label="Neuer Auftrag" to="/neu" primaer />}
          </>
        }
      />

      {heuteAktiv && <LaufendeZeitKarte />}

      {zeigeScanner && <QrScanner onScan={handleScan} onClose={() => setZeigeScanner(false)} />}
      {scanFehler && (
        <p role="alert" className="text-fliess text-st-fehlt">
          {scanFehler}
        </p>
      )}

      <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-1">
        <FilterChip groesse="feld" label="Heute" aktiv={schnellAktiv("heute")} onClick={() => schnellFilter("heute")} />
        <FilterChip groesse="feld" label="Diese Woche" aktiv={schnellAktiv("woche")} onClick={() => schnellFilter("woche")} />
        <FilterChip groesse="feld" label="Meine" aktiv={schnellAktiv("meine")} onClick={() => schnellFilter("meine")} />
        <FilterChip groesse="feld" label="Überfällig" aktiv={schnellAktiv("ueberfaellig")} onClick={() => schnellFilter("ueberfaellig")} />
        <FilterChip groesse="feld" label="Alle Aufträge" aktiv={false} onClick={() => navigate("/auftraege")} />
        <FilterChip groesse="feld" label="Karte" aktiv={ansicht === "karte"} onClick={() => setAnsicht(ansicht === "karte" ? "liste" : "karte")} />
        {istModulAktiv(currentUser, "highlights") && (
          <button
            type="button"
            onClick={() => navigate("/highlights")}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-[14.5px] font-medium whitespace-nowrap text-label2 shadow-card"
          >
            <Star size={15} strokeWidth={1.75} aria-hidden="true" /> Highlights
          </button>
        )}
        <button
          type="button"
          onClick={() => setZeigeScanner(true)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-[14.5px] font-medium whitespace-nowrap text-label2 shadow-card"
        >
          <ScanLine size={15} strokeWidth={1.75} aria-hidden="true" /> QR-Code scannen
        </button>
      </div>

      {storyGroups.length > 0 && (
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {storyGroups.map((item) => (
            <StoryChip key={`${item.ziel_typ}-${item.ziel_id}`} item={item} />
          ))}
        </div>
      )}

      <FilterLeiste
        felder={felder}
        zustand={zustand}
        suchPlatzhalter="Einsatz, Auftrag, Kunde, Anlage…"
        ansichten="vorgaenge"
        alteVorlageUmrechnen={alteVorlageUmrechnen}
        hinten={<VorgaengeSortierMenue wert={sortierung} onWechsel={setSortierung} />}
      />

      {nurOffene && (
        <p className="text-sekundaer text-label2">
          Nur offene Einsätze ·{" "}
          <button type="button" onClick={alleStatusZeigen} className="font-medium text-tint-text">
            Alle zeigen
          </button>
        </p>
      )}

      {ansicht === "karte" ? (
        isLoading ? (
          <div className="h-[65vh] w-full animate-pulse rounded-lg bg-fill" />
        ) : ladeFehler && !data ? (
          <FehlerZustand fehler={ladeFehler} was="Die Einsätze" onErneut={() => void neuLaden()} />
        ) : punkte.length === 0 ? (
          <EmptyState icon={MapIcon} text="Keine Einsätze mit Standort gefunden." />
        ) : (
          <>
            <Suspense fallback={<div className="h-[65vh] w-full animate-pulse rounded-lg bg-fill" />}>
              <MapboxFeedMap
                punkte={punkte}
                onPunktClick={(id) => navigate(`/vorgaenge/${id}`)}
                className="h-[65vh] w-full rounded-lg"
              />
            </Suspense>
            {ohneKoordinatenAnzahl > 0 && (
              <p className="text-center text-sekundaer text-label2">
                {ohneKoordinatenAnzahl} von {cards.length} Einsätzen ohne Standort nicht auf der Karte angezeigt.
              </p>
            )}
            {hasNextPage && <p className="text-center text-sekundaer text-label2">Lädt weitere Einsätze…</p>}
          </>
        )
      ) : (
        <>
          {isLoading ? (
            <SkeletonList count={4} />
          ) : ladeFehler && !data ? (
            <FehlerZustand fehler={ladeFehler} was="Die Einsätze" onErneut={() => void neuLaden()} />
          ) : cards.length === 0 && keinKundeZugewiesen ? (
            <EmptyState
              icon={Users}
              text="Dir sind noch keine Kunden zugewiesen. Sobald das Büro dir Kunden zuweist, erscheinen hier deren Einsätze."
            />
          ) : cards.length === 0 ? (
            <EmptyState
              icon={Inbox}
              text={
                suchtext
                  ? `Nichts gefunden für ‚${suchtext}‘`
                  : zustand.aktiveAnzahl > 0
                    ? "Keine Treffer für diese Filter"
                    : nurOffene
                      ? "Keine offenen Einsätze. Erledigte und stornierte sind ausgeblendet."
                      : "Noch keine Einsätze angelegt."
              }
              action={
                suchtext || zustand.aktiveAnzahl > 0 ? (
                  <button onClick={zustand.zuruecksetzen} className="btn-ap mt-1 text-sekundaer">
                    Filter zurücksetzen
                  </button>
                ) : (
                  nurOffene && (
                    <button onClick={alleStatusZeigen} className="btn-touch btn-ap mt-1">
                      Alle zeigen
                    </button>
                  )
                )
              }
            />
          ) : (
            <div>
              {gruppiereNachFaelligkeit(cards).map(({ gruppe, cards: gruppenCards }) => (
                <div key={gruppe}>
                  <FeldAbschnitt
                    titel={GRUPPEN_LABEL[gruppe]}
                    rechts={`${gruppenCards.length} ${gruppenCards.length === 1 ? "Einsatz" : "Einsätze"}`}
                  />
                  <div className="space-y-2.5">
                    {gruppenCards.map((card) => (
                      <FeedCardView key={card.id} card={card} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="btn-ap w-full disabled:opacity-50"
            >
              {isFetchingNextPage ? "Lädt…" : "Mehr laden"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
