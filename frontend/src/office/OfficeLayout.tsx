import { useQuery } from "@tanstack/react-query";
import { heuteIso } from "../utils/format";
import { vorgaengeLink } from "../config/vorgaengeFilter";
import {
  AlertCircle,
  Bug,
  CalendarDays,
  CircleCheck,
  Bell,
  ClipboardList,
  Clock,
  Flag,
  Folder,
  FolderCog,
  Lightbulb,
  LogOut,
  Moon,
  PanelLeftOpen,
  Search,
  Settings,
  Smartphone,
  Sun,
} from "lucide-react";
import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { auftraegeApi, navKategorienApi, notificationsApi, projekteApi, rechnungenApi, statistikApi, vorgaengeApi } from "../api/endpoints";
import { useFehlerbericht } from "../bugreport/ui";
import { ImpersonationBanner } from "../components/ImpersonationBanner";
import { Monogramm } from "../components/apple/Monogramm";
import { Logo } from "../components/brand/Logo";
import { AktionsMenue, type AktionsMenueEintrag } from "../components/AktionsMenue";
import { Rahmen, Schiene, SchienenKnopf, Spalte, SpaltenEintrag, SpaltenGruppe } from "../components/rahmen/Rahmen";
import { GlobaleSucheProvider, useGlobaleSucheFenster } from "../components/suche/GlobaleSucheProvider";
import {
  effektiveNavGruppen,
  seiteInWorkspace,
  sichtbareNavSeiten,
  verfuegbareWorkspaces,
  workspaceStartRoute,
  type WorkspaceKey,
} from "../config/navSeiten";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useAppLiveDaten } from "../hooks/useAppLiveDaten";
import { useAnzahlOffeneRueckrufe } from "../hooks/useTelefonate";
import { useVorgemerkteZeitenAnzahl } from "../hooks/useVorgemerkteZeitenAnzahl";
import { LaeuftKarte } from "./LaeuftKarte";
import { weicheAus } from "./geraeteWeiche";
import { mobileUrl } from "./hostname";
import { WORKSPACE_STORAGE_KEY, aktiverNavKey, fuerOffice, workspaceFuerRoute } from "./navAktiv";
import { SeitenGrenze } from "../components/ErrorBoundary";

/** Die Seitenleiste wird vollstaendig aus config/navSeiten.ts erzeugt --
 * dieselbe Quelle, aus der die Tab-Bar der Handy-App gespeist wird. Damit
 * kann eine neue Seite nicht in der einen Oberflaeche auftauchen und in der
 * anderen fehlen, und die sichtbar()-Praedikate (Rechte + aktive Module)
 * gelten hier automatisch mit. */
const SIDEBAR_STORAGE_KEY = "fieldvibe-office-sidebar-eingeklappt";
const KATEGORIEN_STORAGE_KEY = "fieldvibe-office-sidebar-kategorien-eingeklappt";

function geladeneEingeklappteKategorien(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KATEGORIEN_STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

const ZAEHL_LIMIT = 200;
const ERLEDIGTE_STATUS = ["abgeschlossen", "abgerechnet", "storniert"];

/** Offene Vorgaenge im Faelligkeitsfenster. Es gibt keinen Zaehl-Endpoint --
 * gezaehlt wird die Treffermenge der Listen-Route (Backend-Limit 200), bei
 * Erreichen des Limits zeigt die Kachel "200+" statt einer falschen Zahl. */
function useOffeneAnzahl(
  schluessel: string,
  params: Record<string, string>,
  enabled: boolean,
): { anzahl: number | undefined; gekappt: boolean } {
  const { data } = useQuery({
    queryKey: ["vorgang-anzahl", "sidebar", schluessel, params.faellig_von ?? "", params.faellig_bis ?? ""],
    queryFn: () => vorgaengeApi.list({ ...params, limit: String(ZAEHL_LIMIT) }),
    enabled,
    staleTime: 60 * 1000,
  });
  return {
    anzahl: data?.filter((v) => !ERLEDIGTE_STATUS.includes(v.status)).length,
    gekappt: (data?.length ?? 0) >= ZAEHL_LIMIT,
  };
}

export function OfficeLayout() {
  return (
    <GlobaleSucheProvider>
      <OfficeLayoutInhalt />
    </GlobaleSucheProvider>
  );
}

function OfficeLayoutInhalt() {
  const { currentUser, hatRecht, logout } = useAuth();
  const navigate = useNavigate();
  const suchfenster = useGlobaleSucheFenster();
  const { pathname } = useLocation();
  const fehlerbericht = useFehlerbericht();
  const { outboxCount, isOnline } = useAppLiveDaten();
  const { angewandtesTheme, toggleTheme } = useTheme();
  const vorgemerkteAnzahl = useVorgemerkteZeitenAnzahl();
  // loesch_ansicht sieht nur den Papierkorb, Meldungen scheiterten dort mit 403
  const meldungenSichtbar = currentUser?.role !== "loesch_ansicht";
  const { data: ungeleseneMeldungen } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => notificationsApi.list(true),
    enabled: meldungenSichtbar,
  });
  const ungelesen = ungeleseneMeldungen?.length ?? 0;
  const rueckrufAnzahl = useAnzahlOffeneRueckrufe(hatRecht("vorgaenge", "sehen"));
  // In localStorage gemerkt (nicht im Backend wie office_nav_items) -- ist
  // reine Anzeige-Praeferenz des Geraets, keine Nutzer-Stammdaten.
  const [eingeklappt, setEingeklappt] = useState(() => localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1");
  // Pro Kategorie merken, ob sie eingeklappt ist -- ebenfalls reine
  // Geraete-Anzeige-Praeferenz, kein Backend-Feld (analog SIDEBAR_STORAGE_KEY).
  const [eingeklappteKategorien, setEingeklappteKategorien] = useState<Record<string, boolean>>(
    geladeneEingeklappteKategorien,
  );

  const [workspaceKey, setWorkspaceKey] = useState<string | null>(() => {
    try {
      return localStorage.getItem(WORKSPACE_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const sidebarUmschalten = () => {
    setEingeklappt((prev) => {
      const naechster = !prev;
      localStorage.setItem(SIDEBAR_STORAGE_KEY, naechster ? "1" : "0");
      return naechster;
    });
  };

  const kategorieUmschalten = (name: string) => {
    setEingeklappteKategorien((prev) => {
      const naechster = { ...prev, [name]: !prev[name] };
      localStorage.setItem(KATEGORIEN_STORAGE_KEY, JSON.stringify(naechster));
      return naechster;
    });
  };

  const sichtbar = fuerOffice(sichtbareNavSeiten(currentUser, hatRecht));
  // null = keine Auswahl gespeichert -> unveraendertes Verhalten (alles zeigen)
  const eigeneAuswahl = currentUser?.office_nav_items?.items;
  const angezeigt = eigeneAuswahl
    ? sichtbar.filter((seite) => eigeneAuswahl.includes(seite.key))
    : sichtbar;
  // Eigene Menue-Kategorien des Mandanten (siehe pages/NavKategorienPage.tsx)
  // -- leer/undefined faellt in effektiveNavGruppen auf die vier
  // Standardkategorien zurueck, komplett ohne Sonderfall hier.
  const { data: customKategorien } = useQuery({
    queryKey: ["nav-kategorien"],
    queryFn: () => navKategorienApi.get(),
    staleTime: 5 * 60 * 1000,
  });
  // Workspace-Filter greift vor den Menue-Kategorien; nicht verfuegbarer oder
  // nie gewaehlter Workspace -> erster verfuegbarer.
  const workspaces = verfuegbareWorkspaces(angezeigt);
  // Aktiver Eintrag und Workspace folgen der Route (Reload, Deep-Link); der
  // gemerkte Workspace gilt nur, wo die Route nichts vorgibt.
  const aktiverKey = aktiverNavKey(pathname, angezeigt);
  const aktiveSeite = angezeigt.find((seite) => seite.key === aktiverKey);
  const aktiverWorkspace = workspaceFuerRoute(aktiveSeite, workspaces, workspaceKey);
  useEffect(() => {
    document.title = aktiveSeite ? `${aktiveSeite.label} – FieldVibe` : "FieldVibe";
  }, [aktiveSeite]);
  const imWorkspace = aktiverWorkspace
    ? angezeigt.filter((seite) => seiteInWorkspace(seite, aktiverWorkspace))
    : angezeigt;
  const gruppen = effektiveNavGruppen(imWorkspace, customKategorien);

  const workspaceWechseln = (key: WorkspaceKey) => {
    const ziel = workspaces.find((w) => w.key === key);
    if (!ziel) return;
    setWorkspaceKey(key);
    try {
      localStorage.setItem(WORKSPACE_STORAGE_KEY, key);
    } catch {
      // Merken ist nur Komfort.
    }
    const route = workspaceStartRoute(ziel, angezeigt);
    if (route) navigate(route);
  };

  const { data: projekte } = useQuery({ queryKey: ["projekte"], queryFn: () => projekteApi.list(), enabled: hatRecht("projekte", "sehen") });
  const aktiveProjekte = (projekte ?? []).filter((p) => !p.archiviert).slice(0, 6);

  // "Alle" kommt aus dem Kennzahlen-Endpoint (exakt, nur mit Statistik-Recht),
  // sonst wie die anderen Kacheln aus der Listen-Route.
  const darfVorgaenge = hatRecht("vorgaenge", "sehen");
  const darfStatistik = hatRecht("statistik", "sehen");
  const { data: kennzahlen } = useQuery({
    queryKey: ["vorgang-kennzahlen", "sidebar"],
    queryFn: () => statistikApi.vorgangKennzahlen(),
    enabled: darfStatistik,
  });
  // "Im Blick" im Workspace Finanzen: dieselben Serverzahlen wie die Kacheln der Rechnungsliste.
  const finanzenImBlick = aktiverWorkspace?.key === "finanzen" && sichtbar.some((s) => s.key === "rechnungen");
  const { data: abrechenbar } = useQuery({
    queryKey: ["rechnungen", "abrechenbare-auftraege"],
    queryFn: () => rechnungenApi.abrechenbareAuftraege(),
    enabled: finanzenImBlick && darfVorgaenge,
    staleTime: 60 * 1000,
  });
  const { data: rechnungKennzahlen } = useQuery({
    queryKey: ["rechnungen", "kennzahlen"],
    queryFn: () => rechnungenApi.kennzahlen(),
    enabled: finanzenImBlick,
    staleTime: 60 * 1000,
  });
  const heute = useOffeneAnzahl("heute", { faellig_von: heuteIso(), faellig_bis: heuteIso() }, darfVorgaenge);
  const woche = useOffeneAnzahl("woche", { faellig_von: heuteIso(), faellig_bis: heuteIso(7) }, darfVorgaenge);
  const dringend = useOffeneAnzahl("dringend", { faellig_bis: heuteIso() }, darfVorgaenge);
  // Ohne Statistik-Recht keine Kennzahl: offene Aufträge aus der Liste zählen (Backend-Limit, dann "200+").
  const { data: offeneAuftraege } = useQuery({
    queryKey: ["auftraege-anzahl", "sidebar"],
    queryFn: () => auftraegeApi.list({ nur_offen: true, limit: ZAEHL_LIMIT }),
    enabled: darfVorgaenge && !darfStatistik,
    staleTime: 60 * 1000,
  });
  const alleListe = { anzahl: offeneAuftraege?.length, gekappt: (offeneAuftraege?.length ?? 0) >= ZAEHL_LIMIT };

  const zurMobilenAnsicht = () => {
    const ziel = mobileUrl();
    if (!ziel) return;
    // Ohne dieses Abschalten wuerde die Geraete-Weiche den Nutzer auf einem
    // breiten Bildschirm sofort wieder hierher zurueckholen.
    weicheAus();
    window.location.href = ziel;
  };

  // Die früheren Hilfslinks am Fuß der Seitenleiste plus Abmelden -- selten
  // gebraucht, deshalb gebündelt statt dauerhaft sichtbar.
  const nutzerMenue: (AktionsMenueEintrag | "trenner")[] = [
    ...(workspaces.length > 1
      ? [
          ...workspaces.map((w) => ({
            label: `Workspace: ${w.label}`,
            icon: w.icon,
            aktiv: w.key === aktiverWorkspace?.key,
            onClick: () => workspaceWechseln(w.key),
          })),
          "trenner" as const,
        ]
      : []),
    { label: "Seitenleiste anpassen", icon: Settings, onClick: () => navigate("/einstellungen/seitenleiste") },
    ...(currentUser?.role === "mandant_admin"
      ? [{ label: "Menü-Kategorien", icon: FolderCog, onClick: () => navigate("/einstellungen/kategorien") }]
      : []),
    {
      label: angewandtesTheme === "dark" ? "Helles Design" : "Dunkles Design",
      icon: angewandtesTheme === "dark" ? Sun : Moon,
      onClick: toggleTheme,
    },
    "trenner",
    ...(hatRecht("fehlerberichte", "sehen")
      ? [{ label: "Fehler & Ideen", icon: ClipboardList, onClick: () => navigate("/fehlerberichte") }]
      : []),
    ...(fehlerbericht.verfuegbar
      ? [
          { label: "Fehler melden", icon: Bug, onClick: () => fehlerbericht.aufnehmen() },
          { label: "Idee einreichen", icon: Lightbulb, onClick: () => fehlerbericht.aufnehmen({ art: "idee" }) },
        ]
      : []),
    "trenner",
    { label: "Zur mobilen Ansicht", icon: Smartphone, onClick: zurMobilenAnsicht },
    { label: "Abmelden", icon: LogOut, onClick: logout, destruktiv: true },
  ];

  // "/" und Strg/Cmd+K öffnen das Suchfenster -- "/" nur außerhalb von Eingabefeldern, Strg+K schließt es wieder
  useEffect(() => {
    const beiTaste = (e: KeyboardEvent) => {
      const ziel = e.target as HTMLElement | null;
      const tippt = ziel?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(ziel?.tagName ?? "");
      const strgK = e.key === "k" && (e.ctrlKey || e.metaKey);
      const schraeg = e.key === "/" && !tippt && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!strgK && !schraeg) return;
      e.preventDefault();
      if (strgK) suchfenster.umschalten();
      else suchfenster.oeffnen();
    };
    document.addEventListener("keydown", beiTaste);
    return () => document.removeEventListener("keydown", beiTaste);
  }, [suchfenster]);

  return (
    <div className="office-flaechen min-h-screen bg-gbg text-label" style={{ "--klebe-abstand": "0.75rem" } as CSSProperties}>
      <ImpersonationBanner />
      {!isOnline && (
        <div className="bg-st-arbeit-bg px-4 py-1.5 text-center text-sekundaer font-medium text-st-arbeit">
          Offline – Änderungen werden gespeichert und später synchronisiert
        </div>
      )}

      <Rahmen
        schiene={
          <Schiene
            logo={
              <button onClick={() => navigate("/auftraege")} aria-label="FieldVibe – zu den Aufträgen">
                <Logo variante="pin" hoehe={28} />
              </button>
            }
            bereiche={workspaces.map((w) => ({
              key: w.key,
              label: w.label,
              icon: w.icon,
              aktiv: w.key === aktiverWorkspace?.key,
              onWaehlen: () => workspaceWechseln(w.key),
            }))}
            oben={
              eingeklappt ? (
                <button
                  onClick={sidebarUmschalten}
                  aria-label="Seitenleiste ausklappen"
                  title="Ausklappen"
                  className="btn-ap-toolbar mb-1"
                >
                  <PanelLeftOpen size={16} strokeWidth={2} />
                </button>
              ) : undefined
            }
            unten={
              <>
                {outboxCount > 0 && (
                  <span
                    title={`${outboxCount} noch nicht synchronisiert`}
                    className="mb-1 flex items-center gap-1 rounded-[var(--radius-ap-pill)] bg-st-arbeit-bg px-2 py-1 text-meta font-medium text-st-arbeit"
                  >
                    <Clock size={12} strokeWidth={2} aria-hidden="true" /> {outboxCount}
                  </span>
                )}
                <SchienenKnopf icon={Search} label="Suche" titel="Suche (/ oder Strg+K)" onClick={() => suchfenster.oeffnen()} />
                {meldungenSichtbar && (
                  <SchienenKnopf
                    icon={Bell}
                    label={ungelesen > 0 ? `Meldungen, ${ungelesen} ungelesen` : "Meldungen"}
                    to="/benachrichtigungen"
                    punkt={ungelesen > 0}
                  />
                )}
                <div className="mt-1.5">
                  <AktionsMenue
                    label="Benutzermenü"
                    eintraege={nutzerMenue}
                    richtung="oben"
                    ausloeser={({ offen }) => (
                      <span className={`flex items-center justify-center rounded-full p-0.5 hover:bg-fill ${offen ? "bg-fill" : ""}`}>
                        <Monogramm name={currentUser?.name ?? "?"} groesse={32} />
                      </span>
                    )}
                  />
                </div>
              </>
            }
          />
        }
        spalte={
          eingeklappt ? null : (
            <Spalte
              titel={aktiverWorkspace?.label ?? "Menü"}
              untertitel={currentUser?.mandant_name ?? undefined}
              onEinklappen={sidebarUmschalten}
              fuss={<LaeuftKarte />}
            >
              <nav aria-label="Hauptnavigation">
                {aktiverWorkspace?.key === "operativ" && darfVorgaenge && (
                  <SpaltenGruppe name="Im Blick">
                    <SpaltenEintrag
                      icon={CalendarDays}
                      label="Heute"
                      zaehler={zaehlerText(heute)}
                      onClick={() => navigate(vorgaengeLink("/auftraege", [{ feld: "faellig", op: "relativ", wert: { relativ: "heute" } }]))}
                    />
                    <SpaltenEintrag
                      icon={Clock}
                      label="Diese Woche"
                      zaehler={zaehlerText(woche)}
                      onClick={() => navigate(vorgaengeLink("/auftraege", [{ feld: "faellig", op: "zwischen", wert: { von: heuteIso(), bis: heuteIso(7) } }]))}
                    />
                    <SpaltenEintrag
                      icon={Flag}
                      label="Dringend"
                      zaehler={dringend.anzahl ? zaehlerText(dringend) : undefined}
                      warnung
                      onClick={() => navigate(vorgaengeLink("/auftraege", [{ feld: "faellig", op: "vor", wert: heuteIso(1) }]))}
                    />
                  </SpaltenGruppe>
                )}

                {finanzenImBlick && (
                  <SpaltenGruppe name="Im Blick">
                    {darfVorgaenge && (
                      <SpaltenEintrag
                        icon={CircleCheck}
                        label="Abrechenbar"
                        zaehler={abrechenbar?.length || undefined}
                        onClick={() => navigate("/rechnungen?kachel=abrechenbar")}
                      />
                    )}
                    <SpaltenEintrag
                      icon={AlertCircle}
                      label="Überfällig"
                      zaehler={rechnungKennzahlen?.ueberfaellig.anzahl || undefined}
                      warnung
                      onClick={() => navigate("/rechnungen?kachel=ueberfaellig")}
                    />
                  </SpaltenGruppe>
                )}

                {gruppen.map((gruppe) => (
                  <SpaltenGruppe
                    key={gruppe.name}
                    name={gruppe.name}
                    eingeklappt={!!eingeklappteKategorien[gruppe.name]}
                    onUmschalten={() => kategorieUmschalten(gruppe.name)}
                  >
                    {gruppe.seiten.map((seite) => {
                      const n =
                        seite.key === "telefonate" ? rueckrufAnzahl : seite.key === "zeiten_buchen" ? vorgemerkteAnzahl : 0;
                      // Zähler der Aufträge = offene Aufträge (Kennzahl bzw. Anzahl der Liste); ältere Server ohne
                      // offene_auftraege_gesamt liefern weiter die offenen Einsätze.
                      const alleAnzahl =
                        seite.key === "auftraege" && darfVorgaenge
                          ? darfStatistik
                            ? (kennzahlen?.offene_auftraege_gesamt ?? kennzahlen?.offene_vorgaenge_gesamt ?? "–")
                            : zaehlerText(alleListe)
                          : undefined;
                      return (
                        <SpaltenEintrag
                          key={seite.key}
                          to={seite.route}
                          icon={seite.icon}
                          label={seite.label}
                          aktiv={seite.key === aktiverKey}
                          zaehler={alleAnzahl ?? (n ? (n > 9 ? "9+" : n) : undefined)}
                          warnung
                        />
                      );
                    })}
                  </SpaltenGruppe>
                ))}

                {aktiveProjekte.length > 0 && (
                  <SpaltenGruppe name="Aktive Projekte">
                    {aktiveProjekte.map((p) => (
                      <SpaltenEintrag
                        key={p.id}
                        to={vorgaengeLink("/auftraege", [{ feld: "projekt", op: "ist", wert: [p.id] }])}
                        icon={Folder}
                        label={p.name}
                      />
                    ))}
                  </SpaltenGruppe>
                )}
              </nav>
            </Spalte>
          )
        }
      >
        <SeitenGrenze />
      </Rahmen>
    </div>
  );
}

function zaehlerText(z: { anzahl: number | undefined; gekappt: boolean }): string {
  return z.anzahl === undefined ? "–" : z.gekappt ? `${ZAEHL_LIMIT}+` : String(z.anzahl);
}
