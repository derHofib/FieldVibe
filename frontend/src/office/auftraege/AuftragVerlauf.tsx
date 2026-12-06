import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronDown, ChevronRight, ClipboardCheck, FileText, MessageCircle, Receipt, Settings2, Timer } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useId, useState } from "react";

import { auftraegeApi } from "../../api/endpoints";
import { Karte } from "../../components/apple/Karte";
import { PulldownMenu } from "../../components/apple/PulldownMenu";
import { SegmentedControl } from "../../components/apple/SegmentedControl";
import { FehlerZustand } from "../../components/FehlerZustand";
import { MentionText } from "../../components/MentionText";
import { useAuth } from "../../context/AuthContext";
import { EVENT_LABEL } from "../../pages/feld/vorgang/konstanten";
import type { AuftragVerlaufEintrag, EinsatzKurz } from "../../types";

type Segment = "alle" | "kommentare" | "dokumente";

const SEGMENTE: { wert: Segment; label: string }[] = [
  { wert: "alle", label: "Alle" },
  { wert: "kommentare", label: "Kommentare" },
  { wert: "dokumente", label: "Dokumente" },
];

// Der Server filtert nach Ereignistypen, nicht nach Segmentnamen.
const SEGMENT_TYPEN: Record<Exclude<Segment, "alle">, string> = {
  kommentare: "kommentar,telefonat",
  dokumente: "foto,dokument,unterschrift,formular",
};

// "Zuletzt" zeigt, was Menschen geschrieben oder erfasst haben; Systemereignisse nur, wenn es sonst nichts gibt.
const ZULETZT_TYPEN = new Set(["kommentar", "telefonat", "foto", "dokument", "mangel"]);

const SEITE = 30;

const EVENT_ICON: Partial<Record<string, LucideIcon>> = {
  kommentar: MessageCircle,
  foto: Camera,
  dokument: FileText,
  angebot: FileText,
  rechnung_status: Receipt,
  formular: ClipboardCheck,
  unterschrift: ClipboardCheck,
  zeit_start: Timer,
  zeit_stop: Timer,
};

function zeitText(iso: string): string {
  const d = new Date(iso);
  const heute = new Date();
  const gleicherTag = d.toDateString() === heute.toDateString();
  const zeit = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return gleicherTag ? zeit : `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}, ${zeit}`;
}

function Eintrag({ e, autor }: { e: AuftragVerlaufEintrag; autor: string }) {
  const Icon = EVENT_ICON[e.event_type] ?? Settings2;
  const istKommentar = e.event_type === "kommentar";
  const aktion = EVENT_LABEL[e.event_type];
  return (
    <li className="flex gap-3 py-2.5">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fill text-label2" aria-hidden="true">
        <Icon size={14} strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-fliess text-label">
          <span className="font-semibold">{autor}</span>
          {!istKommentar && aktion && <span className="text-label2"> · {aktion}</span>}
          {e.vorgangsnummer && (
            <span className="ml-1.5 rounded-[var(--radius-ap-sm)] bg-fill px-1.5 py-0.5 text-meta font-medium text-label2">{e.vorgangsnummer}</span>
          )}
          <span className="text-label3"> · {zeitText(e.created_at)}</span>
        </p>
        {e.body &&
          (istKommentar ? (
            <p className="mt-1 whitespace-pre-line rounded-[12px] bg-fill px-3 py-2 text-fliess text-label">
              <MentionText text={e.body} />
            </p>
          ) : (
            <p className="mt-0.5 whitespace-pre-line text-sekundaer text-label2">
              <MentionText text={e.body} />
            </p>
          ))}
        {e.dokument_dateiname && !e.body && <p className="mt-0.5 text-sekundaer text-label2">{e.dokument_dateiname}</p>}
      </div>
    </li>
  );
}

const autorName = (e: AuftragVerlaufEintrag) => (e.is_system ? "System" : (e.autor_name ?? "Team"));

function KommentarFeld({ auftragId, autoFocus = false }: { auftragId: string; autoFocus?: boolean }) {
  const queryClient = useQueryClient();
  const feldId = useId();
  const [text, setText] = useState("");
  const kommentieren = useMutation({
    mutationFn: () => auftraegeApi.kommentar(auftragId, { body: text.trim() }),
    onSuccess: () => {
      setText("");
      queryClient.invalidateQueries({ queryKey: ["auftraege", auftragId] });
    },
  });
  return (
    <form
      className="mt-3 border-t-[0.5px] border-sep pt-3"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (text.trim() && !kommentieren.isPending) kommentieren.mutate();
      }}
    >
      <label htmlFor={feldId} className="sr-only">
        Kommentar zum Auftrag
      </label>
      <textarea
        id={feldId}
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        rows={2}
        autoFocus={autoFocus}
        placeholder="Kommentar zum Auftrag …"
        className="field-ap w-full"
      />
      {kommentieren.isError && (
        <p role="alert" className="mt-1 text-sekundaer text-st-fehlt">
          Der Kommentar konnte nicht gespeichert werden.
        </p>
      )}
      <div className="mt-2 flex justify-end">
        <button type="submit" disabled={!text.trim() || kommentieren.isPending} className="btn-ap-primary">
          Senden
        </button>
      </div>
    </form>
  );
}

/** Block "Zuletzt" (Übersicht, Schnellansicht): die jüngsten Einträge und optional das Kommentarfeld; der volle
 * Verlauf hat seinen eigenen Reiter. */
export function AuftragZuletzt({
  auftragId,
  anzahl = 3,
  mitKommentar = true,
  kommentarFokus = false,
  onAlle,
}: {
  auftragId: string;
  anzahl?: number;
  mitKommentar?: boolean;
  kommentarFokus?: boolean;
  onAlle?: () => void;
}) {
  const { hatRecht } = useAuth();
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["auftraege", auftragId, "verlauf", { zuletzt: anzahl }],
    queryFn: () => auftraegeApi.verlauf(auftragId, { limit: 30 }),
  });
  const menschlich = (data ?? []).filter((e) => ZULETZT_TYPEN.has(e.event_type));
  const eintraege = (menschlich.length > 0 ? menschlich : (data ?? [])).slice(0, anzahl);
  return (
    <Karte
      titel="Zuletzt"
      aktion={
        onAlle && (
          <button type="button" onClick={onAlle} className="btn-ap-ghost">
            Verlauf
            <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        )
      }
    >
      {error && !data ? (
        <FehlerZustand fehler={error} was="Den Verlauf" onErneut={() => void refetch()} />
      ) : isLoading ? (
        <p className="py-2 text-fliess text-label2">Lädt…</p>
      ) : eintraege.length === 0 ? (
        <p className="py-2 text-fliess text-label2">Noch keine Einträge.</p>
      ) : (
        <ul className="divide-y-[0.5px] divide-sep">
          {eintraege.map((e) => (
            <Eintrag key={e.id} e={e} autor={autorName(e)} />
          ))}
        </ul>
      )}
      {mitKommentar && hatRecht("vorgaenge", "bearbeiten") && <KommentarFeld auftragId={auftragId} autoFocus={kommentarFokus} />}
    </Karte>
  );
}

/** Verlauf über den ganzen Auftrag (alle Einsätze plus Einträge direkt am Auftrag) mit Filter, Kommentarfeld und
 * Nachladen älterer Einträge über `vor_id`. `voll` = eigener Reiter in voller Breite, sonst Spalte der Übersicht. */
export function AuftragVerlauf({ auftragId, einsaetze, voll = false }: { auftragId: string; einsaetze: EinsatzKurz[]; voll?: boolean }) {
  const { hatRecht } = useAuth();
  const [segment, setSegment] = useState<Segment>("alle");
  const [vorgangId, setVorgangId] = useState("");


  const verlauf = useInfiniteQuery({
    queryKey: ["auftraege", auftragId, "verlauf", { vorgangId, segment }],
    queryFn: ({ pageParam }: { pageParam: number | undefined }) =>
      auftraegeApi.verlauf(auftragId, {
        vorgang_id: vorgangId || undefined,
        typ: segment === "alle" ? undefined : SEGMENT_TYPEN[segment],
        limit: SEITE,
        vor_id: pageParam,
      }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (letzte) => (letzte.length >= SEITE ? letzte[letzte.length - 1].id : undefined),
  });
  const eintraege = verlauf.data?.pages.flat() ?? [];

  const einsatzLabel = einsaetze.find((e) => e.id === vorgangId)?.vorgangsnummer ?? "Alle Einsätze";

  return (
    <Karte
      titel="Verlauf"
      aktion={
        <PulldownMenu
          ariaLabel="Einsatz filtern"
          ausrichtung="rechts"
          items={[
            { label: "Alle Einsätze", aktiv: vorgangId === "", onSelect: () => setVorgangId("") },
            ...einsaetze.map((e) => ({
              label: `${e.vorgangsnummer} · ${e.titel}`,
              aktiv: vorgangId === e.id,
              onSelect: () => setVorgangId(e.id),
            })),
          ]}
          trigger={({ toggeln, triggerRef, offen }) => (
            <button ref={triggerRef} type="button" onClick={toggeln} aria-haspopup="menu" aria-expanded={offen} className="btn-ap-ghost">
              {einsatzLabel}
              <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        />
      }
      className={voll ? "max-w-3xl" : ""}
    >
      <SegmentedControl ariaLabel="Verlauf filtern" optionen={SEGMENTE} wert={segment} onChange={setSegment} />

      {verlauf.error && !verlauf.data ? (
        <FehlerZustand fehler={verlauf.error} was="Den Verlauf" onErneut={() => void verlauf.refetch()} />
      ) : verlauf.isLoading ? (
        <p className="py-4 text-fliess text-label2">Lädt…</p>
      ) : eintraege.length === 0 ? (
        <p className="py-4 text-fliess text-label2">Noch keine Einträge.</p>
      ) : (
        <ul className="mt-2">
          {eintraege.map((e) => (
            <Eintrag key={e.id} e={e} autor={autorName(e)} />
          ))}
        </ul>
      )}

      {verlauf.hasNextPage && (
        <button
          type="button"
          onClick={() => void verlauf.fetchNextPage()}
          disabled={verlauf.isFetchingNextPage}
          className="btn-ap-ghost w-full justify-center disabled:opacity-50"
        >
          {verlauf.isFetchingNextPage ? "Lädt…" : "Ältere laden"}
        </button>
      )}

      {hatRecht("vorgaenge", "bearbeiten") && <KommentarFeld auftragId={auftragId} />}
    </Karte>
  );
}
