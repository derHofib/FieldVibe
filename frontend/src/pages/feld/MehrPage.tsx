import { useQuery } from "@tanstack/react-query";
import { Bug, ChevronRight, Lightbulb, LogOut, Search, Settings, User } from "lucide-react";
import { Link } from "react-router-dom";

import { notificationsApi } from "../../api/endpoints";
import { Monogramm } from "../../components/apple/Monogramm";
import { FeldAbschnitt, FeldKachel, FeldKartenListe, FeldZaehler, FeldZeile } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { PillenAuswahl } from "../../components/feld/PillenAuswahl";
import { RundKnopf } from "../../components/feld/RundKnopf";
import { useFehlerbericht } from "../../bugreport/ui";
import { NAV_KATEGORIE_REIHENFOLGE, sichtbareNavSeiten } from "../../config/navSeiten";
import { useAuth } from "../../context/AuthContext";
import { useTheme, type Appearance } from "../../context/ThemeContext";
import { useVorgemerkteZeitenAnzahl } from "../../hooks/useVorgemerkteZeitenAnzahl";

const DARSTELLUNG: { value: Appearance; label: string }[] = [
  { value: "system", label: "Automatisch" },
  { value: "light", label: "Hell" },
  { value: "dark", label: "Dunkel" },
];

/** "Mehr"-Tab (Abschnitt 5.3, vierter Tab): listet ausnahmslos alles, was
 * nicht als eigener Tab in der Leiste steht (siehe docs/ui-redesign/REVIEW.md
 * "Bewusste Abweichungen"). Aufbau wie `fMehr` im Mockup: Profilkarte,
 * Kacheln für die tägliche Arbeit, Listen für alle übrigen Gruppen. Einträge
 * und Rechteprüfung kommen unverändert aus `config/navSeiten.ts` -- dieselben
 * Kategorien wie in der Office-Seitenleiste. */
export function MehrPage() {
  const { currentUser, hatRecht, logout } = useAuth();
  const { appearance, setAppearance } = useTheme();
  // Gleiches Rechte-Gate wie zuvor am Zahnrad-Symbol im (jetzt entfernten)
  // Header: die Verwaltungsseite (/einstellungen: Nutzer, Account-Typen,
  // Firmendaten ...) ist kein Darstellungs-Setting, sondern echte
  // Mandanten-Verwaltung -- nur fuer die Rollen sichtbar, die sie vorher
  // auch sahen.
  const kannVerwaltungSehen = currentUser?.role === "mandant_admin" || currentUser?.role === "loesch_operativ";
  const fehlerbericht = useFehlerbericht();
  const vorgemerkteAnzahl = useVorgemerkteZeitenAnzahl();
  // Gleiche Abfrage wie der Zähler an der Navigation (loesch_ansicht darf keine Meldungen laden).
  const { data: ungelesen } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => notificationsApi.list(true),
    enabled: currentUser?.role !== "loesch_ansicht",
  });

  const sichtbar = sichtbareNavSeiten(currentUser, hatRecht, "feld").filter(
    (seite) => !seite.nurOffice && seite.key !== "feed",
  );
  const gruppen = NAV_KATEGORIE_REIHENFOLGE.map((kategorie) => ({
    name: kategorie,
    seiten: sichtbar.filter((s) => s.kategorie === kategorie),
  })).filter((g) => g.seiten.length > 0);

  const zaehler = (key: string) => {
    if (key === "zeiten_buchen" && vorgemerkteAnzahl) return vorgemerkteAnzahl > 9 ? "9+" : String(vorgemerkteAnzahl);
    if (key === "meldungen" && ungelesen?.length) return ungelesen.length > 9 ? "9+" : String(ungelesen.length);
    return null;
  };

  return (
    <div className="space-y-1 px-1 pb-4">
      <FeldSeitenkopf titel="Mehr" aktionen={<RundKnopf icon={Search} label="Suche" to="/suche" />} />

      <div className="pt-3">
        <Link to="/profil" className="card-ap card-feld flex items-center gap-3 px-4 py-3.5">
          <Monogramm name={currentUser?.name ?? "?"} groesse={48} ringKlasse="ring-card" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-zeile font-[650] text-label">{currentUser?.name}</span>
            <span className="block truncate text-[13.5px] text-label3">{currentUser?.account_typ_name ?? currentUser?.email}</span>
          </span>
          <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />
        </Link>
      </div>

      {gruppen.map((gruppe) => (
        <div key={gruppe.name}>
          <FeldAbschnitt titel={gruppe.name} />
          {gruppe.name === "Arbeit" ? (
            <ul className="grid grid-cols-2 gap-2.5">
              {gruppe.seiten.map((seite) => (
                <li key={seite.key}>
                  <Link to={seite.route} className="card-ap card-feld relative block h-full px-4 py-3.5">
                    <seite.icon size={20} strokeWidth={1.75} className="text-label" aria-hidden="true" />
                    <span className="mt-2.5 block text-[15px] font-semibold text-label">{seite.label}</span>
                    {zaehler(seite.key) && (
                      <span className="absolute top-3 right-3">
                        <FeldZaehler>{zaehler(seite.key)}</FeldZaehler>
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <FeldKartenListe>
              {gruppe.seiten.map((seite, i) => (
                <FeldZeile
                  key={seite.key}
                  to={seite.route}
                  kachel={<FeldKachel icon={seite.icon} groesse={36} />}
                  titel={seite.label}
                  rechts={zaehler(seite.key) ? <FeldZaehler>{zaehler(seite.key)}</FeldZaehler> : undefined}
                  last={i === gruppe.seiten.length - 1}
                />
              ))}
            </FeldKartenListe>
          )}
        </div>
      ))}

      <FeldAbschnitt titel="Darstellung" />
      <PillenAuswahl ariaLabel="Darstellung" optionen={DARSTELLUNG} wert={appearance} onChange={(w) => w && setAppearance(w)} />

      <FeldAbschnitt titel="App" />
      <FeldKartenListe>
        <FeldZeile to="/suche" kachel={<FeldKachel icon={Search} groesse={36} />} titel="Suche" />
        <FeldZeile to="/profil" kachel={<FeldKachel icon={User} groesse={36} />} titel="Profil" />
        {kannVerwaltungSehen && (
          <FeldZeile to="/einstellungen" kachel={<FeldKachel icon={Settings} groesse={36} />} titel="Verwaltung" />
        )}
        {fehlerbericht.verfuegbar && (
          <FeldZeile
            onClick={() => fehlerbericht.aufnahmemodusStarten()}
            kachel={<FeldKachel icon={Bug} groesse={36} />}
            titel="Fehler melden"
          />
        )}
        {fehlerbericht.verfuegbar && (
          <FeldZeile
            onClick={() => fehlerbericht.aufnahmemodusStarten({ art: "idee" })}
            kachel={<FeldKachel icon={Lightbulb} groesse={36} />}
            titel="Idee einreichen"
          />
        )}
        <FeldZeile
          onClick={logout}
          pfeil={false}
          kachel={<FeldKachel icon={LogOut} groesse={36} />}
          titel={<span className="text-st-fehlt">Abmelden</span>}
          last
        />
      </FeldKartenListe>
    </div>
  );
}
