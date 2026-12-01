import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { StatusPille } from "../../components/apple/StatusPille";
import { vorgangStatusZuToken } from "../../components/apple/status";
import {
  GRUPPEN_LABEL,
  prioritaetLabel,
  STATUS_LABEL,
  gruppiereNachFaelligkeit,
  istUeberfaellig,
  tageSeit,
} from "../../config/vorgangDarstellung";
import { VorgangDetailPage } from "../../pages/feld/VorgangDetailPage";
import type { FeedCard } from "../../types";
import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { ListeDetailRahmen, ListenGruppenKopf, ListenZeile, faelligText } from "../ListenBausteine";

// Merkt sich die Listenbreite als Browser-Komfort (kein Sync noetig,
// analog zu SeitenPanel.tsx) -- gleiche Ziehgriff-Mechanik wie dort.
const LISTENBREITE_KEY = "fieldvibe_office_vorgaenge_listenbreite";
const LISTENBREITE_STANDARD = 380;
const LISTENBREITE_MIN = 320;
const LISTENBREITE_MAX = 480;

function gespeicherteListenbreite(): number {
  try {
    const roh = localStorage.getItem(LISTENBREITE_KEY);
    const wert = roh ? Number(roh) : NaN;
    if (Number.isFinite(wert) && wert >= LISTENBREITE_MIN && wert <= LISTENBREITE_MAX) return wert;
  } catch {
    // Privater Modus o.ae. -- Standardbreite reicht als Fallback.
  }
  return LISTENBREITE_STANDARD;
}

/** Liste links, Detail rechts. Das Detail-Panel rendert bewusst die
 * bestehende VorgangDetailPage (per id-Prop statt Route) statt eines
 * Nachbaus -- ein zweiter Nachbau wuerde fachlich sofort auseinanderlaufen.
 * Mit layout="dicht" bekommt sie echte Tabs statt Anker-Scroll und nutzt
 * die volle Spaltenbreite (kein max-w-3xl-Deckel mehr), waehrend die
 * mobile Feld-App und die Office-SchmaleSpalte-Route (OfficeApp.tsx)
 * unveraendert die schmale, einspaltige Fassung zeigen. Die Listenspalte
 * ist per Ziehgriff breiter/schmaler stellbar (Desktop-Erwartung), die
 * Liste per Pfeiltasten durchblaetterbar, solange kein Formularfeld den
 * Fokus haelt. */
export function VorgaengeListe({
  vorgaenge,
  hasNextPage,
  isFetchingNextPage,
  onMehr,
}: {
  vorgaenge: FeedCard[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onMehr: () => void;
}) {
  const navigate = useNavigate();
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const aktiv = gewaehlt && vorgaenge.some((v) => v.id === gewaehlt) ? gewaehlt : vorgaenge[0]?.id;
  // Gleiche Gruppierung wie im Feed der Feld-App (siehe config/vorgangDarstellung.ts).
  const gruppen = gruppiereNachFaelligkeit(vorgaenge);

  const [eingeklappt, setEingeklappt] = useState<ReadonlySet<string>>(new Set());
  const [listenbreite, setListenbreite] = useState(gespeicherteListenbreite);
  const ziehtGerade = useRef(false);
  const aktivKarteRef = useRef<HTMLButtonElement>(null);
  const listeRef = useRef<HTMLDivElement>(null);

  // Absolute Mauspositon relativ zur linken Kante der Liste statt einer
  // beim Start erfassten Delta-Breite -- so braucht die Berechnung keinen
  // im Callback eingefrorenen Startwert (siehe SeitenPanel.tsx, gleiches
  // Prinzip mit window.innerWidth - ev.clientX).
  const ziehenStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    ziehtGerade.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const listeLinks = listeRef.current?.getBoundingClientRect().left ?? 0;

    function aufBewegen(ev: MouseEvent) {
      if (!ziehtGerade.current) return;
      const neueBreite = Math.min(LISTENBREITE_MAX, Math.max(LISTENBREITE_MIN, ev.clientX - listeLinks));
      setListenbreite(neueBreite);
    }
    function aufLoslassen() {
      ziehtGerade.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", aufBewegen);
      window.removeEventListener("mouseup", aufLoslassen);
      setListenbreite((aktuell) => {
        try {
          localStorage.setItem(LISTENBREITE_KEY, String(aktuell));
        } catch {
          // Kein dauerhafter Schaden, wenn das Merken der Breite fehlschlaegt.
        }
        return aktuell;
      });
    }
    window.addEventListener("mousemove", aufBewegen);
    window.addEventListener("mouseup", aufLoslassen);
  }, []);

  // Pfeiltasten-Navigation (↑/↓) durch die flach durchnummerierte Liste --
  // ignoriert Tastendruecke, solange ein Formularfeld (Suche o.ae.) den
  // Fokus haelt, sonst wuerde jeder Pfeiltastendruck beim Tippen die
  // Auswahl verschieben.
  useEffect(() => {
    function aufTaste(e: KeyboardEvent) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const fokusTag = (e.target as HTMLElement | null)?.tagName;
      if (fokusTag === "INPUT" || fokusTag === "TEXTAREA" || fokusTag === "SELECT") return;
      if ((e.target as HTMLElement | null)?.isContentEditable) return;
      const flach = gruppen.flatMap((g) => g.cards);
      if (flach.length === 0) return;
      e.preventDefault();
      const aktuellerIndex = flach.findIndex((v) => v.id === aktiv);
      const naechsterIndex =
        e.key === "ArrowDown"
          ? Math.min(flach.length - 1, (aktuellerIndex < 0 ? -1 : aktuellerIndex) + 1)
          : Math.max(0, (aktuellerIndex < 0 ? flach.length : aktuellerIndex) - 1);
      setGewaehlt(flach[naechsterIndex].id);
    }
    document.addEventListener("keydown", aufTaste);
    return () => document.removeEventListener("keydown", aufTaste);
  }, [gruppen, aktiv]);

  useEffect(() => {
    aktivKarteRef.current?.scrollIntoView({ block: "nearest" });
  }, [aktiv]);

  const alsListe = (
    <>
      {gruppen.map(({ gruppe, cards }) => {
        const offen = !eingeklappt.has(gruppe);
        return (
          <div key={gruppe}>
            <ListenGruppenKopf
              titel={GRUPPEN_LABEL[gruppe]}
              anzahl={cards.length}
              offen={offen}
              onUmschalten={() =>
                setEingeklappt((alt) => {
                  const neu = new Set(alt);
                  if (neu.has(gruppe)) neu.delete(gruppe);
                  else neu.add(gruppe);
                  return neu;
                })
              }
            />
            {offen &&
              cards.map((v) => {
                const ausgewaehlt = v.id === aktiv;
                const ueber = istUeberfaellig(v.faelligkeit_am);
                return (
                  <ListenZeile
                    key={v.id}
                    zeilenRef={ausgewaehlt ? aktivKarteRef : undefined}
                    gewaehlt={ausgewaehlt}
                    onKlick={() => setGewaehlt(v.id)}
                    kopf={`${v.vorgangsnummer} · ${v.kunde_name}`}
                    datum={faelligText(v.faelligkeit_am, ueber, v.faelligkeit_am ? tageSeit(v.faelligkeit_am) : 0)}
                    datumUeberfaellig={ueber}
                    titel={v.titel}
                    person={v.zugewiesener_name}
                    ohnePerson={!v.zugewiesener_name}
                    pillen={
                      <>
                        <StatusPille status={vorgangStatusZuToken(v.status)} label={STATUS_LABEL[v.status]} />
                        {v.timer_laeuft && <LaeuftPille />}
                        {v.prioritaet >= 5 && <StatusPille status="fehlt" label={prioritaetLabel(v.prioritaet)} />}
                      </>
                    }
                  />
                );
              })}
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
  );

  return (
    <>
      <ListeDetailRahmen
        listeRef={listeRef}
        onZiehenStart={ziehenStart}
        listenbreite={listenbreite}
        liste={alsListe}
        detail={
          aktiv ? (
            <VorgangDetailPage
              id={aktiv}
              layout="dicht"
              onGanzeSeite={() => navigate(`/vorgaenge/${aktiv}/vollbild`)}
            />
          ) : (
            <p className="py-10 text-center text-sekundaer text-label2">Links einen Vorgang auswählen.</p>
          )
        }
      />
    </>
  );
}
