# Begriffsverzeichnis (UI-Vokabular)

Ein Begriff pro Sache -- in Beschriftungen, Seitentiteln, Buttons und
Fehlermeldungen. Bezeichner im Code und URLs bleiben unverändert
(`/feed`, `vorgaenge`, `geschaeft` usw.), umbenannt wird nur, was Nutzer sehen.

| Begriff in der UI | Bedeutung | Nicht verwenden / Hinweis |
|---|---|---|
| Einsatz / Einsätze | Ein Arbeitsschritt im Auftrag (technisch Vorgang, Nummer V-…; Titel, Status, Chat, Zeit). Jeder Einsatz gehört zu genau einem Auftrag | "Vorgang", "Ticket", "Feed" als Tab-Name |
| Auftrag / Aufträge | Die zentrale Akte mit Nummer A-…, die alle Einsätze, Dokumente und den Verlauf bündelt (Office `/auftraege`) | "Vorgang" |
| Dauerauftrag / Dauer-Aufträge | Wiederkehrender Auftrag, der je Fälligkeit einen Auftrag mit Einsatz erzeugt | bleibt, ist ein eigener Begriff |
| Arbeitszeit | Erfasste Zeiten (Seite `/statistik`, Menüpunkt, CSV-Export) | "Zeiterfassung" in sichtbaren Texten |
| Kunden, Material, Rechnungen | Eigene Seiten (`GeschaeftPage` entfällt, BACKLOG 7 damit erledigt) | "Geschäft" |
| Anlage | Betriebsmittel beim Kunden | |
| Standort | Site eines Kunden; bei Hausverwaltungen als "Liegenschaft" beschriftet | |
| Kontakt vor Ort | Person beim Kunden des Kunden (Mieter, Eigentümer, Bauherr, Hausmeister) an Projekt, Auftrag oder Vorgang; kein eigener Kunde, keine Rechnung, kein Portalzugang | "Endkunde" (meint im Kundenportal unseren Kunden) |
| Projekt | Akte der Projektleitung mit Phase, Projektleitung, Team, Boards mit Aufgaben, zugeordneten Aufträgen, Dateien (Planstände), Budget und Bautagebuch | |
| Bautagebuch | Tageseintrag je Projekt (Wetter, Personal, Leistungen, Fotos, Behinderungen); Entwurf, dann abgeschlossen und unterschrieben, danach nur Nachträge | "Baubericht" |
| Mandant | Tenant (Betrieb, der FieldVibe nutzt) | |
| Mangel | Defekt, der zu Angebot und Rechnung führt | |
| Telefonat | Erfasstes Gespräch (Richtung, Partner, Dauer, Ergebnis, Notiz) am Einsatz oder Kunden, optional mit Rückruf | "Anruf", "Telefonnotiz" |

Das Kundenportal spricht Endkunden an und zeigt "Ihre Aufträge"; Einsätze
erscheinen dort nur als Termine, nicht als interne Arbeitsschritte.
