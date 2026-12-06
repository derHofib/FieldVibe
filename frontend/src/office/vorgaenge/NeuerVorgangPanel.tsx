import { useSearchParams } from "react-router-dom";

import { NewVorgangPage } from "../../pages/feld/NewVorgangPage";
import { OfficeAuftraegePage } from "../auftraege/OfficeAuftraegePage";

/** "Neuer Auftrag" (bzw. mit `auftrag_id` "Neuer Einsatz") als Seitenpanel über der Auftragsliste; das Backend legt den
 * Auftrag beim Anlegen des ersten Einsatzes selbst an. Mit Vorbelegung per URL (?kunde_id=…) bleibt der Hintergrund
 * leer: die Liste würde diese Parameter als alte Filter umrechnen und aus der URL entfernen. */
export function NeuerVorgangPanel() {
  const [params] = useSearchParams();
  return (
    <>
      {params.toString() === "" && <OfficeAuftraegePage />}
      <NewVorgangPage />
    </>
  );
}
