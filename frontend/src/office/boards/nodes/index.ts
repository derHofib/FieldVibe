import type { NodeTypes } from "@xyflow/react";

import { AnlagenPinNode } from "./AnlagenPinNode";
import { AuftragKarteNode } from "./AuftragKarteNode";
import { BildNode } from "./BildNode";
import { ChecklisteNode } from "./ChecklisteNode";
import { DateiAnhangNode } from "./DateiAnhangNode";
import { FormNode } from "./FormNode";
import { GrundrissNode } from "./GrundrissNode";
import { KanbanKarteNode } from "./KanbanKarteNode";
import { KlebezettelNode } from "./KlebezettelNode";
import { ProjektDateiNode } from "./ProjektDateiNode";
import { ProzessEntscheidungNode } from "./ProzessEntscheidungNode";
import { ProzessSchrittNode } from "./ProzessSchrittNode";
import { RahmenNode } from "./RahmenNode";
import { StickerNode } from "./StickerNode";
import { TextNode } from "./TextNode";
import { VorgangKarteNode } from "./VorgangKarteNode";

export const BOARD_NODE_TYPES: NodeTypes = {
  klebezettel: KlebezettelNode,
  form: FormNode,
  text: TextNode,
  rahmen: RahmenNode,
  bild: BildNode,
  vorgang_karte: VorgangKarteNode,
  anlagen_pin: AnlagenPinNode,
  prozess_schritt: ProzessSchrittNode,
  prozess_entscheidung: ProzessEntscheidungNode,
  grundriss: GrundrissNode,
  checkliste: ChecklisteNode,
  datei_anhang: DateiAnhangNode,
  sticker: StickerNode,
  auftragKarte: AuftragKarteNode,
  kanbanKarte: KanbanKarteNode,
  projektDatei: ProjektDateiNode,
};
