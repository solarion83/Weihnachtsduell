# Weihnachtsduell

Eine Umfrage-Gameshow für die Familie: Die Tafel läuft auf dem TV, der Moderator steuert vom iPad. Das Konzept steht in [KONZEPT.md](KONZEPT.md).

Aktueller Stand: **Hauptrunden und Finale spielbar** (5 Runden, Klauen, doppelte und dreifache Punkte, Stechen, Finale mit Timer). Als Nächstes: Soundboard, Fragensatz 2, Buzzer-Modul. Ideen für später stehen in [BACKLOG.md](BACKLOG.md).

- Tafel: https://solarion83.github.io/Weihnachtsduell/tafel.html
- Pult: https://solarion83.github.io/Weihnachtsduell/pult.html

## Aufbau

1. **iPhone (Tafel):** `tafel.html` öffnen, quer halten, „Tafel starten“ tippen. Ein vierstelliger Code erscheint.
2. **iPad (Pult):** `pult.html` öffnen, unter „Einstellungen“ den Code eingeben und „Verbinden“ tippen. Oben steht „Tafel verbunden“.
3. **Am TV:** iPhone per AirPlay (Kontrollzentrum → Bildschirmsynchronisierung) oder HDMI-Adapter spiegeln.
4. Am Pult Teamnamen eintragen und „Neues Spiel starten“ tippen. Die Tafel zeigt das Titelbild.

Tipp: Über „Teilen → Zum Home-Bildschirm“ laufen Tafel und Pult ohne Safari-Leisten.

### Checkliste iPhone als Tafel
- Fokus „Nicht stören“ an
- Auto-Sperre auf „Nie“ (Einstellungen → Anzeige & Helligkeit)
- Ausrichtungssperre aus
- Ladekabel anschließen

## Eine Runde am Pult

1. **Runde starten:** Die Tafel zeigt „Runde 1“ (bzw. „Doppelte Punkte!“). Du liest die Frage vom Pult vor.
2. **Frage auf die Tafel:** Frage und verdeckte Felder erscheinen. Zwei Spieler buzzern.
3. **Duell:** Unter „Wer war schneller?“ das Team antippen. Genannte Antwort in der Liste antippen (sie dreht sich auf) oder „Falsch“. Dann „Spielrecht an“ das Team mit der besseren Antwort.
4. **Raten:** Richtige Antworten antippen, falsche mit „Falsch“. Nach dem 3. Fehler darf das andere Team klauen.
5. **Klauen:** Richtige Antwort antippen → Topf geht an die Klauenden. „Falsch geklaut“ → Topf geht an das ratende Team.
6. **Rest aufdecken**, dann „Runde 2 starten“. Nach Runde 5 kommt der Endstand, bei Gleichstand ein Stechen mit einer Reservefrage.

Immer möglich: **Rückgängig** (oben), Punkte „ändern“, Teamnamen antippen zum Umbenennen, „Frage tauschen“ (vor dem Spielrecht), „Tafel: Pause“, „Titelbild zeigen“, „Topf an …“ von Hand, „👏 Applaus“ und „👏 Großer Applaus“ (spielt nur den Ton, ohne Spielzug).

Applaus kommt von selbst: beim Spielstart, wenn ein Team den Topf bekommt, beim Endstand, zum Finale, wenn Spieler 1 fertig aufgedeckt ist, und am Ende des Finales (bei „knapp vorbei“ etwas verhaltener).

## Finale am Pult

1. Nach dem Endstand „Finale starten“. Die Tafel zeigt „Finale!“ mit dem Siegerteam. Spieler 2 verlässt den Raum.
2. „Spieler 1 bereit“, Frage vorlesen, „Zeit starten“. Für jede Frage die passende Antwort antippen, sonst „Nicht dabei“. Bei Zögern „Weiter“, die Frage kommt am Ende noch einmal. Die Tafel zeigt währenddessen nur die Uhr.
3. „Antworten aufdecken“, dann Schritt für Schritt „Antwort … zeigen“ und „Punkte … zeigen“. Mit ✎ in der Übersicht kannst du eintippen, was jemand gesagt hat, wenn die Antwort nicht in der Umfrage steht.
4. „Spieler 2 holen“: Die Antworten von Spieler 1 sind auf der Tafel abgedeckt. Am Pult siehst du bei jeder Frage, was Spieler 1 gesagt hat. Dieselbe Antwort antippen oder „Doppelt!“ löst den Doppelt-Ton aus.
5. Nach dem letzten Aufdecken: ab 200 Punkten „Geschafft!“ mit Konfetti, sonst „knapp vorbei“.

Zeiten (15 s / 20 s) und Ziel (200) lassen sich beim Anlegen eines neuen Spiels ändern.

Der Spielstand liegt auf dem iPad. Neuladen von Tafel oder Pult kostet nichts: Beide verbinden sich von selbst wieder.

## Fragen

Die Fragen stehen in [fragen/satz1.json](fragen/satz1.json) und [fragen/reserve.json](fragen/reserve.json): Frage, Spickzettel für den Moderator und Antworten mit Punkten und „zählt auch“-Begriffen.

## Lokal starten

```bash
python3 -m http.server 8123
```

Danach `http://localhost:8123` öffnen. Tafel und Pult können in zwei Browser-Tabs laufen; für die Verbindung ist Internet nötig.

## Technik

Plain HTML, CSS und JavaScript ohne Build-Schritt. Die Verbindung läuft über WebRTC mit [PeerJS](https://peerjs.com). Das Pult hält den Spielstand (`js/game.js`) und schickt der Tafel bei jeder Änderung nur, was sie zeigen darf. Die Töne werden im Browser erzeugt (`js/sound.js`).
