import type { MaterialCategory } from "./types";
const extOf = (name: string) => name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
export function classifyFile(path: string): MaterialCategory {
  const name = path.split("/").pop()?.toLowerCase() ?? path.toLowerCase(), ext = extOf(name), all = (name + " " + path).toLowerCase();
  if (["step","stp","stl","obj","fbx","blend","3mf","iges","igs"].includes(ext)) return "CAD-Modell";
  if (["dxf","dwg","svg"].includes(ext)) return "Technische Zeichnung";
  if (["ino","cpp","c","h","hpp","py","js","ts"].includes(ext)) return "Firmware / Code";
  if (["png","jpg","jpeg","webp","gif","bmp","tif","tiff"].includes(ext)) return "Bild / Referenz";
  if (["xlsx","xls","csv","ods"].includes(ext)) return "Tabelle / Stückliste";
  if (/wiring|electrical|schematic|circuit|schalt|pinout|connector/.test(all)) return "Schaltplan";
  if (/assembly|instruction|manual|guide|install|montage|anleitung|how.?to/.test(all)) return "Anleitung";
  if (["pdf","md","txt","doc","docx","rtf"].includes(ext)) return "Dokument";
  return "Sonstige Datei";
}
export const categories: MaterialCategory[] = ["CAD-Modell","Technische Zeichnung","Anleitung","Schaltplan","Bild / Referenz","Firmware / Code","Tabelle / Stückliste","Dokument","Sonstige Datei"];