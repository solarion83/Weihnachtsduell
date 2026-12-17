# Weihnachts-Gameshow

Eine Umfrage-Gameshow für die Familie: Die Tafel läuft auf dem TV, der Moderator steuert vom iPad. Das Konzept steht in [KONZEPT.md](KONZEPT.md).

Aktueller Stand: **Verbindungstest** zwischen Tafel und Pult.

## Verbindungstest am iPhone, iPad und TV

1. **iPhone (Tafel):** `…/tafel.html` öffnen, quer halten, „Tafel starten“ tippen. Ein vierstelliger Code erscheint.
2. **iPad (Pult):** `…/pult.html` öffnen, den Code eingeben, „Verbinden“ tippen. Oben rechts steht „Verbunden“ mit der Laufzeit in Millisekunden.
3. Am Pult Felder aufdecken, X vergeben, Töne abspielen, „20× schnell“ tippen. Auf der Tafel muss der Zähler genau um 20 steigen.
4. **Neuverbindung prüfen:** Tafel neu laden oder die Pult-App kurz verlassen und zurückkehren. Beide verbinden sich von selbst wieder, und die Tafel zeigt den alten Stand ohne erneuten Ton.
5. **Am TV:** iPhone per AirPlay (Kontrollzentrum → Bildschirmsynchronisierung) oder HDMI-Adapter spiegeln. Prüfen: Bild, Ton über den TV, keine Benachrichtigungen.

Tipp: Über „Teilen → Zum Home-Bildschirm“ laufen Tafel und Pult ohne Safari-Leisten.

### Checkliste iPhone als Tafel
- Fokus „Nicht stören“ an
- Auto-Sperre auf „Nie“ (Einstellungen → Anzeige & Helligkeit)
- Ausrichtungssperre aus
- Ladekabel anschließen

## Lokal starten

```bash
python3 -m http.server 8123
```

Danach `http://localhost:8123` öffnen. Tafel und Pult können in zwei Browser-Tabs laufen; für die Verbindung ist Internet nötig.

## Technik

Plain HTML, CSS und JavaScript ohne Build-Schritt. Die Verbindung läuft über WebRTC mit [PeerJS](https://peerjs.com). Das Pult hält den Spielstand und schickt ihn bei jeder Änderung vollständig an die Tafel.
