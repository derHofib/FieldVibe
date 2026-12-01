import { useSearchParams } from "react-router-dom";

import { NewVorgangPage } from "../../pages/feld/NewVorgangPage";
import { OfficeVorgaengePage } from "./OfficeVorgaengePage";

/** "Neuer Vorgang" als Seitenpanel über der Vorgangsliste. Mit Vorbelegung per URL (?kunde_id=…) bleibt der
 * Hintergrund leer: die Vorgangsliste würde diese Parameter als alte Filter umrechnen und aus der URL entfernen. */
export function NeuerVorgangPanel() {
  const [params] = useSearchParams();
  return (
    <>
      {params.toString() === "" && <OfficeVorgaengePage />}
      <NewVorgangPage />
    </>
  );
}
