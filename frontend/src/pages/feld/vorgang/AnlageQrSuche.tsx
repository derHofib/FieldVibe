import { ScanLine } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { ApiError } from "../../../api/client";
import { anlagenApi } from "../../../api/endpoints";
import { FELD_KLASSE } from "../../../components/FormularFeld";
import type { Anlage } from "../../../types";

/** QR-Suche: Code scannen oder tippen, die gefundene Anlage wird nach Bestätigung zugeordnet. */
export function AnlageQrSuche({
  kundeId,
  bereitsZugeordnet,
  onScan,
  onZuordnen,
  zuordnenPending,
  externerCode,
}: {
  kundeId: string;
  bereitsZugeordnet: Set<string>;
  onScan: () => void;
  onZuordnen: (anlageId: string) => void;
  zuordnenPending: boolean;
  /** Vom Scanner gelieferter Code; löst die Suche aus. */
  externerCode: string | null;
}) {
  const [code, setCode] = useState("");
  const [treffer, setTreffer] = useState<Anlage | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  async function suchen(roh: string) {
    const gesucht = roh.trim();
    if (!gesucht) return;
    setFehler(null);
    setTreffer(null);
    try {
      setTreffer(await anlagenApi.byQrCode(gesucht));
    } catch (err) {
      setFehler(
        err instanceof ApiError && err.status === 404
          ? "Keine Anlage mit diesem QR-Code gefunden."
          : "Suche fehlgeschlagen. Ohne Verbindung lässt sich nur eine neue Anlage erfassen.",
      );
    }
  }

  useEffect(() => {
    if (!externerCode) return;
    setCode(externerCode);
    void suchen(externerCode);
  }, [externerCode]);

  function senden(e: FormEvent) {
    e.preventDefault();
    void suchen(code);
  }

  const fremderKunde = treffer && treffer.kunde_id !== kundeId;
  const schonDa = treffer && bereitsZugeordnet.has(treffer.id);

  return (
    <div className="space-y-3">
      <button type="button" onClick={onScan} className="btn-touch btn-ap inline-flex w-full items-center justify-center gap-2 px-4">
        <ScanLine size={18} strokeWidth={1.75} aria-hidden="true" /> QR-Code scannen
      </button>
      <form onSubmit={senden} className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-label="QR-Code eingeben"
          placeholder="oder Code eingeben"
          className={FELD_KLASSE}
        />
        <button type="submit" className="btn-touch btn-ap shrink-0 px-4">
          Suchen
        </button>
      </form>
      {fehler && (
        <p role="alert" className="text-fliess text-st-fehlt">
          {fehler}
        </p>
      )}
      {treffer && (
        <div className="card-ap p-3" role="status">
          <p className="text-fliess font-medium text-label">{treffer.bezeichnung}</p>
          <p className="text-sekundaer text-label2">
            {[treffer.anlagentyp, [treffer.hersteller, treffer.modell].filter(Boolean).join(" "), treffer.seriennummer && `SN ${treffer.seriennummer}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {fremderKunde ? (
            <p className="mt-2 text-sekundaer text-st-fehlt">Diese Anlage gehört zu einem anderen Kunden und kann nicht zugeordnet werden.</p>
          ) : schonDa ? (
            <p className="mt-2 text-sekundaer text-label2">Ist diesem Einsatz bereits zugeordnet.</p>
          ) : (
            <button
              type="button"
              disabled={zuordnenPending}
              onClick={() => onZuordnen(treffer.id)}
              className="btn-touch btn-ap-primary mt-2 px-4"
            >
              Dem Einsatz zuordnen
            </button>
          )}
        </div>
      )}
    </div>
  );
}
