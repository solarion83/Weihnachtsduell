# Grobkonzept: Weihnachts-Gameshow „Wir haben 100 Leute gefragt“

Stand: 18.12.2026 (Spiel 1 und 2, Soundboard, Buzzer vorbereitet) · erstes Spiel: **Fr 25.12.2026**

Eine spielbare Umfrage-Gameshow für die Familie: zwei Teams, ein Moderator (du), eine Tafel auf dem großen TV. Die Spielmechanik orientiert sich an der bekannten TV-Show. Name, Logo, Musik und Design sind eigen; es werden keine Elemente der Sendung übernommen.

---

## 1. Entscheidungen aus dem Interview

| Thema | Entscheidung |
|---|---|
| Geräte | iPad, iPhone; ein Laptop nur geliehen |
| TV-Anschluss | HDMI und Apple TV/AirPlay vorhanden |
| Netz | WLAN mit Internet am Spielort |
| Aufbau | **iPhone = Tafel** (am TV), **iPad = Moderatorpult** (in deiner Hand) |
| Spieler | Anzahl offen → Spiel funktioniert unabhängig von der Spielerzahl |
| Publikum | Kinder unter 10, Erwachsene, Großeltern |
| Teamnamen | am Abend auf dem Pult eintippen |
| Dauer | ca. 45 Min. pro Partie: 5 Hauptrunden + Finale |
| Regeln | Duell am Buzzer, Klauen nach 3 Fehlern, doppelte/dreifache Punkte; **kein** „spielen oder passen“ |
| Sieg | feste Rundenzahl, das Team mit mehr Punkten zieht ins Finale |
| Finale | wie im Original: 2 Spieler, 5 Fragen, 15 s / 20 s, Ziel 200 Punkte |
| Buzzer | **Hauptplan: analog**, du tippst den Schnelleren auf dem Pult an. Bonus: alte PS2-„Buzz!“-Buzzer, Test frühestens am 22.12. |
| Fragen | alle von Claude, mit geschätzten Umfragewerten |
| Themen | Weihnachten & Winter, Essen & Trinken, lustige Fragen; humorvoller Ton |
| Fragen ändern | vorerst über Claude; ein Editor in der App ist eine spätere Ausbaustufe |
| Look | Retro-Gameshow (Neon, Glühbirnen, Glitzer), große Schrift |
| Sound | Richtig/Falsch, Buzzer/Timer, Intro/Applaus, Soundboard auf dem Pult |
| Spielname | später festlegen |
| Pult-Extras | „Zählt auch“-Liste, Moderations-Spickzettel, Rest aufdecken, Frage tauschen |
| Termine | 1–2 Partien in fast gleicher Runde → 2 Fragensätze + Reserve |
| Hosting | GitHub Pages (GitHub-Konto vorhanden) |

---

## 2. Aufbau am Spielabend

```
   ┌──────────────┐   AirPlay / HDMI   ┌──────────────────┐
   │ iPhone, quer │ ─────────────────▶ │        TV        │
   │   = TAFEL    │   Bild + Ton       │  (alle sehen es)  │
   └──────▲───────┘                    └──────────────────┘
          │ Sync über WLAN
   ┌──────┴───────┐
   │     iPad     │  ← du, mit allen Lösungen
   │   = PULT     │
   └──────────────┘
```

- Beide Geräte öffnen denselben Link (GitHub Pages) und wählen „Tafel“ bzw. „Pult“.
- **Koppeln:** Die Tafel zeigt einen kurzen Raumcode, den du einmal am Pult eingibst. Das Pult merkt sich den Code.
- **Ton** kommt vom iPhone über AirPlay/HDMI aus dem TV. iOS gibt Ton erst nach einer Berührung frei, deshalb startet die Tafel mit „Tippen zum Starten“.
- **Checkliste fürs iPhone:** Fokus „Nicht stören“ an (sonst erscheinen Nachrichten auf dem TV), Auto-Sperre auf „Nie“, Ausrichtungssperre aus, Ladekabel dran. Die Seite wird als Web-App zum Home-Bildschirm hinzugefügt, damit keine Safari-Leisten zu sehen sind.
- **Variante mit Buzz-Buzzern** (nur falls der Test am 22.12. klappt): Ein Laptop hängt per HDMI am TV und ist die Tafel; die Buzzer stecken per USB am Laptop. Das iPad bleibt das Pult. Ohne Laptop springt das iPhone als Tafel ein.

---

## 3. Spielablauf

### 3.1 Start
1. Intro-Bildschirm mit Spielname, Lauflicht und Fanfare.
2. Du tippst die Teamnamen ein und wählst den Fragensatz (Spiel 1 / Spiel 2).

### 3.2 Hauptrunden (5 Runden)

| Runde | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Punkte | einfach | einfach | einfach | **doppelt** | **dreifach** |

Ablauf jeder Runde:

1. **Frage:** Du liest die Frage vor; die Tafel zeigt sie zusammen mit 4–8 verdeckten, nummerierten Antwortfeldern.
2. **Duell:** Je ein Spieler pro Team am Buzzer. Wer zuerst buzzert, antwortet. Ist es die Top-Antwort, hat sein Team das Spielrecht; sonst antwortet der andere Spieler, und die höher platzierte Antwort gewinnt. Du vergibst das Spielrecht per Tipp auf dem Pult. Ein Fehler im Duell zeigt ein einzelnes X und zählt nicht als Fehlversuch.
3. **Raten:** Das Team mit Spielrecht nennt reihum Antworten.
   - Richtig → du tippst die Antwort an, sie dreht sich auf („Ding“), ihre Punkte wandern in den Rundentopf.
   - Falsch → großes X mit Fehler-Sound. Nach dem **dritten X** ist das Team raus.
4. **Klauen:** Nach drei X berät sich das andere Team und gibt **eine** Antwort. Richtig → es bekommt den ganzen Topf plus diese Antwort. Falsch → der Topf geht an das ratende Team.
5. Sind alle Antworten gefunden, bekommt das ratende Team den Topf.
6. **Rest aufdecken:** Die nicht gefundenen Antworten werden ohne Punkte aufgedeckt („Ach, das!“).

**Gleichstand nach Runde 5:** Stechen mit einer Reservefrage, nur das Duell zählt; die höher platzierte Antwort gewinnt.

### 3.3 Finale
- Das Siegerteam wählt zwei Spieler. Spieler 2 verlässt den Raum.
- **Spieler 1:** 5 Fragen hintereinander in **15 Sekunden**. Du tippst auf dem Pult die passende Antwort aus der Liste an, oder „nicht dabei“ (0 Punkte).
- Danach werden die Antworten auf der Tafel einzeln mit Punkten aufgedeckt; anschließend werden sie wieder verdeckt.
- **Spieler 2:** dieselben 5 Fragen in **20 Sekunden**. Wiederholt er eine Antwort von Spieler 1, gibt es den „Doppelt!“-Ton, und er muss eine andere nennen.
- Beide zusammen **200 Punkte** → Hauptgewinn mit Jubel und Konfetti.
- Die Zeiten und das Punkteziel sind einstellbar; Standard ist wie im Original.

### 3.4 Ende
Siegerbildschirm mit Endstand, Applaus und Konfetti.

---

## 4. Die Tafel (TV)

- **Bildschirme:** Intro, Koppeln, Rundenbrett, Klau-Phase, Finale-Brett, Siegerbildschirm, Pausenbild (Logo, z. B. während du erklärst).
- **Rundenbrett:** Frage oben, darunter 2 Spalten × bis zu 4 Antwortfelder mit Dreh-Animation, beide Teams mit Punktestand, Rundentopf, Banner „Doppelte Punkte!“ / „Dreifache Punkte!“, Fehler-X als großes Overlay.
- **Finale-Brett:** 2 Spalten (Spieler 1 / 2) × 5 Zeilen, großer Countdown, Summe und Ziel 200.
- **Look:** Retro-Gameshow: dunkler Hintergrund, Neonfarben, Lauflicht-Rahmen aus Glühbirnen, goldene Antwortfelder, Glitzer-Effekte. Sehr große, kontrastreiche Schrift für die Großeltern.
- **Format:** 16:9; auf dem iPhone-Querformat sitzt das Brett zentriert.
- Die Tafel bekommt **nur, was aufgedeckt ist**. Nicht aufgedeckte Lösungen landen also nie auf dem TV, auch nicht durch einen Fehler.

## 5. Das Pult (iPad)

- **Verbindungsanzeige** (grün/rot) und Raumcode.
- **Setup:** Teamnamen, Fragensatz, Einstellungen (Rundenzahl, Finale-Zeiten, Punkteziel).
- **Rundenansicht:**
  - Fragetext zum Vorlesen + **Spickzettel** (Spruch oder Überleitung)
  - Antwortliste mit Punkten und **„Zählt auch“-Begriffen**; ein Tipp deckt auf
  - Buttons: X, Spielrecht Team A/B, Klau-Phase, Topf vergeben, **Rest aufdecken**, **Frage tauschen** (aus der Reserve), nächste Runde
- **Immer da:** **Rückgängig** (beliebig viele Schritte), Punkte von Hand korrigieren, Tafel auf Pause.
- **Soundboard:** Trommelwirbel, Tusch, Applaus, Lacher, „Oooh“, Fehler, Jubel.
- **Finale-Ansicht:** Timer starten/stoppen, Antworten antippen, „nicht dabei“, „doppelt“, Aufdecken Schritt für Schritt, Summe.
- Der Spielstand wird laufend auf dem iPad gespeichert. Ein versehentliches Neuladen oder ein Verbindungsabbruch kostet nichts.

---

## 6. Fragen

- **Autor:** Claude; humorvoller, augenzwinkernder Ton.
- **Themen:** Weihnachten & Winter, Essen & Trinken, lustige Alltagsfragen.
- **Kinder:** In jeder Frage gibt es mindestens 2–3 Antworten, auf die auch ein Kind unter 10 kommt. Du liest jede Frage vor, damit niemand lesen muss.
- **Umfragewerte:** geschätzt, Summe je Frage höchstens 100 („100 Leute gefragt“). 4–8 Antworten pro Frage.
- **Umfang:**

  | | Spiel 1 | Spiel 2 |
  |---|---|---|
  | Hauptrunden | 5 Fragen | 5 Fragen |
  | Finale | 5 Fragen | 5 Fragen |
  | Reserve (gemeinsam) | 12 Fragen, auch für „Frage tauschen“ und Stechen; Spiel 1 nimmt sie von vorn, Spiel 2 von hinten | |

  Insgesamt 32 Fragen.
- **Format:** eine JSON-Datei pro Fragensatz, mit Frage, Spickzettel und Antworten (Text, Punkte, „zählt auch“).
- **Durchsehen:** Du bekommst eine lesbare Übersicht aller Fragen; Änderungswünsche sagst du mir.
- **Hinweis:** Auf GitHub Pages sind die Dateien öffentlich abrufbar. Wer den Link kennt, könnte theoretisch spicken. Für ein Familienspiel ist das vertretbar.

---

## 7. Technik

- **Plain HTML, CSS, JavaScript**, ohne Framework und ohne Build-Schritt. Das läuft direkt auf GitHub Pages und lässt sich leicht ändern.
- **Spielzustand:** Das Pult ist die einzige Quelle der Wahrheit. Jede Aktion erzeugt einen neuen Zustand, der in einem Rückgängig-Stapel landet, im iPad-Speicher gesichert und an die Tafel geschickt wird. Die Tafel zeichnet nur und spielt die Sounds.
- **Sync:** WebRTC-Direktverbindung zwischen iPad und iPhone über die Bibliothek PeerJS. Das Internet braucht man nur zum Verbindungsaufbau; danach laufen die Daten direkt durchs WLAN. Bricht die Verbindung ab, verbindet sie sich automatisch neu, und das Pult schickt den vollen Stand.
- **Notfall ohne Internet:** Laptop mit TV als zweitem Bildschirm, Tafel und Pult als zwei Fenster im selben Browser, die sich lokal abstimmen.
- **Sound:** kurze Effekte (Ding, Fehler, Buzzer, Ticken, Fanfare, Tusch, Trommelwirbel) werden im Browser erzeugt. Applaus, Lacher und Jubel klingen künstlich erzeugt schwach; dafür nehmen wir eventuell freie Sounddateien (CC0).
- **Buzz-Buzzer:** Eine Testseite liest die Buzzer im Chrome am Laptop aus (WebHID bzw. Gamepad-Schnittstelle) und lässt die Lampen leuchten. Testseite und Buzzer-Modul baue ich vorab nach dem bekannten USB-Protokoll, für kabelgebundene und kabellose Buzzer. Am 22.12. musst du sie nur noch anstecken. Klappt es, gilt im Duell: Der erste Druck gewinnt, seine Lampe leuchtet, und das Pult zeigt das Team an. Das Spiel muss ohne die Buzzer vollständig funktionieren.

---

## 8. Zeitplan

| Wann | Meilenstein |
|---|---|
| Do 17. / Fr 18.12. | ✅ **Technik-Test:** Tafel ↔ Pult über GitHub Pages zwischen iPhone und iPad; erster Test am TV per AirPlay |
| bis So 20.12. | ✅ (17.12.) Hauptrunden spielbar (Pult, Tafel, Regeln, Rückgängig), Retro-Design Grundversion, Fragensatz 1 |
| bis Mo 21.12. | ✅ (18.12.) Finale, Sounds und Soundboard, Fragensatz 2 und 12 Reservefragen, Fragenübersicht zum Durchsehen (`fragen.html`), Buzzer-Testseite (`buzzer.html`) und -Modul vorbereitet |
| Di 22.12. | **Buzzer-Test** am Laptop; bei Erfolg Feinschliff des Moduls |
| Mi 23.12. | **Generalprobe** am echten TV, mit Laptop-Variante, falls die Buzzer funktionieren; Fehler beheben, Spielname festlegen |
| Do 24.12. | Puffer |
| **Fr 25.12.** | **Spiel 1** |

**Später:** siehe [BACKLOG.md](BACKLOG.md), u. a. Editor für Fragen, Sounds und Farbthemes sowie Intro- und Pausenmusik.

---

## 9. Risiken und offene Punkte

| Punkt | Umgang |
|---|---|
| Sync zwischen iPhone und iPad hängt am kostenlosen PeerJS-Vermittlungsserver | früh testen (Meilenstein 1); Notfall-Variante mit Laptop |
| Buzz-Buzzer erst am 22.12. testbar | Modul vorab bauen; analog buzzern ist der Hauptplan, die Buzzer sind nur ein Bonus |
| Für den Buzzer-Test wird ein Laptop mit Chrome gebraucht | Laptop für den 22.12. (und ggf. 25.12.) organisieren |
| Eigenheiten der iPhone-Spiegelung (Nachrichten, Sperre, Safari-Leisten, Ton) | Checkliste in Abschnitt 2, Generalprobe am 23.12. |
| Applaus/Lacher-Sounds | ✅ alles im Browser erzeugt (Applaus, Jubel, „Oooh“, Lacher); klingen sie bei der Generalprobe zu künstlich, später freie Dateien (CC0) |
| Spielname | bis zur Generalprobe |
