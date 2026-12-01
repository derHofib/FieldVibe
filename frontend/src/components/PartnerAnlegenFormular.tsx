import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { partnerApi } from "../api/endpoints";
import type { Partner } from "../types";

/** Von der Feld-Partnerliste und der Office-Partnerliste gemeinsam genutzt. */
const LABEL = "mb-1 block text-sekundaer font-medium text-label2";

export function PartnerAnlegenFormular({
  onAngelegt,
  onAbbrechen,
}: {
  onAngelegt: (p: Partner) => void;
  onAbbrechen?: () => void;
}) {
  const uid = useId();
  const queryClient = useQueryClient();
  const [nameFehler, setNameFehler] = useState<string | null>(null);
  const [neuerPartner, setNeuerPartner] = useState({
    name: "",
    gewerk: "",
    telefon: "",
    email: "",
    strasse: "",
    plz: "",
    ort: "",
    notiz: "",
  });

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () => {
      const adresse =
        neuerPartner.strasse || neuerPartner.plz || neuerPartner.ort
          ? {
              strasse: neuerPartner.strasse || undefined,
              plz: neuerPartner.plz || undefined,
              ort: neuerPartner.ort || undefined,
            }
          : undefined;
      return partnerApi.create({
        name: neuerPartner.name,
        gewerk: neuerPartner.gewerk || undefined,
        telefon: neuerPartner.telefon || undefined,
        email: neuerPartner.email || undefined,
        adresse,
        notiz: neuerPartner.notiz || undefined,
      });
    },
    onSuccess: (p) => {
      queryClient.invalidateQueries({ queryKey: ["partner"] });
      onAngelegt(p);
    },
  });

  const setze = (teil: Partial<typeof neuerPartner>) => setNeuerPartner({ ...neuerPartner, ...teil });

  return (
    <form
      noValidate
      className="space-y-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!neuerPartner.name.trim()) {
          setNameFehler("Bitte einen Firmennamen eingeben.");
          return;
        }
        setNameFehler(null);
        createMutation.mutate();
      }}
    >
      <div>
        <label htmlFor={`${uid}-0`} className={LABEL}>
          Firmenname <span aria-hidden="true" className="text-st-fehlt">*</span>
        </label>
        <input
          id={`${uid}-0`}
          autoFocus
          aria-invalid={!!nameFehler}
          aria-describedby={nameFehler ? `${uid}-name-fehler` : undefined}
          value={neuerPartner.name}
          onChange={(e) => setze({ name: e.target.value })}
          className="field-ap"
        />
        {nameFehler && (
          <p id={`${uid}-name-fehler`} role="alert" className="mt-1 text-sekundaer text-st-fehlt">
            {nameFehler}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${uid}-1`} className={LABEL}>Gewerk / was die Firma macht</label>
        <input
          id={`${uid}-1`}
          value={neuerPartner.gewerk}
          onChange={(e) => setze({ gewerk: e.target.value })}
          placeholder="z.B. Elektroinstallation, Trockenbau, Gerüstbau"
          className="field-ap"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${uid}-2`} className={LABEL}>Telefon</label>
          <input id={`${uid}-2`} value={neuerPartner.telefon} onChange={(e) => setze({ telefon: e.target.value })} className="field-ap" />
        </div>
        <div>
          <label htmlFor={`${uid}-3`} className={LABEL}>E-Mail</label>
          <input id={`${uid}-3`} type="email" value={neuerPartner.email} onChange={(e) => setze({ email: e.target.value })} className="field-ap" />
        </div>
      </div>
      <div>
        <label htmlFor={`${uid}-4`} className={LABEL}>Straße + Hausnr.</label>
        <input id={`${uid}-4`} value={neuerPartner.strasse} onChange={(e) => setze({ strasse: e.target.value })} className="field-ap" />
      </div>
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <div>
          <label htmlFor={`${uid}-5`} className={LABEL}>PLZ</label>
          <input id={`${uid}-5`} value={neuerPartner.plz} onChange={(e) => setze({ plz: e.target.value })} className="field-ap" />
        </div>
        <div>
          <label htmlFor={`${uid}-6`} className={LABEL}>Ort</label>
          <input id={`${uid}-6`} value={neuerPartner.ort} onChange={(e) => setze({ ort: e.target.value })} className="field-ap" />
        </div>
      </div>
      <div>
        <label htmlFor={`${uid}-7`} className={LABEL}>Notiz</label>
        <textarea id={`${uid}-7`} rows={2} value={neuerPartner.notiz} onChange={(e) => setze({ notiz: e.target.value })} className="field-ap" />
      </div>
      <p className="text-sekundaer text-label2">
        Ansprechpartner und Nachweise (Freistellungsbescheinigung, Haftpflicht, ...) können
        anschließend auf der Partner-Detailseite hinterlegt werden.
      </p>
      <div className="flex justify-end gap-2">
        {onAbbrechen && (
          <button type="button" onClick={onAbbrechen} className="btn-ap px-3 py-2 text-sekundaer font-semibold">
            Abbrechen
          </button>
        )}
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="btn-ap-primary px-4 py-2 text-sekundaer font-semibold disabled:opacity-50"
        >
          {createMutation.isPending ? "Legt an…" : "Partner anlegen"}
        </button>
      </div>
    </form>
  );
}
