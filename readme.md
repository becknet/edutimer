# EduTimer – Zeiterfassung für Lehrpersonen

EduTimer ist eine Web-App zur lokalen Zeiterfassung für Lehrpersonen der Berufsbildung im Kanton Basel-Landschaft. Die App speichert Buchungen und Einstellungen im Browser und kann nach dem ersten Online-Aufruf offline verwendet werden.

[EduTimer öffnen](https://becknet.github.io/edutimer/)

## Arbeitszeit erfassen

1. Gib unter **Konfiguration** die Jahresarbeitszeit, den Anstellungsgrad, dein Alter und den Zeitraum ein. Speichere die Einstellungen.
2. Wähle in der **Tagesansicht** das Datum im Kalender oder blättere mit den Pfeilen. Der Wochentag steht im Datumsfeld, zum Beispiel **MO, 07.12.2026**.
3. Erfasse unter **Neuer Eintrag** die Dauer, die Kategorie und bei Bedarf eine Bemerkung. Die Tagesansicht zeigt auch die Summen für Tag, Woche und Monat.
4. Unter **Statistik** findest du die Soll- und Ist-Stunden für A+B, C+D+E und aktive Zusatzfunktionen. **IST nach Kategorie** zeigt auch die Zeiten aus früheren Kategorien.

### Wiederkehrende Buchungen

Schalte in **Neuer Eintrag** die Option **Wiederholen** ein. Wähle **Täglich**, **Wöchentlich**, **Alle zwei Wochen** oder **Monatlich** und gib ein Enddatum ein. EduTimer legt ab dem gewählten Tag bis einschliesslich Enddatum einzelne Buchungen an, die du einzeln bearbeiten kannst. Monatliche Termine fallen in kürzeren Monaten auf den Monatsletzten.

## Zusatzressourcen

Aktiviere die gewünschte Funktion unter **Konfiguration → Zusatzressourcen**. Stelle den Wert mit dem Regler ein oder gib ihn direkt ins Zahlenfeld ein. Wähle bei mindestens einer aktiven Funktion mit positivem Wert die Anzahl Pflichtlektionen bei 100 % und speichere.

| Funktion | Eingabe |
|---|---|
| Fachbereichsleitung | 0 bis 2 Jahreslektionen in 0,01er-Schritten |
| Klassenlehrerfunktion | Anzahl Klassen. Pro Klasse zählen 0,5 Jahreslektionen. |
| Q-Team | 0 bis 1 Jahreslektion in 0,1er-Schritten |
| PICTS | 0 bis 5 ganze Jahreslektionen |
| Modulverantwortung | Anzahl Modulverantwortungen. Pro Modulverantwortung zählen 0,1 Jahreslektionen. |

Eine aktive Funktion mit positivem Wert erhält eine eigene Kategorie. Ihr Soll wird vom persönlichen Arbeitssoll abgezogen. Das verbleibende Soll wird zu 87,4 % auf A+B und zu 12,6 % auf C+D+E verteilt. Buchungen aus der früheren Sammelkategorie «EA – Spezialfunktionen» bleiben sichtbar und bearbeitbar.

### Frühere Buchungen übernehmen

Du kannst frühere Buchungen in **PICTS**, **Fachbereichsleitung** oder **Q-Team** übernehmen. Aktiviere die gewünschte Funktion, gib einen positiven Wert ein und speichere die Konfiguration. Wähle unter **Frühere Buchungen übernehmen** die Zielfunktion und deine bisherige Kategorie. Nach einem CSV-Import kannst du den früheren Kategoriecode auch direkt aus den Buchungen auswählen.

Prüfe die angezeigte Anzahl und bestätige **Buchungen übernehmen**. Danach zählen die Stunden zum Ist der Zielfunktion. Datum, Dauer und Bemerkungen bleiben erhalten. Steht die leere Kategorie noch unter **Bestehende eigene Kategorien**, kannst du sie anschliessend löschen.

## Daten sichern und wiederherstellen

- Unter **Konfiguration → Datensicherung (JSON)** kannst du alle Buchungen, die Konfiguration mit den Zusatzressourcen und die Kategorien einzeln oder gemeinsam sichern.
- Beim Wiederherstellen zeigt die App vor der Bestätigung, welche Bereiche die Datei enthält. Enthaltene Buchungen und Einstellungen ersetzen die bisherigen Daten. Kategorien werden nach Code ergänzt oder aktualisiert.
- CSV exportiert alle Buchungen mit ID, Datum, Dauer, Kategoriecode und Bemerkung. Der CSV-Import fügt Buchungen hinzu. Dieselbe CSV-Datei erneut zu importieren erzeugt Mehrfacheinträge. Für eine vollständige Sicherung und für Bemerkungen mit Semikolons oder Zeilenumbrüchen nutze JSON.
- **Alle Einträge löschen** entfernt die Buchungen. **Datenbank zurücksetzen** entfernt auch die Einstellungen und die eigenen Kategorien.

## Installation und lokale Nutzung

- Auf iPhone und iPad öffnest du EduTimer in Safari und wählst **Teilen → Zum Home-Bildschirm**.
- Auf Android öffnest du EduTimer in Chrome und wählst im Menü **Zum Startbildschirm hinzufügen**.
- Für die lokale Entwicklung stelle den Projektordner unter dem Pfad `/edutimer/` über einen lokalen Webserver bereit. Bei einem Server auf Port 8080 erreichst du die App unter `http://localhost:8080/edutimer/`. Manifest und Service Worker verwenden diesen Pfad.

## Technik und Datenschutz

EduTimer verwendet HTML, CSS, Vanilla JavaScript, Bootstrap 5, Bootstrap Icons, IndexedDB und einen Service Worker. Buchungen, Einstellungen und Kategorien werden lokal im Browser gespeichert. Die App lädt Bootstrap und Bootstrap Icons von einem CDN und verwendet Google Analytics zur Messung von Seitenaufrufen und App-Starts. JSON- und CSV-Dateien werden lokal erstellt.

Der Autor lehnt die Haftung für Datenverluste ab.

## Lizenz

MIT License – frei nutzbar und anpassbar.
