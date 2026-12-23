# Weihnachtsduell

Eine Umfrage-Gameshow für die Familie: Die Tafel läuft auf dem TV, der Moderator steuert vom iPad. Das Konzept steht in [KONZEPT.md](KONZEPT.md).

Aktueller Stand: **Spiel 1 und Spiel 2 spielbar** (5 Runden, Klauen, doppelte und dreifache Punkte, Stechen, Finale mit Timer), Soundboard am Pult, Buzz-Buzzer vorbereitet. Als Nächstes: Buzzer-Test am 22.12. und Generalprobe am 23.12. Ideen für später stehen in [BACKLOG.md](BACKLOG.md).

- Tafel: https://solarion83.github.io/Weihnachtsduell/tafel.html
- Pult: https://solarion83.github.io/Weihnachtsduell/pult.html
- Fragenübersicht zum Durchsehen und Drucken: https://solarion83.github.io/Weihnachtsduell/fragen.html
- Buzzer-Test (Chrome am Laptop): https://solarion83.github.io/Weihnachtsduell/buzzer.html
- Soundeditor (auf dem Tafel-Gerät): https://solarion83.github.io/Weihnachtsduell/sounds.html

## Aufbau

1. **iPhone (Tafel):** `tafel.html` öffnen, quer halten, „Tafel starten“ tippen. Ein vierstelliger Code erscheint.
2. **iPad (Pult):** `pult.html` öffnen, unter „Einstellungen“ den Code eingeben und „Verbinden“ tippen. Oben steht „Tafel verbunden“.
3. **Am TV:** iPhone per AirPlay (Kontrollzentrum → Bildschirmsynchronisierung) oder HDMI-Adapter spiegeln.
4. Am Pult Teamnamen eintragen, den Fragensatz (Spiel 1 oder Spiel 2) wählen und „Neues Spiel starten“ tippen. Die Tafel zeigt das Titelbild.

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

Immer möglich: **Rückgängig** (oben), Punkte „ändern“, Teamnamen antippen zum Umbenennen, „Frage tauschen“ (vor dem Spielrecht), „Tafel: Pause“, „Titelbild zeigen“, „Topf an …“ von Hand.

**Soundboard** (unter „Extras“): Trommelwirbel, Tusch, Fanfare, Applaus, Großer Applaus, Jubel, „Oooh“, Lacher, Ding, Fehler und „Stille“ (blendet alles aus, was gerade klingt). Die Klänge laufen nur auf der Tafel und sind kein Spielzug.

**Einlauf:** Nach „Neues Spiel“ läuft auf dem Titelbild Applaus ohne Ende, wie beim Einlaufen in einer Fernsehshow, und, falls vorhanden, die Musik aus [musik/](musik/README.md). „Einlauf ausblenden“ am Pult blendet beides aus, bevor du sprichst. „Runde 1 starten“ tut das ebenfalls. Mit „Einlauf starten“ kommt er auf dem Titelbild jederzeit wieder.

Applaus kommt außerdem von selbst: zu jedem Rundenanfang mit der Fanfare (bei doppelten und dreifachen Punkten, im Stechen und zum Finale großer Applaus), kurz, wenn ein Team das Spielrecht bekommt, wenn ein Team den Topf bekommt, beim Endstand, wenn Spieler 1 fertig aufgedeckt ist, wenn Spieler 2 hereinkommt, und am Ende des Finales (bei „knapp vorbei“ etwas verhaltener). Beim Start von Runde 1 klingt der Einlauf-Applaus aus, während der Rundenapplaus einsetzt.

## Finale am Pult

1. Nach dem Endstand „Finale starten“. Die Tafel zeigt „Finale!“ mit dem Siegerteam. Spieler 2 verlässt den Raum.
2. „Spieler 1 bereit“, Frage vorlesen, „Zeit starten“. Für jede Frage die passende Antwort antippen, sonst „Nicht dabei“. Bei Zögern „Weiter“, die Frage kommt am Ende noch einmal. Die Tafel zeigt währenddessen nur die Uhr.
3. „Antworten aufdecken“, dann Schritt für Schritt „Antwort … zeigen“ und „Punkte … zeigen“. Mit ✎ in der Übersicht kannst du eintippen, was jemand gesagt hat, wenn die Antwort nicht in der Umfrage steht.
4. „Spieler 2 holen“: Die Antworten von Spieler 1 sind auf der Tafel abgedeckt. Am Pult siehst du bei jeder Frage, was Spieler 1 gesagt hat. Dieselbe Antwort antippen oder „Doppelt!“ löst den Doppelt-Ton aus.
5. Nach dem letzten Aufdecken: ab 200 Punkten „Geschafft!“ mit Konfetti, sonst „knapp vorbei“.

Zeiten (15 s / 20 s) und Ziel (200) lassen sich beim Anlegen eines neuen Spiels ändern.

Der Spielstand liegt auf dem iPad. Neuladen von Tafel oder Pult kostet nichts: Beide verbinden sich von selbst wieder.

## Fragen

Die Fragen stehen in [fragen/satz1.json](fragen/satz1.json) (Spiel 1), [fragen/satz2.json](fragen/satz2.json) (Spiel 2) und [fragen/reserve.json](fragen/reserve.json) (12 Reservefragen): Frage, Spickzettel für den Moderator und Antworten mit Punkten und „zählt auch“-Begriffen. Alle zusammen zeigt [fragen.html](fragen.html), lesbar und zum Ausdrucken.

Die Reservefragen dienen für „Frage tauschen“ und das Stechen. Spiel 1 nimmt sie von vorn, Spiel 2 von hinten. So wiederholt sich bei zwei Partien vor denselben Leuten keine Frage.

## Eigene Sounds

Im [Soundeditor](sounds.html) lässt sich jeder Ton durch eine eigene Datei (MP3, M4A oder WAV) ersetzen und in der Lautstärke einstellen, auch stumm.

- **Auf dem Gerät öffnen, das die Tafel zeigt**, am besten über „Sounds anpassen“ auf dem Startbild der Tafel. Das ist auf dem iPhone wichtig: Die App auf dem Home-Bildschirm und Safari haben getrennte Speicher.
- Die Dateien liegen nur im Browser dieses Geräts und werden nicht hochgeladen.
- Für ein zweites Gerät: „Sicherung speichern“, Datei übertragen, dort „Sicherung laden“.
- Eine richtige Antwort baut sich auf der Tafel von links nach rechts auf, solange der Ton „Richtig“ klingt (höchstens 10 Sekunden, Stille am Dateiende zählt nicht). Erst danach kommen Punkte, Tusch und Applaus.
- „Standard“ stellt den eingebauten Ton wieder her. Lässt sich eine Datei nicht abspielen, kommt ebenfalls der eingebaute.
- Am Pult steht unter „Einstellungen“, wie viele eigene Sounds die Tafel geladen hat.

## Buzz-Buzzer (Bonus)

Nur mit Laptop und Chrome: Der Laptop hängt per HDMI am TV und ist die Tafel, die Buzzer stecken per USB am Laptop.

1. [buzzer.html](buzzer.html) öffnen, „Buzzer verbinden“ klicken und das Gerät auswählen. Jeder Druck leuchtet auf, die Lampen lassen sich schalten, „Wer war schneller?“ lässt sich ausprobieren. Bei falscher Zuordnung einmal „Kalibrieren“ und jeweils den roten Knopf am leuchtenden Buzzer drücken. Hier wird auch festgelegt, welcher Buzzer zu welchem Team gehört (Standard: 1 und 3 Team 1, 2 und 4 Team 2).
2. Danach `tafel.html` auf dem Laptop öffnen. Bekannte Buzzer verbinden sich von selbst, sonst im Startbild „Buzz-Buzzer verbinden“.
3. Im Duell gewinnt der erste Druck auf einen roten Knopf (die farbigen Knöpfe zählen nicht): Seine Lampe geht an, und das Pult übernimmt das Team wie beim Antippen unter „Wer war schneller?“. Am Pult steht unter „Einstellungen“ „Buzzer verbunden“.

Ohne Buzzer läuft alles wie bisher. Das Antippen am Pult funktioniert immer, auch zusätzlich.

## Lokal starten

```bash
python3 -m http.server 8123
```

Danach `http://localhost:8123` öffnen. Tafel und Pult können in zwei Browser-Tabs laufen; für die Verbindung ist Internet nötig.

## Technik

Plain HTML, CSS und JavaScript ohne Build-Schritt. Die Verbindung läuft über WebRTC mit [PeerJS](https://peerjs.com). Das Pult hält den Spielstand (`js/game.js`) und schickt der Tafel bei jeder Änderung nur, was sie zeigen darf. Die Töne werden im Browser erzeugt (`js/sound.js`), die Buzzer liest `js/buzz.js` (WebHID oder Gamepad-Schnittstelle).
