import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { usersApi } from "../api/endpoints";
import { Karte } from "../components/apple/Karte";
import { IconBadge } from "../components/IconBadge";
import { useAuth } from "../context/AuthContext";
import { NAV_KATEGORIE_REIHENFOLGE, sichtbareNavSeiten } from "../config/navSeiten";
import type { OfficeNavPraeferenz } from "../types";
import { fuerOffice } from "./navAktiv";
import { SeitenKopf } from "./OfficeUi";

export function OfficeNavSettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser, hatRecht } = useAuth();

  const sichtbar = fuerOffice(sichtbareNavSeiten(currentUser, hatRecht));
  // Gespeicherte Keys entfernter Office-Seiten (z. B. "meldungen") ausfiltern,
  // sonst passt der Vergleich "alles ausgewählt" in speichern() nie.
  const gespeicherteAuswahl = currentUser?.office_nav_items?.items?.filter((k) => sichtbar.some((s) => s.key === k));
  // null (nichts gespeichert) -> alles ausgewaehlt, wie die Sidebar es heute
  // ohne Praeferenz zeigt. Lokaler Zwischenstand, damit die Checkboxen erst
  // beim "Speichern" tatsaechlich uebernommen werden statt bei jedem Klick
  // einzeln zu speichern.
  const [auswahl, setAuswahl] = useState<Set<string>>(
    new Set(gespeicherteAuswahl ?? sichtbar.map((s) => s.key)),
  );

  // Falls /me nachlaedt (z.B. direkter Aufruf dieser Seite ohne warmen
  // Cache), den lokalen Zwischenstand einmalig auf den echten Serverstand
  // nachziehen.
  useEffect(() => {
    setAuswahl(new Set(gespeicherteAuswahl ?? sichtbar.map((s) => s.key)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (praeferenz: OfficeNavPraeferenz) => usersApi.updateOwnOfficeNav(praeferenz),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });

  const toggle = (key: string) => {
    setAuswahl((bisher) => {
      const naechste = new Set(bisher);
      if (naechste.has(key)) naechste.delete(key);
      else naechste.add(key);
      return naechste;
    });
  };

  const speichern = () => {
    // Wenn wirklich alle sichtbaren Seiten ausgewaehlt sind, als "null"
    // speichern (Standardauswahl) statt einer expliziten Vollliste -- dann
    // tauchen spaeter neu hinzukommende Seiten automatisch mit auf, statt
    // stillschweigend zu fehlen.
    const istAlles = sichtbar.every((s) => auswahl.has(s.key)) && auswahl.size === sichtbar.length;
    speichernMutation.mutate({ items: istAlles ? null : Array.from(auswahl) });
  };

  const zuruecksetzen = () => {
    setAuswahl(new Set(sichtbar.map((s) => s.key)));
    speichernMutation.mutate({ items: null });
  };

  const gruppen = NAV_KATEGORIE_REIHENFOLGE.map((kategorie) => ({
    kategorie,
    seiten: sichtbar.filter((seite) => seite.kategorie === kategorie),
  })).filter((gruppe) => gruppe.seiten.length > 0);

  return (
    <div>
      <SeitenKopf
        titel="Seitenleiste anpassen"
        untertitel="Wähle, welche Bereiche in deiner Office-Seitenleiste erscheinen sollen. Die Auswahl gilt nur für dich und ändert nichts an deinen eigentlichen Rechten."
      >
        <button type="button" onClick={() => navigate(-1)} className="btn-ap px-3 text-sekundaer">
          Zurück
        </button>
      </SeitenKopf>

      <div className="max-w-[860px] space-y-4 pb-5">
        {gruppen.map(({ kategorie, seiten }) => (
          <Karte key={kategorie} titel={kategorie} innen={false} className="overflow-hidden">
            <div className="pt-1">
              {seiten.map((seite) => (
                <label
                  key={seite.key}
                  className="flex cursor-pointer items-center gap-3 border-t border-sep px-4 py-2.5 first:border-t-0 hover:bg-fill"
                >
                  <input
                    type="checkbox"
                    checked={auswahl.has(seite.key)}
                    onChange={() => toggle(seite.key)}
                    className="size-4 accent-tint"
                  />
                  <IconBadge icon={seite.icon} tone={seite.tone} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-fliess font-medium text-label">{seite.label}</span>
                </label>
              ))}
            </div>
          </Karte>
        ))}
      </div>

      <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center justify-end gap-2 border-t border-sep bg-panel px-5 py-3">
        <button type="button" onClick={zuruecksetzen} className="btn-ap px-3 text-sekundaer">
          <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" /> Alle anzeigen
        </button>
        <button
          type="button"
          onClick={speichern}
          disabled={speichernMutation.isPending}
          className="btn-ap-primary px-3 text-sekundaer disabled:opacity-50"
        >
          {speichernMutation.isPending ? "Speichern…" : "Speichern"}
        </button>
      </div>
    </div>
  );
}
