export type StoredCadAsset = { projectId: string; path: string; name: string; blob: Blob };

const DB_NAME = "opm-cad-assets";
const STORE_NAME = "assets";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: ["projectId", "path"] });
        store.createIndex("projectId", "projectId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open CAD asset storage."));
  });
}

export async function saveCadFiles(projectId: string, files: Array<{ path: string; name: string; blob: Blob }>) {
  if (!projectId) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const cursorRequest = store.index("projectId").openCursor(projectId);
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (cursor) { cursor.delete(); cursor.continue(); }
      else for (const file of files) store.put({ projectId, ...file });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not save CAD files locally."));
    tx.onabort = () => reject(tx.error || new Error("CAD file storage transaction was aborted."));
  });
  db.close();
}

export async function getCadFiles(projectId: string): Promise<StoredCadAsset[]> {
  if (!projectId) return [];
  const db = await openDatabase();
  const records = await new Promise<StoredCadAsset[]>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).index("projectId").getAll(projectId);
    request.onsuccess = () => resolve(request.result as StoredCadAsset[]);
    request.onerror = () => reject(request.error || new Error("Could not read locally stored CAD files."));
  });
  db.close();
  return records;
}
