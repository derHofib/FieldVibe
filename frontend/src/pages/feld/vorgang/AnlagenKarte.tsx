import { Boxes, ChevronRight, Clock, Flame, Link2, MoreHorizontal, Pencil, Plug, Plus, Sun, Trash2, Zap, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { PulldownMenu, type PulldownItem } from "../../../components/apple/PulldownMenu";
import { SymbolKachel } from "../../../components/apple/SymbolKachel";
import { VerknuepfungsLink } from "../../../components/apple/VerknuepfungsLink";
import type { OutboxItem } from "../../../offline/db";
import type { AnlagenFeldDefinition, VorgangAnlage } from "../../../types";
import { Karte } from "../../../components/apple/Karte";
import { formatIsoTag } from "../../../utils/format";
import { ABSCHNITT_AKTION } from "./Abschnitt";

/** Neutrale Typ-Symbole (Farbe trägt nur Status): grobe Zuordnung über das Typ-Wort, sonst Kiste. */
export function typIcon(typ: string | null | undefined): LucideIcon {
  const t = (typ ?? "").toLowerCase();
  if (/lade|wallbox/.test(t)) return Plug;
  if (/verteil|schalt|sicherung/.test(t)) return Zap;
  if (/pv|photovoltaik|solar/.test(t)) return Sun;
  if (/heiz|wärmepumpe|waermepumpe|brenner/.test(t)) return Flame;
  return Boxes;
}

function herstellerModell(a: { hersteller?: string | null; modell?: string | null }): string {
  return [a.hersteller, a.modell].filter(Boolean).join(" · ");
}

/** Datums-Zusatzfelder liegen als ISO gespeichert vor und werden als TT.MM.JJJJ angezeigt. */
function typfeldAnzeige(
  definitionen: AnlagenFeldDefinition[],
  anlagentyp: string | null | undefined,
  feldName: string,
  wert: unknown,
): string {
  const text = String(wert);
  const definition = definitionen.find((d) => d.anlagentyp === anlagentyp && d.feld_name === feldName);
  return definition?.feld_typ === "datum" && /^\d{4}-\d{2}-\d{2}/.test(text) ? formatIsoTag(text.slice(0, 10)) : text;
}

/** Horizontal scrollbarer Rahmen; ein Schatten am rechten Rand zeigt, dass es dort weitergeht. */
function ScrollRahmen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mehrRechts, setMehrRechts] = useState(false);
  const pruefen = useCallback(() => {
    const el = ref.current;
    if (el) setMehrRechts(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);
  useEffect(() => {
    pruefen();
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const beobachter = new ResizeObserver(pruefen);
    beobachter.observe(el);
    if (el.firstElementChild) beobachter.observe(el.firstElementChild);
    return () => beobachter.disconnect();
  }, [pruefen]);
  return (
    <div className="relative">
      <div ref={ref} onScroll={pruefen} className="overflow-x-auto">
        {children}
      </div>
      {mehrRechts && (
        <div
          data-testid="scroll-hinweis"
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-card to-transparent"
        />
      )}
    </div>
  );
}

function herkunft(a: VorgangAnlage, vorgangStandortId: string | null): string {
  if (a.erstellt_in_vorgang) return "in diesem Einsatz angelegt";
  if (vorgangStandortId && a.standort_id === vorgangStandortId) return "vom Standort übernommen";
  return "dem Einsatz zugeordnet";
}

export type AnlagenKartenVariante = "karte" | "reiter";

export interface AnlagenKarteProps {
  /** Office (Tabelle) oder Feld-App (Liste mit Chevron). */
  layout: "office" | "feld";
  /** "reiter": eigener Reiter, im Office zusätzlich mit den Typ-Feldern als Spalten. */
  variante?: AnlagenKartenVariante;
  anlagen: VorgangAnlage[] | undefined;
  /** Noch nicht synchronisierte Anlagen aus der Outbox (optimistisch angezeigt). */
  ausstehend?: OutboxItem[];
  vorgangStandortId: string | null;
  kundeName?: string;
  standortName?: string | null;
  /** Zusatzfeld-Definitionen für die Typ-Spalten des Reiters. */
  definitionen?: AnlagenFeldDefinition[];
  /** Recht vorgaenge.bearbeiten: Anlegen, Zuordnen, Entfernen. */
  kannBearbeiten: boolean;
  /** Anlegen ist bei abgeschlossenem Vorgang gesperrt. */
  anlegenErlaubt: boolean;
  /** Bearbeiten pro Anlage; greift nur zusammen mit kannBearbeiten. */
  kannAnlageBearbeiten: (a: VorgangAnlage) => boolean;
  onAnlegen: () => void;
  onVorhandene: () => void;
  onBearbeiten: (a: VorgangAnlage) => void;
  onEntfernen: (a: VorgangAnlage) => void;
  entfernenPending?: boolean;
  /** Anker-Id der Karte (Feld-App: Reiter "Anlagen" springt hierher). */
  id?: string;
}

function ZeilenMenue({
  anlage,
  props,
}: {
  anlage: VorgangAnlage;
  props: Pick<AnlagenKarteProps, "kannBearbeiten" | "kannAnlageBearbeiten" | "onBearbeiten" | "onEntfernen" | "entfernenPending">;
}) {
  const items: PulldownItem[] = [
    ...(props.kannBearbeiten && props.kannAnlageBearbeiten(anlage)
      ? [{ label: "Bearbeiten", icon: Pencil, onSelect: () => props.onBearbeiten(anlage) }]
      : []),
    ...(props.kannBearbeiten
      ? [{ label: "Aus Einsatz entfernen", icon: Trash2, destruktiv: true, onSelect: () => props.onEntfernen(anlage) }]
      : []),
  ];
  if (items.length === 0) return null;
  return (
    <PulldownMenu
      ariaLabel={`Aktionen für ${anlage.bezeichnung}`}
      ausrichtung="rechts"
      items={items}
      trigger={({ offen, toggeln, triggerRef }) => (
        <button
          ref={triggerRef}
          type="button"
          onClick={toggeln}
          aria-haspopup="menu"
          aria-expanded={offen}
          aria-label={`Aktionen für ${anlage.bezeichnung}`}
          disabled={props.entfernenPending}
          className="btn-touch relative flex items-center justify-center text-label2 hover:text-label disabled:opacity-50"
        >
          <MoreHorizontal size={18} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    />
  );
}

function AusstehendHinweis({ item }: { item: OutboxItem }) {
  return item.failed ? (
    <span className="text-meta text-st-fehlt">Vom Server abgelehnt{item.errorMessage ? `: ${item.errorMessage}` : ""}</span>
  ) : (
    <span className="inline-flex items-center gap-1 text-meta text-label2">
      <Clock size={12} strokeWidth={2} aria-hidden="true" /> wird synchronisiert
    </span>
  );
}

function Tabelle(props: AnlagenKarteProps) {
  const { anlagen = [], ausstehend = [], variante = "karte", definitionen = [], vorgangStandortId } = props;
  // Typ-Spalten nur im Reiter und nur für Typen, die in dieser Liste wirklich vorkommen.
  const typen = new Set(anlagen.map((a) => a.anlagentyp).filter(Boolean));
  const typSpalten =
    variante === "reiter"
      ? Array.from(
          new Set(
            definitionen
              .filter((d) => typen.has(d.anlagentyp))
              .sort((a, b) => a.anlagentyp.localeCompare(b.anlagentyp, "de") || a.reihenfolge - b.reihenfolge)
              .map((d) => d.feld_name),
          ),
        )
      : [];
  const hatAktionen = props.kannBearbeiten;
  const TH = "px-2 py-2 text-left text-sekundaer font-medium text-label2";
  const TD = "px-2 py-2.5 align-middle text-fliess text-label";

  return (
    <ScrollRahmen>
      <table className="w-full min-w-[560px] border-collapse">
        <thead>
          <tr className="border-b-[0.5px] border-sep">
            <th scope="col" className={TH}>Bezeichnung</th>
            <th scope="col" className={TH}>Typ</th>
            <th scope="col" className={TH}>Hersteller / Modell</th>
            <th scope="col" className={TH}>Seriennummer</th>
            {typSpalten.map((n) => (
              <th key={n} scope="col" className={TH}>{n}</th>
            ))}
            {hatAktionen && (
              <th scope="col" className="w-10 px-2 py-2">
                <span className="sr-only">Aktionen</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y-[0.5px] divide-sep">
          {anlagen.map((a) => (
            <tr key={a.id}>
              <td className={TD}>
                <div className="flex items-center gap-3">
                  <SymbolKachel icon={typIcon(a.anlagentyp)} />
                  <div className="min-w-0">
                    <VerknuepfungsLink to={`/anlagen/${a.id}`} className="max-w-full truncate text-fliess">
                      {a.bezeichnung}
                    </VerknuepfungsLink>
                    <p className="text-meta text-label2">{herkunft(a, vorgangStandortId)}</p>
                  </div>
                </div>
              </td>
              <td className={TD}>{a.anlagentyp ?? <span className="text-label3">–</span>}</td>
              <td className={`${TD} whitespace-nowrap`}>{herstellerModell(a) || <span className="text-label3">–</span>}</td>
              <td className={`${TD} whitespace-nowrap`}>
                {a.seriennummer ? `SN ${a.seriennummer}` : <span className="text-label3">–</span>}
              </td>
              {typSpalten.map((n) => {
                const wert = a.stammdaten?.[n];
                return (
                  <td key={n} className={TD}>
                    {wert != null && wert !== "" ? typfeldAnzeige(definitionen, a.anlagentyp, n, wert) : <span className="text-label3">–</span>}
                  </td>
                );
              })}
              {hatAktionen && (
                <td className="px-1 text-right">
                  <ZeilenMenue anlage={a} props={props} />
                </td>
              )}
            </tr>
          ))}
          {ausstehend.map((item) => (
            <tr key={item.client_uuid} className="opacity-80">
              <td className={TD}>
                <div className="flex items-center gap-3">
                  <SymbolKachel icon={typIcon(item.anlageNeu?.anlagentyp)} />
                  <div className="min-w-0">
                    <p className="truncate text-fliess">{item.anlageNeu?.bezeichnung}</p>
                    <AusstehendHinweis item={item} />
                  </div>
                </div>
              </td>
              <td className={TD}>{item.anlageNeu?.anlagentyp ?? <span className="text-label3">–</span>}</td>
              <td className={`${TD} whitespace-nowrap`}>{herstellerModell(item.anlageNeu ?? {}) || <span className="text-label3">–</span>}</td>
              <td className={`${TD} whitespace-nowrap`}>
                {item.anlageNeu?.seriennummer ? `SN ${item.anlageNeu.seriennummer}` : <span className="text-label3">–</span>}
              </td>
              {typSpalten.map((n) => (
                <td key={n} className={TD}>
                  {item.anlageNeu?.stammdaten?.[n] != null ? typfeldAnzeige(definitionen, item.anlageNeu.anlagentyp, n, item.anlageNeu.stammdaten[n]) : <span className="text-label3">–</span>}
                </td>
              ))}
              {hatAktionen && <td />}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRahmen>
  );
}

function Liste(props: AnlagenKarteProps) {
  const { anlagen = [], ausstehend = [] } = props;
  return (
    <ul className="divide-y-[0.5px] divide-sep">
      {anlagen.map((a) => (
        <li key={a.id} className="flex items-center pl-4 pr-1">
          <Link to={`/anlagen/${a.id}`} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 py-2.5 active:bg-fill">
            <SymbolKachel icon={typIcon(a.anlagentyp)} groesse={36} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-zeile font-medium text-label">{a.bezeichnung}</span>
              {herstellerModell(a) && <span className="block truncate text-sekundaer text-label2">{herstellerModell(a)}</span>}
              {a.seriennummer && <span className="block truncate text-sekundaer text-label2">SN {a.seriennummer}</span>}
              <span className="block truncate text-meta text-label3">{herkunft(a, props.vorgangStandortId)}</span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-label3" aria-hidden="true" />
          </Link>
          <ZeilenMenue anlage={a} props={props} />
        </li>
      ))}
      {ausstehend.map((item) => (
        <li key={item.client_uuid} className="flex min-h-[56px] items-center gap-3 px-4 py-2.5 opacity-80">
          <SymbolKachel icon={typIcon(item.anlageNeu?.anlagentyp)} groesse={36} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-zeile font-medium text-label">{item.anlageNeu?.bezeichnung}</span>
            <AusstehendHinweis item={item} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Karte "Anlagen" des Vorgangs: Haupt- und weitere Anlagen als eine Liste. Office als Tabelle, Feld-App als Liste. */
export function AnlagenKarte(props: AnlagenKarteProps) {
  const { layout, anlagen, ausstehend = [], kannBearbeiten, anlegenErlaubt, onAnlegen, onVorhandene, kundeName, standortName, id } = props;
  const leer = (anlagen?.length ?? 0) === 0 && ausstehend.length === 0;
  const office = layout === "office";

  const kopfAktion = office ? (
    kannBearbeiten ? (
      <>
        <button type="button" onClick={onVorhandene} className={`${ABSCHNITT_AKTION} gap-1.5`}>
          <Link2 size={14} strokeWidth={1.75} aria-hidden="true" />
          Vorhandene zuordnen
        </button>
        {anlegenErlaubt && (
          <button type="button" onClick={onAnlegen} className="btn-ap px-3 text-sekundaer">
            <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Anlage anlegen
          </button>
        )}
      </>
    ) : undefined
  ) : standortName ? (
    <span className="text-sekundaer text-label2">{standortName}</span>
  ) : undefined;

  return (
    <div id={id} className="scroll-mt-4">
      <Karte titel="Anlagen" aktion={kopfAktion} innen={office}>
        {office && (kundeName || standortName) && (
          <p className="mb-2 text-sekundaer text-label2">
            {kundeName && <>Gehören zu {kundeName}</>}
            {standortName && <> · Standort {standortName}</>}
          </p>
        )}
        {anlagen === undefined && ausstehend.length === 0 ? (
          <p className={`text-fliess text-label2 ${office ? "" : "px-4 pb-3.5"}`}>Anlagen werden geladen…</p>
        ) : leer ? (
          <p className={`text-fliess text-label2 ${office ? "" : "px-4 pb-3.5"}`}>
            Diesem Einsatz sind noch keine Anlagen zugeordnet.
          </p>
        ) : office ? (
          <Tabelle {...props} />
        ) : (
          <Liste {...props} />
        )}
        {!office && kannBearbeiten && (
          <button
            type="button"
            onClick={anlegenErlaubt ? onAnlegen : onVorhandene}
            className="flex min-h-[56px] w-full items-center gap-3 border-t-[0.5px] border-sep px-4 py-2.5 text-left active:bg-fill"
          >
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-ap-sm)] bg-tint-solid text-tint-on" aria-hidden="true">
              <Plus size={18} strokeWidth={2} />
            </span>
            <span className="flex-1 text-zeile font-medium text-label">Anlage hinzufügen</span>
            <span className="text-sekundaer text-label2">neu oder vorhanden</span>
          </button>
        )}
      </Karte>
    </div>
  );
}
