import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";

import { ApiError } from "../../api/client";
import { angeboteApi, rechnungenApi } from "../../api/endpoints";
import type {
  Angebot,
  AngebotMwstSatz,
  AngebotPositionstyp,
  Leistungsort,
  Rechnung,
  RechnungSteuerFelder,
} from "../../types";
import { verschiebe, zeilenAusAngebot, zeilenAusRechnung, type BelegArt, type BelegZeile } from "./belegZeilen";

export interface NeuePosition {
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
  zeilentyp?: "position" | "titel";
  ebene?: 1 | 2;
  // Nur Angebot.
  artikelnummer?: string;
  positionstyp?: AngebotPositionstyp;
  einzelpreis_lohn?: string;
  einzelpreis_material?: string;
  // Nur Rechnung; ohne Angabe gilt die Vorbelegung des Belegs.
  steuer?: Partial<RechnungSteuerFelder>;
}

export interface PositionsPatch {
  beschreibung?: string;
  menge?: string;
  einheit?: string;
  einzelpreis?: string;
  ebene?: 1 | 2;
}

export interface KopfPatch {
  kunden_referenz?: string | null;
  leistungsort?: Leistungsort | null;
  leistungsdatum?: string;
  faellig_am?: string;
  gueltig_bis?: string;
  mwst_satz?: AngebotMwstSatz;
}

interface UndoSchritt {
  text: string;
  rueckgaengig: () => Promise<unknown>;
}

type Beleg = Rechnung | Angebot;

/** Daten und Schreibwege des Beleg-Editors. Jede Änderung geht sofort an den
 * Server (der Entwurf speichert laufend); die Aufrufe laufen nacheinander, damit
 * eine spätere Antwort nie von einer früheren überschrieben wird. Zu jeder
 * Änderung wird der Gegenschritt für „Rückgängig“ gemerkt. */
export function useBelegEditor(art: BelegArt, id: string | undefined) {
  const queryClient = useQueryClient();
  const schluessel = useMemo(() => [art, id] as const, [art, id]);
  const abfrage = useQuery<Beleg>({
    queryKey: schluessel,
    queryFn: () => (art === "rechnung" ? rechnungenApi.get(id!) : angeboteApi.get(id!)),
    enabled: !!id,
    retry: false,
  });
  const beleg = abfrage.data;
  const zeilen: BelegZeile[] = useMemo(
    () => (!beleg ? [] : art === "rechnung" ? zeilenAusRechnung(beleg as Rechnung) : zeilenAusAngebot(beleg as Angebot)),
    [art, beleg],
  );

  const [laufend, setLaufend] = useState(0);
  const [gespeichertUm, setGespeichertUm] = useState<Date | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [undoStapel, setUndoStapel] = useState<UndoSchritt[]>([]);
  const kette = useRef<Promise<unknown>>(Promise.resolve());

  const aktuell = useCallback(() => queryClient.getQueryData<Beleg>(schluessel), [queryClient, schluessel]);

  const ausfuehren = useCallback(
    <T extends Beleg>(fn: () => Promise<T>): Promise<T> => {
      const lauf = kette.current.catch(() => undefined).then(async () => {
        setLaufend((n) => n + 1);
        setFehler(null);
        try {
          const neu = await fn();
          queryClient.setQueryData(schluessel, neu);
          queryClient.invalidateQueries({ queryKey: [art === "rechnung" ? "rechnungen" : "angebote"] });
          if (art === "rechnung") queryClient.invalidateQueries({ queryKey: ["rechnung-pruefung", id] });
          setGespeichertUm(new Date());
          return neu;
        } catch (e) {
          setFehler(e instanceof ApiError ? e.message : "Speichern fehlgeschlagen");
          throw e;
        } finally {
          setLaufend((n) => n - 1);
        }
      });
      kette.current = lauf;
      return lauf;
    },
    [art, id, queryClient, schluessel],
  );

  const merken = (schritt: UndoSchritt) => setUndoStapel((s) => [...s.slice(-49), schritt]);

  const neuOrdnenRoh = useCallback(
    (ids: string[]) =>
      ausfuehren<Beleg>(() =>
        art === "rechnung" ? rechnungenApi.positionenNeuOrdnen(id!, ids) : angeboteApi.positionenNeuOrdnen(id!, ids),
      ),
    [art, id, ausfuehren],
  );

  const patchRoh = useCallback(
    (positionId: string, patch: PositionsPatch & Partial<RechnungSteuerFelder>) =>
      ausfuehren<Beleg>(() =>
        art === "rechnung"
          ? rechnungenApi.updatePosition(id!, positionId, patch)
          : angeboteApi.updatePosition(id!, positionId, patch),
      ),
    [art, id, ausfuehren],
  );

  const loeschenRoh = useCallback(
    (positionId: string) =>
      ausfuehren<Beleg>(() =>
        art === "rechnung" ? rechnungenApi.removePosition(id!, positionId) : angeboteApi.removePosition(id!, positionId),
      ),
    [art, id, ausfuehren],
  );

  /** Legt an und setzt die neue Zeile an die gewünschte Stelle: nach `nachId`,
   * sonst vor die erste Abzugszeile (die gehören ans Ende des Belegs). */
  const hinzufuegenRoh = useCallback(
    async (neu: NeuePosition, nachId?: string): Promise<string | null> => {
      const vorher = new Set((aktuell()?.positionen ?? []).map((p) => p.id));
      const titel = neu.zeilentyp === "titel";
      const ergebnis = await ausfuehren<Beleg>(() =>
        art === "rechnung"
          ? rechnungenApi.addPosition(id!, {
              beschreibung: neu.beschreibung,
              menge: neu.menge,
              einheit: neu.einheit,
              einzelpreis: neu.einzelpreis,
              zeilentyp: neu.zeilentyp,
              ebene: neu.ebene,
              ...(titel ? {} : neu.steuer),
            })
          : angeboteApi.addPosition(id!, {
              beschreibung: neu.beschreibung,
              menge: neu.menge,
              einheit: neu.einheit,
              einzelpreis: neu.einzelpreis,
              zeilentyp: neu.zeilentyp,
              ebene: neu.ebene,
              artikelnummer: neu.artikelnummer,
              positionstyp: neu.positionstyp,
              einzelpreis_lohn: neu.einzelpreis_lohn,
              einzelpreis_material: neu.einzelpreis_material,
            }),
      );
      const neuePosition = ergebnis.positionen.find((p) => !vorher.has(p.id));
      if (!neuePosition) return null;
      const ids = ergebnis.positionen.map((p) => p.id).filter((pid) => pid !== neuePosition.id);
      let ziel = ids.length;
      if (nachId) {
        const i = ids.indexOf(nachId);
        if (i >= 0) ziel = i + 1;
      } else if (art === "rechnung") {
        const ersterAbzug = (ergebnis as Rechnung).positionen.findIndex((p) => !!p.abschlag_rechnung_id);
        if (ersterAbzug >= 0) ziel = ids.indexOf((ergebnis as Rechnung).positionen[ersterAbzug].id);
      }
      if (ziel < ids.length) {
        ids.splice(ziel, 0, neuePosition.id);
        await neuOrdnenRoh(ids);
      }
      return neuePosition.id;
    },
    [art, id, aktuell, ausfuehren, neuOrdnenRoh],
  );

  const hinzufuegen = useCallback(
    async (neu: NeuePosition, nachId?: string) => {
      const neueId = await hinzufuegenRoh(neu, nachId);
      if (neueId) merken({ text: `„${neu.beschreibung}“ hinzugefügt`, rueckgaengig: () => loeschenRoh(neueId) });
      return neueId;
    },
    [hinzufuegenRoh, loeschenRoh],
  );

  const aendern = useCallback(
    async (zeile: BelegZeile, patch: PositionsPatch) => {
      const alt: PositionsPatch = {};
      for (const feld of Object.keys(patch) as (keyof PositionsPatch)[]) {
        if (feld === "ebene") alt.ebene = zeile.ebene;
        else alt[feld] = zeile[feld];
      }
      await patchRoh(zeile.id, patch);
      merken({ text: "Änderung", rueckgaengig: () => patchRoh(zeile.id, alt) });
    },
    [patchRoh],
  );

  const steuerAendern = useCallback(
    async (zeile: BelegZeile, felder: RechnungSteuerFelder) => {
      const p = zeile.rechnungPosition;
      await patchRoh(zeile.id, felder);
      if (p?.steuer_kategorie && p.steuer_satz !== undefined) {
        const alt: RechnungSteuerFelder = {
          steuer_kategorie: p.steuer_kategorie,
          steuer_satz: p.steuer_satz,
          steuer_grund: p.steuer_grund ?? null,
          steuer_grund_text: p.steuer_grund_text ?? null,
        };
        merken({ text: "Steuer geändert", rueckgaengig: () => patchRoh(zeile.id, alt) });
      }
    },
    [patchRoh],
  );

  const neuOrdnen = useCallback(
    async (ids: string[]) => {
      const alt = (aktuell()?.positionen ?? []).map((p) => p.id);
      await neuOrdnenRoh(ids);
      merken({ text: "Reihenfolge", rueckgaengig: () => neuOrdnenRoh(alt) });
    },
    [aktuell, neuOrdnenRoh],
  );

  const verschieben = useCallback(
    (zeile: BelegZeile, richtung: -1 | 1) => {
      const ids = (aktuell()?.positionen ?? []).map((p) => p.id);
      const i = ids.indexOf(zeile.id);
      const ziel = i + richtung;
      if (i < 0 || ziel < 0 || ziel >= ids.length) return Promise.resolve();
      return neuOrdnen(verschiebe(ids, i, ziel));
    },
    [aktuell, neuOrdnen],
  );

  const ziehen = useCallback(
    (zeileId: string, zielId: string) => {
      const ids = (aktuell()?.positionen ?? []).map((p) => p.id);
      return neuOrdnen(verschiebe(ids, ids.indexOf(zeileId), ids.indexOf(zielId)));
    },
    [aktuell, neuOrdnen],
  );

  const loeschen = useCallback(
    async (zeile: BelegZeile) => {
      const ids = (aktuell()?.positionen ?? []).map((p) => p.id);
      const index = ids.indexOf(zeile.id);
      await loeschenRoh(zeile.id);
      // Übernommene Positionen und Abzüge geben beim Löschen Sperren bzw. die
      // Anrechnung frei; ein Wiederanlegen als freie Zeile wäre etwas anderes.
      const frei = zeile.typ === "titel" || (zeile.typ === "position" && zeile.mengeAenderbar);
      if (!frei) return;
      const p = zeile.rechnungPosition;
      const a = zeile.angebotPosition;
      const neu: NeuePosition = {
        beschreibung: zeile.beschreibung,
        menge: zeile.menge,
        einheit: zeile.einheit,
        einzelpreis: zeile.einzelpreis,
        zeilentyp: zeile.typ === "titel" ? "titel" : "position",
        ebene: zeile.ebene,
        artikelnummer: a?.artikelnummer ?? undefined,
        positionstyp: a?.positionstyp,
        einzelpreis_lohn: a?.einzelpreis_lohn ?? undefined,
        einzelpreis_material: a?.einzelpreis_material ?? undefined,
        steuer:
          p?.steuer_kategorie && p.steuer_satz !== undefined
            ? {
                steuer_kategorie: p.steuer_kategorie,
                steuer_satz: p.steuer_satz,
                steuer_grund: p.steuer_grund ?? null,
                steuer_grund_text: p.steuer_grund_text ?? null,
              }
            : undefined,
      };
      merken({
        text: `„${zeile.beschreibung}“ gelöscht`,
        rueckgaengig: () => hinzufuegenRoh(neu, index > 0 ? ids[index - 1] : undefined),
      });
    },
    [aktuell, loeschenRoh, hinzufuegenRoh],
  );

  const kopfAendern = useCallback(
    (patch: KopfPatch) =>
      ausfuehren<Beleg>(() => {
        if (art === "rechnung") {
          const { gueltig_bis: _g, mwst_satz: _m, ...rest } = patch;
          return rechnungenApi.updateKopf(id!, rest);
        }
        const { leistungsdatum: _l, faellig_am: _f, ...rest } = patch;
        return angeboteApi.update(id!, rest);
      }),
    [art, id, ausfuehren],
  );

  const rueckgaengig = useCallback(async () => {
    const schritt = undoStapel[undoStapel.length - 1];
    if (!schritt) return;
    setUndoStapel((s) => s.slice(0, -1));
    try {
      await schritt.rueckgaengig();
    } catch {
      // Fehlertext steht bereits in `fehler`.
    }
  }, [undoStapel]);

  const ersetzen = useCallback((neu: Beleg) => queryClient.setQueryData(schluessel, neu), [queryClient, schluessel]);

  return {
    abfrage,
    beleg,
    zeilen,
    speichert: laufend > 0,
    gespeichertUm,
    fehler,
    kannRueckgaengig: undoStapel.length > 0,
    rueckgaengig,
    hinzufuegen,
    aendern,
    steuerAendern,
    loeschen,
    verschieben,
    ziehen,
    kopfAendern,
    ersetzen,
  };
}
