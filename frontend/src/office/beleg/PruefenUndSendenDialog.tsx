import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, Lock, Paperclip, Send, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

import { ApiError } from "../../api/client";
import { angeboteApi, rechnungenApi } from "../../api/endpoints";
import { SegmentedControl } from "../../components/apple/SegmentedControl";
import type { Angebot, BelegPruefpunkt, Kunde, Rechnung } from "../../types";
import { downloadBlob } from "../../utils/download";
import { RECHNUNGSART_LABEL, rechnungsartVon } from "../../utils/rechnungsart";
import { formatEuroBetrag, type BelegArt } from "./belegZeilen";

type Versandweg = "email" | "portal" | "download";

const EMAIL_MUSTER = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Fester, bearbeitbarer Standardtext je Beleg (Konzept 9: verwaltbare
 * Textbausteine gibt es noch nicht). */
export function standardNachricht(art: BelegArt, belegName: string, ansprechpartner: string | null, bezug: string | null): string {
  const anrede = ansprechpartner ? `Guten Tag ${ansprechpartner},` : "Guten Tag,";
  const zu = bezug ? ` zum Auftrag ${bezug}` : "";
  return art === "rechnung"
    ? `${anrede}\n\nanbei erhalten Sie unsere ${belegName}${zu}. Vielen Dank für den Auftrag.\n\nMit freundlichen Grüßen`
    : `${anrede}\n\nanbei erhalten Sie unser Angebot${zu}. Bei Fragen melden Sie sich gern.\n\nMit freundlichen Grüßen`;
}

/** Dialog „Prüfen und senden“ (Konzept 4.3): links das echte PDF, rechts
 * Prüfung, Versandweg, Empfänger und Nachricht. Senden setzt den Status
 * „versendet“ (bei Rechnungen: festschreiben, PDF/XML werden archiviert) und
 * verschickt danach die Mail über den vorhandenen Endpunkt. */
export function PruefenUndSendenDialog({
  art,
  beleg,
  kunde,
  punkte,
  bereit,
  bezug,
  onClose,
  onGesendet,
}: {
  art: BelegArt;
  beleg: Rechnung | Angebot;
  kunde: Kunde | undefined;
  punkte: BelegPruefpunkt[];
  bereit: boolean;
  /** Auftragsnummer bzw. -titel für Betreff und Nachricht. */
  bezug: string | null;
  onClose: () => void;
  onGesendet: (neu: Rechnung | Angebot) => void;
}) {
  const uid = useId();
  const rechnung = art === "rechnung" ? (beleg as Rechnung) : null;
  const angebot = art === "angebot" ? (beleg as Angebot) : null;
  const nummer = rechnung ? rechnung.rechnungsnummer : angebot!.angebotsnummer;
  const belegName = rechnung ? RECHNUNGSART_LABEL[rechnungsartVon(rechnung)] : "Angebot";
  const betrag = rechnung ? rechnung.betrag_brutto : angebot!.gesamt_brutto;
  const ansprechpartner = (kunde?.ansprechpartner ?? []).find((a) => !!a.email) ?? null;
  const xrechnung = punkte.some((p) => p.schluessel === "leitweg_id");

  const [weg, setWeg] = useState<Versandweg>(ansprechpartner ? "email" : "download");
  const [an, setAn] = useState(ansprechpartner?.email ?? "");
  const [betreff, setBetreff] = useState(`${belegName} ${nummer}${bezug ? ` · ${bezug}` : ""}`);
  const [nachricht, setNachricht] = useState(standardNachricht(art, belegName, ansprechpartner?.name ?? null, bezug));
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [nachVersand, setNachVersand] = useState<string | null>(null);

  const { data: pdf, isError: pdfFehler } = useQuery({
    queryKey: [art, beleg.id, "pdf-vorschau", beleg.updated_at],
    queryFn: () => (art === "rechnung" ? rechnungenApi.pdf(beleg.id) : angeboteApi.pdf(beleg.id)),
    staleTime: Infinity,
    gcTime: 0,
  });
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!pdf) return;
    const url = URL.createObjectURL(pdf);
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pdf]);

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !laeuft) onClose();
    };
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [laeuft, onClose]);

  const emailOk = weg !== "email" || EMAIL_MUSTER.test(an.trim());
  const sendbar = bereit && emailOk && !laeuft && !nachVersand;

  const senden = async () => {
    setLaeuft(true);
    setFehler(null);
    let neu: Rechnung | Angebot;
    try {
      neu =
        art === "rechnung"
          ? await rechnungenApi.updateStatus(beleg.id, "versendet")
          : await angeboteApi.updateStatus(beleg.id, "versendet");
    } catch (e) {
      setFehler(e instanceof ApiError ? e.message : "Senden fehlgeschlagen");
      setLaeuft(false);
      return;
    }
    // Ab hier ist der Beleg versendet; ein Fehler beim Zustellen ändert daran nichts mehr.
    try {
      if (weg === "email") {
        const body = { empfaenger: an.trim(), betreff: betreff.trim() || undefined, inhalt: nachricht.trim() || undefined };
        const log = art === "rechnung" ? await rechnungenApi.sendEmail(beleg.id, body) : await angeboteApi.sendEmail(beleg.id, body);
        if (log.status === "fehler") throw new Error(log.fehlermeldung ?? "E-Mail konnte nicht zugestellt werden");
      } else if (weg === "download") {
        const blob = art === "rechnung" ? await rechnungenApi.pdf(beleg.id) : await angeboteApi.pdf(beleg.id);
        downloadBlob(blob, `${nummer}.pdf`);
      }
      onGesendet(neu);
    } catch (e) {
      setNachVersand(
        `${belegName} ${nummer} ist ${art === "rechnung" ? "festgeschrieben und " : ""}als versendet markiert, aber ${
          weg === "email" ? "die E-Mail" : "der Download"
        } ist fehlgeschlagen: ${e instanceof Error ? e.message.replace(/\.$/, "") : "unbekannter Fehler"}. Erneut versuchen über die Belegseite.`,
      );
      onGesendet(neu);
    } finally {
      setLaeuft(false);
    }
  };

  const pdfHerunterladen = async () => {
    const blob = pdf ?? (art === "rechnung" ? await rechnungenApi.pdf(beleg.id) : await angeboteApi.pdf(beleg.id));
    downloadBlob(blob, `${nummer}.pdf`);
  };

  return createPortal(
    <div className="panel-scrim fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !laeuft && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-titel`}
        onClick={(e) => e.stopPropagation()}
        className="ap-sheet-surface office-flaechen flex max-h-[calc(100vh-2rem)] w-[min(1080px,100%)] flex-col overflow-hidden rounded-[var(--radius-ap-blatt)] bg-panel shadow-float"
      >
        <div className="flex items-start justify-between gap-3 border-b border-sep px-6 pt-5 pb-4">
          <div className="min-w-0">
            <h2 id={`${uid}-titel`} className="ap-heading text-zeile font-semibold text-label">
              {art === "rechnung" ? "Rechnung" : "Angebot"} prüfen und senden
            </h2>
            <p className="truncate text-fliess text-label2">
              {belegName} · {kunde?.name ?? "…"} · {formatEuroBetrag(betrag)} {art === "rechnung" ? "zu zahlen" : "brutto"}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={laeuft} aria-label="Schließen" className="btn-ap-toolbar shrink-0">
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 overflow-hidden md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="min-h-[320px] bg-fill p-4 max-md:hidden">
            {pdfUrl ? (
              <iframe title={`Vorschau ${nummer}`} src={`${pdfUrl}#navpanes=0&view=FitH`} className="h-full min-h-[480px] w-full rounded-[var(--radius-ap-sm)] bg-card" />
            ) : (
              <p className="p-4 text-sekundaer text-label2">{pdfFehler ? "Vorschau konnte nicht erzeugt werden." : "Vorschau wird erstellt …"}</p>
            )}
          </div>

          <div className="space-y-4 overflow-y-auto px-6 py-5">
            <section>
              <h3 className="mb-1.5 text-sekundaer font-semibold text-label2">Prüfung</h3>
              <ul className="space-y-1.5 text-fliess">
                {punkte.map((p) => (
                  <li key={p.schluessel} className="flex items-start gap-2">
                    {p.ok ? (
                      <CheckCircle2 size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-st-erledigt" aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={16} strokeWidth={1.75} className={`mt-0.5 shrink-0 ${p.pflicht ? "text-st-fehlt" : "text-st-arbeit"}`} aria-hidden="true" />
                    )}
                    <span className={p.ok ? "text-label" : "font-medium text-label"}>
                      {p.titel}
                      {!p.ok && p.meldungen.length > 0 && <span className="block text-sekundaer font-normal text-label2">{p.meldungen.join(" · ")}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {!bereit && (
                <p role="alert" className="mt-2 text-sekundaer font-medium text-st-fehlt">
                  Senden ist gesperrt, solange rot markierte Punkte offen sind. „Zurück zum Entwurf“ führt zur Stelle.
                </p>
              )}
            </section>

            <section>
              <h3 className="mb-1.5 text-sekundaer font-semibold text-label2">Versand</h3>
              <SegmentedControl
                ariaLabel="Versandweg"
                volleBreite
                optionen={[
                  { wert: "email", label: "E-Mail" },
                  { wert: "portal", label: "Kundenportal" },
                  { wert: "download", label: "Download" },
                ]}
                wert={weg}
                onChange={setWeg}
              />
            </section>

            {weg === "email" ? (
              <>
                <label className="block text-sekundaer font-medium text-label2">
                  An
                  <input
                    type="email"
                    list={`${uid}-adressen`}
                    value={an}
                    onChange={(e) => setAn(e.target.value)}
                    aria-invalid={an && !emailOk ? "true" : undefined}
                    className="field-ap mt-1"
                  />
                  <datalist id={`${uid}-adressen`}>
                    {(kunde?.ansprechpartner ?? [])
                      .filter((a) => a.email)
                      .map((a) => (
                        <option key={a.id} value={a.email!}>
                          {a.name}
                        </option>
                      ))}
                  </datalist>
                </label>
                <label className="block text-sekundaer font-medium text-label2">
                  Betreff
                  <input value={betreff} onChange={(e) => setBetreff(e.target.value)} maxLength={200} className="field-ap mt-1" />
                </label>
                <label className="block text-sekundaer font-medium text-label2">
                  Nachricht
                  <textarea value={nachricht} onChange={(e) => setNachricht(e.target.value)} rows={6} className="field-ap mt-1 h-auto py-2" />
                </label>
                <div className="flex flex-wrap gap-1.5" aria-label="Anhänge">
                  <span className="inline-flex items-center gap-1 rounded-[var(--radius-ap-pill)] bg-fill px-2.5 py-1 text-sekundaer text-label">
                    <Paperclip size={12} strokeWidth={1.75} aria-hidden="true" /> {nummer}.pdf
                  </span>
                  {xrechnung && (
                    <span className="inline-flex items-center gap-1 rounded-[var(--radius-ap-pill)] bg-fill px-2.5 py-1 text-sekundaer text-label">
                      <Paperclip size={12} strokeWidth={1.75} aria-hidden="true" /> {nummer}-xrechnung.xml
                    </span>
                  )}
                </div>
              </>
            ) : weg === "portal" ? (
              <p className="text-fliess text-label2">
                Der Kunde sieht {art === "rechnung" ? "die Rechnung" : "das Angebot"} nach dem Senden in seinem Kundenportal
                {art === "angebot" ? " und kann es dort annehmen" : ""}. Es wird keine E-Mail verschickt.
              </p>
            ) : (
              <p className="text-fliess text-label2">Nach dem Senden wird das PDF heruntergeladen, z. B. für den Postversand.</p>
            )}

            {art === "rechnung" && (
              <div className="flex items-start gap-2.5 rounded-[var(--radius-ap-card)] bg-fill p-3 text-fliess text-label">
                <Lock size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-label2" aria-hidden="true" />
                <p>
                  Mit dem Senden wird die Rechnung <strong>{nummer}</strong> festgeschrieben und ist nicht mehr änderbar.
                  Korrekturen laufen danach über eine Gutschrift oder ein Storno.
                </p>
              </div>
            )}
            {fehler && (
              <p role="alert" className="whitespace-pre-line text-sekundaer font-medium text-st-fehlt">
                {fehler}
              </p>
            )}
            {nachVersand && (
              <p role="alert" className="text-sekundaer font-medium text-st-arbeit">
                {nachVersand}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sep px-6 py-3.5">
          <button type="button" onClick={onClose} disabled={laeuft} className="btn-ap-ghost gap-1.5 px-2">
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" /> {nachVersand ? "Schließen" : "Zurück zum Entwurf"}
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={() => void pdfHerunterladen()} className="btn-ap gap-1.5 px-3">
              <Download size={14} strokeWidth={1.75} aria-hidden="true" /> PDF
            </button>
            <button type="button" disabled={!sendbar} onClick={() => void senden()} className="btn-ap-primary gap-1.5 px-3.5 disabled:opacity-50">
              <Send size={14} strokeWidth={1.75} aria-hidden="true" />
              {laeuft ? "Sendet …" : art === "rechnung" ? "Senden und festschreiben" : "Senden"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
