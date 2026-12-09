export type MaterialCategory = "CAD-Modell" | "Technische Zeichnung" | "Anleitung" | "Schaltplan" | "Bild / Referenz" | "Firmware / Code" | "Tabelle / Stückliste" | "Dokument" | "Sonstige Datei";
export type Material = { id: string; name: string; path: string; ext: string; category: MaterialCategory; size: number; groupId: string };
export type BuildTask = { id: string; title: string; done: boolean };
export type BuildGroup = { id: string; name: string; path: string; parentId: string | null; status: "planned" | "active" | "done" | "blocked"; tasks: BuildTask[] };
export type ProjectData = { schemaVersion: 1; projectName: string; importedAt: string; groups: BuildGroup[]; materials: Material[] };