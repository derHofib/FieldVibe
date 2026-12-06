import { useEffect, useRef, useState } from "react";

import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { StatusPille } from "../../components/apple/StatusPille";
import { istUeberfaellig, tageSeit } from "../../config/vorgangDarstellung";
import type { Auftrag } from "../../types";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken } from "../../utils/verknuepfung";
import { ListeDetailRahmen, ListenGruppenKopf, ListenZeile, faelligText } from "../ListenBausteine";
import { ZustaendigeAvatare } from "./AuftragBausteine";
import { AuftragSchnellansicht, SchnellansichtNavigation } from "./AuftragSchnellansicht";
import { einsaetzeErledigt, einsaetzeGesamt, type AuftragsGruppeAnzeige } from "./auftragDarstellung";

/** Gruppierte Auftragsliste links, Schnellansicht des gewählten Auftrags rechts. Pfeiltasten blättern durch die
 * Liste, solange kein Formularfeld den Fokus hält. */
export function AuftraegeFeed({
  gruppen,
  hasNextPage,
  isFetchingNextPage,
  onMehr,
}: {
  gruppen: AuftragsGruppeAnzeige[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onMehr: () => void;
}) {
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [eingeklappt, setEingeklappt] = useState<ReadonlySet<string>>(new Set());
  const aktivRef = useRef<HTMLButtonElement>(null);
  const flach = gruppen.flatMap((g) => g.auftraege);
  const aktiv = gewaehlt && flach.some((a) => a.id === gewaehlt) ? gewaehlt : flach[0]?.id;

  useEffect(() => {
    function aufTaste(e: KeyboardEvent) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const el = e.target as HTMLElement | null;
      if (el?.tagName === "INPUT" || el?.tagName === "TEXTAREA" || el?.tagName === "SELECT" || el?.isContentEditable) return;
      if (flach.length === 0) return;
      e.preventDefault();
      const i = flach.findIndex((a) => a.id === aktiv);
      const n = e.key === "ArrowDown" ? Math.min(flach.length - 1, i + 1) : Math.max(0, (i < 0 ? flach.length : i) - 1);
      setGewaehlt(flach[n].id);
    }
    document.addEventListener("keydown", aufTaste);
    return () => document.removeEventListener("keydown", aufTaste);
  }, [flach, aktiv]);

  const aktivIndex = flach.findIndex((a) => a.id === aktiv);
  const blaettern = (richtung: -1 | 1) => {
    const ziel = flach[aktivIndex + richtung];
    if (ziel) setGewaehlt(ziel.id);
  };

  useEffect(() => {
    aktivRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [aktiv]);

  const zeile = (a: Auftrag) => {
    const ausgewaehlt = a.id === aktiv;
    const ueber = istUeberfaellig(a.faelligkeit_am ?? null) && a.status !== "abgerechnet";
    const gesamt = einsaetzeGesamt(a);
    return (
      <ListenZeile
        key={a.id}
        zeilenRef={ausgewaehlt ? aktivRef : undefined}
        gewaehlt={ausgewaehlt}
        onKlick={() => setGewaehlt(a.id)}
        kopf={[a.auftragsnummer, a.kunde_name].filter(Boolean).join(" · ")}
        datum={faelligText(a.faelligkeit_am ?? null, ueber, a.faelligkeit_am ? tageSeit(a.faelligkeit_am) : 0)}
        datumUeberfaellig={ueber}
        titel={a.titel}
        pillen={
          <>
            <StatusPille status={auftragStatusZuToken(a.status)} label={AUFTRAG_STATUS_LABEL[a.status]} />
            {gesamt > 0 && (
              <span className="text-meta text-label2 tabular-nums">
                {einsaetzeErledigt(a)} / {gesamt} Einsätze
              </span>
            )}
            {a.laeuft && <LaeuftPille />}
            <span className="ml-auto">
              <ZustaendigeAvatare auftrag={a} groesse={24} />
            </span>
          </>
        }
      />
    );
  };

  return (
    <ListeDetailRahmen
      listenbreite={400}
      liste={
        <>
          {gruppen.map((g) => {
            const offen = !eingeklappt.has(g.key);
            return (
              <div key={g.key}>
                <ListenGruppenKopf
                  titel={g.titel}
                  anzahl={g.auftraege.length}
                  offen={offen}
                  warnung={g.warnung}
                  onUmschalten={() =>
                    setEingeklappt((alt) => {
                      const neu = new Set(alt);
                      if (neu.has(g.key)) neu.delete(g.key);
                      else neu.add(g.key);
                      return neu;
                    })
                  }
                />
                {offen && g.auftraege.map(zeile)}
              </div>
            );
          })}
          {hasNextPage && (
            <button
              onClick={onMehr}
              disabled={isFetchingNextPage}
              className="w-full py-3 text-sekundaer font-semibold text-label2 hover:bg-fill disabled:opacity-50"
            >
              {isFetchingNextPage ? "Lädt…" : "Mehr laden"}
            </button>
          )}
        </>
      }
      detail={
        aktiv ? (
          <AuftragSchnellansicht
            auftragId={aktiv}
            kopf={
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-zeile font-semibold tabular-nums text-label">{flach[aktivIndex]?.auftragsnummer ?? "Auftrag"}</span>
                <SchnellansichtNavigation auftragId={aktiv} index={aktivIndex} anzahl={flach.length} onBlaettern={blaettern} />
              </div>
            }
          />
        ) : (
          <p className="py-10 text-center text-sekundaer text-label2">Links einen Auftrag auswählen.</p>
        )
      }
    />
  );
}
