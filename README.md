# OpenHornet Progression Manager (OPM)

Öffentlicher Projekt- und Baufortschritts-Tracker für den OpenHornet-Cockpitbau. Die Web-App basiert auf React, TypeScript und Vite.

## Lokal starten

Voraussetzung: Node.js 20 oder neuer.

```powershell
npm install
npm run dev
```

## Funktionen

- ZIP-Import der OpenHornet-Dateistruktur
- Automatische Erkennung von Baugruppen und Materialien
- Klassifizierung von CAD-Modellen, Zeichnungen, Schaltplänen, Anleitungen, Bildern und weiteren Dateien
- Visueller Baugruppenbaum und Aufgabenfortschritt
- Lokaler Browser-Speicher sowie JSON-Backup
- Öffentliche GitHub-Datensynchronisierung

## Öffentliche Projektdaten

Die App liest `openhornet-data.json` aus dem öffentlichen Repository ohne Token. Dadurch können Besucher den offiziellen Fortschritt ansehen. Zum Veröffentlichen von Änderungen ist ein Fine-grained Personal Access Token mit `Contents: Read and write` für genau dieses Repository erforderlich. Der Token wird nur im Arbeitsspeicher gehalten und niemals in localStorage oder im Quellcode gespeichert. Besucher ohne Schreibberechtigung können das Original-Repository nicht verändern.

In der App sind Repository-Owner, Repository und Branch bereits auf `DrKuchy / OpenHornet-Progression-Manager / main` voreingestellt.

## GitHub Pages

Der Workflow `.github/workflows/deploy.yml` baut die App bei jedem Push auf `main` und veröffentlicht sie über GitHub Pages. Unter **Settings → Pages** muss als Build and deployment source **GitHub Actions** ausgewählt sein.

Nach erfolgreichem Deployment ist die Website voraussichtlich unter `https://drkuchy.github.io/OpenHornet-Progression-Manager/` erreichbar.

## Grenzen von Version 0.1

- Die ZIP wird lokal im Browser verarbeitet; ZIP- und CAD-Dateiinhalte werden nicht hochgeladen.
- CAD- und Zeichnungsdateien werden erkannt und gelistet, aber noch nicht direkt gerendert.
- Die automatisch erzeugten Arbeitsschritte sind ein Ausgangspunkt und müssen an die reale Montage angepasst werden.
- Projektdaten werden als einzelne JSON-Datei synchronisiert; parallele Merge-Konflikte werden noch nicht automatisch aufgelöst.
