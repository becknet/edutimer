# AGENTS.md

## Zweck
Dieses Dokument ist die operative Referenz für Agenten, die an EduTimer arbeiten.
Massgeblich sind `script/script.js`, `index.html`, `sw.js` und `manifest.json`.

## Projektprofil
- EduTimer ist eine rein clientseitige PWA zur Zeiterfassung für Lehrpersonen.
- Kein Backend, keine Authentifizierung, keine Cloud-Synchronisation.
- Datenhaltung vollständig lokal im Browser (IndexedDB).
- Offline-Nutzung über Service Worker Cache.
- UI basiert auf statischem HTML + Bootstrap 5 + Bootstrap Icons (CDN).

## Laufzeitarchitektur
- Einstieg über `index.html`.
- Gesamte Logik in `script/script.js`.
- Styles primär Bootstrap, ergänzt durch `css/style.css`.
- PWA-Metadaten in `manifest.json`.
- Offline-Cache in `sw.js`.

## IndexedDB-Vertrag
- DB-Name: `TimeTrackerDB`
- DB-Version: `2`
- Stores
  - `config` (keyPath `id`)
  - `entries` (keyPath `id`, autoIncrement, Index `by_date` auf `date`)
  - `categories` (keyPath `id`, autoIncrement)

### Datenschema `config`
- `id: number` (immer `1`)
- `yearHours: number`
- `employment: number` (Prozent 0..100)
- `age: number`
- `start: string` (`YYYY-MM-DD`)
- `end: string` (`YYYY-MM-DD`)
- `fullTimeLessons?: number | null` (22, 23, 24 oder 26 Pflichtlektionen bei 100 %)
- `resources?: Record<string, { enabled: boolean, value: number }>` (Schlüssel ist der feste Kategoriecode. `value` speichert die Eingabeeinheit aus der Tabelle unten.)
- Ältere Datensätze ohne diese Felder laden mit deaktivierten Zusatzfunktionen. Die Store-Struktur bleibt bei DB-Version 2.

### Datenschema `entries`
- `id: number`
- `date: string` (`YYYY-MM-DD`)
- `minutes: number`
- `category: string` (Kategoriecode)
- `note: string`

### Datenschema `categories`
- `id: number`
- `code: string`
- `name: string`

## Kategorienlogik
- Default-Codes sind `A`, `B`, `C`, `D`, `E`.
- Default-Kategorien werden bei leerem Category-Store automatisch erzeugt.
- Default-Kategorien sind in der Config-Liste nicht löschbar.
- «Bestehende eigene Kategorien» erscheint, wenn eigene Kategorien vorhanden sind. Die Konfiguration erlaubt das Löschen leerer eigener Kategorien.
- Kategoriecodes müssen eindeutig sein.
- Der frühere Sammelcode `EA` ist für Altbuchungen reserviert. Neue Einträge verwenden die passenden Zusatzkategorien. Bestehende oder importierte EA-Einträge bleiben bearbeitbar und erscheinen für den gewählten Zeitraum unter «IST nach Kategorie».
- Zusatzkategorien werden aus `config.resources` abgeleitet. Ihre Codes sind reserviert und stehen auch in `entries.category` und in CSV-Dateien.
- Eine Funktion ist für neue Einträge wählbar, wenn sie aktiviert ist und ihr gespeicherter Wert grösser als 0 ist. Bei Deaktivierung oder Wert 0 bleiben frühere Einträge bearbeitbar und erscheinen für den gewählten Zeitraum unter «IST nach Kategorie». Die Reaktivierung verwendet denselben Code.
- «Frühere Buchungen übernehmen» ist immer in der Konfiguration sichtbar. Als Quellen stehen gespeicherte eigene Kategorien und eigene Kategoriecodes aus Buchungen zur Verfügung, etwa nach einem CSV-Import. Die Standardcodes, `EA` und die festen Zusatzcodes bleiben für ihre jeweiligen Aufgaben reserviert.
- Die Übernahme unterstützt `EA-PICTS`, `EA-FBL` und `EA-QTEAM` als Ziele, sobald die jeweilige Funktion aktiviert und mit einem positiven Wert gespeichert ist. Die App zeigt Ziel und Anzahl der betroffenen Buchungen vor der Bestätigung. Eine IndexedDB-Transaktion ändert nur den Kategoriecode und prüft zuvor, ob die Buchungen und die Konfiguration noch der Auswahl entsprechen.

## Zusatzressourcen

| Funktion | Kategoriecode | Eingabe | Jahreslektionen |
|---|---|---|---|
| Fachbereichsleitung | `EA-FBL` | 0 bis 2 in 0,01er-Schritten | Eingegebener Wert |
| Klassenlehrerfunktion | `EA-KLF` | Ganze Anzahl Klassen ab 0 | Anzahl × 0,5 |
| Q-Team | `EA-QTEAM` | 0 bis 1 in 0,1er-Schritten | Eingegebener Wert |
| PICTS | `EA-PICTS` | Ganze Jahreslektionen von 0 bis 5 | Eingegebener Wert |
| Modulverantwortung | `EA-MODUL` | Ganze Anzahl Modulverantwortungen ab 0 | Anzahl × 0,1 |

- Jede Funktion hat ein Kontrollkästchen sowie einen synchronisierten Regler und ein Zahlenfeld. Dezimalfelder akzeptieren Komma und Punkt. Bei Deaktivierung bleibt der Wert gespeichert.
- Die Regler für Klassen und Modulverantwortungen reichen zunächst bis 10. Eine höhere Ganzzahl im Zahlenfeld erweitert den Reglerbereich.
- Sobald eine aktive Funktion einen positiven Wert hat, verlangt die App eine Auswahl der Pflichtlektionen bei 100 %. Ungültige Eingaben aktiver Funktionen und Zusatzstunden über dem persönlichen Soll verhindern das Speichern.

## Kern-Userflows
- Navigation über vier Views: `day`, `overview`, `config`, `help`.
- Beim ersten Start einer Version mit neuen Änderungshinweisen öffnet `showReleaseNotes()` das Modal «Neu in EduTimer». Nach dem Schliessen speichert es den Versionswert unter `edutimer.releaseNotes` in `localStorage`. Für eine neue Zusammenfassung die Stichpunkte in `index.html` und den Versionswert in `showReleaseNotes()` gemeinsam aktualisieren.
- `loadEntries()` aktualisiert `#current-weekday` und das native Datumsfeld `#current-date` gemeinsam. Die Pfeile ändern den lokalen Kalendertag. Die Tagesansicht lädt Buchungen dieses Datums über `by_date` oder einen Cursor-Scan und zeigt die Tages-, Wochen- und Monatssumme.
- Anlegen und Bearbeiten verwenden dasselbe Modal. Das Speichern verlangt ein gültiges Formular und `minutes > 0`. Löschen erfordert eine Bestätigung.
- Bei einem neuen Eintrag blendet «Wiederholen» Rhythmus und Enddatum ein. `recurrenceDates()` erzeugt Termine ab dem ausgewählten Tag bis einschliesslich Enddatum. Monatliche Termine fallen bei kürzeren Monaten auf den Monatsletzten. Die App speichert jede Serie in einer IndexedDB-Transaktion als einzelne Buchungen im vorhandenen Schema. Die Bearbeitung betrifft jeweils eine einzelne Buchung.
- Die Konfiguration speichert Jahresstunden, Anstellungsgrad, Alter, Zeitraum und Zusatzressourcen. Das Startdatum muss vor dem Enddatum liegen.
- Die Übersicht zeigt Soll und Ist für `A+B`, `C+D+E` und aktive Zusatzkategorien. «IST nach Kategorie» enthält auch eigene Kategorien und erfasste Zeiten in früheren Spezialfunktionen.
- Die JSON-Datensicherung enthält die ausgewählten Bereiche Buchungen, Konfiguration und Kategorien. Die Wiederherstellung zeigt den Inhalt vor der Bestätigung an. Der CSV-Import fügt Buchungen hinzu.
- «Alle Einträge löschen» leert `entries`. «Datenbank zurücksetzen» löscht die ganze IndexedDB.

## Berechnungslogik
- `calculateWorkBudget()` berechnet die Nettoarbeitszeit bei 100 % als `(yearHours - annualVacationDays * 8.4) * (periodDays / 365)`. Start- und Endtag zählen mit. Der Ferienanspruch beträgt bis 49 Jahre 25 Tage, von 50 bis 59 Jahren 27 Tage und ab 60 Jahren 30 Tage.
- Das persönliche Arbeitssoll entspricht dieser Nettoarbeitszeit mal `employment / 100`.
- Das Soll pro Zusatzfunktion entspricht der Nettoarbeitszeit bei 100 % im Zeitraum, geteilt durch `fullTimeLessons` und multipliziert mit den zugeteilten Jahreslektionen. Die Zuteilung wird auch bei Teilzeit direkt angerechnet.
- Das persönliche Arbeitssoll abzüglich der Zusatzstunden ergibt das Soll des Grundauftrags. Davon entfallen 87,4 % auf `A+B` und 12,6 % auf `C+D+E`.
- SOLL-% in der Übersicht beziehen sich auf das persönliche Arbeitssoll. IST-% beziehen sich auf die erfasste Zeit der angezeigten Gruppen und Zusatzfunktionen. Unter «IST nach Kategorie» beziehen sich die IST-% auf alle Einträge im gewählten Zeitraum.

## CSV-Schnittstelle
- Der Export liest alle Buchungen unabhängig vom Konfigurationszeitraum. Der Header lautet `id;date;minutes;category;note`. Datenfelder stehen in doppelten Anführungszeichen. Doppelte Anführungszeichen im Feld werden als `""` exportiert.
- Beim Import wird `id` ignoriert, da `entries.id` autoIncrement nutzt.

## JSON-Datensicherung
- Format ist `{ app: "EduTimer", version: 1, data: { … } }`. `data` enthält die ausgewählten Stores `entries`, `config` und/oder `categories` als Arrays. Ein vorhandenes leeres Array für `entries` oder `config` stellt einen leeren Store wieder her.
- Die App prüft die Datei vor der Vorschau. Nach Bestätigung bearbeitet eine IndexedDB-Transaktion die enthaltenen Bereiche. Buchungen und Konfiguration werden ersetzt, Kategorien anhand ihres Codes ergänzt oder aktualisiert.
- Die Sicherung wird in einer gemeinsamen IndexedDB-Lesetransaktion erstellt. Buchungen behalten bei der Wiederherstellung ihre IDs und Kategoriecodes. Kategorienamen und Zusatzressourcen stammen aus den gesicherten Kategorien und der gesicherten Konfiguration.

## PWA- und Cache-Vertrag
- Das Manifest setzt `start_url` auf `/edutimer/index.html` und `scope` auf `/edutimer/`. Für die lokale PWA-Prüfung die App unter demselben Pfad per HTTP bereitstellen.
- Der Service Worker verwendet `edutimer-cache-v13`. Er lädt die App-Dateien vor und versucht, Bootstrap samt Icons zwischenzuspeichern. Im Betrieb sucht er zuerst im Cache.

## Agenten-Arbeitsregeln
- Bei Änderungen an der DB-Struktur die Migration in `openDB()` und das Datenschema in diesem Dokument aktualisieren.
- Bei Änderungen an UI-IDs die Event-Bindings in `script.js` mitprüfen.
- Bei Änderungen an Kategorien oder Statistik die Gruppierung von `A+B` und `C+D+E` sowie die festen Zusatzkategoriecodes erhalten. Bestehende Buchungen und Sicherungen verwenden diese Codes.
- Bei Änderungen an zwischengespeicherten App-Dateien den Cache-Namen in `sw.js` anheben. Bei geänderten Hosting-Pfaden `manifest.json` und `sw.js` zusammen aktualisieren.
- Ein Framework erfordert einen expliziten Produktentscheid.

## Definition of Done für Agenten
- Konfiguration speichern (inkl. Datumsvalidierung).
- Wochentag im gemeinsamen Datumsfeld nach Datumsauswahl und beim Blättern mit beiden Pfeilen prüfen. Auf kleinen Bildschirmen den Platz für Wochentag, Datumsfeld und Pfeile prüfen.
- «Neu in EduTimer» beim ersten Start einer Version prüfen. Nach dem Schliessen darf dieselbe Zusammenfassung beim nächsten Start nicht erneut erscheinen.
- Regler und Zahlenfelder synchronisieren, Werte speichern und nach Neuladen prüfen. Grenzwerte, Schrittweiten sowie fehlende Pflichtlektionen und ein zu hohes Zusatzsoll prüfen.
- Sollberechnung mit Teilzeit und Teilzeiträumen prüfen. Bei 1’890 jährlichen Nettostunden, 24 Pflichtlektionen, 50 % Pensum und 0,5 Jahreslektionen über 365 Tage ergeben sich 39,375 Zusatzstunden und 905,625 Stunden für den Grundauftrag vor Rundung.
- Eintrag anlegen, bearbeiten, löschen.
- Wiederholungen für alle Rhythmen, Enddatum und Monatswechsel prüfen. Wiederholung ausschalten und danach eine einzelne Buchung speichern. Einen Termin aus einer Serie einzeln bearbeiten.
- Zusatzkategorie aktivieren, einen Eintrag erfassen, die Kategorie deaktivieren und den Eintrag bearbeiten. Bei Reaktivierung müssen frühere und neue Einträge derselben Kategorie zugeordnet sein.
- Bestehende Buchungen in die drei unterstützten Zielfunktionen übernehmen. Anzahl, erhaltene Buchungsdaten und IST-Stunden der Zielfunktion prüfen. Danach die leere eigene Kategorie löschen.
- Tages-/Wochen-/Monatstotal plausibel.
- Übersicht zeigt SOLL/IST und Kategorien korrekt.
- CSV Export funktioniert.
- CSV Import funktioniert und aktualisiert Anzeige.
- Vollständige und partielle JSON-Sicherung exportieren und wiederherstellen. Prüfen, ob weggelassene Bereiche erhalten bleiben und ob ein Abbruch oder eine ungültige Datei Daten unverändert lässt.
- `Alle Einträge löschen` und `Datenbank zurücksetzen` funktionieren.
- Offline-Start nach einem Online-Besuch testen. Bei geänderten Hosting-Pfaden die Pfade in Manifest und Service Worker prüfen.

## Bekannte Risiken / Inkonsistenzen
- Wiederholter CSV-Import erzeugt Mehrfacheinträge. Der Import teilt den Text zeilenweise und an Semikolons auf. Notizen mit Zeilenumbrüchen oder Semikolons können dadurch beim Import verfälscht werden.
- Die PWA erwartet den Hosting-Pfad `/edutimer/`. Andere Hosting-Pfade erfordern passende Manifest- und Service-Worker-Pfade.
- `css/style.css` enthält Hover-Regel für `#entries-list li`, während Einträge als Tabellenzeilen (`tr`) gerendert werden.
