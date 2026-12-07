import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useId, useState } from "react";
import { createPortal } from "react-dom";

import { ApiError } from "../../api/client";
import { rechnungenApi } from "../../api/endpoints";
import { Select } from "../../components/apple/Select";
import { PopoverRahmen } from "../../components/filter/FilterPopover";
import { FehlerMeldung } from "../../components/Hinweiskasten";
import { useEscapeSchliesst } from "../../hooks/useEscapeSchliesst";
import type { Kunde, Rechnung, RechnungZahlungsart } from "../../types";
import { formatDatum, heuteIso } from "../../utils/format";
import { ZAHLUNGSARTEN } from "../beleg/RechnungRandspalte";
import { formatEuroBetrag } from "../beleg/belegZeilen";
import { ERINNERUNG_TEXT } from "./rechnungListe";

const EMAIL_MUSTER = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Kleines Popover "Zahlung erfassen" direkt aus der Liste: Betrag (offener Rest vorbelegt), Datum, Art. */
export function ZahlungErfassenPopover({ rechnung, anker, onClose }: { rechnung: Rechnung; anker: HTMLElement | null; onClose: () => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const [betrag, setBetrag] = useState(rechnung.offener_betrag);
  const [datum, setDatum] = useState(heuteIso());
  const [art, setArt] = useState<RechnungZahlungsart | "">("ueberweisung");
  const erfassen = useMutation({
    meta: { erfolg: "Zahlung erfasst" },
    mutationFn: () => rechnungenApi.addZahlung(rechnung.id, { betrag, datum, zahlungsart: art || undefined }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["rechnungen"] });
      void queryClient.invalidateQueries({ queryKey: ["rechnung", rechnung.id] });
      onClose();
    },
  });
  return (
    <PopoverRahmen anker={anker} breite={300} onSchliessen={onClose} ariaLabel={`Zahlung zu ${rechnung.rechnungsnummer} erfassen`}>
      <form
        className="space-y-2.5 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (betrag && !erfassen.isPending) erfassen.mutate();
        }}
      >
        <p className="text-fliess font-semibold text-label">Zahlung erfassen</p>
        <label htmlFor={`${uid}-betrag`} className="block text-sekundaer text-label2">
          Betrag
          <input
            id={`${uid}-betrag`}
            type="number"
            step="0.01"
            value={betrag}
            autoFocus
            onChange={(e) => setBetrag(e.target.value)}
            className="field-ap mt-1"
          />
        </label>
        <label htmlFor={`${uid}-datum`} className="block text-sekundaer text-label2">
          Datum
          <input id={`${uid}-datum`} type="date" value={datum} max={heuteIso()} onChange={(e) => setDatum(e.target.value)} className="field-ap mt-1" />
        </label>
        <Select value={art} onChange={(e) => setArt(e.target.value as RechnungZahlungsart | "")} aria-label="Zahlungsart">
          {ZAHLUNGSARTEN.map((z) => (
            <option key={z.value} value={z.value}>
              {z.label}
            </option>
          ))}
        </Select>
        {erfassen.isError && (
          <FehlerMeldung meldung={erfassen.error instanceof ApiError ? erfassen.error.message : "Die Zahlung konnte nicht erfasst werden."} />
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ap">
            Abbrechen
          </button>
          <button type="submit" disabled={!betrag || erfassen.isPending} className="btn-ap-primary disabled:opacity-50">
            Erfassen
          </button>
        </div>
      </form>
    </PopoverRahmen>
  );
}

/** "Erinnern": Mail mit der Rechnung im Anhang über den bestehenden Versand (POST /rechnungen/{id}/email). */
export function ErinnernDialog({ rechnung, kunde, onClose }: { rechnung: Rechnung; kunde: Kunde | undefined; onClose: () => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const vorschlag = (kunde?.ansprechpartner ?? []).find((a) => !!a.email)?.email ?? "";
  const [an, setAn] = useState(vorschlag);
  const [betreff, setBetreff] = useState(`Zahlungserinnerung zu Rechnung ${rechnung.rechnungsnummer}`);
  const [text, setText] = useState(ERINNERUNG_TEXT(rechnung.rechnungsnummer, rechnung.faellig_am ? formatDatum(rechnung.faellig_am) : null));
  const senden = useMutation({
    meta: { erfolg: "Erinnerung gesendet" },
    mutationFn: () => rechnungenApi.sendEmail(rechnung.id, { empfaenger: an.trim(), betreff: betreff.trim() || undefined, inhalt: text.trim() || undefined }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["rechnungen"] });
      onClose();
    },
  });
  useEscapeSchliesst(onClose, !senden.isPending);
  const emailOk = EMAIL_MUSTER.test(an.trim());

  return createPortal(
    <div className="panel-scrim fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !senden.isPending && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-titel`}
        onClick={(e) => e.stopPropagation()}
        className="ap-sheet-surface office-flaechen flex max-h-[calc(100vh-2rem)] w-[min(560px,100%)] flex-col overflow-hidden rounded-[var(--radius-ap-blatt)] bg-panel shadow-float"
      >
        <div className="flex items-start justify-between gap-3 border-b border-sep px-6 pt-5 pb-4">
          <div className="min-w-0">
            <h2 id={`${uid}-titel`} className="ap-heading text-zeile font-semibold text-label">
              An Zahlung erinnern
            </h2>
            <p className="truncate text-fliess text-label2">
              {rechnung.rechnungsnummer} · {kunde?.name ?? "–"} · {formatEuroBetrag(rechnung.offener_betrag)} offen
              {rechnung.tage_ueberfaellig > 0 ? ` · ${rechnung.tage_ueberfaellig} Tage überfällig` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={senden.isPending} aria-label="Schließen" className="btn-ap-toolbar shrink-0">
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto px-6 py-5">
          <label htmlFor={`${uid}-an`} className="block text-sekundaer font-medium text-label2">
            An
            <input id={`${uid}-an`} type="email" value={an} onChange={(e) => setAn(e.target.value)} className="field-ap mt-1" />
          </label>
          <label htmlFor={`${uid}-betreff`} className="block text-sekundaer font-medium text-label2">
            Betreff
            <input id={`${uid}-betreff`} value={betreff} onChange={(e) => setBetreff(e.target.value)} maxLength={200} className="field-ap mt-1" />
          </label>
          <label htmlFor={`${uid}-text`} className="block text-sekundaer font-medium text-label2">
            Nachricht
            <textarea id={`${uid}-text`} value={text} onChange={(e) => setText(e.target.value)} rows={8} className="field-ap mt-1 h-auto py-2" />
          </label>
          <p className="text-sekundaer text-label3">Die Rechnung geht als PDF im Anhang mit.</p>
          {senden.isError && (
            <FehlerMeldung meldung={senden.error instanceof ApiError ? senden.error.message : "Die Erinnerung konnte nicht gesendet werden."} />
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-sep px-6 py-4">
          <button type="button" onClick={onClose} disabled={senden.isPending} className="btn-ap">
            Abbrechen
          </button>
          <button type="button" onClick={() => senden.mutate()} disabled={!emailOk || senden.isPending} className="btn-ap-primary disabled:opacity-50">
            Erinnerung senden
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
