import { Camera, CalendarDays, ClipboardCheck, FileText, Mail, Paperclip, Phone, Plus, Receipt } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { Karte } from "../../components/apple/Karte";
import { Monogramm } from "../../components/apple/Monogramm";
import { StatusPille } from "../../components/apple/StatusPille";
import { SymbolKachel } from "../../components/apple/SymbolKachel";
import { VorgangStatusPille } from "../../components/VorgangStatusPille";
import type { Auftrag, AuftragDokument, AuftragDokumentArt, EinsatzKurz } from "../../types";
import { formatDatum, formatEuro } from "../../utils/format";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken, einsatzLink } from "../../utils/verknuepfung";
import { formatMinuten, formatTermin, formatTerminSpanne } from "./auftragDarstellung";

export const DOKUMENT_ART_LABEL: Record<AuftragDokumentArt, string> = {
  angebot: "Angebot",
  rechnung: "Rechnung",
  abschlag: "Abschlagsrechnung",
  formular: "Protokoll",
  foto: "Foto",
  datei: "Datei",
  mail: "E-Mail",
  telefonat: "Telefonat",
};

export const DOKUMENT_ART_ICON: Record<AuftragDokumentArt, LucideIcon> = {
  angebot: FileText,
  rechnung: Receipt,
  abschlag: Receipt,
  formular: ClipboardCheck,
  foto: Camera,
  datei: Paperclip,
  mail: Mail,
  telefonat: Phone,
};

/** Statuspille des Auftrags, bei laufender Zeit mit dem Läuft-Hinweis daneben. */
export function AuftragStatusZeile({ auftrag }: { auftrag: Auftrag }) {
  return (
    <>
      <StatusPille status={auftragStatusZuToken(auftrag.status)} label={AUFTRAG_STATUS_LABEL[auftrag.status]} />
      {auftrag.laeuft && <LaeuftPille label={`${auftrag.laeuft.name} vor Ort`} />}
    </>
  );
}

/** Zuständige als überlappende Monogramme. */
export function ZustaendigeAvatare({ auftrag, groesse = 22 }: { auftrag: Auftrag; groesse?: number }) {
  const liste = auftrag.zustaendige ?? [];
  if (liste.length === 0) return null;
  return (
    <span className="flex items-center" aria-label={`Zuständig: ${liste.map((z) => z.name).join(", ")}`}>
      {liste.slice(0, 3).map((z) => (
        <Monogramm key={z.user_id} name={z.name} groesse={groesse} ueberlappend ringKlasse="ring-card" />
      ))}
      {liste.length > 3 && <span className="ml-1 text-meta text-label3">+{liste.length - 3}</span>}
    </span>
  );
}

const istErledigt = (e: EinsatzKurz) => ["abgeschlossen", "abgerechnet", "storniert"].includes(e.status);

/** Termin eines Einsatzes; offene Einsätze ohne Termin sind Handlungsbedarf und stehen rot da. */
export function EinsatzTermin({ einsatz: e, kurz = false }: { einsatz: EinsatzKurz; kurz?: boolean }) {
  if (e.naechster_termin_start) {
    const text = formatTermin(e.naechster_termin_start);
    return <span className="text-label2 tabular-nums">{kurz ? text.split(",").slice(0, 2).join(",") : text}</span>;
  }
  if (istErledigt(e) && e.termin_von) return <span className="text-label2 tabular-nums">{formatTerminSpanne(e.termin_von, e.termin_bis)}</span>;
  if (e.faelligkeit_am) return <span className="text-label2 tabular-nums">fällig {formatDatum(e.faelligkeit_am)}</span>;
  if (istErledigt(e) || e.nur_kurz) return <span className="text-label3">–</span>;
  return <span className="font-medium text-st-fehlt">kein Termin</span>;
}

/** Karte "Einsätze" (Übersicht, Schnellansicht): Nummer, Titel, Person, Termin, Zeit, Status; Klick öffnet den
 * Einsatz im Auftrag. `kompakt` lässt Position und Zeit weg (schmales Seitenpanel). */
export function EinsaetzeKarte({
  auftragId,
  einsaetze,
  darfAnlegen,
  kompakt = false,
}: {
  auftragId: string;
  einsaetze: EinsatzKurz[];
  darfAnlegen: boolean;
  kompakt?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <Karte
      titel="Einsätze"
      innen={false}
      aktion={
        <>
          {!kompakt && (
            <button type="button" onClick={() => navigate("/dispo")} className="btn-ap-ghost">
              <CalendarDays size={14} strokeWidth={1.75} aria-hidden="true" />
              In Dispo planen
            </button>
          )}
          {darfAnlegen && (
            <button type="button" onClick={() => navigate(`/neu?auftrag_id=${auftragId}`)} className={kompakt ? "btn-ap-ghost" : "btn-ap"}>
              <Plus size={14} strokeWidth={2} aria-hidden="true" />
              Einsatz
            </button>
          )}
        </>
      }
    >
      {einsaetze.length === 0 ? (
        <p className="px-4 pb-4 text-fliess text-label2">Noch kein Einsatz angelegt.</p>
      ) : (
        <ul className="px-2 pb-2">
          {einsaetze.map((e) => (
            <li key={e.id} className="border-b-[0.5px] border-sep last:border-b-0">
              <button
                type="button"
                onClick={() => navigate(einsatzLink(auftragId, e.id))}
                className="flex w-full items-center gap-3 rounded-[var(--radius-ap-sm)] px-2 py-2.5 text-left hover:bg-fill"
              >
                {!kompakt && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-ap-sm)] bg-fill text-sekundaer font-semibold text-label2 tabular-nums">
                    {e.einsatz_position}
                  </span>
                )}
                <span className="shrink-0 text-sekundaer text-label3 tabular-nums">{e.vorgangsnummer}</span>
                <span className="min-w-0 flex-1 truncate text-fliess font-semibold text-label">{e.titel}</span>
                {e.zugewiesener_name ? <Monogramm name={e.zugewiesener_name} groesse={26} ringKlasse="ring-card" /> : <span className="w-[26px]" />}
                <span className={`shrink-0 text-sekundaer ${kompakt ? "" : "w-36"}`}>
                  <EinsatzTermin einsatz={e} kurz={kompakt} />
                </span>
                {!kompakt && (
                  <span className="hidden w-12 shrink-0 text-right text-fliess text-label2 tabular-nums sm:inline">
                    {e.zeit_minuten > 0 ? formatMinuten(e.zeit_minuten) : "–"}
                  </span>
                )}
                <span className="flex shrink-0 items-center gap-1.5">
                  {e.laeuft && <LaeuftPille />}
                  <VorgangStatusPille status={e.status} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Karte>
  );
}

function dokumentUntertitel(d: AuftragDokument): string {
  return [d.untertitel, d.datum ? formatDatum(d.datum) : null, d.betrag_netto != null ? `${formatEuro(d.betrag_netto)} netto` : null]
    .filter(Boolean)
    .join(" · ");
}

/** Öffnet das Dokument: internes Ziel per Router, Dateien über die Download-/Vorschau-URL. */
export function dokumentOeffnen(d: AuftragDokument, navigate: (pfad: string) => void) {
  if (d.link) navigate(d.link);
  else if (d.download_url ?? d.vorschau_url) window.open((d.download_url ?? d.vorschau_url)!, "_blank", "noopener");
}

/** Karte "Dokumente" der Übersicht: die letzten vier, rechts "Alle N". */
export function DokumenteKarte({
  dokumente,
  gesamt,
  onAlle,
}: {
  dokumente: AuftragDokument[] | undefined;
  gesamt: number;
  onAlle: () => void;
}) {
  const navigate = useNavigate();
  const neueste = (dokumente ?? []).slice(0, 4);
  return (
    <Karte
      titel="Dokumente"
      aktion={
        <button type="button" onClick={onAlle} className="btn-ap-ghost">
          Alle {gesamt}
        </button>
      }
    >
      {!dokumente ? (
        <p className="text-fliess text-label2">Lädt…</p>
      ) : neueste.length === 0 ? (
        <p className="text-fliess text-label2">Noch keine Dokumente.</p>
      ) : (
        <ul>
          {neueste.map((d) => {
            const Icon = DOKUMENT_ART_ICON[d.art] ?? FileText;
            return (
              <li key={`${d.art}-${d.id}`} className="border-b-[0.5px] border-sep last:border-b-0">
                <button
                  type="button"
                  onClick={() => dokumentOeffnen(d, navigate)}
                  className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-fill"
                >
                  <SymbolKachel icon={Icon} groesse={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-fliess font-semibold text-label">{d.titel}</span>
                    <span className="block truncate text-sekundaer text-label2">{dokumentUntertitel(d)}</span>
                  </span>
                  <span className="shrink-0 text-sekundaer text-label2">{d.vorgangsnummer ?? "Auftrag"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Karte>
  );
}
