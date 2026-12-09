import type { MaterialCategory } from "./types";
const extOf = (name: string) => name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
export function classifyFile(path: string): MaterialCategory {
  const parts = path.split("/").filter(Boolean);
  const name = parts.at(-1)?.toLowerCase() ?? path.toLowerCase();
  const ext = extOf(name);
  const all = (name + " " + path).toLowerCase();
  const inElectronicsFolder = parts.some(part => part.toLowerCase() === "ohe_electronics");

  // In OpenHornet source files, PDF classification is determined by its parent folder.
  if (ext === "pdf") return inElectronicsFolder ? "Wiring Diagram" : "Assembly Instructions";
  if (["step","stp","stl","obj","fbx","blend","3mf","iges","igs"].includes(ext)) return "CAD Model";
  if (["dxf","dwg","svg"].includes(ext)) return "Technical Drawing";
  if (["ino","cpp","c","h","hpp","py","js","ts"].includes(ext)) return "Firmware / Code";
  if (["png","jpg","jpeg","webp","gif","bmp","tif","tiff"].includes(ext)) return "Image / Reference";
  if (["xlsx","xls","csv","ods"].includes(ext)) return "Spreadsheet / Bill of Materials";
  if (/wiring|electrical|schematic|circuit|schalt|pinout|connector/.test(all)) return "Wiring Diagram";
  if (/assembly|instruction|manual|guide|install|montage|anleitung|how.?to/.test(all)) return "Assembly Instructions";
  if (["md","txt","doc","docx","rtf"].includes(ext)) return "Document";
  return "Other File";
}
export const categories: MaterialCategory[] = ["CAD Model","Technical Drawing","Assembly Instructions","Wiring Diagram","Image / Reference","Firmware / Code","Spreadsheet / Bill of Materials","Document","Other File"];
