import { FeldDetailKopf } from "../../components/feld/FeldDetailKopf";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Ban } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import {
  angeboteApi,
  rechnungenApi,
  anlagenApi,
  anlagenFeldDefinitionenApi,
  fahrzeugZuweisungenApi,
  highlightsApi,
  kundenApi,
  leistungsverzeichnisApi,
  lieferantenApi,
  maengelApi,
  mandantEinstellungenApi,
  materialApi,
  materialBedarfeApi,
  partnerApi,
  projektAufgabenApi,
  standorteApi,
  termineApi,
  usersApi,
  vorgangEventsApi,
  vorgaengeApi,
  zeiterfassungApi,
} from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { FormularAbschnitt } from "../../components/FormularAbschnitt";
import { Sheet } from "../../components/apple/Sheet";
import { ZeiteintragSheet } from "../../components/ZeiteintragSheet";
import { useAuth } from "../../context/AuthContext";
import { cacheEvents, cacheKunde, getCachedEvents, getCachedKunde } from "../../offline/cache";
import {
  getOutboxItems,
  queueDokument,
  queueFoto,
  queueKommentar,
  queueStatusChange,
} from "../../offline/outbox";
import { formatSekundenAlsHHMM } from "../../utils/duration";
import { formatEuro } from "../../utils/format";
import { telHref } from "../../utils/vorOrt";
import { istModulAktiv } from "../../utils/module";
import { istOfficeHost } from "../../office/hostname";
import { openPdfBlob } from "../../utils/pdf";
import type {
  Adresse,
  Leistungstyp,
  MangelSchweregrad,
  MangelStatus,
  MaterialBedarfZweck,
  TerminWarnung,
  VorgangAnlage,
  VorgangStatus,
  Zeiterfassung,
} from "../../types";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { useToast } from "../../components/Toast";
import { DetailSkeleton } from "../../components/Skeleton";
import {
  type VerlaufEintrag,
  ANCHOR_ABSCHNITTE,
  ABSCHNITT_ROUTE,
  NEU_MATERIAL,
  sichtbareAnker,
  VORGANG_STATUS_GESCHLOSSEN,
  VORGANG_STATUS_ZEIT_GESPERRT,
  adresseAlsZeile,
  leereAdresse,
} from "./vorgang/konstanten";
import { AnlageImVorgangPanel, type AnlageModus } from "./vorgang/AnlageImVorgangPanel";
import { AnlagenKarte } from "./vorgang/AnlagenKarte";
import { buendleAnlageEvents } from "./vorgang/anlagenVerlauf";
import { ArbeitszeitInhalt } from "./vorgang/ArbeitszeitInhalt";
import { useTelefonat } from "../../components/telefonat/TelefonatProvider";
import { VerlaufInhalt } from "./vorgang/VerlaufInhalt";
import { outboxItemPasst, verlaufEintragPasst, type VerlaufFilter } from "./vorgang/verlaufFilter";
import { PositionenInhalt } from "./vorgang/PositionenInhalt";
import { PartnerAbschnitt } from "./vorgang/PartnerAbschnitt";
import { MaengelAbschnitt } from "./vorgang/MaengelAbschnitt";
import { TermineAbschnitt } from "./vorgang/TermineAbschnitt";
import { UebersichtAbschnitt } from "./vorgang/UebersichtAbschnitt";
import { EinheitZeile, VorgangAuftraggeber, VorgangKontakteGruppe } from "./vorgang/VorgangVorOrt";
import { VerknuepfungTab } from "./vorgang/VerknuepfungTab";
import { VorgangEckdaten } from "./vorgang/VorgangEckdaten";
import { VorgangKopf } from "./vorgang/VorgangKopf";
import { useZuletztGeoeffnetMerken } from "../../components/suche/zuletztGeoeffnet";
import { KopfDialoge } from "./vorgang/KopfDialoge";
import { VorgangTabLeiste } from "./vorgang/VorgangTabLeiste";

// id optional als Prop, damit die Office-Oberflaeche diese Seite in ihrem
// Detail-Panel einbetten kann, ohne dass es einen zweiten, parallel zu
// pflegenden Nachbau braucht. Ohne Prop verhaelt sie sich wie bisher.
export function VorgangDetailPage({
  id: idProp,
  layout = "kompakt",
  // Eigene Unterseite fuer einen einzelnen Abschnitt (Routen /vorgaenge/
  // :id/zeit, /verlauf, /positionen, siehe App.tsx/OfficeApp.tsx und
  // ABSCHNITT_ROUTE oben) -- ausgeloest ueber die jeweilige Anker-Pille
  // bzw. den Einstiegspunkt auf der Uebersicht im "kompakt"-Layout. Im
  // "dicht"-Layout (Office-Inspektor-Spalte) ohne Wirkung, dort sind alle
  // Abschnitte ohnehin schon echte Tabs.
  ansicht = "voll",
  // Nur im "dicht"-Layout relevant: die Office-Vollbild-Route (siehe
  // OfficeApp.tsx, /vorgaenge/:id/vollbild) hat echte Desktop-Breite statt
  // der schmalen Inspektor-Spalte in VorgaengeListe.tsx -- dort lohnt sich
  // eine feste zweite Spalte fuer den Verlauf (immer sichtbar statt Tab,
  // siehe verlaufSpalteBreit unten), in der schmalen Spalte nicht.
  breit = false,
  // Nur "dicht" im Office-Panel: oeffnet die Vorgangs-Seite in voller Breite
  // (Icon-Button in der Kopfzeile plus Eintrag im "..."-Menue).
  onGanzeSeite,
}: {
  id?: string;
  layout?: "kompakt" | "dicht";
  ansicht?: "voll" | "zeit" | "verlauf" | "positionen";
  breit?: boolean;
  onGanzeSeite?: () => void;
} = {}) {
  const bestaetigen = useBestaetigung();
  const telefonat = useTelefonat();
  const toast = useToast();
  const { id: idParam } = useParams<{ id: string }>();
  const id = idProp ?? idParam;
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  // Nur im "dicht"-Layout (Office-Inspektor-Spalte, siehe VorgaengeListe.tsx)
  // werden die Abschnitte zu echten Tabs (ein Panel sichtbar) statt der
  // mobilen Anker-Scroll-Liste (alle Abschnitte untereinander).
  const [desktopTab, setDesktopTab] = useState(ANCHOR_ABSCHNITTE[0].ziel);
  const [aktiverAnker, setAktiverAnker] = useState(ANCHOR_ABSCHNITTE[0].ziel);
  const tabNavRef = useRef<HTMLElement>(null);
  const [tabNavRand, setTabNavRand] = useState({ links: false, rechts: false });
  const tabNavRandAktualisieren = () => {
    const el = tabNavRef.current;
    if (!el) return;
    const links = el.scrollLeft > 2;
    const rechts = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setTabNavRand((alt) => (alt.links === links && alt.rechts === rechts ? alt : { links, rechts }));
  };
  // Weicher Auslauf nur dort, wo noch Tabs verdeckt sind.
  const tabNavMaske = `linear-gradient(to right, ${tabNavRand.links ? "transparent, black 28px" : "black, black 28px"}, ${
    tabNavRand.rechts ? "black calc(100% - 28px), transparent" : "black calc(100% - 28px), black"
  })`;
  // Aktiver Tab soll beim Erscheinen der Leiste/Wechsel nie hinter dem Rand verschwinden -- aber nur
  // dann: jedes Wischen loest ueber onScroll einen Render aus, ein Zentrieren bei jedem Render
  // risse die Leiste sofort auf den aktiven Tab zurueck. Leiste (nicht Seite) direkt scrollen,
  // weil scrollIntoView auf iOS-Safari auch die Seite vertikal mitzieht.
  const zuletztZentriert = useRef<{ leiste: HTMLElement | null; anker: string }>({ leiste: null, anker: "" });
  useEffect(() => {
    const el = tabNavRef.current;
    if (el && (zuletztZentriert.current.leiste !== el || zuletztZentriert.current.anker !== aktiverAnker)) {
      zuletztZentriert.current = { leiste: el, anker: aktiverAnker };
      const tab = el.querySelector<HTMLElement>("[data-aktiv]");
      if (tab) {
        const versatz = tab.getBoundingClientRect().left - el.getBoundingClientRect().left;
        el.scrollTo?.({ left: el.scrollLeft + versatz - (el.clientWidth - tab.offsetWidth) / 2 });
      }
    }
    tabNavRandAktualisieren();
  });
  const istAktiverTab = (ziel: string) => layout !== "dicht" || desktopTab === ziel;
  const tabPanelProps = (ziel: string) =>
    layout === "dicht" ? { role: "tabpanel" as const, "aria-labelledby": `tab-${ziel}` } : {};
  const { currentUser, hatRecht } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dokumentInputRef = useRef<HTMLInputElement>(null);

  const [comment, setComment] = useState("");
  const [kundensichtbar, setKundensichtbar] = useState(false);
  const [anPartner, setAnPartner] = useState(false);
  const [kundenansicht, setKundenansicht] = useState(false);
  // Verlauf-Filter: "system" = Statuswechsel/automatische Eintraege,
  // "kommentare" = alles Nutzergenerierte (Kommentar/Foto/Unterschrift/
  // Dokument), "email" = E-Mail-Verlauf -- rein clientseitig auf der
  // bereits geladenen Liste, kein eigener Endpunkt noetig.
  const [verlaufFilter, setVerlaufFilter] = useState<VerlaufFilter>("alle");
  const [showMentionPicker, setShowMentionPicker] = useState(false);
  const [showUnterschriftPad, setShowUnterschriftPad] = useState(false);
  const [taetigkeit, setTaetigkeit] = useState("");
  // Zeit-Tab: Sheet zum Anlegen/Bearbeiten eines Eintrags (Stufe 1, siehe
  // docs/konzepte/ZEITERFASSUNG.md) -- offen, wenn zeitSheetModus gesetzt
  // ist. "neu" oeffnet leer (vorbelegt mit diesem Vorgang, kategorie=
  // "auftrag"), km/Fahrzeug sind darin ein optionales Feld statt eines
  // eigenen "Fahrt"-Einstiegs (Konzept Abschnitt 11); ein Eintrag oeffnet
  // zum Bearbeiten.
  const [zeitSheetModus, setZeitSheetModus] = useState<"neu" | Zeiterfassung | null>(null);
  // Kleines Taetigkeits-Sheet, das automatisch nach "Stoppen" erscheint --
  // der gerade beendete Eintrag, oder null wenn keins offen ist.
  const [nachStoppenEintrag, setNachStoppenEintrag] = useState<Zeiterfassung | null>(null);
  const [nachStoppenTaetigkeit, setNachStoppenTaetigkeit] = useState("");
  // Buchungsablauf (Stufe 2, siehe docs/konzepte/ZEITERFASSUNG.md
  // Abschnitt 6.1) -- Auswahl im Zeit-Tab, alle ausgewaehlten Eintraege
  // muessen denselben Buchungsstatus haben (siehe kannZeitAuswaehlen unten).
  const [ausgewaehlteZeitIds, setAusgewaehlteZeitIds] = useState<Set<string>>(new Set());
  const [stornierenModus, setStornierenModus] = useState(false);
  const [stornierenGrund, setStornierenGrund] = useState("");
  const [showTerminForm, setShowTerminForm] = useState(false);
  const [terminWarnungen, setTerminWarnungen] = useState<TerminWarnung[]>([]);
  const [terminTechnikerId, setTerminTechnikerId] = useState("");
  const [terminTitel, setTerminTitel] = useState("");
  const [terminStart, setTerminStart] = useState("");
  const [terminEnde, setTerminEnde] = useState("");
  const [terminWocheOffset, setTerminWocheOffset] = useState(0);
  const [showMangelForm, setShowMangelForm] = useState(false);
  const [mangelBeschreibung, setMangelBeschreibung] = useState("");
  const [mangelSchweregrad, setMangelSchweregrad] = useState<MangelSchweregrad>("mittel");
  const [showMaterialForm, setShowMaterialForm] = useState(false);
  const [materialId, setMaterialId] = useState("");
  const [materialMenge, setMaterialMenge] = useState("");
  const [materialLagerId, setMaterialLagerId] = useState("");
  const [showLeistungForm, setShowLeistungForm] = useState(false);
  const [lvPositionId, setLvPositionId] = useState("");
  const [lvMenge, setLvMenge] = useState("");
  const [showPartnerForm, setShowPartnerForm] = useState(false);
  const [partnerAuswahl, setPartnerAuswahl] = useState("");
  const [partnerHonorar, setPartnerHonorar] = useState("");
  const [partnerWarnung, setPartnerWarnung] = useState(false);
  const [showBedarfForm, setShowBedarfForm] = useState(false);
  const [bedarfMaterialId, setBedarfMaterialId] = useState("");
  const [bedarfMenge, setBedarfMenge] = useState("");
  const [bedarfZweck, setBedarfZweck] = useState<MaterialBedarfZweck>("bestellung");
  const [bedarfNotiz, setBedarfNotiz] = useState("");
  const [bedarfNeuBezeichnung, setBedarfNeuBezeichnung] = useState("");
  const [bedarfNeuEinheit, setBedarfNeuEinheit] = useState("Stk");
  const [bedarfNeuEinzelpreis, setBedarfNeuEinzelpreis] = useState("");
  const [bedarfNeuLieferantId, setBedarfNeuLieferantId] = useState("");
  const [editingZuordnung, setEditingZuordnung] = useState(false);
  const [editKundeId, setEditKundeId] = useState("");
  const [editAnlageId, setEditAnlageId] = useState("");
  const [zuordnungError, setZuordnungError] = useState<string | null>(null);
  const [editingAdresse, setEditingAdresse] = useState(false);
  const [adresseForm, setAdresseForm] = useState(() => leereAdresse(null));
  const [adresseError, setAdresseError] = useState<string | null>(null);
  const [showWartetKundeDialog, setShowWartetKundeDialog] = useState(false);
  const [wiedervorlageTage, setWiedervorlageTage] = useState("");
  const [showFolgeAuftragDialog, setShowFolgeAuftragDialog] = useState(false);
  const [folgeAuftragLeistungstyp, setFolgeAuftragLeistungstyp] = useState<Leistungstyp>("stoerung");
  const [folgeVorgangId, setFolgeVorgangId] = useState<string | null>(null);
  // Gemeinsame Fehleranzeige fuer alle Aktionen unten, die keinen eigenen
  // Inline-Fehlertext neben einem Formular haben (z. B. Uebernehmen, Foto-
  // Upload, Timer) -- sonst verpufft ein Fehlschlag beim Techniker unsichtbar.
  const [aktionsFehler, setAktionsFehler] = useState<string | null>(null);
  const meldeAktionsFehler = (err: unknown) =>
    setAktionsFehler(
      err instanceof ApiError ? err.message : "Verbindung fehlgeschlagen — bitte erneut versuchen.",
    );

  const kannDisponieren = hatRecht("vorgaenge", "bearbeiten");
  const kannLoeschen = hatRecht("vorgaenge", "loeschen");
  const kannPartnerVerwalten =
    istModulAktiv(currentUser, "nachunternehmer") && hatRecht("partner", "bearbeiten");

  const {
    data: vorgang,
    isError: vorgangIstFehler,
    error: vorgangFehler,
  } = useQuery({
    queryKey: ["vorgang", id],
    queryFn: () => vorgaengeApi.get(id!),
    enabled: !!id,
    retry: false,
  });
  const { data: kunde } = useQuery({
    queryKey: ["kunde", vorgang?.kunde_id],
    queryFn: async () => {
      try {
        const result = await kundenApi.get(vorgang!.kunde_id);
        await cacheKunde(result);
        return result;
      } catch (err) {
        if (!navigator.onLine) {
          const cached = await getCachedKunde(vorgang!.kunde_id);
          if (cached) return cached;
        }
        throw err;
      }
    },
    enabled: !!vorgang,
  });
  useZuletztGeoeffnetMerken(
    vorgang
      ? {
          kategorie: "vorgang",
          id: vorgang.id,
          titel: `${vorgang.vorgangsnummer} · ${vorgang.titel}`,
          untertitel: kunde?.name ?? "",
          status: vorgang.status,
        }
      : null,
  );
  const { data: anlage } = useQuery({
    queryKey: ["anlage", vorgang?.anlage_id],
    queryFn: () => anlagenApi.get(vorgang!.anlage_id!),
    enabled: !!vorgang?.anlage_id,
  });
  const { data: standort } = useQuery({
    queryKey: ["standort", vorgang?.standort_id],
    queryFn: () => standorteApi.get(vorgang!.standort_id!),
    enabled: !!vorgang?.standort_id,
  });
  // Ohne Zugehoerigkeit gibt es weder Tab noch Abfrage. Ist der Vorgang eigenstaendig gefuehrt und
  // fehlt das Recht, liefert der Server die IDs als null -- dann verschwindet der Tab von selbst.
  const gehoertZuProjekt = !!(vorgang?.projekt_id || vorgang?.auftrag_id);
  const {
    data: verknuepfung,
    isLoading: verknuepfungLaedt,
    isError: verknuepfungFehler,
    refetch: verknuepfungNeuLaden,
  } = useQuery({
    queryKey: ["vorgang-verknuepfung", id],
    queryFn: () => vorgaengeApi.verknuepfung(id!),
    enabled: !!id && gehoertZuProjekt,
    retry: false,
  });
  useEffect(() => {
    if (vorgang && !gehoertZuProjekt && desktopTab === "abschnitt-projekt") setDesktopTab(ANCHOR_ABSCHNITTE[0].ziel);
  }, [vorgang, gehoertZuProjekt, desktopTab]);
  const eigenstaendigMutation = useMutation({
    mutationFn: (an: boolean) => vorgaengeApi.eigenstaendig(id!, an),
    onSuccess: () => {
      for (const key of [["vorgang", id], ["vorgang-verknuepfung", id], ["vorgang-events", id], ["feed"]]) {
        queryClient.invalidateQueries({ queryKey: key });
      }
    },
    onError: meldeAktionsFehler,
  });
  const { data: parentVorgang } = useQuery({
    queryKey: ["vorgang", vorgang?.parent_vorgang_id],
    queryFn: () => vorgaengeApi.get(vorgang!.parent_vorgang_id!),
    enabled: !!vorgang?.parent_vorgang_id,
  });
  const { data: folgeAuftraege } = useQuery({
    queryKey: ["vorgaenge", "folge", id],
    queryFn: () => vorgaengeApi.list({ parent_vorgang_id: id! }),
    enabled: !!id,
  });
  const { data: mandantEinstellungen } = useQuery({
    queryKey: ["mandant-einstellungen"],
    queryFn: mandantEinstellungenApi.get,
    enabled: showWartetKundeDialog,
  });
  const { data: vorgangAnlagen } = useQuery({
    queryKey: ["vorgang-anlagen", id],
    queryFn: () => vorgaengeApi.anlagen(id!),
    enabled: !!id,
  });
  const { data: anlagenDefinitionen } = useQuery({
    queryKey: ["anlagen-feld-definitionen"],
    queryFn: () => anlagenFeldDefinitionenApi.list(),
    enabled: !!id && layout === "dicht",
  });
  // Ein Panel für Karte, Reiter und Schnellaktion; "bearbeiten" setzt den Bearbeiten-Modus.
  const [anlagePanel, setAnlagePanel] = useState<{ modus: AnlageModus; bearbeiten: VorgangAnlage | null } | null>(null);
  const anlageEntfernenMutation = useMutation({
    meta: { erfolg: "Entfernt" },
    mutationFn: (anlageId: string) => vorgaengeApi.anlageEntfernen(id!, anlageId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vorgang-anlagen", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang", id] });
    },
    onError: meldeAktionsFehler,
  });
  const { data: alleKunden } = useQuery({
    queryKey: ["kunden"],
    queryFn: () => kundenApi.list(),
    enabled: editingZuordnung,
  });
  const { data: anlagenFuerEditKunde } = useQuery({
    queryKey: ["anlagen", editKundeId],
    queryFn: () => anlagenApi.list(editKundeId),
    enabled: editingZuordnung && !!editKundeId,
  });
  const zuordnungMutation = useMutation({
    mutationFn: () =>
      vorgaengeApi.update(id!, { kunde_id: editKundeId, anlage_id: editAnlageId || null }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vorgang", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      setEditingZuordnung(false);
      setZuordnungError(null);
    },
    onError: (err) =>
      setZuordnungError(
        err instanceof ApiError ? err.message : "Verbindung fehlgeschlagen — bitte erneut versuchen.",
      ),
  });
  const adresseMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      vorgaengeApi.update(id!, {
        adresse:
          adresseForm.strasse || adresseForm.plz || adresseForm.ort
            ? {
                strasse: adresseForm.strasse || undefined,
                plz: adresseForm.plz || undefined,
                ort: adresseForm.ort || undefined,
              }
            : null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vorgang", id] });
      setEditingAdresse(false);
      setAdresseError(null);
    },
    onError: (err) =>
      setAdresseError(
        err instanceof ApiError ? err.message : "Verbindung fehlgeschlagen — bitte erneut versuchen.",
      ),
  });
  const { data: events } = useQuery({
    queryKey: ["vorgang-events", id],
    queryFn: async () => {
      try {
        const result = await vorgangEventsApi.list(id!);
        await cacheEvents(result);
        return result;
      } catch (err) {
        if (!navigator.onLine) return getCachedEvents(id!);
        throw err;
      }
    },
    enabled: !!id,
  });
  // Gleicher queryKey wie in der EmailSection weiter unten -- React Query
  // dedupliziert daher den Request, es wird trotz zwei useQuery-Aufrufen
  // nur einmal geladen.
  const { data: emails } = useQuery({
    queryKey: ["vorgang-emails", id],
    queryFn: () => vorgaengeApi.emails(id!),
    enabled: !!id,
  });
  const { data: outboxItems } = useQuery({
    queryKey: ["outbox", id],
    queryFn: () => getOutboxItems(id!),
    enabled: !!id,
  });
  const { data: users } = useQuery({ queryKey: ["users", "auswahl"], queryFn: usersApi.auswahl, enabled: hatRecht("mitarbeiterverwaltung", "sehen") });
  const { data: laufenderTimer } = useQuery({
    queryKey: ["zeiterfassung-laufend"],
    queryFn: zeiterfassungApi.laufend,
  });
  const { data: zeiterfassungListe } = useQuery({
    queryKey: ["zeiterfassung", id],
    queryFn: () => zeiterfassungApi.list(id!),
    enabled: !!id,
  });
  const { data: termine } = useQuery({
    queryKey: ["termine", "vorgang", id],
    queryFn: () => termineApi.list({ vorgang_id: id! }),
    enabled: !!id,
  });

  const terminMutation = useMutation({
    mutationFn: () =>
      termineApi.create({
        vorgang_id: id!,
        techniker_id: terminTechnikerId,
        titel: terminTitel,
        start_at: new Date(terminStart).toISOString(),
        ende_at: new Date(terminEnde).toISOString(),
      }),
    onSuccess: (result) => {
      setTerminWarnungen(result.warnungen);
      setShowTerminForm(false);
      setTerminTitel("");
      queryClient.invalidateQueries({ queryKey: ["termine", "vorgang", id] });
    },
    onError: meldeAktionsFehler,
  });

  const { data: maengel } = useQuery({
    queryKey: ["maengel", "vorgang", id],
    queryFn: () => maengelApi.list({ vorgang_id: id! }),
    enabled: !!id,
  });

  // Kein Rechte-Gate hier: das Backend liefert bei vorgang_id-Filter
  // ohnehin nur Kanban-Aufgaben mit "projekte"-Recht plus die eigenen
  // privaten Aufgaben (siehe app/api/routes/projekte.py) -- Techniker ohne
  // Projekte-Recht sollen ihre privat verknuepften Aufgaben trotzdem sehen.
  const { data: verknuepfteAufgaben } = useQuery({
    queryKey: ["projekt-aufgaben", "vorgang", id],
    queryFn: () => projektAufgabenApi.list({ vorgang_id: id! }),
    enabled: !!id,
  });

  const mangelMutation = useMutation({
    mutationFn: () =>
      maengelApi.create({ vorgang_id: id!, beschreibung: mangelBeschreibung, schweregrad: mangelSchweregrad }),
    onSuccess: () => {
      setShowMangelForm(false);
      setMangelBeschreibung("");
      queryClient.invalidateQueries({ queryKey: ["maengel", "vorgang", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
    },
    onError: meldeAktionsFehler,
  });
  // `mangelMutation.isPending` allein reicht nicht als Doppel-Submit-Schutz --
  // zwei sehr schnelle Klicks koennen beide feuern, bevor React nach dem
  // ersten mutate()-Aufruf neu gerendert hat (disabled greift dann zu spaet).
  // Ref ist synchron, unabhaengig vom Render-Zyklus.
  const mangelErfassenLaeuft = useRef(false);
  const mangelErfassen = () => {
    if (!mangelBeschreibung.trim() || mangelErfassenLaeuft.current) return;
    mangelErfassenLaeuft.current = true;
    mangelMutation.mutate(undefined, { onSettled: () => (mangelErfassenLaeuft.current = false) });
  };

  const mangelStatusMutation = useMutation({
    meta: { erfolg: "Status geändert" },
    mutationFn: ({ mangelId, status }: { mangelId: string; status: MangelStatus }) =>
      maengelApi.update(mangelId, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["maengel", "vorgang", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
    },
    onError: meldeAktionsFehler,
  });

  const deleteMangelMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (mangelId: string) => maengelApi.remove(mangelId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["maengel", "vorgang", id] }),
    onError: meldeAktionsFehler,
  });

  const deleteTerminMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (terminId: string) => termineApi.remove(terminId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["termine", "vorgang", id] }),
    onError: meldeAktionsFehler,
  });

  const kannPapierkorbLoeschen = currentUser?.role === "loesch_operativ";

  const angebotAusMaengelnMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: (mangelIds: string[]) => angeboteApi.createFromMaengel(mangelIds),
    onSuccess: (angebot) => navigate(`/angebote/${angebot.id}`),
    onError: meldeAktionsFehler,
  });

  const angebotAusVorgangMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () => angeboteApi.createFromVorgang(id!),
    onSuccess: (angebot) => navigate(`/angebote/${angebot.id}`),
    onError: meldeAktionsFehler,
  });

  const rechnungAusVorgangMutation = useMutation({
    mutationFn: () => rechnungenApi.create({ kunde_id: vorgang!.kunde_id, vorgang_id: id }),
    onSuccess: (rechnung) => navigate(`/rechnungen/${rechnung.id}`),
    onError: meldeAktionsFehler,
  });

  const maengelProtokollMutation = useMutation({
    mutationFn: () => maengelApi.protokollPdf(id!),
    onSuccess: openPdfBlob,
    onError: meldeAktionsFehler,
  });

  const highlightMutation = useMutation({
    mutationFn: (eventId: number) => highlightsApi.create(eventId),
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        setAktionsFehler("Dieses Foto ist bereits als Highlight markiert.");
      } else {
        meldeAktionsFehler(err);
      }
    },
  });

  const { data: materialListe } = useQuery({ queryKey: ["material"], queryFn: () => materialApi.list(), enabled: hatRecht("material", "sehen") });
  const { data: alleAnlagenFuerLager } = useQuery({
    queryKey: ["lagerorte"],
    queryFn: () => anlagenApi.list(),
    enabled: showMaterialForm,
  });
  const lagerorte = (alleAnlagenFuerLager ?? []).filter((a) => a.objekttyp !== "kundenanlage");
  const { data: meinFahrzeug } = useQuery({
    queryKey: ["fahrzeug-mir"],
    queryFn: fahrzeugZuweisungenApi.mir,
    enabled: showMaterialForm && !!currentUser?.nur_zugewiesene_kunden,
  });

  const materialVerwendenMutation = useMutation({
    mutationFn: () => materialApi.verwenden(materialId, id!, materialLagerId, materialMenge),
    onSuccess: () => {
      setShowMaterialForm(false);
      setMaterialId("");
      setMaterialMenge("");
      setMaterialLagerId("");
      queryClient.invalidateQueries({ queryKey: ["material"] });
      queryClient.invalidateQueries({ queryKey: ["stories"] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["material-verwendungen", "vorgang", id] });
    },
    onError: meldeAktionsFehler,
  });

  const { data: leistungsverzeichnis } = useQuery({
    queryKey: ["leistungsverzeichnis", kunde?.id],
    queryFn: () => leistungsverzeichnisApi.list(kunde!.id),
    enabled: showLeistungForm && !!kunde,
  });

  const leistungVerwendenMutation = useMutation({
    mutationFn: () => leistungsverzeichnisApi.verwenden(lvPositionId, id!, lvMenge),
    onSuccess: () => {
      setShowLeistungForm(false);
      setLvPositionId("");
      setLvMenge("");
      queryClient.invalidateQueries({ queryKey: ["stories"] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["leistungsverzeichnis-verwendungen", "vorgang", id] });
    },
    onError: meldeAktionsFehler,
  });

  const lvVerwendungEntfernenMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (verwendungId: string) => leistungsverzeichnisApi.verwendungEntfernen(verwendungId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["leistungsverzeichnis-verwendungen", "vorgang", id] }),
    onError: meldeAktionsFehler,
  });

  const { data: partnerListe } = useQuery({
    queryKey: ["partner"],
    queryFn: () => partnerApi.list(),
    enabled: showPartnerForm && kannPartnerVerwalten,
  });
  const { data: zugewiesenerPartner } = useQuery({
    queryKey: ["partner", vorgang?.partner_id],
    queryFn: () => partnerApi.get(vorgang!.partner_id!),
    enabled: istModulAktiv(currentUser, "nachunternehmer") && hatRecht("partner", "sehen") && !!vorgang?.partner_id,
  });
  const partnerKommentarMoeglich = istModulAktiv(currentUser, "nachunternehmer") && !!vorgang?.partner_id;

  const partnerZuweisenMutation = useMutation({
    mutationFn: () => vorgaengeApi.partnerZuweisen(id!, partnerAuswahl, partnerHonorar || undefined),
    onSuccess: (antwort) => {
      setShowPartnerForm(false);
      setPartnerAuswahl("");
      setPartnerHonorar("");
      setPartnerWarnung(antwort.freistellungsbescheinigung_warnung);
      queryClient.invalidateQueries({ queryKey: ["vorgang", id] });
    },
    onError: meldeAktionsFehler,
  });

  const partnerAufhebenMutation = useMutation({
    mutationFn: () => vorgaengeApi.partnerZuweisen(id!, null),
    onSuccess: () => {
      setPartnerWarnung(false);
      queryClient.invalidateQueries({ queryKey: ["vorgang", id] });
    },
    onError: meldeAktionsFehler,
  });

  useEffect(() => {
    if (showBedarfForm && vorgang) {
      setBedarfZweck(vorgang.leistungstyp === "planung" || vorgang.leistungstyp === "beratung" ? "angebot" : "bestellung");
    }
  }, [showBedarfForm, vorgang]);

  const { data: materialBedarfe } = useQuery({
    queryKey: ["material-bedarfe", "vorgang", id],
    queryFn: () => materialBedarfeApi.list({ vorgang_id: id! }),
    enabled: !!id,
  });
  const { data: materialVerwendungen } = useQuery({
    queryKey: ["material-verwendungen", "vorgang", id],
    queryFn: () => materialApi.verwendungen(id!),
    enabled: !!id,
  });
  const { data: lvVerwendungen } = useQuery({
    queryKey: ["leistungsverzeichnis-verwendungen", "vorgang", id],
    queryFn: () => leistungsverzeichnisApi.verwendungen(id!),
    enabled: !!id,
  });
  const { data: lieferantenFuerNeuesMaterial } = useQuery({
    queryKey: ["lieferanten"],
    queryFn: () => lieferantenApi.list(),
    enabled: showBedarfForm && bedarfMaterialId === NEU_MATERIAL,
  });

  const materialBedarfMutation = useMutation({
    mutationFn: async () => {
      // Wenn das Material noch nicht im Katalog existiert (haeufiger Fall
      // bei einer Erstbestellung), wird es hier mit Bestand 0 angelegt --
      // der Bedarf haengt sich danach an den neuen Katalogeintrag, statt
      // eine eigene Freitext-Ablage zu brauchen.
      const materialId =
        bedarfMaterialId === NEU_MATERIAL
          ? (
              await materialApi.create({
                bezeichnung: bedarfNeuBezeichnung,
                einheit: bedarfNeuEinheit,
                einzelpreis: bedarfNeuEinzelpreis || undefined,
                lieferant_id: bedarfNeuLieferantId || undefined,
              })
            ).id
          : bedarfMaterialId;
      return materialBedarfeApi.create({
        material_id: materialId,
        vorgang_id: id!,
        menge: bedarfMenge,
        zweck: bedarfZweck,
        notiz: bedarfNotiz || undefined,
      });
    },
    onSuccess: () => {
      setShowBedarfForm(false);
      setBedarfMaterialId("");
      setBedarfMenge("");
      setBedarfNotiz("");
      setBedarfNeuBezeichnung("");
      setBedarfNeuEinheit("Stk");
      setBedarfNeuEinzelpreis("");
      setBedarfNeuLieferantId("");
      queryClient.invalidateQueries({ queryKey: ["material-bedarfe", "vorgang", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["material"] });
    },
    onError: meldeAktionsFehler,
  });

  const bedarfEntfernenMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (bedarfId: string) => materialBedarfeApi.remove(bedarfId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["material-bedarfe", "vorgang", id] }),
    onError: meldeAktionsFehler,
  });

  const deleteVorgangMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => vorgaengeApi.remove(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      navigate("/feed");
    },
    onError: meldeAktionsFehler,
  });

  const statusMutation = useMutation({
    meta: { erfolg: "Status geändert" },
    mutationFn: async ({
      status,
      wiedervorlageTage,
    }: {
      status: VorgangStatus;
      wiedervorlageTage?: number;
    }) => {
      try {
        return await vorgaengeApi.update(id!, {
          status,
          ...(wiedervorlageTage ? { wiedervorlage_tage: wiedervorlageTage } : {}),
        });
      } catch (err) {
        if (err instanceof ApiError) throw err; // echte Ablehnung, nicht queuen
        await queueStatusChange(id!, status); // Netzwerkfehler -> offline
        return null;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vorgang", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["outbox", id] });
    },
    onError: meldeAktionsFehler,
  });

  const folgeAuftragMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: (leistungstyp: Leistungstyp) => vorgaengeApi.folgeAuftrag(id!, leistungstyp),
    onSuccess: (result) => {
      setFolgeVorgangId(result.id);
      queryClient.invalidateQueries({ queryKey: ["vorgaenge", "folge", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
    },
    onError: meldeAktionsFehler,
  });

  const uebernehmenMutation = useMutation({
    meta: { erfolg: "Übernommen" },
    mutationFn: () => vorgaengeApi.uebernehmen(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vorgang", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
    },
    onError: meldeAktionsFehler,
  });

  const prioritaetMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (prioritaet: number) => vorgaengeApi.update(id!, { prioritaet }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["vorgang", id] }),
    onError: meldeAktionsFehler,
  });

  // Eigener Fehlerpfad statt Select-Wert: die Chips zeigen immer den
  // gespeicherten Wert, nach einem Fehlschlag bleibt also nichts Falsches stehen.
  const zuweisenMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (userId: string | null) => vorgaengeApi.update(id!, { zugewiesener_user_id: userId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vorgang", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
    },
    onError: meldeAktionsFehler,
  });

  const faelligkeitMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    // Mittag lokal, damit die Zeitzonenumrechnung das Datum nicht verschiebt.
    mutationFn: (datum: string | null) =>
      vorgaengeApi.update(id!, { faelligkeit_am: datum ? new Date(`${datum}T12:00:00`).toISOString() : null }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["vorgang", id] }),
    onError: meldeAktionsFehler,
  });

  const commentMutation = useMutation({
    mutationFn: async () => {
      try {
        return await vorgangEventsApi.create(id!, {
          event_type: "kommentar",
          body: comment,
          kundensichtbar,
          partner_sichtbar: partnerKommentarMoeglich && anPartner,
          client_uuid: crypto.randomUUID(),
        });
      } catch (err) {
        if (err instanceof ApiError) throw err; // echte Ablehnung, nicht queuen
        await queueKommentar(id!, comment, kundensichtbar, partnerKommentarMoeglich && anPartner); // Netzwerkfehler -> offline
        return null;
      }
    },
    onSuccess: () => {
      setComment("");
      setKundensichtbar(false);
      setAnPartner(false);
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["outbox", id] });
    },
    onError: meldeAktionsFehler,
  });

  const fotoMutation = useMutation({
    mutationFn: async (file: File) => {
      const clientUuid = crypto.randomUUID();
      try {
        return await vorgangEventsApi.uploadFoto(
          id!,
          file,
          file.name,
          kundensichtbar,
          undefined,
          clientUuid,
        );
      } catch (err) {
        if (err instanceof ApiError) throw err;
        await queueFoto(id!, file, file.name, kundensichtbar, clientUuid);
        return null;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["outbox", id] });
    },
    onError: meldeAktionsFehler,
  });

  const dokumentMutation = useMutation({
    mutationFn: async (file: File) => {
      const clientUuid = crypto.randomUUID();
      try {
        return await vorgangEventsApi.uploadDokument(
          id!,
          file,
          file.name,
          kundensichtbar,
          undefined,
          clientUuid,
        );
      } catch (err) {
        if (err instanceof ApiError) throw err;
        await queueDokument(id!, file, file.name, kundensichtbar, clientUuid);
        return null;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["outbox", id] });
    },
    onError: meldeAktionsFehler,
  });

  const unterschriftMutation = useMutation({
    mutationFn: ({ blob, unterzeichnerName }: { blob: Blob; unterzeichnerName: string }) =>
      vorgangEventsApi.uploadUnterschrift(id!, blob, unterzeichnerName),
    onSuccess: () => {
      setShowUnterschriftPad(false);
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
    },
  });

  const startTimerMutation = useMutation({
    mutationFn: () => zeiterfassungApi.start(id!, taetigkeit || undefined),
    onSuccess: () => {
      setTaetigkeit("");
      queryClient.invalidateQueries({ queryKey: ["zeiterfassung-laufend"] });
      queryClient.invalidateQueries({ queryKey: ["zeiterfassung", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
    onError: meldeAktionsFehler,
  });

  const stopTimerMutation = useMutation({
    mutationFn: (timerId: string) => zeiterfassungApi.stop(timerId),
    onSuccess: (gestoppterEintrag) => {
      queryClient.invalidateQueries({ queryKey: ["zeiterfassung-laufend"] });
      queryClient.invalidateQueries({ queryKey: ["zeiterfassung", id] });
      queryClient.invalidateQueries({ queryKey: ["vorgang-events", id] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      // Automatisches Taetigkeits-Sheet nach dem Stoppen (Stufe 1, siehe
      // docs/konzepte/ZEITERFASSUNG.md) -- nur wenn die Taetigkeit noch
      // fehlt, sonst waere die Nachfrage ueberfluessig.
      if (!gestoppterEintrag.taetigkeit) {
        setNachStoppenEintrag(gestoppterEintrag);
        setNachStoppenTaetigkeit("");
      }
    },
    onError: meldeAktionsFehler,
  });

  const nachStoppenTaetigkeitMutation = useMutation({
    mutationFn: () =>
      zeiterfassungApi.aktualisieren(nachStoppenEintrag!.id, { taetigkeit: nachStoppenTaetigkeit }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["zeiterfassung", id] });
      setNachStoppenEintrag(null);
    },
    onError: meldeAktionsFehler,
  });

  function nachBuchungsaktionAufraeumen() {
    queryClient.invalidateQueries({ queryKey: ["zeiterfassung", id] });
    setAusgewaehlteZeitIds(new Set());
    setStornierenModus(false);
    setStornierenGrund("");
  }

  const vormerkenMutation = useMutation({
    mutationFn: (ids: string[]) => zeiterfassungApi.vormerken(ids),
    onSuccess: nachBuchungsaktionAufraeumen,
    onError: meldeAktionsFehler,
  });
  const zurueckziehenMutation = useMutation({
    mutationFn: (ids: string[]) => zeiterfassungApi.vormerkungZurueckziehen(ids),
    onSuccess: nachBuchungsaktionAufraeumen,
    onError: meldeAktionsFehler,
  });
  const buchenMutation = useMutation({
    mutationFn: (ids: string[]) => zeiterfassungApi.buchen(ids),
    onSuccess: nachBuchungsaktionAufraeumen,
    onError: meldeAktionsFehler,
  });
  const stornierenMutation = useMutation({
    mutationFn: () => zeiterfassungApi.buchungStornieren([...ausgewaehlteZeitIds], stornierenGrund),
    onSuccess: nachBuchungsaktionAufraeumen,
    onError: meldeAktionsFehler,
  });

  if (vorgangIstFehler) {
    return (
      <div className="space-y-4">
        <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
          ← Zurück
        </button>
        <EmptyState
          icon={Ban}
          text={
            vorgangFehler instanceof ApiError && vorgangFehler.status === 404
              ? "Vorgang nicht gefunden oder kein Zugriff."
              : "Vorgang konnte nicht geladen werden."
          }
        />
      </div>
    );
  }
  if (!vorgang) return <DetailSkeleton />;

  // Eigene Adresse am Vorgang hat Vorrang; ohne sie zeigen wir die Adresse
  // des zugeordneten Standorts bzw. ersatzweise der Anlage, damit die Karte
  // auch beim reinen Auswaehlen eines Standorts erscheint.
  const anzeigeAdresse: Adresse | null = vorgang.adresse ?? standort?.adresse ?? anlage?.adresse ?? null;
  // Koordinaten nur vertrauen, wenn die angezeigte Adresse tatsaechlich vom
  // Standort/der Anlage kommt (siehe Kommentar zu anzeigeAdresse) -- ein
  // manueller Adress-Override am Vorgang selbst hat keine eigenen
  // geo_lat/geo_lng-Spalten und darf nicht versehentlich die Koordinaten
  // eines ganz anderen Orts anzeigen.
  const kartenKoordinaten: { lng: number; lat: number } | null =
    !vorgang.adresse && standort?.geo_lat != null && standort?.geo_lng != null
      ? { lng: standort.geo_lng, lat: standort.geo_lat }
      : !vorgang.adresse && anlage?.geo_lat != null && anlage?.geo_lng != null
        ? { lng: anlage.geo_lng, lat: anlage.geo_lat }
        : null;

  // Neuestes Ereignis oben, ältestes unten -- der Backend-Endpunkt liefert
  // bereits "ORDER BY id DESC" (siehe app/api/routes/vorgang_events.py),
  // hier also unveraendert uebernehmen statt umzudrehen.
  // Telefonate sind immer intern (kundensichtbar=false) -- der zweite Test ist ein Sicherheitsnetz.
  const sichtbareEvents = buendleAnlageEvents(
    kundenansicht ? (events ?? []).filter((e) => e.kundensichtbar && e.event_type !== "telefonat") : events ?? [],
  );
  const eigeneOutboxItems = (outboxItems ?? []).filter((i) => i.vorgang_id === id);

  // E-Mails laufen im gemeinsamen Verlauf mit den Kommentaren statt in einer
  // eigenen Box (siehe Design-Vorschlag). Nur in der internen Ansicht: das
  // Kundenportal kennt EmailLog nicht, die "Kundenansicht"-Vorschau soll
  // deshalb nicht mehr zeigen, als der Kunde dort tatsaechlich sieht.
  const verlaufEintraege: VerlaufEintrag[] = [
    ...sichtbareEvents.map((event): VerlaufEintrag => ({ art: "event", zeit: event.created_at, event })),
    ...(kundenansicht ? [] : (emails ?? []).map((email): VerlaufEintrag => ({ art: "email", zeit: email.created_at, email }))),
  ].sort((a, b) => new Date(b.zeit).getTime() - new Date(a.zeit).getTime());
  const verlaufEintraegeGefiltert = verlaufEintraege.filter((eintrag) => verlaufEintragPasst(eintrag, verlaufFilter));
  const eigeneOutboxItemsGefiltert = eigeneOutboxItems.filter((item) => outboxItemPasst(item, verlaufFilter));

  const gesamtSekunden = (zeiterfassungListe ?? []).reduce((summe, e) => {
    if (!e.ende_at) return summe;
    return summe + (new Date(e.ende_at).getTime() - new Date(e.start_at).getTime()) / 1000;
  }, 0);
  const gesamtStunden = formatSekundenAlsHHMM(gesamtSekunden);
  const gesamtKm = (zeiterfassungListe ?? []).reduce((summe, e) => summe + (Number(e.km) || 0), 0);

  // Kennzahlen-Zeile auf der Uebersicht (nur "kompakt"+"voll", siehe unten) --
  // je ein kompakter Wert pro Abschnitt, verlinkt dorthin, damit man nicht
  // erst hineinklicken muss um zu wissen, ob dort ueberhaupt etwas ist.
  const naechsterTermin = (termine ?? [])
    .filter((t) => new Date(t.start_at).getTime() >= Date.now() && t.status !== "abgesagt")
    .sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime())[0];
  const offeneMaengelAnzahl = (maengel ?? []).filter((m) => m.status !== "behoben" && m.status !== "abgelehnt").length;
  const positionenAnzahl =
    (materialBedarfe?.length ?? 0) + (materialVerwendungen?.length ?? 0) + (lvVerwendungen?.length ?? 0);

  const timerLaeuftHier = !!laufenderTimer && laufenderTimer.vorgang_id === id;
  const gestartetAm = (zeiterfassungListe ?? []).map((e) => e.start_at).sort()[0];
  const positionenNettoRoh = verknuepfung?.rueckmeldung.positionen_netto;
  const positionenNettoText = positionenNettoRoh != null && positionenAnzahl > 0 ? formatEuro(positionenNettoRoh) : null;
  const schnellTelefon =
    vorgang.hauptkontakt_vor_ort?.telefon ??
    vorgang.vor_ort_kontakte?.find((z) => z.kontakt.telefon)?.kontakt.telefon ??
    kunde?.ansprechpartner?.find((a) => a.telefon)?.telefon ??
    null;
  const routeZiel = adresseAlsZeile(anzeigeAdresse);
  const routeHref = routeZiel ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(routeZiel)}` : null;
  const timerLaeuftAnderswo = !!laufenderTimer && laufenderTimer.vorgang_id !== id;

  // Eine klare Primäraktion statt vieler gleich gewichteter Text-Links --
  // je nach Zustand des Vorgangs genau EIN naheliegender naechster Schritt,
  // als Sticky-Button am unteren Bildschirmrand (siehe primaryAktionBar
  // unten). Reihenfolge = Prioritaet: Zuweisung vor laufendem Timer vor
  // Abrechnung vor normaler Zeiterfassung.
  const primaerAktion: { label: string; onClick: () => void; disabled?: boolean } | null =
    !vorgang.zugewiesener_user_id && !VORGANG_STATUS_GESCHLOSSEN.includes(vorgang.status)
      ? {
          label: "Vorgang übernehmen",
          onClick: () => uebernehmenMutation.mutate(),
          disabled: uebernehmenMutation.isPending,
        }
      : timerLaeuftHier
        ? {
            label: "Zeit stoppen",
            onClick: () => stopTimerMutation.mutate(laufenderTimer!.id),
            disabled: stopTimerMutation.isPending,
          }
        : vorgang.status === "abgeschlossen" && kannDisponieren
          ? {
              label: "Rechnung erstellen",
              onClick: () => rechnungAusVorgangMutation.mutate(),
              disabled: rechnungAusVorgangMutation.isPending,
            }
          : !VORGANG_STATUS_ZEIT_GESPERRT.includes(vorgang.status)
            ? { label: "Zeit erfassen", onClick: () => navigate(`/vorgaenge/${id}/zeit`) }
            : null;

  const telefonatErfassen = () =>
    telefonat.erfassen({
      kundeId: vorgang.kunde_id,
      vorgangId: id,
      kontextText: [vorgang.vorgangsnummer, vorgang.titel, kunde?.name].filter(Boolean).join(" · "),
      ansprechpartner: kunde?.ansprechpartner,
    });

  // Klebende Leiste nur im Feld-App-Layout der Hauptseite; dann ersetzt sie
  // den gleichlautenden Button in der Übersichts-Karte (UebersichtAbschnitt).
  const primaerAktionKlebt = layout !== "dicht" && ansicht === "voll" && !!primaerAktion;

  // Gemeinsamer Weg fuer "Mir zuweisen" (Chip) und "Uebernehmen" (Aktionsleiste):
  // eine fremde Zuweisung wird nicht ohne Rueckfrage ueberschrieben.
  async function uebernehmen() {
    if (
      vorgang!.zugewiesener_user_id &&
      vorgang!.zugewiesener_user_id !== currentUser?.id &&
      !(await bestaetigen({ titel: `Dieser Vorgang ist bereits "${vorgang!.zugewiesener_name}" zugewiesen. Trotzdem an mich übernehmen?`, bestaetigenLabel: "Übernehmen", destruktiv: false }))
    ) {
      return;
    }
    uebernehmenMutation.mutate();
  }

  function oeffneFolgeVorgangDialog() {
    setFolgeAuftragLeistungstyp("stoerung");
    setShowFolgeAuftragDialog(true);
  }
  function oeffneZuordnungBearbeiten() {
    setEditKundeId(vorgang!.kunde_id);
    setEditAnlageId(vorgang!.anlage_id ?? "");
    setZuordnungError(null);
    setEditingZuordnung(true);
  }
  async function vorgangLoeschen() {
    if (await bestaetigen({ titel: "Vorgang löschen?", text: "Verknüpfte Daten wandern in den Papierkorb.", bestaetigenLabel: "Löschen" })) {
      deleteVorgangMutation.mutate();
    }
  }
  function linkKopieren() {
    const pfad = layout === "dicht" ? `/vorgaenge/${id}/vollbild` : `/vorgaenge/${id}`;
    navigator.clipboard
      ?.writeText(`${window.location.origin}${pfad}`)
      .then(() => toast.erfolg("Link kopiert"))
      .catch(() => toast.fehler("Link konnte nicht kopiert werden"));
  }
  function statusWaehlen(status: VorgangStatus) {
    if (status === "wartet_kunde") {
      setWiedervorlageTage("");
      setShowWartetKundeDialog(true);
      return;
    }
    statusMutation.mutate({ status });
  }
  function zumTerminAbschnitt() {
    if (layout === "dicht") setDesktopTab("abschnitt-termine");
    else document.getElementById("abschnitt-termine")?.scrollIntoView?.({ block: "start" });
  }

  const erstelltVonName = vorgang.erstellt_von ? users?.find((u) => u.id === vorgang.erstellt_von)?.name : undefined;
  const sichtbareAbschnitte = sichtbareAnker(gehoertZuProjekt);
  // Links in Projekt/Auftrag gibt es nur im Office (dort liegen die Panels) und mit Recht projekte/sehen.
  const projektLinksAktiv = (layout === "dicht" || istOfficeHost()) && hatRecht("projekte", "sehen");
  const vorgangPfad = (vid: string) => (layout === "dicht" ? `/vorgaenge/${vid}/vollbild` : `/vorgaenge/${vid}`);
  async function eigenstaendigUmschalten(an: boolean) {
    const ok = await bestaetigen(
      an
        ? {
            titel: "Vorgang eigenständig führen?",
            text: "Projekt und Auftrag werden hier ausgeblendet (auch für Techniker und Nachunternehmer), die Zuordnung ist eingefroren. Zeit, Positionen, Mängel und Status zählen weiter im Auftrag und im Projekt mit.",
            bestaetigenLabel: "Eigenständig führen",
            destruktiv: false,
          }
        : {
            titel: "Eigenständige Führung aufheben?",
            text: "Projekt und Auftrag sind danach wieder sichtbar und folgen Änderungen am Auftrag.",
            bestaetigenLabel: "Aufheben",
            destruktiv: false,
          },
    );
    if (ok) eigenstaendigMutation.mutate(an);
  }

  // Zaehler an den Tabs: ohne Inhalt bewusst keiner. Offene Maengel rot, die
  // uebrigen als neutrale Kapsel.
  const tabZaehler: Record<string, { text: string; warnung?: boolean } | undefined> = {
    "abschnitt-anlagen": (vorgangAnlagen?.length ?? 0) > 0 ? { text: String(vorgangAnlagen!.length) } : undefined,
    "abschnitt-zeit": gesamtSekunden > 0 ? { text: `${(Math.round(gesamtSekunden / 360) / 10).toLocaleString("de-DE")} h` } : undefined,
    "abschnitt-termine": (termine?.length ?? 0) > 0 ? { text: String(termine!.length) } : undefined,
    "abschnitt-maengel": offeneMaengelAnzahl > 0 ? { text: String(offeneMaengelAnzahl), warnung: true } : undefined,
    "abschnitt-material": positionenAnzahl > 0 ? { text: String(positionenAnzahl) } : undefined,
    "abschnitt-projekt": (verknuepfung?.geschwister.length ?? 0) > 0 ? { text: String(verknuepfung!.geschwister.length) } : undefined,
    "abschnitt-verlauf": verlaufEintraege.length > 0 ? { text: String(verlaufEintraege.length) } : undefined,
  };

  // Buchungsablauf (Stufe 2, siehe docs/konzepte/ZEITERFASSUNG.md
  // Abschnitt 6.1/6.2) -- eine Zeile ist auswaehlbar, wenn sie zu einem der
  // Sammel-Endpunkte passt: vermerkt/vorgemerkt fuer eigene Eintraege oder
  // mit Buchungsrecht fuer beliebige, gebucht nur mit Buchungsrecht (fuer
  // "Buchung stornieren"). Alle ausgewaehlten Eintraege muessen denselben
  // Status haben, sonst waere unklar, welche Aktion gemeint ist.
  const darfZeitenBuchen = !!currentUser?.darf_zeiten_buchen;
  function kannZeitAuswaehlen(e: Zeiterfassung): boolean {
    const eigene = e.techniker_id === currentUser?.id;
    if (e.buchungsstatus === "vermerkt" || e.buchungsstatus === "vorgemerkt") {
      return eigene || darfZeitenBuchen;
    }
    if (e.buchungsstatus === "gebucht") {
      return darfZeitenBuchen;
    }
    return false;
  }
  const ausgewaehlteEintraege = (zeiterfassungListe ?? []).filter((e) => ausgewaehlteZeitIds.has(e.id));
  const ausgewaehlterStatus = ausgewaehlteEintraege[0]?.buchungsstatus ?? null;
  function zeitCheckboxToggeln(e: Zeiterfassung) {
    setAusgewaehlteZeitIds((bisherige) => {
      const neu = new Set(bisherige);
      if (neu.has(e.id)) {
        neu.delete(e.id);
      } else {
        // Nur Eintraege desselben Status gleichzeitig auswaehlbar.
        if (ausgewaehlterStatus && e.buchungsstatus !== ausgewaehlterStatus) neu.clear();
        neu.add(e.id);
      }
      return neu;
    });
  }
  async function handleBuchen() {
    const stunden = formatSekundenAlsHHMM(
      ausgewaehlteEintraege.reduce(
        (summe, e) => summe + (new Date(e.ende_at!).getTime() - new Date(e.start_at).getTime()) / 1000,
        0,
      ),
    );
    if (
      await bestaetigen({ titel: `${ausgewaehlteEintraege.length} Eintrag/Einträge mit insgesamt ${stunden} Std. buchen?`, text: `Gebuchte Einträge kannst du danach nicht mehr ändern.`, bestaetigenLabel: "Buchen", destruktiv: false })
    ) {
      buchenMutation.mutate([...ausgewaehlteZeitIds]);
    }
  }

  // Inhalt der Arbeitszeit-Ansicht -- im "dicht"-Layout einer von mehreren
  // echten Tabs (siehe ANCHOR_ABSCHNITTE), im "kompakt"-Layout dagegen eine
  // eigene Unterseite (Route /vorgaenge/:id/zeit, ansicht="zeit" unten) statt
  // eines Abschnitts auf der Hauptseite -- dort bleibt nur der "Zeit
  // erfassen"-Button. Als Variable statt direkt im JSX, weil beide Stellen
  // denselben Inhalt brauchen.
  const arbeitszeitInhalt = (
    <ArbeitszeitInhalt
      vorgang={vorgang}
      setZeitSheetModus={setZeitSheetModus}
      gesamtStunden={gesamtStunden}
      gesamtKm={gesamtKm}
      timerLaeuftHier={timerLaeuftHier}
      laufenderTimer={laufenderTimer}
      stopTimerMutation={stopTimerMutation}
      taetigkeit={taetigkeit}
      setTaetigkeit={setTaetigkeit}
      startTimerMutation={startTimerMutation}
      timerLaeuftAnderswo={timerLaeuftAnderswo}
      zeiterfassungListe={zeiterfassungListe}
      layout={layout}
      users={users}
      kannZeitAuswaehlen={kannZeitAuswaehlen}
      ausgewaehlteZeitIds={ausgewaehlteZeitIds}
      zeitCheckboxToggeln={zeitCheckboxToggeln}
      stornierenModus={stornierenModus}
      stornierenGrund={stornierenGrund}
      setStornierenGrund={setStornierenGrund}
      stornierenMutation={stornierenMutation}
      setStornierenModus={setStornierenModus}
      ausgewaehlterStatus={ausgewaehlterStatus}
      vormerkenMutation={vormerkenMutation}
      darfZeitenBuchen={darfZeitenBuchen}
      handleBuchen={handleBuchen}
      buchenMutation={buchenMutation}
      zurueckziehenMutation={zurueckziehenMutation}
      setAusgewaehlteZeitIds={setAusgewaehlteZeitIds}
    />
  );

  // Inhalt der Verlauf-Ansicht -- gleiches Prinzip wie arbeitszeitInhalt
  // oben: im "dicht"-Layout ein echter Tab, im "kompakt"-Layout eine eigene
  // Unterseite (Route /vorgaenge/:id/verlauf, ansicht="verlauf" unten)
  // statt eines immer sichtbaren Abschnitts auf der Hauptseite.
  const verlaufInhalt = (
    <VerlaufInhalt
      id={id}
      kunde={kunde}
      location={location}
      kundenansicht={kundenansicht}
      setKundenansicht={setKundenansicht}
      setVerlaufFilter={setVerlaufFilter}
      verlaufFilter={verlaufFilter}
      verlaufEintraegeGefiltert={verlaufEintraegeGefiltert}
      eigeneOutboxItemsGefiltert={eigeneOutboxItemsGefiltert}
      queryClient={queryClient}
      highlightMutation={highlightMutation}
      comment={comment}
      setComment={setComment}
      showMentionPicker={showMentionPicker}
      users={users}
      setShowMentionPicker={setShowMentionPicker}
      fileInputRef={fileInputRef}
      fotoMutation={fotoMutation}
      dokumentInputRef={dokumentInputRef}
      dokumentMutation={dokumentMutation}
      partnerKommentarMoeglich={partnerKommentarMoeglich}
      anPartner={anPartner}
      setAnPartner={setAnPartner}
      zugewiesenerPartner={zugewiesenerPartner}
      setShowUnterschriftPad={setShowUnterschriftPad}
      setKundensichtbar={setKundensichtbar}
      kundensichtbar={kundensichtbar}
      commentMutation={commentMutation}
      showUnterschriftPad={showUnterschriftPad}
      unterschriftMutation={unterschriftMutation}
      layout={layout}
      onTelefonatErfassen={telefonatErfassen}
    />
  );

  // Inhalt der Positionen-Ansicht -- gleiches Prinzip wie arbeitszeitInhalt/
  // verlaufInhalt oben: im "dicht"-Layout ein echter Tab, im "kompakt"-Layout
  // eine eigene Unterseite (Route /vorgaenge/:id/positionen, ansicht=
  // "positionen" unten) statt eines Abschnitts auf der Hauptseite.
  const positionenInhalt = (
    <PositionenInhalt
      setShowBedarfForm={setShowBedarfForm}
      showBedarfForm={showBedarfForm}
      setShowMaterialForm={setShowMaterialForm}
      showMaterialForm={showMaterialForm}
      setShowLeistungForm={setShowLeistungForm}
      showLeistungForm={showLeistungForm}
      bedarfMaterialId={bedarfMaterialId}
      setBedarfMaterialId={setBedarfMaterialId}
      materialListe={materialListe}
      bedarfNeuBezeichnung={bedarfNeuBezeichnung}
      setBedarfNeuBezeichnung={setBedarfNeuBezeichnung}
      bedarfNeuEinheit={bedarfNeuEinheit}
      setBedarfNeuEinheit={setBedarfNeuEinheit}
      bedarfNeuEinzelpreis={bedarfNeuEinzelpreis}
      setBedarfNeuEinzelpreis={setBedarfNeuEinzelpreis}
      bedarfNeuLieferantId={bedarfNeuLieferantId}
      setBedarfNeuLieferantId={setBedarfNeuLieferantId}
      lieferantenFuerNeuesMaterial={lieferantenFuerNeuesMaterial}
      bedarfMenge={bedarfMenge}
      setBedarfMenge={setBedarfMenge}
      bedarfZweck={bedarfZweck}
      setBedarfZweck={setBedarfZweck}
      bedarfNotiz={bedarfNotiz}
      setBedarfNotiz={setBedarfNotiz}
      materialBedarfMutation={materialBedarfMutation}
      materialBedarfe={materialBedarfe}
      layout={layout}
      bedarfEntfernenMutation={bedarfEntfernenMutation}
      materialVerwendungen={materialVerwendungen}
      lvVerwendungen={lvVerwendungen}
      lvVerwendungEntfernenMutation={lvVerwendungEntfernenMutation}
      kannDisponieren={kannDisponieren}
      angebotAusVorgangMutation={angebotAusVorgangMutation}
      rechnungAusVorgangMutation={rechnungAusVorgangMutation}
      materialId={materialId}
      setMaterialId={setMaterialId}
      setMaterialLagerId={setMaterialLagerId}
      meinFahrzeug={meinFahrzeug}
      materialLagerId={materialLagerId}
      lagerorte={lagerorte}
      materialMenge={materialMenge}
      setMaterialMenge={setMaterialMenge}
      materialVerwendenMutation={materialVerwendenMutation}
      leistungsverzeichnis={leistungsverzeichnis}
      lvPositionId={lvPositionId}
      setLvPositionId={setLvPositionId}
      lvMenge={lvMenge}
      setLvMenge={setLvMenge}
      leistungVerwendenMutation={leistungVerwendenMutation}
    />
  );

  // "Vollbild"-Layout (Office-Route /vorgaenge/:id/vollbild, siehe
  // OfficeApp.tsx): Verlauf steht dort als feste zweite Spalte staendig
  // sichtbar neben den uebrigen (weiterhin per Tab umschaltbaren)
  // Abschnitten, statt selbst ein Tab zu sein -- lohnt sich nur bei
  // echter Desktop-Breite, nicht in der schmalen Inspektor-Spalte
  // (VorgaengeListe.tsx), daher eigener "breit"-Prop statt an "dicht"
  // allein gekoppelt.
  const verlaufSpalteBreit = layout === "dicht" && breit;
  // Im Reiter "Anlagen" braucht die Tabelle die volle Breite: Verlauf-Spalte dort ausblenden.
  const verlaufNebenan = verlaufSpalteBreit && !istAktiverTab("abschnitt-anlagen");

  const anlagenAusstehend = eigeneOutboxItems.filter((i) => i.kind === "anlage_im_vorgang");
  const vorgangGeschlossen = VORGANG_STATUS_GESCHLOSSEN.includes(vorgang.status);
  const kannKundenBearbeiten = hatRecht("kunden", "bearbeiten");
  const anlagenKarte = (variante: "karte" | "reiter", ankerId?: string) => (
    <AnlagenKarte
      id={ankerId}
      layout={layout === "dicht" ? "office" : "feld"}
      variante={variante}
      anlagen={vorgangAnlagen}
      ausstehend={anlagenAusstehend}
      vorgangStandortId={vorgang.standort_id}
      kundeName={kunde?.name}
      standortName={standort?.bezeichnung ?? null}
      definitionen={anlagenDefinitionen}
      kannBearbeiten={kannDisponieren}
      anlegenErlaubt={kannDisponieren && !vorgangGeschlossen}
      // Server: im Vorgang angelegte Anlagen nur solange offen, fremde Anlagen nur mit kunden.bearbeiten.
      kannAnlageBearbeiten={(a) => (a.erstellt_in_vorgang && !vorgangGeschlossen) || kannKundenBearbeiten}
      onAnlegen={() => setAnlagePanel({ modus: "neu", bearbeiten: null })}
      onVorhandene={() => setAnlagePanel({ modus: "vorhanden", bearbeiten: null })}
      onBearbeiten={(a) => setAnlagePanel({ modus: "neu", bearbeiten: a })}
      onEntfernen={async (a) => {
        if (
          await bestaetigen({
            titel: `„${a.bezeichnung}“ aus dem Vorgang entfernen?`,
            text: "Die Anlage bleibt beim Kunden erhalten, nur die Zuordnung zu diesem Vorgang wird gelöst.",
            bestaetigenLabel: "Entfernen",
          })
        ) {
          anlageEntfernenMutation.mutate(a.id);
        }
      }}
      entfernenPending={anlageEntfernenMutation.isPending}
    />
  );

  const dichtLinkeSpalteInhalt = (
    <>
      <UebersichtAbschnitt
        istAktiverTab={istAktiverTab}
        tabPanelProps={tabPanelProps}
        eckdaten={
          <VorgangEckdaten
            vorgang={vorgang}
            currentUser={currentUser}
            users={users}
            kannDisponieren={kannDisponieren}
            naechsterTermin={naechsterTermin}
            gesamtStunden={gesamtStunden}
            zeitEintraege={zeiterfassungListe?.length ?? 0}
            timerLaeuft={!!timerLaeuftHier}
            positionenAnzahl={positionenAnzahl}
            positionenNetto={positionenNettoText}
            onPrioritaet={(p) => prioritaetMutation.mutate(p)}
            onZuweisen={(userId) => zuweisenMutation.mutate(userId)}
            onUebernehmen={uebernehmen}
            onFaelligkeit={(datum) => faelligkeitMutation.mutate(datum)}
            onTerminOeffnen={zumTerminAbschnitt}
          />
        }
        routeHref={routeHref}
        vorgang={vorgang}
        parentVorgang={parentVorgang}
        navigate={navigate}
        anlage={anlage}
        standort={standort}
        kannDisponieren={kannDisponieren}
        editingAdresse={editingAdresse}
        setAdresseForm={setAdresseForm}
        setAdresseError={setAdresseError}
        setEditingAdresse={setEditingAdresse}
        anzeigeAdresse={anzeigeAdresse}
        kartenKoordinaten={kartenKoordinaten}
        adresseForm={adresseForm}
        adresseError={adresseError}
        adresseMutation={adresseMutation}
        anlagenKarte={anlagenKarte("karte", layout === "dicht" ? undefined : "abschnitt-anlagen")}
        onFolgeVorgang={oeffneFolgeVorgangDialog}
        folgeAuftraege={folgeAuftraege}
        verknuepfteAufgaben={verknuepfteAufgaben}
        erstelltVonName={erstelltVonName}
        formulare={<FormularAbschnitt vorgangId={vorgang.id} vorgangStatus={vorgang.status} />}
        vorOrt={<VorgangAuftraggeber vorgang={vorgang} kunde={kunde} />}
        einheitZeile={<EinheitZeile vorgang={vorgang} darfBearbeiten={kannDisponieren} />}
        vorOrtKontakte={
          <VorgangKontakteGruppe
            vorgang={vorgang}
            darfBearbeiten={kannDisponieren}
            darfKorrigieren={kannDisponieren}
            layout={layout === "dicht" ? "office" : "feld"}
          />
        }
        partner={
          <PartnerAbschnitt
            kannPartnerVerwalten={kannPartnerVerwalten}
            vorgang={vorgang}
            setShowPartnerForm={setShowPartnerForm}
            showPartnerForm={showPartnerForm}
            partnerWarnung={partnerWarnung}
            navigate={navigate}
            zugewiesenerPartner={zugewiesenerPartner}
            partnerAufhebenMutation={partnerAufhebenMutation}
            partnerAuswahl={partnerAuswahl}
            setPartnerAuswahl={setPartnerAuswahl}
            partnerListe={partnerListe}
            partnerHonorar={partnerHonorar}
            setPartnerHonorar={setPartnerHonorar}
            partnerZuweisenMutation={partnerZuweisenMutation}
          />
        }
      />

      {layout === "dicht" && (
        <div
          id="abschnitt-anlagen"
          className={`scroll-mt-4 ${istAktiverTab("abschnitt-anlagen") ? "" : "hidden"}`}
          {...tabPanelProps("abschnitt-anlagen")}
        >
          {anlagenKarte("reiter")}
        </div>
      )}

      {layout === "dicht" && (
        <div
          id="abschnitt-zeit"
          className={`scroll-mt-4 card-ap p-3 ${istAktiverTab("abschnitt-zeit") ? "" : "hidden"}`}
          {...tabPanelProps("abschnitt-zeit")}
        >
          {arbeitszeitInhalt}
        </div>
      )}

      <TermineAbschnitt
        istAktiverTab={istAktiverTab}
        tabPanelProps={tabPanelProps}
        layout={layout}
        termine={termine}
        showTerminForm={showTerminForm}
        kannDisponieren={kannDisponieren}
        setShowTerminForm={setShowTerminForm}
        terminStart={terminStart}
        setTerminStart={setTerminStart}
        setTerminEnde={setTerminEnde}
        setTerminTechnikerId={setTerminTechnikerId}
        users={users}
        terminWarnungen={terminWarnungen}
        terminTitel={terminTitel}
        setTerminTitel={setTerminTitel}
        terminTechnikerId={terminTechnikerId}
        terminEnde={terminEnde}
        terminMutation={terminMutation}
        terminWocheOffset={terminWocheOffset}
        setTerminWocheOffset={setTerminWocheOffset}
        kannPapierkorbLoeschen={kannPapierkorbLoeschen}
        bestaetigen={bestaetigen}
        deleteTerminMutation={deleteTerminMutation}
      />

      <MaengelAbschnitt
        istAktiverTab={istAktiverTab}
        tabPanelProps={tabPanelProps}
        layout={layout}
        maengel={maengel}
        showMangelForm={showMangelForm}
        maengelProtokollMutation={maengelProtokollMutation}
        setShowMangelForm={setShowMangelForm}
        mangelBeschreibung={mangelBeschreibung}
        setMangelBeschreibung={setMangelBeschreibung}
        mangelSchweregrad={mangelSchweregrad}
        setMangelSchweregrad={setMangelSchweregrad}
        mangelMutation={mangelMutation}
        mangelErfassen={mangelErfassen}
        mangelStatusMutation={mangelStatusMutation}
        kannPapierkorbLoeschen={kannPapierkorbLoeschen}
        bestaetigen={bestaetigen}
        deleteMangelMutation={deleteMangelMutation}
        kannDisponieren={kannDisponieren}
        angebotAusMaengelnMutation={angebotAusMaengelnMutation}
      />

      {layout === "dicht" && (
        <div
          id="abschnitt-material"
          className={`scroll-mt-4 card-ap p-3 ${istAktiverTab("abschnitt-material") ? "" : "hidden"}`}
          {...tabPanelProps("abschnitt-material")}
        >
          {positionenInhalt}
        </div>
      )}

      {gehoertZuProjekt && (
        <VerknuepfungTab
          vorgang={vorgang}
          daten={verknuepfung}
          laedt={verknuepfungLaedt}
          fehler={verknuepfungFehler}
          onErneut={() => void verknuepfungNeuLaden()}
          linksAktiv={projektLinksAktiv}
          navigate={navigate}
          vorgangPfad={vorgangPfad}
          onEigenstaendig={eigenstaendigUmschalten}
          eigenstaendigPending={eigenstaendigMutation.isPending}
          zweispaltigMoeglich={layout === "dicht" && !verlaufSpalteBreit}
          wrapperProps={{ hidden: !istAktiverTab("abschnitt-projekt"), ...tabPanelProps("abschnitt-projekt") }}
        />
      )}
    </>
  );

  const verlaufAbschnittDiv = layout === "dicht" && (
    <div
      id="abschnitt-verlauf"
      className={verlaufNebenan || istAktiverTab("abschnitt-verlauf") ? "" : "hidden"}
      {...tabPanelProps("abschnitt-verlauf")}
    >
      <div className="card-ap space-y-3 p-4">{verlaufInhalt}</div>
    </div>
  );

  if (ansicht === "zeit" && layout !== "dicht") {
    return (
      <div className="space-y-4">
        <FeldDetailKopf
          titel={vorgang.titel}
          ueber={vorgang.vorgangsnummer}
          unter={kunde?.name}
          onZurueck={() => navigate(`/vorgaenge/${id}`)}
        />
        <div className="card-ap p-3">{arbeitszeitInhalt}</div>

        {zeitSheetModus && (
          <ZeiteintragSheet
            offen
            onClose={() => setZeitSheetModus(null)}
            vorgangId={id!}
            eintrag={zeitSheetModus === "neu" ? null : zeitSheetModus}
            onGespeichert={() => setZeitSheetModus(null)}
          />
        )}

        <Sheet
          offen={!!nachStoppenEintrag}
          onClose={() => setNachStoppenEintrag(null)}
          titel="Was hast du gemacht?"
          links={
            <button type="button" onClick={() => setNachStoppenEintrag(null)} className="text-zeile text-tint">
              Später
            </button>
          }
          rechts={
            <button
              type="button"
              onClick={() => nachStoppenTaetigkeitMutation.mutate()}
              disabled={!nachStoppenTaetigkeit.trim() || nachStoppenTaetigkeitMutation.isPending}
              className="text-zeile font-semibold text-tint disabled:opacity-40"
            >
              Fertig
            </button>
          }
        >
          <div className="space-y-4 p-4">
            <input
              autoFocus
              value={nachStoppenTaetigkeit}
              onChange={(e) => setNachStoppenTaetigkeit(e.target.value)}
              placeholder="z. B. Wartung an Anlage durchgeführt"
              className="field-ap"
            />
          </div>
        </Sheet>
      </div>
    );
  }

  if (ansicht === "verlauf" && layout !== "dicht") {
    return (
      <div className="space-y-4">
        <FeldDetailKopf
          titel={vorgang.titel}
          ueber={vorgang.vorgangsnummer}
          unter={kunde?.name}
          onZurueck={() => navigate(`/vorgaenge/${id}`)}
        />
        <div className="card-ap p-3">{verlaufInhalt}</div>
      </div>
    );
  }

  if (ansicht === "positionen" && layout !== "dicht") {
    return (
      <div className="space-y-4">
        <FeldDetailKopf
          titel={vorgang.titel}
          ueber={vorgang.vorgangsnummer}
          unter={kunde?.name}
          onZurueck={() => navigate(`/vorgaenge/${id}`)}
        />
        <div className="card-ap p-3">{positionenInhalt}</div>
      </div>
    );
  }

  return (
    <div
      className="space-y-4 @container"
      // Leiste (44px) + Abstand zur Bottom-Nav + Safe-Area + Luft, damit die letzte Karte nie darunter liegt.
      style={
        primaerAktionKlebt
          ? { paddingBottom: "calc(44px + var(--klebe-abstand) + env(safe-area-inset-bottom, 0px) + 1.5rem)" }
          : undefined
      }
    >
      <VorgangKopf
        vorgang={vorgang}
        kunde={kunde}
        layout={layout}
        breit={verlaufSpalteBreit}
        laeuft={!!timerLaeuftHier}
        gestartetAm={gestartetAm}
        schnell={{
          telefon: schnellTelefon ? telHref(schnellTelefon) : null,
          routeHref,
          onFoto: () => navigate(`/vorgaenge/${id}/verlauf`),
          onNotiz: () => navigate(`/vorgaenge/${id}/verlauf`),
          onAnlage:
            kannDisponieren && !vorgangGeschlossen ? () => setAnlagePanel({ modus: "neu", bearbeiten: null }) : undefined,
        }}
        primaerAktionKlebt={primaerAktionKlebt}
        kannDisponieren={kannDisponieren}
        kannLoeschen={kannLoeschen}
        pfadLinksAktiv={projektLinksAktiv}
        currentUser={currentUser}
        navigate={navigate}
        onZurueck={() => navigate(-1)}
        onGanzeSeite={layout === "dicht" ? onGanzeSeite : undefined}
        onLinkKopieren={linkKopieren}
        onUebernehmen={uebernehmen}
        uebernehmenPending={uebernehmenMutation.isPending}
        statusPending={statusMutation.isPending}
        onStatusWaehle={statusWaehlen}
        rechnung={
          vorgang.status === "abgeschlossen"
            ? { onClick: () => rechnungAusVorgangMutation.mutate(), pending: rechnungAusVorgangMutation.isPending }
            : null
        }
        onZeitErfassen={VORGANG_STATUS_ZEIT_GESPERRT.includes(vorgang.status) ? null : () => setZeitSheetModus("neu")}
        onTelefonat={telefonatErfassen}
        onFolgeVorgang={oeffneFolgeVorgangDialog}
        onZuordnungAendern={oeffneZuordnungBearbeiten}
        onLoeschen={vorgangLoeschen}
        loeschenPending={deleteVorgangMutation.isPending}
      >
        <KopfDialoge
          navigate={navigate}
          editingZuordnung={editingZuordnung}
          setEditingZuordnung={setEditingZuordnung}
          editKundeId={editKundeId}
          setEditKundeId={setEditKundeId}
          editAnlageId={editAnlageId}
          setEditAnlageId={setEditAnlageId}
          alleKunden={alleKunden}
          anlagenFuerEditKunde={anlagenFuerEditKunde}
          zuordnungError={zuordnungError}
          setZuordnungError={setZuordnungError}
          zuordnungMutation={zuordnungMutation}
          showWartetKundeDialog={showWartetKundeDialog}
          setShowWartetKundeDialog={setShowWartetKundeDialog}
          mandantEinstellungen={mandantEinstellungen}
          wiedervorlageTage={wiedervorlageTage}
          setWiedervorlageTage={setWiedervorlageTage}
          statusMutation={statusMutation}
          showFolgeAuftragDialog={showFolgeAuftragDialog}
          setShowFolgeAuftragDialog={setShowFolgeAuftragDialog}
          folgeAuftragLeistungstyp={folgeAuftragLeistungstyp}
          setFolgeAuftragLeistungstyp={setFolgeAuftragLeistungstyp}
          folgeAuftragMutation={folgeAuftragMutation}
          folgeVorgangId={folgeVorgangId}
        />
      </VorgangKopf>

      {aktionsFehler && (
        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-ap-md)] bg-st-fehlt-bg px-3 py-2 text-fliess text-st-fehlt">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={14} strokeWidth={1.5} /> {aktionsFehler}
          </span>
          <button onClick={() => setAktionsFehler(null)} className="btn-touch text-sekundaer underline">
            Ausblenden
          </button>
        </div>
      )}

      {/* Kompakt (Feld-App, Office-SchmaleSpalte): Anker-Nav, springt zu den
       * Abschnitten weiter unten -- reine <a href="#..."> statt
       * scrollIntoView, bleibt so auch ohne JS-Handler funktionsfaehig.
       * Dicht (Office-Inspektor-Spalte): echte Tabs, ein Panel sichtbar,
       * role="tablist"/"tab" fuer Screenreader. */}
      {layout === "dicht" ? (
        <VorgangTabLeiste
          // Verlauf ist im "breit"-Layout keine umschaltbare Tab-Seite mehr,
          // sondern eine staendig sichtbare zweite Spalte (siehe
          // verlaufSpalteBreit) -- als Tab wuerde er nur verwirren, weil ein
          // Klick nichts umschaltet.
          abschnitte={sichtbareAbschnitte.filter((a) => !(verlaufSpalteBreit && a.ziel === "abschnitt-verlauf"))}
          aktiv={desktopTab}
          onWaehle={setDesktopTab}
          zaehler={tabZaehler}
        />
      ) : (
        <nav
          ref={tabNavRef}
          aria-label="Vorgangs-Abschnitte"
          onScroll={tabNavRandAktualisieren}
          className="scrollbar-none -mx-3 flex gap-4 overflow-x-auto border-b border-sep px-3 text-fliess"
          style={{ maskImage: tabNavMaske, WebkitMaskImage: tabNavMaske }}
        >
          {sichtbareAbschnitte.map((a) => {
            // Abschnitte mit eigener Unterseite (siehe arbeitszeitInhalt/
            // verlaufInhalt oben) navigieren dorthin statt zum Anker zu
            // springen -- alle anderen bleiben Sprungmarken auf der
            // durchlaufenden Seite.
            const eigeneSeite = ABSCHNITT_ROUTE[a.ziel];
            return eigeneSeite ? (
              <button
                key={a.ziel}
                type="button"
                onClick={() => navigate(`/vorgaenge/${id}/${eigeneSeite}`)}
                className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap font-medium text-label2 hover:text-label"
              >
                {a.label}
              </button>
            ) : (
              <a
                key={a.ziel}
                href={`#${a.ziel}`}
                onClick={() => setAktiverAnker(a.ziel)}
                aria-current={aktiverAnker === a.ziel ? "location" : undefined}
                data-aktiv={aktiverAnker === a.ziel ? "" : undefined}
                className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap font-medium hover:text-label ${
                  aktiverAnker === a.ziel ? "text-label" : "text-label2"
                }`}
              >
                {a.label}
              </a>
            );
          })}
        </nav>
      )}

      {verlaufNebenan ? (
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1 space-y-4">{dichtLinkeSpalteInhalt}</div>
          <div className="w-[380px] shrink-0">{verlaufAbschnittDiv}</div>
        </div>
      ) : (
        <>
          {dichtLinkeSpalteInhalt}
          {verlaufAbschnittDiv}
        </>
      )}

      <AnlageImVorgangPanel
        offen={!!anlagePanel}
        onClose={() => setAnlagePanel(null)}
        vorgang={vorgang}
        kundeName={kunde?.name ?? ""}
        standort={standort}
        zugeordnet={vorgangAnlagen ?? []}
        startModus={anlagePanel?.modus}
        bearbeiten={anlagePanel?.bearbeiten}
      />

      {zeitSheetModus && (
        <ZeiteintragSheet
          offen
          onClose={() => setZeitSheetModus(null)}
          vorgangId={id!}
          eintrag={zeitSheetModus === "neu" ? null : zeitSheetModus}
          onGespeichert={() => setZeitSheetModus(null)}
        />
      )}

      <Sheet
        offen={!!nachStoppenEintrag}
        onClose={() => setNachStoppenEintrag(null)}
        titel="Was hast du gemacht?"
        links={
          <button
            type="button"
            onClick={() => setNachStoppenEintrag(null)}
            className="text-zeile text-tint"
          >
            Später
          </button>
        }
        rechts={
          <button
            type="button"
            onClick={() => nachStoppenTaetigkeitMutation.mutate()}
            disabled={!nachStoppenTaetigkeit.trim() || nachStoppenTaetigkeitMutation.isPending}
            className="text-zeile font-semibold text-tint disabled:opacity-40"
          >
            Fertig
          </button>
        }
      >
        <div className="space-y-4 p-4">
          <input
            autoFocus
            value={nachStoppenTaetigkeit}
            onChange={(e) => setNachStoppenTaetigkeit(e.target.value)}
            placeholder="z. B. Wartung an Anlage durchgeführt"
            className="field-ap"
          />
        </div>
      </Sheet>

      {primaerAktionKlebt && primaerAktion && (
        // Verlauf unterlegt die Leiste, damit durchscrollender Text nicht mit dem Button kollidiert.
        <div
          className="pointer-events-none fixed inset-x-0 z-30 flex justify-center bg-gradient-to-t from-gbg via-gbg/90 to-transparent px-3 pt-6 pb-2"
          style={{ bottom: "calc(var(--klebe-abstand) - 0.5rem)" }}
        >
          <button
            type="button"
            onClick={primaerAktion.onClick}
            disabled={primaerAktion.disabled}
            className="btn-touch btn-ap-primary pointer-events-auto w-full max-w-md disabled:opacity-50"
          >
            {primaerAktion.label}
          </button>
        </div>
      )}
    </div>
  );
}
