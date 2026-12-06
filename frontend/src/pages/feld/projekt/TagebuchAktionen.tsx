import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Camera, NotebookPen, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";

import { ApiError } from "../../../api/client";
import { projektAkteApi } from "../../../api/projektAkte";
import { SegmentedControl } from "../../../components/apple/SegmentedControl";
import { Sheet } from "../../../components/apple/Sheet";
import { useToast } from "../../../components/Toast";
import { queueBautagebuchFoto, queueBautagebuchNotiz, queueBehinderung } from "../../../offline/outbox";
import { heuteIso } from "../../../utils/format";

const MAX_FOTO_BYTES = 15 * 1024 * 1024;
const OFFLINE_HINWEIS = "Ohne Netz gespeichert, wird automatisch gesendet";

function KnopfKachel({ icon: Icon, label, onClick, disabled }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="btn-touch flex h-[68px] flex-col items-center justify-center gap-1.5 rounded-[var(--radius-ap-card)] bg-card text-[14px] font-medium text-label2 shadow-card disabled:opacity-60"
    >
      <Icon size={22} strokeWidth={1.6} className="text-label" aria-hidden="true" />
      {label}
    </button>
  );
}

/** Foto, Notiz und Behinderung für das Bautagebuch von heute. Online geht es direkt an den Server; ohne Netz
 * (Netzwerkfehler, kein ApiError) landet der Eintrag in der Outbox und wird später gesendet. */
export function TagebuchAktionen({ projektId }: { projektId: string }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const fotoInput = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<"notiz" | "behinderung" | null>(null);

  const aktualisieren = () => {
    void queryClient.invalidateQueries({ queryKey: ["projekt-bautagebuch", projektId] });
    void queryClient.invalidateQueries({ queryKey: ["projekt-behinderungen", projektId] });
    void queryClient.invalidateQueries({ queryKey: ["projekt-tagebuch-outbox", projektId] });
  };

  const foto = useMutation({
    mutationFn: async (datei: File) => {
      if (!datei.type.startsWith("image/")) throw new ApiError(400, "Nur Bilddateien werden unterstützt");
      if (datei.size > MAX_FOTO_BYTES) throw new ApiError(400, "Datei zu groß (max. 15 MB)");
      const name = datei.name || "foto.jpg";
      try {
        const form = new FormData();
        form.append("datei", datei, name);
        await projektAkteApi.heuteFoto(projektId, form);
        return true;
      } catch (err) {
        if (err instanceof ApiError) throw err;
        await queueBautagebuchFoto(projektId, datei, name);
        return false;
      }
    },
    onSuccess: (gesendet) => {
      toast.erfolg(gesendet ? "Foto im Bautagebuch gespeichert" : OFFLINE_HINWEIS);
      aktualisieren();
    },
  });

  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <KnopfKachel icon={Camera} label="Foto" disabled={foto.isPending} onClick={() => fotoInput.current?.click()} />
        <KnopfKachel icon={NotebookPen} label="Notiz" onClick={() => setSheet("notiz")} />
        <KnopfKachel icon={AlertTriangle} label="Behinderung" onClick={() => setSheet("behinderung")} />
      </div>
      <input
        ref={fotoInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Foto für das Bautagebuch aufnehmen"
        tabIndex={-1}
        onChange={(e) => {
          const datei = e.target.files?.[0];
          e.target.value = "";
          if (datei) foto.mutate(datei);
        }}
      />
      {sheet === "notiz" && <NotizSheet projektId={projektId} onClose={() => setSheet(null)} onFertig={aktualisieren} />}
      {sheet === "behinderung" && <BehinderungSheet projektId={projektId} onClose={() => setSheet(null)} onFertig={aktualisieren} />}
    </>
  );
}

function NotizSheet({ projektId, onClose, onFertig }: { projektId: string; onClose: () => void; onFertig: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [art, setArt] = useState<"leistung" | "anordnung">("leistung");
  const [fehler, setFehler] = useState<string | null>(null);

  const senden = useMutation({
    mutationFn: async () => {
      const body = { text: text.trim(), art };
      try {
        await projektAkteApi.heuteNotiz(projektId, body);
        return true;
      } catch (err) {
        if (err instanceof ApiError) throw err;
        await queueBautagebuchNotiz(projektId, body.text, art);
        return false;
      }
    },
    onSuccess: (gesendet) => {
      toast.erfolg(gesendet ? "Notiz im Bautagebuch gespeichert" : OFFLINE_HINWEIS);
      onFertig();
      onClose();
    },
    onError: (e) => setFehler(e instanceof ApiError ? e.message : "Die Notiz konnte nicht gespeichert werden."),
  });

  const abschicken = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return setFehler("Bitte einen Text eingeben");
    setFehler(null);
    senden.mutate();
  };

  return (
    <Sheet
      offen
      onClose={onClose}
      titel="Notiz ins Bautagebuch"
      links={<button type="button" onClick={onClose} className="btn-touch text-zeile text-tint-text">Abbrechen</button>}
      rechts={<button type="submit" form="tagebuch-notiz" disabled={senden.isPending} className="btn-touch text-zeile font-semibold text-tint-text disabled:opacity-50">Speichern</button>}
    >
      <form id="tagebuch-notiz" onSubmit={abschicken} noValidate className="space-y-4 p-4">
        <SegmentedControl
          ariaLabel="Art der Notiz"
          optionen={[{ wert: "leistung", label: "Leistung" }, { wert: "anordnung", label: "Anordnung/Besuch" }]}
          wert={art}
          onChange={setArt}
          groesse="mobil"
          volleBreite
        />
        <div className="space-y-1.5">
          <label htmlFor="tagebuch-notiz-text" className="text-sekundaer font-medium text-label2">Notiz</label>
          <textarea
            id="tagebuch-notiz-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            maxLength={2000}
            aria-invalid={!!fehler}
            placeholder={art === "leistung" ? "Was wurde heute gemacht?" : "Anordnung, Besuch, Abnahme …"}
            className="field-ap"
          />
        </div>
        {fehler && <p role="alert" className="text-fliess text-st-fehlt">{fehler}</p>}
      </form>
    </Sheet>
  );
}

function BehinderungSheet({ projektId, onClose, onFertig }: { projektId: string; onClose: () => void; onFertig: () => void }) {
  const toast = useToast();
  const [beginn, setBeginn] = useState(heuteIso());
  const [ursache, setUrsache] = useState("");
  const [folgen, setFolgen] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);

  const senden = useMutation({
    mutationFn: async () => {
      const body = { beginn, ursache: ursache.trim(), folgen: folgen.trim() || null };
      try {
        await projektAkteApi.behinderungAnlegen(projektId, body);
        return true;
      } catch (err) {
        if (err instanceof ApiError) throw err;
        await queueBehinderung(projektId, body);
        return false;
      }
    },
    onSuccess: (gesendet) => {
      toast.erfolg(gesendet ? "Behinderung gemeldet" : OFFLINE_HINWEIS);
      onFertig();
      onClose();
    },
    onError: (e) => setFehler(e instanceof ApiError ? e.message : "Die Behinderung konnte nicht gemeldet werden."),
  });

  const abschicken = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ursache.trim()) return setFehler("Bitte die Ursache angeben");
    setFehler(null);
    senden.mutate();
  };

  return (
    <Sheet
      offen
      onClose={onClose}
      titel="Behinderung melden"
      links={<button type="button" onClick={onClose} className="btn-touch text-zeile text-tint-text">Abbrechen</button>}
      rechts={<button type="submit" form="tagebuch-behinderung" disabled={senden.isPending} className="btn-touch text-zeile font-semibold text-tint-text disabled:opacity-50">Melden</button>}
    >
      <form id="tagebuch-behinderung" onSubmit={abschicken} noValidate className="space-y-4 p-4">
        <div className="space-y-1.5">
          <label htmlFor="behinderung-ursache" className="text-sekundaer font-medium text-label2">Ursache <span aria-hidden="true" className="text-st-fehlt">*</span></label>
          <textarea
            id="behinderung-ursache"
            value={ursache}
            onChange={(e) => setUrsache(e.target.value)}
            rows={3}
            maxLength={2000}
            aria-invalid={!!fehler && !ursache.trim()}
            placeholder="Was behindert die Arbeit? (z. B. Material fehlt, Zugang gesperrt)"
            className="field-ap"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="behinderung-folgen" className="text-sekundaer font-medium text-label2">Folgen</label>
          <textarea id="behinderung-folgen" value={folgen} onChange={(e) => setFolgen(e.target.value)} rows={2} maxLength={2000} placeholder="Verzug, Stillstand …" className="field-ap" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="behinderung-beginn" className="text-sekundaer font-medium text-label2">Seit</label>
          <input id="behinderung-beginn" type="date" required value={beginn} onChange={(e) => setBeginn(e.target.value)} className="field-ap" />
        </div>
        {fehler && <p role="alert" className="text-fliess text-st-fehlt">{fehler}</p>}
      </form>
    </Sheet>
  );
}
