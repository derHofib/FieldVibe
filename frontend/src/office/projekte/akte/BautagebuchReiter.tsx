import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Clock, Cloud, CloudRain, Download, FileDown, ImageIcon, Layers, PenLine, Plus, Snowflake, Sun, Trash2, Users } from "lucide-react";
import { useId, useState } from "react";

import {
  projektAkteApi,
  type Behinderung,
  type BautagebuchEintrag,
  type BautagebuchLeistung,
  type BautagebuchPerson,
  type BautagebuchUpdate,
} from "../../../api/projektAkte";
import { EckdatenKachel } from "../../../components/apple/EckdatenKachel";
import { Karte } from "../../../components/apple/Karte";
import { Sheet } from "../../../components/apple/Sheet";
import { EmptyState } from "../../../components/EmptyState";
import { SignaturePad } from "../../../components/SignaturePad";
import { SkeletonList } from "../../../components/Skeleton";
import { useToast } from "../../../components/Toast";
import { useAuth } from "../../../context/AuthContext";
import type { Projekt } from "../../../types";
import { datumKurz, datumLang } from "./akteDarstellung";

const heuteIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const tag = (iso: string) => new Date(`${iso}T12:00:00`);
const personenText = (n: number) => `${n} ${n === 1 ? "Person" : "Personen"}`;
/** "Sa., 05.12." -- der Wochentag kommt je nach Browser mit oder ohne Punkt, datumKurz liefert den Punkt am Ende selbst. */
const wochentagKurz = (iso: string) => `${tag(iso).toLocaleDateString("de-DE", { weekday: "short" }).replace(/\.$/, "")}., ${datumKurz(iso)}`;

function WetterIcon({ lage, icon, size = 16 }: { lage?: string | null; icon?: string | null; size?: number }) {
  const t = `${icon ?? ""} ${lage ?? ""}`.toLowerCase();
  const Icon = /schnee|snow/.test(t) ? Snowflake : /regen|rain|schauer/.test(t) ? CloudRain : /sonn|sun|klar|heiter/.test(t) ? Sun : Cloud;
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" />;
}

function blobZuDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function BehinderungSheet({ projektId, vorbelegtBeginn, onClose, onGespeichert }: { projektId: string; vorbelegtBeginn: string; onClose: () => void; onGespeichert: () => void }) {
  const uid = useId();
  const [beginn, setBeginn] = useState(vorbelegtBeginn);
  const [ursache, setUrsache] = useState("");
  const [folgen, setFolgen] = useState("");
  const [angezeigtAn, setAngezeigtAn] = useState("");
  const anlegen = useMutation({
    meta: { erfolg: "Behinderung angelegt" },
    mutationFn: () => projektAkteApi.behinderungAnlegen(projektId, { beginn, ursache: ursache.trim(), folgen: folgen.trim() || null, angezeigt_an: angezeigtAn.trim() || null }),
    onSuccess: () => {
      onGespeichert();
      onClose();
    },
  });
  return (
    <Sheet
      offen
      onClose={onClose}
      titel="Behinderung anlegen"
      links={<button type="button" onClick={onClose} className="btn-ap-ghost">Abbrechen</button>}
      rechts={<button type="button" disabled={!ursache.trim() || anlegen.isPending} onClick={() => anlegen.mutate()} className="btn-ap-primary">Anlegen</button>}
    >
      <div className="space-y-3 p-4">
        <div>
          <label htmlFor={`${uid}-b`} className="mb-1.5 block text-meta font-bold text-label3">Seit</label>
          <input id={`${uid}-b`} type="date" value={beginn} onChange={(e) => setBeginn(e.target.value)} className="field-ap" />
        </div>
        <div>
          <label htmlFor={`${uid}-u`} className="mb-1.5 block text-meta font-bold text-label3">Ursache</label>
          <textarea id={`${uid}-u`} rows={3} value={ursache} onChange={(e) => setUrsache(e.target.value)} className="field-ap" />
        </div>
        <div>
          <label htmlFor={`${uid}-f`} className="mb-1.5 block text-meta font-bold text-label3">Folgen</label>
          <textarea id={`${uid}-f`} rows={2} value={folgen} onChange={(e) => setFolgen(e.target.value)} className="field-ap" />
        </div>
        <div>
          <label htmlFor={`${uid}-a`} className="mb-1.5 block text-meta font-bold text-label3">Angezeigt an</label>
          <input id={`${uid}-a`} value={angezeigtAn} onChange={(e) => setAngezeigtAn(e.target.value)} placeholder="z. B. Frau Kessler (HV)" className="field-ap" />
        </div>
      </div>
    </Sheet>
  );
}

function EintragDetail({ projekt, eintragId, darfAbschliessen, darfBearbeiten }: { projekt: Projekt; eintragId: string; darfAbschliessen: boolean; darfBearbeiten: boolean }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const uid = useId();
  const key = ["projekt-bautagebuch", projekt.id, eintragId];
  const [unterschrift, setUnterschrift] = useState(false);
  const [behinderung, setBehinderung] = useState(false);
  const [nachtrag, setNachtrag] = useState("");
  const { data: e } = useQuery({ queryKey: key, queryFn: () => projektAkteApi.bautagebuchEintrag(projekt.id, eintragId) });

  const ersetzen = (neu: BautagebuchEintrag) => {
    queryClient.setQueryData(key, neu);
    void queryClient.invalidateQueries({ queryKey: ["projekt-bautagebuch", projekt.id], exact: true });
    void queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projekt.id] });
  };
  const speichern = useMutation({ mutationFn: (teil: BautagebuchUpdate) => projektAkteApi.bautagebuchAendern(projekt.id, eintragId, teil), onSuccess: ersetzen });
  const abschliessen = useMutation({
    meta: { erfolg: "Eintrag abgeschlossen" },
    mutationFn: () => projektAkteApi.bautagebuchAbschliessen(projekt.id, eintragId),
    onSuccess: ersetzen,
  });
  const nachtragMut = useMutation({
    mutationFn: () => projektAkteApi.bautagebuchNachtrag(projekt.id, eintragId, nachtrag.trim()),
    onSuccess: (neu) => {
      setNachtrag("");
      ersetzen(neu);
    },
  });
  const unterschreiben = useMutation({
    meta: { erfolg: "Unterschrift gespeichert" },
    mutationFn: async (p: { blob: Blob; name: string }) =>
      projektAkteApi.bautagebuchUnterschrift(projekt.id, eintragId, { name: p.name, bild_base64: await blobZuDataUrl(p.blob) }),
    onSuccess: (neu) => {
      setUnterschrift(false);
      ersetzen(neu);
    },
  });
  const beenden = useMutation({
    mutationFn: (b: Behinderung) => projektAkteApi.behinderungAendern(projekt.id, b.id, { ende: heuteIso() }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ["projekt-bautagebuch", projekt.id], exact: true });
      void queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projekt.id] });
    },
  });
  const pdf = async () => {
    try {
      const blob = await projektAkteApi.bautagebuchPdf(projekt.id, eintragId);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.fehler("Das PDF konnte nicht erzeugt werden.");
    }
  };

  if (!e) return <SkeletonList count={3} />;

  const offen = e.status === "entwurf" && darfBearbeiten;
  const personen = e.personal.reduce((s, p) => s + (p.anzahl ?? 1), 0);
  const eigene = e.personal.filter((p) => p.art === "user").length;
  const partner = e.personal.filter((p) => p.art === "partner").reduce((s, p) => s + (p.anzahl ?? 1), 0);
  const behinderungen = e.behinderungen ?? [];
  const listeSpeichern = (teil: BautagebuchUpdate) => speichern.mutate(teil);
  // Beim Verlassen eines Feldes den Stand aus dem Cache lesen: das lokale Tippen schreibt dorthin, `e` kann noch alt sein.
  const aktuell = () => queryClient.getQueryData<BautagebuchEintrag>(key) ?? e;
  const leistungAendern = (i: number, teil: Partial<BautagebuchLeistung>) => {
    const neu = e.leistungen.map((l, j) => (j === i ? { ...l, ...teil } : l));
    queryClient.setQueryData(key, { ...e, leistungen: neu });
  };
  const personAendern = (i: number, teil: Partial<BautagebuchPerson>) => {
    const neu = e.personal.map((p, j) => (j === i ? { ...p, ...teil } : p));
    queryClient.setQueryData(key, { ...e, personal: neu });
  };

  return (
    <Karte className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="ap-heading text-karte font-semibold text-label">
          {tag(e.datum).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          <span className="ml-2 rounded-[6px] bg-fill px-1.5 py-0.5 text-meta font-medium text-label2">Nr. {e.nummer}</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void pdf()} className="btn-ap"><FileDown size={14} strokeWidth={1.75} aria-hidden="true" />PDF</button>
          {darfAbschliessen && !e.unterschrift && (
            <button type="button" onClick={() => setUnterschrift(true)} className="btn-ap"><PenLine size={14} strokeWidth={1.75} aria-hidden="true" />Unterschrift</button>
          )}
          {darfAbschliessen && e.status === "entwurf" && (
            <button type="button" disabled={abschliessen.isPending} onClick={() => abschliessen.mutate()} className="btn-ap-primary"><Check size={14} strokeWidth={2.5} aria-hidden="true" />Abschließen</button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        <EckdatenKachel
          icon={Cloud}
          label="Wetter"
          wert={e.wetter ? `${e.wetter.temperatur ?? "–"} °C${e.wetter.lage ? `, ${e.wetter.lage}` : ""}` : "nicht verfügbar"}
          zweiteZeile={e.wetter ? (e.wetter.quelle === "auto" ? "automatisch" : "von Hand") : offen ? "bitte unten eintragen" : "nicht erfasst"}
        />
        <EckdatenKachel icon={Clock} label="Arbeitszeit" wert={e.beginn || e.ende ? `${(e.beginn ?? "–").slice(0, 5)} – ${(e.ende ?? "–").slice(0, 5)}` : "–"} zweiteZeile="aus Einsätzen" />
        <EckdatenKachel icon={Users} label="Personal" wert={personenText(personen)} zweiteZeile={`${eigene} eigene · ${partner} Partner`} />
        <EckdatenKachel
          icon={Layers}
          label="Aufträge"
          wert={(e.auftraege ?? []).map((a) => a.auftragsnummer).filter(Boolean).join(", ") || "–"}
          zweiteZeile={`${(e.auftraege ?? []).reduce((summe, a) => summe + a.einsaetze, 0)} Einsätze an dem Tag`}
        />
      </div>

      {offen && (
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div>
            <label htmlFor={`${uid}-temp`} className="mb-1 block text-meta font-bold text-label3">Temperatur (°C)</label>
            <input id={`${uid}-temp`} inputMode="decimal" defaultValue={e.wetter?.temperatur ?? ""} key={`t${e.wetter?.temperatur}`} className="field-ap" onBlur={(ev) => {
              const v = ev.target.value.trim().replace(",", ".");
              if (v === String(e.wetter?.temperatur ?? "")) return;
              listeSpeichern({ wetter: { temperatur: v === "" ? null : Number(v), lage: e.wetter?.lage ?? null, icon: e.wetter?.icon ?? null, quelle: "hand" } });
            }} />
          </div>
          <div>
            <label htmlFor={`${uid}-lage`} className="mb-1 block text-meta font-bold text-label3">Wetterlage</label>
            <input id={`${uid}-lage`} defaultValue={e.wetter?.lage ?? ""} key={`l${e.wetter?.lage}`} className="field-ap" onBlur={(ev) => {
              if (ev.target.value === (e.wetter?.lage ?? "")) return;
              listeSpeichern({ wetter: { temperatur: e.wetter?.temperatur ?? null, lage: ev.target.value || null, icon: e.wetter?.icon ?? null, quelle: "hand" } });
            }} />
          </div>
          <div>
            <label htmlFor={`${uid}-von`} className="mb-1 block text-meta font-bold text-label3">Beginn</label>
            <input id={`${uid}-von`} type="time" defaultValue={e.beginn?.slice(0, 5) ?? ""} key={`b${e.beginn}`} className="field-ap" onBlur={(ev) => ev.target.value !== (e.beginn?.slice(0, 5) ?? "") && listeSpeichern({ beginn: ev.target.value || null })} />
          </div>
          <div>
            <label htmlFor={`${uid}-bis`} className="mb-1 block text-meta font-bold text-label3">Ende</label>
            <input id={`${uid}-bis`} type="time" defaultValue={e.ende?.slice(0, 5) ?? ""} key={`e${e.ende}`} className="field-ap" onBlur={(ev) => ev.target.value !== (e.ende?.slice(0, 5) ?? "") && listeSpeichern({ ende: ev.target.value || null })} />
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(240px,340px)]">
        <div className="min-w-0 space-y-4">
          <section aria-label="Ausgeführte Leistungen">
            <h3 className="mb-1.5 text-sekundaer font-semibold text-label3">Ausgeführte Leistungen · vorbefüllt aus den Einsätzen</h3>
            {e.leistungen.length === 0 && <p className="text-fliess text-label2">Keine Leistungen erfasst.</p>}
            <ul className="divide-y-[0.5px] divide-sep">
              {e.leistungen.map((l, i) => (
                <li key={i} className="py-2">
                  <div className="mb-1 flex items-center gap-2.5">
                    <span className="shrink-0 rounded-[6px] bg-fill px-1.5 py-0.5 text-center text-meta tabular-nums text-label2">{l.vorgangsnummer ?? (l.vorgang_id ? "Einsatz" : "Notiz")}</span>
                    <span className="min-w-0 flex-1 truncate text-sekundaer text-label2">{l.person}</span>
                    {offen && (
                      <button type="button" aria-label={`Leistung ${i + 1} entfernen`} onClick={() => listeSpeichern({ leistungen: e.leistungen.filter((_, j) => j !== i) })} className="rounded-md p-1 text-label3 hover:text-st-fehlt">
                        <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {offen ? (
                    <textarea
                      aria-label={`Leistung ${i + 1}`}
                      rows={2}
                      value={l.text}
                      onChange={(ev) => leistungAendern(i, { text: ev.target.value })}
                      onBlur={() => listeSpeichern({ leistungen: aktuell().leistungen })}
                      className="field-ap w-full"
                    />
                  ) : (
                    <p className="text-fliess text-label">{l.text}</p>
                  )}
                </li>
              ))}
            </ul>
            {offen && (
              <button type="button" onClick={() => listeSpeichern({ leistungen: [...e.leistungen, { text: "Neue Leistung" }] })} className="mt-1.5 inline-flex items-center gap-1.5 text-sekundaer font-medium text-label2 hover:text-label">
                <Plus size={13} strokeWidth={2} aria-hidden="true" /> Leistung hinzufügen
              </button>
            )}
          </section>

          <section aria-label="Behinderungen">
            {behinderungen.map((b) => (
              <div key={b.id} className="mb-2 rounded-[12px] bg-st-fehlt-bg px-4 py-3 text-st-fehlt">
                <p className="flex items-center gap-1.5 text-fliess font-semibold"><AlertTriangle size={15} strokeWidth={1.75} aria-hidden="true" />Behinderung · seit {datumKurz(b.beginn)}{b.ende && ` bis ${datumKurz(b.ende)}`}</p>
                <p className="mt-1 text-fliess text-label">{b.ursache}</p>
                {b.folgen && <p className="text-fliess text-label">Folgen: {b.folgen}</p>}
                {b.angezeigt_an && <p className="text-sekundaer text-label2">Angezeigt an {b.angezeigt_an}{b.angezeigt_am && ` am ${datumLang(b.angezeigt_am)}`}</p>}
                {darfBearbeiten && !b.ende && (
                  <button type="button" disabled={beenden.isPending} onClick={() => beenden.mutate(b)} className="btn-ap mt-2">Behinderung beenden</button>
                )}
              </div>
            ))}
            {darfBearbeiten && (
              <button type="button" onClick={() => setBehinderung(true)} className="inline-flex items-center gap-1.5 text-sekundaer font-medium text-label2 hover:text-label">
                <Plus size={13} strokeWidth={2} aria-hidden="true" /> Behinderung anlegen
              </button>
            )}
          </section>

          <section aria-label="Anordnungen und Besuche">
            <h3 className="mb-1.5 text-sekundaer font-semibold text-label3">Anordnungen und Besuche</h3>
            {offen ? (
              <textarea aria-label="Anordnungen und Besuche" rows={4} defaultValue={e.anordnungen ?? ""} key={`a${eintragId}`} onBlur={(ev) => ev.target.value !== (e.anordnungen ?? "") && listeSpeichern({ anordnungen: ev.target.value })} className="field-ap" />
            ) : (
              <p className="whitespace-pre-line text-fliess text-label">{e.anordnungen || "–"}</p>
            )}
          </section>

          {e.status === "abgeschlossen" && (
            <section aria-label="Nachträge">
              <h3 className="mb-1.5 text-sekundaer font-semibold text-label3">Nachträge</h3>
              <ul className="space-y-1.5">
                {e.nachtraege.map((n, i) => (
                  <li key={i} className="rounded-[10px] bg-fill px-3 py-2 text-fliess text-label">{n.text}<span className="block text-meta text-label3">{n.von} · {datumLang(n.am)}</span></li>
                ))}
              </ul>
              {darfBearbeiten && (
                <form className="mt-2 flex gap-2" onSubmit={(ev) => { ev.preventDefault(); if (nachtrag.trim()) nachtragMut.mutate(); }}>
                  <input aria-label="Nachtrag" value={nachtrag} onChange={(ev) => setNachtrag(ev.target.value)} placeholder="Nachtrag ergänzen (der Eintrag bleibt unverändert)" className="field-ap flex-1" />
                  <button type="submit" disabled={!nachtrag.trim() || nachtragMut.isPending} className="btn-ap">Nachtragen</button>
                </form>
              )}
            </section>
          )}

          {e.unterschrift && (
            <section aria-label="Unterschrift" className="rounded-[12px] bg-fill px-4 py-3">
              <p className="text-sekundaer font-semibold text-label3">Unterschrift</p>
              {e.unterschrift.bild_base64 && <img src={e.unterschrift.bild_base64} alt={`Unterschrift von ${e.unterschrift.name}`} className="mt-1 h-16 rounded bg-card" />}
              <p className="text-fliess text-label">{e.unterschrift.name} · {datumLang(e.unterschrift.am)}</p>
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <section aria-label="Fotos">
            <h3 className="mb-1.5 text-sekundaer font-semibold text-label3">Fotos · {e.foto_refs.length}</h3>
            {e.foto_refs.length === 0 ? (
              <p className="text-fliess text-label2">Keine Fotos.</p>
            ) : (
              <ul className="grid grid-cols-3 gap-1.5">
                {e.foto_refs.map((f) => (
                  <li key={`${f.quelle}-${f.id}`} className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[10px] bg-fill text-label3">
                    {f.url ? (
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="block h-full w-full">
                        <img src={f.vorschau_url ?? f.url} alt="Foto vom Bautag" className="h-full w-full object-cover" />
                      </a>
                    ) : (
                      <ImageIcon size={20} strokeWidth={1.5} aria-hidden="true" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-label="Personal">
            <h3 className="mb-1.5 text-sekundaer font-semibold text-label3">Personal</h3>
            <ul className="space-y-1.5">
              {e.personal.map((p, i) => (
                <li key={i} className="flex items-center gap-2 text-fliess">
                  <span className="min-w-0 flex-1 truncate"><span className="font-medium text-label">{p.name}</span>{p.rolle && <span className="text-label2"> · {p.rolle}</span>}{p.anzahl && p.anzahl > 1 && <span className="text-label2"> · {personenText(p.anzahl)}</span>}</span>
                  {offen && p.art === "frei" ? (
                    <>
                      <input aria-label={`Von ${p.name}`} type="time" value={p.von?.slice(0, 5) ?? ""} onChange={(ev) => personAendern(i, { von: ev.target.value })} onBlur={() => listeSpeichern({ personal: aktuell().personal })} className="field-ap w-24" />
                      <input aria-label={`Bis ${p.name}`} type="time" value={p.bis?.slice(0, 5) ?? ""} onChange={(ev) => personAendern(i, { bis: ev.target.value })} onBlur={() => listeSpeichern({ personal: aktuell().personal })} className="field-ap w-24" />
                    </>
                  ) : (
                    <span className="shrink-0 tabular-nums text-sekundaer text-label2">{p.von?.slice(0, 5)}{p.bis && `–${p.bis.slice(0, 5)}`}</span>
                  )}
                  {offen && (
                    <button type="button" aria-label={`${p.name} entfernen`} onClick={() => listeSpeichern({ personal: e.personal.filter((_, j) => j !== i) })} className="rounded-md p-1 text-label3 hover:text-st-fehlt"><Trash2 size={13} strokeWidth={1.75} aria-hidden="true" /></button>
                  )}
                </li>
              ))}
            </ul>
            {offen && (
              <button type="button" onClick={() => listeSpeichern({ personal: [...e.personal, { art: "frei", name: "Weitere Person", anzahl: 1 }] })} className="mt-1.5 inline-flex items-center gap-1.5 text-sekundaer font-medium text-label2 hover:text-label">
                <Plus size={13} strokeWidth={2} aria-hidden="true" /> Person hinzufügen
              </button>
            )}
          </section>
        </div>
      </div>

      {unterschrift && (
        <Sheet offen onClose={() => setUnterschrift(false)} titel="Unterschrift">
          <div className="p-4">
            <SignaturePad onCancel={() => setUnterschrift(false)} isSaving={unterschreiben.isPending} onSave={(blob, name) => unterschreiben.mutate({ blob, name })} />
          </div>
        </Sheet>
      )}
      {behinderung && (
        <BehinderungSheet
          projektId={projekt.id}
          vorbelegtBeginn={e.datum}
          onClose={() => setBehinderung(false)}
          onGespeichert={() => {
            void queryClient.invalidateQueries({ queryKey: key });
            void queryClient.invalidateQueries({ queryKey: ["projekt-bautagebuch", projekt.id], exact: true });
            void queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projekt.id] });
          }}
        />
      )}
    </Karte>
  );
}

/** Reiter "Bautagebuch": Tagesliste links, Eintrag rechts. Nach dem Abschluss sind die Felder gesperrt, es bleiben
 * nur Nachträge. */
export function BautagebuchReiter({ projekt }: { projekt: Projekt }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { hatRecht } = useAuth();
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const { data: liste, isLoading } = useQuery({ queryKey: ["projekt-bautagebuch", projekt.id], queryFn: () => projektAkteApi.bautagebuch(projekt.id) });
  const anlegen = useMutation({
    mutationFn: () => projektAkteApi.bautagebuchAnlegen(projekt.id, heuteIso()),
    onSuccess: (neu) => {
      setGewaehlt(neu.id);
      void queryClient.invalidateQueries({ queryKey: ["projekt-bautagebuch", projekt.id], exact: true });
    },
  });

  if (isLoading || !liste) return <SkeletonList count={4} />;

  const aktiv = gewaehlt ?? liste[0]?.id ?? null;
  const heuteVorhanden = liste.some((e) => e.datum === heuteIso());
  const gesamtPdf = async () => {
    if (liste.length === 0) return;
    const daten = liste.map((e) => e.datum).sort();
    try {
      const blob = await projektAkteApi.bautagebuchPdfZeitraum(projekt.id, daten[0], daten[daten.length - 1]);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.fehler("Das PDF konnte nicht erzeugt werden.");
    }
  };

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="mb-2 flex gap-2">
          {hatRecht("projekte", "bearbeiten") && (
            <button type="button" disabled={heuteVorhanden || anlegen.isPending} onClick={() => anlegen.mutate()} className="btn-ap-primary flex-1">
              <Plus size={14} strokeWidth={2.5} aria-hidden="true" /> Eintrag heute
            </button>
          )}
          <button type="button" onClick={() => void gesamtPdf()} aria-label="Gesamtes Bautagebuch als PDF" className="btn-ap-toolbar"><Download size={16} strokeWidth={1.75} aria-hidden="true" /></button>
        </div>
        {liste.length === 0 ? (
          <EmptyState icon={Cloud} text="Noch kein Eintrag. „Eintrag heute“ legt den Tag an und befüllt ihn aus den Einsätzen." />
        ) : (
          <ul aria-label="Bautage" className="space-y-1">
            {liste.map((t) => {
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-current={t.id === aktiv ? "true" : undefined}
                    onClick={() => setGewaehlt(t.id)}
                    className={`flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left ${t.id === aktiv ? "bg-acc-soft" : "hover:bg-fill"}`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-fill text-label2"><WetterIcon lage={t.wetter?.lage} icon={t.wetter?.icon} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-fliess font-semibold text-label">{wochentagKurz(t.datum)}</span>
                      <span className="block truncate text-sekundaer text-label2">{t.wetter?.temperatur != null ? `${t.wetter.temperatur} °C · ` : ""}{personenText(t.personen_anzahl)}</span>
                      {t.hat_behinderung && <span className="block text-sekundaer font-semibold text-st-fehlt">Behinderung</span>}
                    </span>
                    <span className="shrink-0 text-sekundaer text-label2">{t.status === "entwurf" ? "offen" : <Check size={15} strokeWidth={2} aria-label="abgeschlossen" />}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {aktiv ? (
        <EintragDetail key={aktiv} projekt={projekt} eintragId={aktiv} darfAbschliessen={hatRecht("projekte", "bautagebuch_abschliessen")} darfBearbeiten={hatRecht("projekte", "bearbeiten")} />
      ) : (
        <Karte><p className="text-fliess text-label2">Wähle einen Tag oder lege den heutigen Eintrag an.</p></Karte>
      )}
    </div>
  );
}
