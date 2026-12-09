export type MaterialCategory = "CAD Model" | "Technical Drawing" | "Assembly Instructions" | "Wiring Diagram" | "Image / Reference" | "Firmware / Code" | "Spreadsheet / Bill of Materials" | "Document" | "Other File";
export type Material = { id: string; name: string; path: string; ext: string; category: MaterialCategory; size: number; groupId: string };
export type BuildTask = { id: string; title: string; done: boolean };
export type BuildGroup = { id: string; name: string; path: string; parentId: string | null; status: "planned" | "active" | "done" | "blocked"; tasks: BuildTask[] };
export type AssemblyTransform = { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] };
export type ProjectData = { schemaVersion: 1 | 2; projectName: string; importedAt: string; groups: BuildGroup[]; materials: Material[]; assemblyProjectId?: string; assemblyTransforms?: Record<string, AssemblyTransform> };