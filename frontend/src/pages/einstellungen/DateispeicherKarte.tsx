import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, TriangleAlert } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { dateispeicherApi } from "../../api/endpoints";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { FehlerZustand } from "../../components/FehlerZustand";
import { Hinweiskasten } from "../../components/Hinweiskasten";
import { DetailSkeleton } from "../../components/Skeleton";
import type {
  DateispeicherKonfigSpeichern,
  DateispeicherRechnungenSperre,
  DateispeicherStatus,
  DateispeicherUmzug,
} from "../../types";

const LOKAL_NAME = "Lokal auf dem Server (MinIO)";
const LOESCH_WORT = "LÖSCHEN";
const POLL_MS = 3000;

const zahl = (n: number) => n.toLocaleString("de-DE");
const datum = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Beide Werte in derselben Einheit, damit "3,2 von 9,8 GB" lesbar bleibt. */
function bytesPaar(teil: number, gesamt: number): string {
  const einheiten = ["Bytes", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (i < einheiten.length - 1 && gesamt / 1024 ** i >= 1024) i++;
  const f = (n: number) => (n / 1024 ** i).toLocaleString("de-DE", { maximumFractionDigits: i === 0 ? 0 : 1 });
  return `${f(teil)} von ${f(gesamt)} ${einheiten[i]}`;
}

const umzugLaeuft = (u: DateispeicherUmzug | null) => !!u && (u.phase === "kopieren" || u.phase === "umschalten");

interface FormWerte {
  vorlage: string;
  endpoint_url: string;
  public_url_base: string;
  region: string;
  bucket: string;
  access_key: string;
  secret: string;
  addressing_style: "path" | "virtual";
  verschluesselung: "aes256" | "aus";
  rechnungen_sperre: DateispeicherRechnungenSperre;
}

function startWerte(status: DateispeicherStatus): FormWerte {
  const k = status.konfig;
  const v = status.vorlagen[0];
  return {
    vorlage: k?.vorlage ?? v?.schluessel ?? "",
    endpoint_url: k?.endpoint_url ?? v?.endpoint_url ?? "",
    public_url_base: k && k.public_url_base !== k.endpoint_url ? k.public_url_base : "",
    region: k?.region ?? v?.region ?? "",
    bucket: k?.bucket ?? "",
    access_key: k?.access_key ?? "",
    secret: "",
    addressing_style: k?.addressing_style ?? v?.addressing_style ?? "path",
    verschluesselung: k?.verschluesselung ?? v?.verschluesselung ?? "aes256",
    rechnungen_sperre: k?.rechnungen_sperre ?? "off",
  };
}

function Feld({ label, children, hilfe }: { label: string; children: (id: string) => ReactNode; hilfe?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-fliess font-medium text-label">
        {label}
      </label>
      {children(id)}
      {hilfe && <p className="mt-1 text-sekundaer text-label2">{hilfe}</p>}
    </div>
  );
}

function Pille({ ton, children }: { ton: "ok" | "warn" | "neutral"; children: ReactNode }) {
  const klasse =
    ton === "ok" ? "border-st-erledigt text-st-erledigt" : ton === "warn" ? "border-st-arbeit text-st-arbeit" : "border-sep text-label2";
  return (
    <span className={`shrink-0 border rounded-[var(--radius-ap-pill)] px-2 py-0.5 text-meta font-semibold ${klasse}`}>{children}</span>
  );
}

function ZugangsdatenFormular({ status, gesperrt }: { status: DateispeicherStatus; gesperrt: boolean }) {
  const queryClient = useQueryClient();
  const [w, setW] = useState<FormWerte>(() => startWerte(status));
  const extern = status.aktiv === "extern";
  const hatSecret = status.konfig?.hat_secret ?? false;
  const vorlage = status.vorlagen.find((v) => v.schluessel === w.vorlage);
  const set = <K extends keyof FormWerte>(k: K, wert: FormWerte[K]) => setW((alt) => ({ ...alt, [k]: wert }));

  const speichern = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (body: DateispeicherKonfigSpeichern) => dateispeicherApi.konfigSpeichern(body),
    onSuccess: (neu) => {
      queryClient.setQueryData(["plattform-dateispeicher"], neu);
      setW((alt) => ({ ...alt, secret: "" }));
    },
  });

  const vorlageWaehlen = (schluessel: string) => {
    const v = status.vorlagen.find((x) => x.schluessel === schluessel);
    setW((alt) => ({
      ...alt,
      vorlage: schluessel,
      ...(v
        ? { endpoint_url: v.endpoint_url, region: v.region, addressing_style: v.addressing_style, verschluesselung: v.verschluesselung }
        : {}),
    }));
  };

  const festeFelder = gesperrt || extern;
  const pflichtLeer = !w.endpoint_url.trim() || !w.bucket.trim() || !w.access_key.trim() || (!hatSecret && !w.secret);

  return (
    <div className="space-y-3">
      <h3 className="text-fliess font-semibold text-label">Zugangsdaten</h3>
      {extern && !status.nur_env && (
        <Hinweiskasten ton="info">
          Der Speicher ist umgeschaltet. Anbieter, Endpunkt, Bucket und Region lassen sich nicht mehr ändern, sonst wären die
          vorhandenen Dateien nicht mehr auffindbar. Zugangsschlüssel, Secret und Rechnungssperre bleiben änderbar.
        </Hinweiskasten>
      )}
      <Feld label="Anbieter">
        {(id) => (
          <select id={id} value={w.vorlage} disabled={festeFelder} onChange={(e) => vorlageWaehlen(e.target.value)} className="field-ap">
            {status.vorlagen.map((v) => (
              <option key={v.schluessel} value={v.schluessel}>
                {v.name}
              </option>
            ))}
          </select>
        )}
      </Feld>
      {vorlage?.hinweis && <p className="text-sekundaer text-label2">{vorlage.hinweis}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Feld label="Endpunkt">
          {(id) => (
            <input id={id} value={w.endpoint_url} disabled={festeFelder} onChange={(e) => set("endpoint_url", e.target.value)} className="field-ap" />
          )}
        </Feld>
        <Feld label="Öffentliche URL (optional)">
          {(id) => (
            <input
              id={id}
              value={w.public_url_base}
              disabled={festeFelder}
              placeholder="wie Endpunkt"
              onChange={(e) => set("public_url_base", e.target.value)}
              className="field-ap"
            />
          )}
        </Feld>
        <Feld label="Region">
          {(id) => <input id={id} value={w.region} disabled={festeFelder} onChange={(e) => set("region", e.target.value)} className="field-ap" />}
        </Feld>
        <Feld label="Bucket">
          {(id) => <input id={id} value={w.bucket} disabled={festeFelder} onChange={(e) => set("bucket", e.target.value)} className="field-ap" />}
        </Feld>
        <Feld label="Zugangsschlüssel">
          {(id) => (
            <input
              id={id}
              value={w.access_key}
              disabled={gesperrt}
              autoComplete="off"
              onChange={(e) => set("access_key", e.target.value)}
              className="field-ap"
            />
          )}
        </Feld>
        <Feld label="Secret">
          {(id) => (
            <input
              id={id}
              type="password"
              autoComplete="new-password"
              value={w.secret}
              disabled={gesperrt}
              placeholder={hatSecret ? "gespeichert – nur zum Ändern ausfüllen" : undefined}
              onChange={(e) => set("secret", e.target.value)}
              className="field-ap"
            />
          )}
        </Feld>
      </div>

      <details className="rounded-[var(--radius-ap-md)] border border-sep p-3">
        <summary className="cursor-pointer text-fliess font-medium text-label">Erweitert</summary>
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Feld label="Adressierung">
              {(id) => (
                <select
                  id={id}
                  value={w.addressing_style}
                  disabled={festeFelder}
                  onChange={(e) => set("addressing_style", e.target.value as FormWerte["addressing_style"])}
                  className="field-ap"
                >
                  <option value="path">Pfad (path)</option>
                  <option value="virtual">Subdomain (virtual)</option>
                </select>
              )}
            </Feld>
            <Feld label="Verschlüsselung">
              {(id) => (
                <select
                  id={id}
                  value={w.verschluesselung}
                  disabled={festeFelder}
                  onChange={(e) => set("verschluesselung", e.target.value as FormWerte["verschluesselung"])}
                  className="field-ap"
                >
                  <option value="aes256">AES-256 (beim Anbieter)</option>
                  <option value="aus">Aus</option>
                </select>
              )}
            </Feld>
          </div>
          <Feld label="Rechnungssperre">
            {(id) => (
              <select
                id={id}
                value={w.rechnungen_sperre}
                disabled={gesperrt}
                onChange={(e) => set("rechnungen_sperre", e.target.value as DateispeicherRechnungenSperre)}
                className="field-ap"
              >
                <option value="off">Aus</option>
                <option value="governance">Governance</option>
                <option value="compliance">Compliance</option>
              </select>
            )}
          </Feld>
          <p className="text-sekundaer text-label2">
            Schützt Rechnungs-PDFs beim Anbieter vor dem Löschen. Governance: Löschen nur mit einem Sonderrecht beim Anbieter.
            Compliance: Bis zum Ende der Frist kann niemand löschen, auch Sie nicht. Das lässt sich nicht zurücknehmen.
          </p>
        </div>
      </details>

      <button
        type="button"
        disabled={gesperrt || speichern.isPending || pflichtLeer}
        onClick={() =>
          speichern.mutate({
            vorlage: w.vorlage,
            endpoint_url: w.endpoint_url.trim(),
            public_url_base: w.public_url_base.trim() || null,
            region: w.region.trim(),
            bucket: w.bucket.trim(),
            access_key: w.access_key.trim(),
            secret: w.secret || null,
            addressing_style: w.addressing_style,
            verschluesselung: w.verschluesselung,
            rechnungen_sperre: w.rechnungen_sperre,
          })
        }
        className="btn-touch btn-ap-primary py-1.5 text-sekundaer disabled:opacity-50"
      >
        Speichern
      </button>
    </div>
  );
}

function Schritt({
  nr,
  titel,
  zustand,
  children,
}: {
  nr: number;
  titel: string;
  zustand: "erledigt" | "aktiv" | "gesperrt";
  children: ReactNode;
}) {
  return (
    <li className={`flex gap-3 ${zustand === "gesperrt" ? "opacity-70" : ""}`} data-zustand={zustand}>
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-meta font-semibold ${
          zustand === "erledigt" ? "bg-st-erledigt-bg text-st-erledigt" : zustand === "aktiv" ? "bg-tint-solid text-tint-on" : "bg-fill text-label2"
        }`}
      >
        {zustand === "erledigt" ? <Check size={14} strokeWidth={2.5} /> : nr}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-fliess font-medium text-label">
          {nr} {titel}
          <span className="sr-only"> ({zustand})</span>
        </p>
        {children}
      </div>
    </li>
  );
}

function Fortschritt({ umzug, onAbbrechen, abbrechenLaeuft }: { umzug: DateispeicherUmzug; onAbbrechen: () => void; abbrechenLaeuft: boolean }) {
  const { dateien_gesamt: dg, bytes_gesamt: bg } = umzug;
  const prozent = bg && bg > 0 ? Math.min(100, (umzug.bytes_kopiert / bg) * 100) : dg ? Math.min(100, (umzug.dateien_kopiert / dg) * 100) : 0;
  const text =
    dg == null
      ? "Dateien werden gezählt …"
      : `${zahl(umzug.dateien_kopiert)} von ${zahl(dg)} Dateien${bg != null ? ` · ${bytesPaar(umzug.bytes_kopiert, bg)}` : ""}`;
  return (
    <div className="space-y-2">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(prozent)}
        aria-label="Kopierfortschritt"
        className="h-2 overflow-hidden rounded-full bg-fill"
      >
        <div className="h-full bg-tint-solid transition-[width]" style={{ width: `${prozent}%` }} />
      </div>
      <p className="text-sekundaer text-label">{text}</p>
      {umzug.fehler_anzahl > 0 && (
        <p className="text-sekundaer text-st-arbeit">{zahl(umzug.fehler_anzahl)} Dateien wurden übersprungen und werden erneut versucht.</p>
      )}
      <p className="text-sekundaer text-label2">Läuft im Hintergrund, FieldVibe bleibt nutzbar. Du kannst die Seite schließen.</p>
      <button type="button" onClick={onAbbrechen} disabled={abbrechenLaeuft} className="btn-touch btn-ap py-1.5 text-sekundaer disabled:opacity-50">
        Abbrechen
      </button>
    </div>
  );
}

function PruefErgebnis({ status }: { status: DateispeicherStatus }) {
  const p = status.pruefung;
  if (!p) return null;
  return (
    <div className="space-y-1">
      <ul className="space-y-1">
        {p.schritte.map((s) => {
          const fehler = !s.ok && !s.warnung;
          return (
            <li key={s.schluessel} className="flex items-start gap-2 text-sekundaer">
              {fehler ? (
                <CircleAlert size={16} className="mt-px shrink-0 text-st-fehlt" aria-label="Fehler" />
              ) : s.warnung ? (
                <TriangleAlert size={16} className="mt-px shrink-0 text-st-arbeit" aria-label="Warnung" />
              ) : (
                <Check size={16} className="mt-px shrink-0 text-st-erledigt" aria-label="In Ordnung" />
              )}
              <span className="min-w-0 text-label">
                {s.titel}
                {s.meldung && <span className={fehler ? "block text-st-fehlt" : "block text-label2"}>{s.meldung}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-meta text-label2">Geprüft am {datum(p.geprueft_am)}</p>
    </div>
  );
}

function Ablauf({ status, gesperrt }: { status: DateispeicherStatus; gesperrt: boolean }) {
  const queryClient = useQueryClient();
  const bestaetigen = useBestaetigung();
  const [loeschEingabe, setLoeschEingabe] = useState("");
  const [loeschOffen, setLoeschOffen] = useState(false);

  const nachAktion = (neu: DateispeicherStatus) => queryClient.setQueryData(["plattform-dateispeicher"], neu);
  const pruefen = useMutation({ mutationFn: dateispeicherApi.pruefen, onSuccess: nachAktion });
  const starten = useMutation({
    mutationFn: dateispeicherApi.umzugStarten,
    onSuccess: nachAktion,
  });
  const abbrechen = useMutation({ mutationFn: dateispeicherApi.umzugAbbrechen, onSuccess: nachAktion });
  const umschalten = useMutation({ mutationFn: dateispeicherApi.umschalten, onSuccess: nachAktion });
  const loeschen = useMutation({
    meta: { erfolg: "Löschen der lokalen Kopie gestartet" },
    mutationFn: dateispeicherApi.lokalLoeschen,
    onSuccess: (neu) => {
      nachAktion(neu);
      setLoeschOffen(false);
      setLoeschEingabe("");
    },
  });

  const u = status.umzug;
  const laeuft = umzugLaeuft(u);
  const extern = status.aktiv === "extern";
  const pruefungOk = !!status.pruefung?.ok;
  const hin = u?.richtung === "nach_extern" ? u : null;
  const rueck = u?.richtung === "nach_lokal" ? u : null;
  const loeschUmzug = u?.richtung === "lokal_loeschen" ? u : null;

  const jetztLoeschbar = !!status.lokal_loeschbar_ab && new Date(status.lokal_loeschbar_ab).getTime() <= Date.now();
  const geloescht = !!status.lokal_geloescht_am;

  const umschaltenFrage = async (ziel: "extern" | "lokal") => {
    const ok = await bestaetigen({
      titel: ziel === "extern" ? "Jetzt zum externen Speicher umschalten?" : "Jetzt zurück auf den lokalen Speicher umschalten?",
      text: `Uploads werden für etwa eine Minute angehalten, Rest nachkopiert und geprüft, danach liest und schreibt FieldVibe ${
        ziel === "extern" ? "beim Anbieter" : "wieder auf dem eigenen Server"
      }.`,
      bestaetigenLabel: "Umschalten",
      destruktiv: false,
    });
    if (ok) umschalten.mutate();
  };

  const fehlerBlock = (umzug: DateispeicherUmzug, erneut: () => void, pending: boolean) => (
    <div className="space-y-2">
      <Hinweiskasten ton="fehler" titel="Das hat nicht geklappt">
        <p>{umzug.fehler_text ?? "Unbekannter Fehler."}</p>
      </Hinweiskasten>
      <button type="button" onClick={erneut} disabled={gesperrt || pending} className="btn-touch btn-ap py-1.5 text-sekundaer disabled:opacity-50">
        Erneut versuchen
      </button>
    </div>
  );

  const kopierenAllowed = !gesperrt && pruefungOk && !extern && !laeuft;

  return (
    <div className="space-y-3">
      <h3 className="text-fliess font-semibold text-label">Auf externen Speicher umziehen</h3>
      <ol className="space-y-4">
        <Schritt nr={1} titel="Verbindung prüfen" zustand={pruefungOk ? "erledigt" : "aktiv"}>
          <button
            type="button"
            onClick={() => pruefen.mutate()}
            disabled={gesperrt || !status.konfig || laeuft || pruefen.isPending}
            className="btn-touch btn-ap py-1.5 text-sekundaer disabled:opacity-50"
          >
            {pruefen.isPending ? "Prüfe …" : "Verbindung prüfen"}
          </button>
          {!status.konfig && <p className="text-sekundaer text-label2">Erst die Zugangsdaten speichern.</p>}
          <PruefErgebnis status={status} />
        </Schritt>

        <Schritt nr={2} titel="Dateien kopieren" zustand={extern || hin?.phase === "kopiert" || hin?.phase === "umschalten" ? "erledigt" : pruefungOk ? "aktiv" : "gesperrt"}>
          {hin?.phase === "kopieren" ? (
            <Fortschritt umzug={hin} onAbbrechen={() => abbrechen.mutate()} abbrechenLaeuft={abbrechen.isPending} />
          ) : hin?.phase === "fehler" && !extern ? (
            fehlerBlock(hin, () => starten.mutate("nach_extern"), starten.isPending)
          ) : (
            <>
              {hin?.phase === "kopiert" && !extern && (
                <p className="text-sekundaer text-label2">Alle Dateien sind kopiert und bereit zum Umschalten.</p>
              )}
              <button
                type="button"
                onClick={() => starten.mutate("nach_extern")}
                disabled={!kopierenAllowed || starten.isPending}
                className="btn-touch btn-ap py-1.5 text-sekundaer disabled:opacity-50"
              >
                Dateien kopieren
              </button>
              {!pruefungOk && !extern && <p className="text-sekundaer text-label2">Erst nach erfolgreicher Verbindungsprüfung möglich.</p>}
              {hin?.phase === "abgebrochen" && !extern && <p className="text-sekundaer text-label2">Das Kopieren wurde abgebrochen.</p>}
            </>
          )}
        </Schritt>

        <Schritt nr={3} titel="Umschalten" zustand={extern ? "erledigt" : hin?.phase === "kopiert" || hin?.phase === "umschalten" ? "aktiv" : "gesperrt"}>
          {extern ? (
            status.umgeschaltet_am && <p className="text-sekundaer text-label2">Umgeschaltet am {datum(status.umgeschaltet_am)}.</p>
          ) : hin?.phase === "umschalten" ? (
            <p className="text-sekundaer text-label2">Es wird umgeschaltet. Das dauert etwa eine Minute.</p>
          ) : (
            <button
              type="button"
              onClick={() => void umschaltenFrage("extern")}
              disabled={gesperrt || hin?.phase !== "kopiert" || umschalten.isPending}
              className="btn-touch btn-ap-primary py-1.5 text-sekundaer disabled:opacity-50"
            >
              Umschalten
            </button>
          )}
        </Schritt>

        <Schritt nr={4} titel="Lokale Kopie löschen" zustand={geloescht ? "erledigt" : extern && jetztLoeschbar ? "aktiv" : "gesperrt"}>
          {geloescht ? (
            <p className="text-sekundaer text-label2">Gelöscht am {datum(status.lokal_geloescht_am!)}.</p>
          ) : loeschUmzug?.phase === "kopieren" ? (
            <p className="text-sekundaer text-label2">Die lokale Kopie wird im Hintergrund gelöscht.</p>
          ) : loeschUmzug?.phase === "fehler" ? (
            fehlerBlock(loeschUmzug, () => loeschen.mutate(), loeschen.isPending)
          ) : !extern || !status.lokal_loeschbar_ab || !jetztLoeschbar ? (
            <p className="text-sekundaer text-label2">
              {status.lokal_loeschbar_ab ? `Möglich ab ${datum(status.lokal_loeschbar_ab)}.` : "Möglich 14 Tage nach dem Umschalten."} Bis dahin bleibt die
              lokale Kopie als Sicherheit liegen.
            </p>
          ) : loeschOffen ? (
            <div className="space-y-2">
              <Hinweiskasten ton="warnung">
                Die Dateien auf dem eigenen Server werden endgültig gelöscht. Danach existieren sie nur noch beim Anbieter.
              </Hinweiskasten>
              <Feld label={`Zur Bestätigung „${LOESCH_WORT}“ eintippen`}>
                {(id) => <input id={id} value={loeschEingabe} onChange={(e) => setLoeschEingabe(e.target.value)} autoComplete="off" className="field-ap" />}
              </Feld>
              <div className="flex gap-2">
                <button type="button" onClick={() => setLoeschOffen(false)} className="btn-touch btn-ap py-1.5 text-sekundaer">
                  Abbrechen
                </button>
                <button
                  type="button"
                  onClick={() => loeschen.mutate()}
                  disabled={gesperrt || laeuft || loeschEingabe !== LOESCH_WORT || loeschen.isPending}
                  className="btn-touch rounded-[var(--radius-ap-sm)] bg-st-fehlt px-4 py-1.5 text-sekundaer font-medium text-card hover:opacity-90 disabled:opacity-50"
                >
                  Lokale Kopie löschen
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setLoeschOffen(true)}
              disabled={gesperrt || laeuft}
              className="btn-touch btn-ap py-1.5 text-sekundaer disabled:opacity-50"
            >
              Lokale Kopie löschen
            </button>
          )}
        </Schritt>
      </ol>

      {extern && !laeuft && !gesperrt && (
        <div className="space-y-2 border-t border-sep pt-3">
          <h3 className="text-fliess font-semibold text-label">Zurück auf den lokalen Speicher</h3>
          <p className="text-sekundaer text-label2">
            Die Dateien werden vom Anbieter zurückkopiert, danach schaltest du um. Gesperrte Rechnungen bleiben beim Anbieter bis zum
            Ende ihrer Frist zusätzlich liegen.
          </p>
          <button type="button" onClick={() => starten.mutate("nach_lokal")} disabled={starten.isPending} className="btn-touch btn-ap py-1.5 text-sekundaer">
            Zurück auf lokalen Speicher
          </button>
        </div>
      )}
      {rueck && (
        <div className="space-y-2 border-t border-sep pt-3">
          <h3 className="text-fliess font-semibold text-label">Zurück auf den lokalen Speicher</h3>
          {rueck.phase === "kopieren" && <Fortschritt umzug={rueck} onAbbrechen={() => abbrechen.mutate()} abbrechenLaeuft={abbrechen.isPending} />}
          {rueck.phase === "kopiert" && (
            <>
              <p className="text-sekundaer text-label2">Alle Dateien sind zurückkopiert und bereit zum Umschalten.</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => void umschaltenFrage("lokal")} disabled={gesperrt || umschalten.isPending} className="btn-touch btn-ap-primary py-1.5 text-sekundaer">
                  Umschalten
                </button>
                <button type="button" onClick={() => abbrechen.mutate()} disabled={abbrechen.isPending} className="btn-touch btn-ap py-1.5 text-sekundaer">
                  Abbrechen
                </button>
              </div>
            </>
          )}
          {rueck.phase === "umschalten" && <p className="text-sekundaer text-label2">Es wird umgeschaltet. Das dauert etwa eine Minute.</p>}
          {rueck.phase === "fehler" && fehlerBlock(rueck, () => starten.mutate("nach_lokal"), starten.isPending)}
        </div>
      )}
    </div>
  );
}

export function DateispeicherKarte() {
  const { data: status, isLoading, error, refetch } = useQuery({
    queryKey: ["plattform-dateispeicher"],
    queryFn: dateispeicherApi.status,
    refetchInterval: (q) => (umzugLaeuft(q.state.data?.umzug ?? null) ? POLL_MS : false),
  });

  // Nach Konfig-Änderung von außen (anderer Admin, Umschalten) Formular neu aufsetzen
  const konfigKey = status ? JSON.stringify([status.konfig, status.aktiv]) : "";

  if (error && !status) return <FehlerZustand fehler={error} was="Den Dateispeicher" onErneut={() => void refetch()} className="py-6" />;
  if (isLoading || !status) return <DetailSkeleton />;

  const extern = status.aktiv === "extern";
  const laeuft = umzugLaeuft(status.umzug);
  const gesperrt = status.nur_env;
  const aktivName = extern
    ? `Extern: ${status.vorlagen.find((v) => v.schluessel === status.konfig?.vorlage)?.name ?? status.konfig?.vorlage ?? "Anbieter"} · Bucket ${status.konfig?.bucket ?? ""}`
    : LOKAL_NAME;

  return (
    <section aria-label="Dateispeicher" className="space-y-4 card-ap p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-fliess font-semibold text-label">Dateispeicher</h2>
          <p className="text-sekundaer text-label2">Aktiver Speicher: {aktivName}</p>
        </div>
        <Pille ton={extern ? "ok" : "neutral"}>{extern ? "Extern" : "Lokal"}</Pille>
      </div>

      {status.nur_env && (
        <Hinweiskasten ton="info">SPEICHER_NUR_ENV ist gesetzt – die Einstellung hier ist abgeschaltet, es gilt die .env.</Hinweiskasten>
      )}
      {status.uploads_gesperrt && <Hinweiskasten ton="warnung">Umschalten läuft – Uploads sind kurz angehalten.</Hinweiskasten>}

      <ZugangsdatenFormular key={konfigKey} status={status} gesperrt={gesperrt || laeuft} />
      <div className="border-t border-sep pt-3">
        <Ablauf status={status} gesperrt={gesperrt} />
      </div>
    </section>
  );
}
