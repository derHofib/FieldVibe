import { useQuery } from "@tanstack/react-query";
import { Box, ClipboardList, Heading, History, Plus, Wrench } from "lucide-react";
import { forwardRef, useId, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";

import { rechnungenApi } from "../../api/endpoints";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import type { PositionsTreffer } from "../../types";
import { formatEuroBetrag } from "./belegZeilen";

const ART_ICON = { lv: ClipboardList, material: Box, zuletzt: History } as const;

export interface NeueZeileHandle {
  fokus: () => void;
}

/** Letzte Zeile des Beleg-Editors: Tippen sucht sofort in Leistungsverzeichnis,
 * Material und zuletzt verwendeten Positionen (Konzept 4.2). Pfeiltasten wählen,
 * Enter übernimmt, der letzte Eintrag legt den Text als freie Position an. */
export const NeueZeile = forwardRef<
  NeueZeileHandle,
  {
    kundeId: string;
    onTreffer: (treffer: PositionsTreffer) => void;
    onFrei: (text: string) => void;
    onTitel: (text: string) => void;
    onLeistungsverzeichnis?: () => void;
    onAusEinsatz?: () => void;
    beschaeftigt: boolean;
  }
>(function NeueZeile({ kundeId, onTreffer, onFrei, onTitel, onLeistungsverzeichnis, onAusEinsatz, beschaeftigt }, ref) {
  const listeId = useId();
  const eingabe = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [aktiv, setAktiv] = useState(0);
  const [offen, setOffen] = useState(false);
  const suche = useDebouncedValue(text.trim(), 200);

  useImperativeHandle(ref, () => ({ fokus: () => eingabe.current?.focus() }), []);

  const { data: treffer = [], isFetching } = useQuery({
    queryKey: ["beleg-positionssuche", suche, kundeId],
    queryFn: () => rechnungenApi.positionssuche(suche, kundeId),
    enabled: suche.length >= 2,
    staleTime: 30_000,
  });
  const zeigeListe = offen && text.trim().length >= 2;
  const eintraege = zeigeListe ? treffer.length + 1 : 0;

  const zuruecksetzen = () => {
    setText("");
    setAktiv(0);
    setOffen(false);
  };

  const waehlen = (index: number) => {
    const t = text.trim();
    if (!t) return;
    if (index < treffer.length && suche === t) onTreffer(treffer[index]);
    else onFrei(t);
    zuruecksetzen();
  };

  const aufTaste = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && eintraege) {
      e.preventDefault();
      setAktiv((a) => (a + 1) % eintraege);
    } else if (e.key === "ArrowUp" && eintraege) {
      e.preventDefault();
      setAktiv((a) => (a - 1 + eintraege) % eintraege);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (beschaeftigt) return;
      waehlen(aktiv);
    } else if (e.key === "Escape") {
      zuruecksetzen();
    } else if (e.key === "/" && text === "" && onLeistungsverzeichnis) {
      e.preventDefault();
      onLeistungsverzeichnis();
    }
  };

  return (
    <div className="relative flex flex-wrap items-center gap-2 px-2 py-2">
      <Plus size={16} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />
      <input
        ref={eingabe}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setAktiv(0);
          setOffen(true);
        }}
        onFocus={() => setOffen(true)}
        onBlur={() => setTimeout(() => setOffen(false), 150)}
        onKeyDown={aufTaste}
        role="combobox"
        aria-expanded={zeigeListe}
        aria-controls={listeId}
        aria-activedescendant={zeigeListe ? `${listeId}-${aktiv}` : undefined}
        aria-label="Position hinzufügen"
        placeholder="Position hinzufügen: Artikel, Leistung oder freien Text tippen …"
        className="field-ap min-w-[260px] flex-1"
      />
      <button type="button" onClick={() => { onTitel(text.trim()); zuruecksetzen(); }} className="btn-ap-ghost gap-1.5 px-2.5" disabled={beschaeftigt}>
        <Heading size={14} strokeWidth={1.75} aria-hidden="true" /> Titel
      </button>
      {onLeistungsverzeichnis && (
        <button type="button" onClick={onLeistungsverzeichnis} className="btn-ap-ghost gap-1.5 px-2.5" disabled={beschaeftigt}>
          <ClipboardList size={14} strokeWidth={1.75} aria-hidden="true" /> Leistungsverzeichnis
        </button>
      )}
      {onAusEinsatz && (
        <button type="button" onClick={onAusEinsatz} className="btn-ap-ghost gap-1.5 px-2.5" disabled={beschaeftigt}>
          <Wrench size={14} strokeWidth={1.75} aria-hidden="true" /> Aus Einsatz
        </button>
      )}

      {zeigeListe && (
        <div className="absolute top-full left-7 z-30 mt-1 w-[min(620px,calc(100%-2rem))] overflow-hidden rounded-[var(--radius-ap-card)] bg-card shadow-float">
          <div className="flex items-center justify-between border-b border-sep px-3 py-2 text-meta text-label3">
            <span className="font-semibold">Leistungsverzeichnis und Material</span>
            <span>↑ ↓ wählen · Enter übernehmen</span>
          </div>
          <ul id={listeId} role="listbox" aria-label="Vorschläge" className="max-h-80 overflow-y-auto">
            {isFetching && treffer.length === 0 && <li className="px-3 py-2 text-sekundaer text-label2">Sucht …</li>}
            {treffer.map((t, i) => {
              const Icon = ART_ICON[t.art];
              return (
                <li
                  key={`${t.art}-${t.lv_position_id ?? t.material_id ?? t.bezeichnung}-${i}`}
                  id={`${listeId}-${i}`}
                  role="option"
                  aria-selected={aktiv === i}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setAktiv(i)}
                  onClick={() => waehlen(i)}
                  className={`grid cursor-pointer grid-cols-[18px_96px_1fr_auto_96px] items-center gap-3 px-3 py-2 text-fliess ${
                    aktiv === i ? "bg-tintbg" : ""
                  }`}
                >
                  <Icon size={14} strokeWidth={1.75} className="text-label3" aria-hidden="true" />
                  <span className="truncate text-meta text-label3">{t.art === "zuletzt" ? "zuletzt" : (t.kennung ?? "")}</span>
                  <span className="truncate font-medium text-label">
                    {t.bezeichnung}
                    {t.art === "zuletzt" && t.kennung && <span className="font-normal text-label2"> (aus {t.kennung})</span>}
                  </span>
                  <span className="text-sekundaer text-label2">{t.einheit}</span>
                  <span className="text-right font-medium tabular-nums text-label">{formatEuroBetrag(t.einzelpreis)}</span>
                </li>
              );
            })}
            <li
              id={`${listeId}-${treffer.length}`}
              role="option"
              aria-selected={aktiv === treffer.length}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setAktiv(treffer.length)}
              onClick={() => waehlen(treffer.length)}
              className={`flex cursor-pointer items-center gap-2 border-t border-sep px-3 py-2 text-fliess text-label ${
                aktiv === treffer.length ? "bg-tintbg" : ""
              }`}
            >
              <Plus size={14} strokeWidth={1.75} className="text-label3" aria-hidden="true" />„{text.trim()}“ als freie Position anlegen
            </li>
          </ul>
        </div>
      )}
    </div>
  );
});
