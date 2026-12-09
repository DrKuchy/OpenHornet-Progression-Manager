import type { MaterialCategory } from "./types";
const extOf = (name: string) => name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
export function classifyFile(path: string): MaterialCategory {
  const parts = path.split("/").filter(Boolean);
  const name = parts.at(-1)?.toLowerCase() ?? path.toLowerCase();
  const ext = extOf(name);
  const all = (name + " " + path).toLowerCase();
  const inElectronicsFolder = parts.some(part => part.toLowerCase() === "ohe_electronics");

  // In OpenHornet source files, PDF classification is determined by its parent folder.
  if (ext === "pdf") return inElectronicsFolder ? "Schaltplan" : "Anleitung";
  if (["step","stp","stl","obj","fbx","blend","3mf","iges","igs"].includes(ext)) return "CAD-Modell";
  if (["dxf","dwg","svg"].includes(ext)) return "Technische Zeichnung";
  if (["ino","cpp","c","h","hpp","py","js","ts"].includes(ext)) return "Firmware / Code";
  if (["png","jpg","jpeg","webp","gif","bmp","tif","tiff"].includes(ext)) return "Bild / Referenz";
  if (["xlsx","xls","csv","ods"].includes(ext)) return "Tabelle / Stückliste";
  if (/wiring|electrical|schematic|circuit|schalt|pinout|connector/.test(all)) return "Schaltplan";
  if (/assembly|instruction|manual|guide|install|montage|anleitung|how.?to/.test(all)) return "Anleitung";
  if (["md","txt","doc","docx","rtf"].includes(ext)) return "Dokument";
  return "Sonstige Datei";
}
export const categories: MaterialCategory[] = ["CAD-Modell","Technische Zeichnung","Anleitung","Schaltplan","Bild / Referenz","Firmware / Code","Tabelle / Stückliste","Dokument","Sonstige Datei"];