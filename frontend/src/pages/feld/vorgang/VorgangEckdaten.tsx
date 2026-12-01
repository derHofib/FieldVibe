import { CalendarClock, ChevronDown, Flag, ListChecks, Timer, User, UserCheck } from "lucide-react";
import { useState, type ReactNode } from "react";

import { EckdatenKachel } from "../../../components/apple/EckdatenKachel";
import { Monogramm } from "../../../components/apple/Monogramm";
import { PulldownMenu } from "../../../components/apple/PulldownMenu";
import type { CurrentUser, UserAuswahl, Vorgang } from "../../../types";
import { heuteIso } from "../../../utils/format";
import { ChipPopover, POPOVER_EINTRAG } from "./ChipPopover";
import { prioritaetIconKlasse, prioritaetText } from "../../../config/vorgangDarstellung";
import { PRIORITAET_OPTIONEN, VORGANG_STATUS_GESCHLOSSEN } from "./konstanten";

// Wert in der Kachel: sieht aus wie Text, ist aber der Auslöser des Editors (Pulldown/Popover).
const WERT_KNOPF =
  "-mx-1.5 inline-flex min-h-8 min-w-0 items-center gap-1.5 rounded-[var(--radius-ap-sm)] px-1.5 text-left hover:bg-fill";

function tageBis(datumIso: string): number {
  return Math.round((new Date(datumIso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
}

function relativerTag(tage: number): string {
  if (tage === 0) return "heute";
  if (tage === 1) return "morgen";
  if (tage === -1) return "gestern";
  return tage > 0 ? `in ${tage} Tagen` : `seit ${-tage} Tagen`;
}

function terminText(start: string, ende?: string): string {
  const s = new Date(start);
  const tage = tageBis(start);
  const tag =
    tage === 0
      ? "Heute"
      : tage === 1
        ? "Morgen"
        : s.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  const uhr = (d: Date) => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${tag}, ${uhr(s)}${ende ? `–${uhr(new Date(ende))}` : ""}`;
}

/** Sechs Eckdaten-Kacheln der Vorgang-Übersicht (Mockup `eck()`). Priorität,
 * Zuweisung und Fälligkeit bleiben direkt in der Kachel editierbar: der Wert
 * ist der Auslöser des jeweiligen Pulldowns, nicht ein zweites Eingabefeld.
 * Keine Sollzeit: das Feld gibt es am Vorgang nicht. */
export function VorgangEckdaten({
  vorgang,
  currentUser,
  users,
  kannDisponieren,
  naechsterTermin,
  gesamtStunden,
  zeitEintraege,
  timerLaeuft,
  positionenAnzahl,
  positionenNetto,
  onPrioritaet,
  onZuweisen,
  onUebernehmen,
  onFaelligkeit,
  onTerminOeffnen,
}: {
  vorgang: Vorgang;
  currentUser: CurrentUser | undefined;
  users: UserAuswahl[] | undefined;
  kannDisponieren: boolean;
  naechsterTermin: { start_at: string; ende_at?: string } | undefined;
  /** Bereits als h:mm formatiert. */
  gesamtStunden: string;
  zeitEintraege: number;
  timerLaeuft: boolean;
  positionenAnzahl: number;
  positionenNetto: ReactNode | null;
  onPrioritaet: (prioritaet: number) => void;
  onZuweisen: (userId: string | null) => void;
  onUebernehmen: () => void;
  onFaelligkeit: (datum: string | null) => void;
  onTerminOeffnen: () => void;
}) {
  const geschlossen = VORGANG_STATUS_GESCHLOSSEN.includes(vorgang.status);
  const istMir = !!currentUser && vorgang.zugewiesener_user_id === currentUser.id;

  // Zuweisung: Personenauswahl nur mit Disporecht + Nutzerliste, sonst bleibt "Mir zuweisen".
  const darfAnderenZuweisen = kannDisponieren && !!users;
  const darfMirZuweisen = !!currentUser?.darf_vorgaenge_selbst_uebernehmen && !istMir;
  const zugewiesenInhalt = vorgang.zugewiesener_name ? (
    <>
      <Monogramm name={vorgang.zugewiesener_name} groesse={22} />
      <span className="truncate">{vorgang.zugewiesener_name}</span>
    </>
  ) : (
    <span className="truncate text-label2">Nicht zugewiesen</span>
  );
  const zugewiesenWert =
    geschlossen || (!darfAnderenZuweisen && !darfMirZuweisen) ? (
      <span className="flex items-center gap-1.5">{zugewiesenInhalt}</span>
    ) : (
      <ZustaendigPopover
        inhalt={zugewiesenInhalt}
        users={darfAnderenZuweisen ? users! : []}
        aktuellId={vorgang.zugewiesener_user_id}
        darfMirZuweisen={darfMirZuweisen}
        darfEntfernen={darfAnderenZuweisen}
        onMir={onUebernehmen}
        onWaehle={onZuweisen}
      />
    );

  // Fälligkeit
  const faelligTage = vorgang.faelligkeit_am ? tageBis(vorgang.faelligkeit_am) : null;
  const ueberfaellig = !!vorgang.faelligkeit_am && vorgang.faelligkeit_am.slice(0, 10) < heuteIso() && !geschlossen;
  const faelligInhalt = vorgang.faelligkeit_am ? (
    new Date(vorgang.faelligkeit_am).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })
  ) : (
    <span className="text-label2">Keine Fälligkeit</span>
  );
  const faelligWert =
    !kannDisponieren || geschlossen ? (
      <span>{faelligInhalt}</span>
    ) : (
      <ChipPopover
        label="Fälligkeit ändern"
        chip={({ offen, toggeln }) => (
          <button type="button" onClick={toggeln} aria-haspopup="dialog" aria-expanded={offen} aria-label="Fälligkeit ändern" className={WERT_KNOPF}>
            <span className="min-w-0 truncate">{faelligInhalt}</span>
            <ChevronDown size={13} strokeWidth={2} aria-hidden="true" className="shrink-0 text-label3" />
          </button>
        )}
      >
        {(schliessen) => (
          <div className="space-y-2 p-1">
            <input
              type="date"
              aria-label="Fälligkeitsdatum"
              autoFocus
              defaultValue={vorgang.faelligkeit_am?.slice(0, 10) ?? ""}
              onChange={(e) => {
                if (!e.target.value) return;
                onFaelligkeit(e.target.value);
                schliessen();
              }}
              className="btn-touch w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            {vorgang.faelligkeit_am && (
              <button
                type="button"
                onClick={() => {
                  onFaelligkeit(null);
                  schliessen();
                }}
                className={`${POPOVER_EINTRAG} text-st-fehlt hover:bg-st-fehlt-bg hover:text-st-fehlt`}
              >
                Fälligkeit entfernen
              </button>
            )}
          </div>
        )}
      </ChipPopover>
    );

  // Priorität: bei Dauerauftrag automatisch berechnet, bei geschlossenem Vorgang gesperrt.
  const prioText = prioritaetText(vorgang.prioritaet);
  const prioWert = vorgang.dauerauftrag_id ? (
    <span title="Wird beim Dauerauftrag automatisch anhand der Fälligkeit berechnet">{prioText}</span>
  ) : geschlossen ? (
    <span>{prioText}</span>
  ) : (
    <PulldownMenu
      ariaLabel="Priorität ändern"
      items={PRIORITAET_OPTIONEN.map((p) => ({
        label: prioritaetText(p),
        aktiv: p === vorgang.prioritaet,
        onSelect: () => onPrioritaet(p),
      }))}
      trigger={({ offen, toggeln, triggerRef }) => (
        <button ref={triggerRef} type="button" onClick={toggeln} aria-haspopup="menu" aria-expanded={offen} className={WERT_KNOPF}>
          {prioText}
          <ChevronDown size={13} strokeWidth={2} aria-hidden="true" className="shrink-0 text-label3" />
        </button>
      )}
    />
  );

  return (
    <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-3">
      <EckdatenKachel
        icon={User}
        label="Zugewiesen an"
        wert={zugewiesenWert}
        zweiteZeile={vorgang.zugewiesener_user_id ? (istMir ? "Das bist du" : "Zuständig für diesen Vorgang") : "Noch niemand zuständig"}
      />
      <EckdatenKachel
        icon={CalendarClock}
        label="Fällig"
        wert={faelligWert}
        zweiteZeile={
          faelligTage === null ? (
            "Keine Frist gesetzt"
          ) : ueberfaellig ? (
            <span className="text-st-fehlt">{relativerTag(faelligTage)} überfällig</span>
          ) : (
            relativerTag(faelligTage)
          )
        }
      />
      <EckdatenKachel
        icon={Flag}
        iconKlasse={prioritaetIconKlasse(vorgang.prioritaet)}
        label="Priorität"
        wert={prioWert}
        zweiteZeile={vorgang.dauerauftrag_id ? "Aus der Fälligkeit berechnet" : geschlossen ? "Vorgang ist abgeschlossen" : "Zum Ändern auswählen"}
      />
      <EckdatenKachel
        icon={Timer}
        label="Erfasste Zeit"
        wert={
          <>
            {gesamtStunden}
            <span className="text-sekundaer font-normal text-label2">Std.</span>
          </>
        }
        zweiteZeile={
          timerLaeuft
            ? "Zeit läuft gerade"
            : zeitEintraege > 0
              ? `${zeitEintraege} ${zeitEintraege === 1 ? "Eintrag" : "Einträge"}`
              : "Noch keine Zeit gebucht"
        }
      />
      <EckdatenKachel
        icon={CalendarClock}
        label="Termin"
        wert={
          <button type="button" onClick={onTerminOeffnen} className={WERT_KNOPF}>
            {naechsterTermin ? terminText(naechsterTermin.start_at, naechsterTermin.ende_at) : <span className="text-label2">Kein Termin</span>}
          </button>
        }
        zweiteZeile={naechsterTermin ? "Nächster Termin" : "Im Reiter Termine planen"}
      />
      <EckdatenKachel
        icon={ListChecks}
        label="Positionen"
        wert={positionenNetto ?? String(positionenAnzahl)}
        zweiteZeile={
          positionenNetto ? `${positionenAnzahl} ${positionenAnzahl === 1 ? "Position" : "Positionen"} · netto` : "Material und Leistungen"
        }
      />
    </div>
  );
}

function ZustaendigPopover({
  inhalt,
  users,
  aktuellId,
  darfMirZuweisen,
  darfEntfernen,
  onMir,
  onWaehle,
}: {
  inhalt: ReactNode;
  users: UserAuswahl[];
  aktuellId: string | null;
  darfMirZuweisen: boolean;
  darfEntfernen: boolean;
  onMir: () => void;
  onWaehle: (userId: string | null) => void;
}) {
  const [suche, setSuche] = useState("");
  const treffer = users.filter((u) => u.aktiv && u.name.toLowerCase().includes(suche.trim().toLowerCase()));
  return (
    <ChipPopover
      label="Zuständig ändern"
      chip={({ offen, toggeln }) => (
        <button type="button" onClick={toggeln} aria-haspopup="dialog" aria-expanded={offen} className={WERT_KNOPF}>
          {inhalt}
          <ChevronDown size={13} strokeWidth={2} aria-hidden="true" className="shrink-0 text-label3" />
        </button>
      )}
    >
      {(schliessen) => (
        <div className="space-y-1">
          {users.length > 0 && (
            <input
              autoFocus
              value={suche}
              onChange={(e) => setSuche(e.target.value)}
              placeholder="Person suchen…"
              aria-label="Person suchen"
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1 text-sekundaer text-label"
            />
          )}
          {darfMirZuweisen && (
            <button
              type="button"
              onClick={() => {
                onMir();
                schliessen();
              }}
              className={`${POPOVER_EINTRAG} font-medium`}
            >
              <UserCheck size={14} strokeWidth={2} aria-hidden="true" /> Mir zuweisen
            </button>
          )}
          <div className="max-h-56 overflow-y-auto">
            {treffer.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  if (u.id !== aktuellId) onWaehle(u.id);
                  schliessen();
                }}
                className={POPOVER_EINTRAG}
              >
                <span className="flex-1">{u.name}</span>
                {u.id === aktuellId && <span aria-hidden="true">✓</span>}
              </button>
            ))}
            {users.length > 0 && treffer.length === 0 && <p className="px-2 py-1 text-sekundaer text-label2">Keine Treffer.</p>}
          </div>
          {darfEntfernen && aktuellId && (
            <button
              type="button"
              onClick={() => {
                onWaehle(null);
                schliessen();
              }}
              className={`${POPOVER_EINTRAG} text-st-fehlt hover:bg-st-fehlt-bg hover:text-st-fehlt`}
            >
              Zuweisung entfernen
            </button>
          )}
        </div>
      )}
    </ChipPopover>
  );
}
