import { createContext } from "react";

/** Projekt, in dessen Akte das Whiteboard eingebettet ist (null = freies Board). Die Projekt-Knoten
 * (Auftrag, Kanban-Karte, Projektdatei) brauchen es für ihre Auswahllisten. */
export const BoardProjektKontext = createContext<string | null>(null);
