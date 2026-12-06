import { useQuery } from "@tanstack/react-query";
import { CalendarRange, Folder } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { projekteApi, zeitplanApi } from "../../api/endpoints";
import { SearchField } from "../../components/apple/SearchField";
import { FeldKachel, FeldKartenListe, FeldZeile } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { useAuth } from "../../context/AuthContext";
import { EmptyState } from "../../components/EmptyState";
import { SkeletonList } from "../../components/Skeleton";
import { formatKurz, parseTag } from "../../office/projekte/zeitplan/zeitplanLogik";
import { FehlerZustand } from "../../components/FehlerZustand";

/** Mobile Projektliste (Abschnitt 5, "Projekte"-Tab): das bestehende
 * Kanban-Board (office/OfficeProjektePage.tsx) ist fuer die Desktop-Breite
 * mit Drag&Drop gebaut, nicht fuer die schmale Feld-App-Spalte -- deshalb
 * hier eine eigene, einfache gruppierte Liste. Tippen auf ein Projekt
 * öffnet die Projektseite (Übersicht, Pläne, Aufgaben, Tagebuch); der Zeitplan hat
 * weiter seinen eigenen Knopf. */
export function ProjektePageMobil() {
  const { hatRecht } = useAuth();
  // Techniker haben meist nur "Zeitplan ansehen" (projekte.zeitplan_sehen), nicht
  // projekte.sehen -- dann gibt es statt der Projektliste "Meine Zeitpläne".
  if (!hatRecht("projekte", "sehen") && hatRecht("projekte", "zeitplan_sehen")) return <MeineZeitplaeneMobil />;
  return <ProjektListeMobil />;
}

/** Feld-App-Einstieg fuer Nutzer ohne projekte.sehen: Projekte, in denen sie mitarbeiten. */
function MeineZeitplaeneMobil() {
  const navigate = useNavigate();
  const { data: projekte, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["meine-zeitplaene"],
    queryFn: zeitplanApi.meine,
  });
  const liste = projekte ?? [];

  return (
    <div className="space-y-3 px-1">
      <FeldSeitenkopf titel="Meine Zeitpläne" />
      <div>
        {isLoading ? (
          <SkeletonList count={4} />
        ) : ladeFehler && !projekte ? (
          <FehlerZustand fehler={ladeFehler} was="Deine Zeitpläne" onErneut={() => void neuLaden()} />
        ) : liste.length === 0 ? (
          <EmptyState icon={CalendarRange} text="Aktuell bist du in keinem Projekt eingeplant." />
        ) : (
          <FeldKartenListe>
            {liste.map((projekt, i) => (
              <FeldZeile
                key={projekt.id}
                onClick={() => navigate(`/projekte/${projekt.id}/zeitplan`)}
                kachel={<FeldKachel icon={CalendarRange} />}
                titel={projekt.name}
                unter={
                  projekt.naechster_schritt_titel
                    ? `Nächster Schritt: ${projekt.naechster_schritt_titel}${projekt.naechster_schritt_start ? ` · ${formatKurz(parseTag(projekt.naechster_schritt_start))}` : ""}`
                    : "Kein anstehender Schritt"
                }
                last={i === liste.length - 1}
              />
            ))}
          </FeldKartenListe>
        )}
      </div>
    </div>
  );
}

function ProjektListeMobil() {
  const navigate = useNavigate();
  const { data: projekte, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["projekte"],
    queryFn: () => projekteApi.list(),
  });

  const [suche, setSuche] = useState("");
  const aktive = (projekte ?? [])
    .filter((p) => !p.archiviert)
    .filter((p) => `${p.name} ${p.beschreibung ?? ""}`.toLocaleLowerCase("de").includes(suche.trim().toLocaleLowerCase("de")));

  return (
    <div className="space-y-3 px-1">
      <FeldSeitenkopf titel="Projekte" />
      {aktive.length > 0 && (
        <SearchField groesse="feld" value={suche} onChange={setSuche} placeholder="Projekt suchen" ariaLabel="Projekte suchen" />
      )}

      <div>
        {isLoading ? (
          <SkeletonList count={4} />
        ) : ladeFehler && !projekte ? (
          <FehlerZustand fehler={ladeFehler} was="Die Projekte" onErneut={() => void neuLaden()} />
        ) : aktive.length === 0 ? (
          <EmptyState icon={Folder} text="Keine aktiven Projekte. Neue Projekte werden im Büro angelegt." />
        ) : (
          <FeldKartenListe>
            {aktive.map((projekt, i) => (
              // Zeitplan-Knopf als Geschwister ueber der Zeile (nicht darin): ein
              // Button im Button waere ungueltiges HTML.
              <div key={projekt.id} className="relative">
                <FeldZeile
                  onClick={() => navigate(`/projekte/${projekt.projektnummer ?? projekt.id}`)}
                  pfeil={false}
                  kachel={<FeldKachel icon={Folder} />}
                  titel={<span className="pr-10">{projekt.name}</span>}
                  unter={[projekt.projektnummer, projekt.beschreibung].filter(Boolean).join(" · ") || undefined}
                  last={i === aktive.length - 1}
                />
                <button
                  type="button"
                  onClick={() => navigate(`/projekte/${projekt.id}/zeitplan`)}
                  aria-label={`Zeitplan von ${projekt.name}`}
                  className="btn-touch absolute top-1/2 right-2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-label2 hover:bg-fill"
                >
                  <CalendarRange size={20} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            ))}
          </FeldKartenListe>
        )}
      </div>
    </div>
  );
}
