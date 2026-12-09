import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import OcctJS from "@tx-code/occt-js";
import occtWasmUrl from "@tx-code/occt-js/dist/occt-js.wasm?url";
import { getCadFiles, type StoredCadAsset } from "./assemblyStorage";
import type { AssemblyTransform, Material } from "./types";

type Props = {
  projectId: string;
  materials: Material[];
  transforms: Record<string, AssemblyTransform>;
  onTransformsChange: (transforms: Record<string, AssemblyTransform>) => void;
};
type LoadedPart = { id: string; name: string; object: THREE.Group };
type PartTreeFolder = { name: string; path: string; folders: PartTreeFolder[]; parts: LoadedPart[] };

function buildPartTree(parts: LoadedPart[]): PartTreeFolder[] {
  const root: PartTreeFolder = { name: "", path: "", folders: [], parts: [] };
  const folders = new Map<string, PartTreeFolder>();
  for (const part of parts) {
    const segments = part.id.split("/").filter(Boolean);
    const fileName = segments.pop();
    let parent = root;
    let path = "";
    for (const segment of segments) {
      path = path ? path + "/" + segment : segment;
      let folder = folders.get(path);
      if (!folder) {
        folder = { name: segment, path, folders: [], parts: [] };
        folders.set(path, folder);
        parent.folders.push(folder);
      }
      parent = folder;
    }
    if (fileName) parent.parts.push(part);
  }
  const sort = (items: PartTreeFolder[]) => {
    items.sort((a, b) => a.name.localeCompare(b.name));
    for (const folder of items) {
      folder.parts.sort((a, b) => a.name.localeCompare(b.name));
      sort(folder.folders);
    }
  };
  sort(root.folders);
  root.parts.sort((a, b) => a.name.localeCompare(b.name));
  return root.folders;
}

function PartTreeBranch({ folder, depth, selected, onSelect }: {
  folder: PartTreeFolder;
  depth: number;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="part-tree-branch">
      <button className="part-tree-folder" style={{ paddingLeft: 8 + depth * 12 }} onClick={() => setOpen(value => !value)} title={folder.path}>
        <span>{open ? "▾" : "▸"}</span><span>▰</span><b>{folder.name}</b>
        <small>{folder.folders.length + folder.parts.length}</small>
      </button>
      {open && <div>
        {folder.folders.map(child => <PartTreeBranch key={child.path} folder={child} depth={depth + 1} selected={selected} onSelect={onSelect} />)}
        {folder.parts.map(part => (
          <button key={part.id} className={selected === part.id ? "part-tree-file selected" : "part-tree-file"} style={{ paddingLeft: 22 + depth * 12 }} onClick={() => onSelect(part.id)} title={part.id}>
            <span>◇</span><b>{part.name}</b>
          </button>
        ))}
      </div>}
    </div>
  );
}

const CAD_EXTENSIONS = new Set(["step", "stp", "iges", "igs", "stl", "obj", "glb"]);
const identity = (): AssemblyTransform => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });

function applyStoredTransform(object: THREE.Object3D, transform?: AssemblyTransform) {
  const value = transform || identity();
  object.position.set(...value.position);
  object.rotation.set(...value.rotation);
  object.scale.set(...value.scale);
}

function meshFromGeometry(source: any, materials: any[] = []) {
  const geometry = new THREE.BufferGeometry();
  const positions = source.positions || source.attributes?.position?.array;
  const normals = source.normals || source.attributes?.normal?.array;
  const indices = source.indices || source.index?.array;
  if (!positions?.length) return null;
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (normals?.length) geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  if (indices?.length) geometry.setIndex(Array.from(indices));
  if (!normals?.length) geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const sourceColor = source.color || materials[source.materialIndex]?.color;
  const color = Array.isArray(sourceColor)
    ? new THREE.Color(sourceColor[0], sourceColor[1], sourceColor[2])
    : sourceColor && typeof sourceColor === "object"
      ? new THREE.Color(sourceColor.r ?? 0.72, sourceColor.g ?? 0.76, sourceColor.b ?? 0.8)
      : new THREE.Color(0.68, 0.74, 0.79);
  const material = new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.48, side: THREE.DoubleSide });
  return new THREE.Mesh(geometry, material);
}

function makeOcctNode(node: any, geometries: any[], materials: any[]): THREE.Group {
  const group = new THREE.Group();
  group.name = node.name || "CAD component";
  const transformValues = Array.isArray(node.transform) ? node.transform : ArrayBuffer.isView(node.transform) ? Array.from(node.transform as ArrayLike<number>) : null;
  if (transformValues?.length === 16) {
    group.matrix.fromArray(transformValues);
    group.matrixAutoUpdate = false;
  }
  for (const meshIndex of node.meshes || []) {
    const mesh = meshFromGeometry(geometries[meshIndex], materials);
    if (mesh) group.add(mesh);
  }
  for (const child of node.children || []) group.add(makeOcctNode(child, geometries, materials));
  return group;
}

async function parseAsset(asset: StoredCadAsset, occt: any): Promise<THREE.Group> {
  const extension = asset.name.split(".").pop()?.toLowerCase() || "";
  const buffer = await asset.blob.arrayBuffer();
  if (["step", "stp", "iges", "igs"].includes(extension)) {
    const format = ["step", "stp"].includes(extension) ? "step" : "iges";
    // A deflection of 0.0015 creates unnecessarily dense meshes for a browser
    // viewer. Scale tessellation with source size to keep large assemblies usable.
    const sizeMB = asset.blob.size / (1024 * 1024);
    const linearDeflection = sizeMB > 100 ? 0.025 : sizeMB > 30 ? 0.018 : sizeMB > 8 ? 0.012 : 0.008;
    const result = occt.ReadFile(format, new Uint8Array(buffer), {
      rootMode: "multiple-shapes",
      linearUnit: "millimeter",
      linearDeflectionType: "bounding_box_ratio",
      linearDeflection,
      angularDeflection: 0.45,
      readNames: true,
      colorMode: "source"
    });
    if (!result?.success) throw new Error("OpenCascade could not read this " + format.toUpperCase() + " file.");
    const root = new THREE.Group();
    root.name = asset.name;
    const geometries = result.geometries || [];
    const materials = result.materials || [];
    if (Array.isArray(result.rootNodes) && result.rootNodes.length) {
      for (const node of result.rootNodes) root.add(makeOcctNode(node, geometries, materials));
    } else {
      for (const geometry of geometries) {
        const mesh = meshFromGeometry(geometry, materials);
        if (mesh) root.add(mesh);
      }
    }
    return root;
  }
  if (extension === "stl") {
    const geometry = new STLLoader().parse(buffer);
    geometry.computeVertexNormals();
    const root = new THREE.Group();
    root.name = asset.name;
    root.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xb9c6ce, metalness: 0.3, roughness: 0.5 })));
    return root;
  }
  if (extension === "obj") {
    const root = new OBJLoader().parse(await asset.blob.text());
    root.name = asset.name;
    root.traverse(child => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (!mesh.material) mesh.material = new THREE.MeshStandardMaterial({ color: 0xb9c6ce, metalness: 0.25, roughness: 0.55 });
      }
    });
    return root;
  }
  if (extension === "glb") {
    const loader = new GLTFLoader();
    const gltf = await new Promise<any>((resolve, reject) => loader.parse(buffer, "", resolve, reject));
    gltf.scene.name = asset.name;
    return gltf.scene as THREE.Group;
  }
  throw new Error("Unsupported CAD format: " + extension);
}

export default function AssemblyViewer({ projectId, materials, transforms, onTransformsChange }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const partsRef = useRef<LoadedPart[]>([]);
  const selectedRef = useRef("");
  const onTransformsChangeRef = useRef(onTransformsChange);
  const transformsRef = useRef(transforms);
  const [parts, setParts] = useState<LoadedPart[]>([]);
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState<"translate" | "rotate" | "scale">("translate");
  const [status, setStatus] = useState("Loading local CAD assets…");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { onTransformsChangeRef.current = onTransformsChange; }, [onTransformsChange]);
  useEffect(() => { transformsRef.current = transforms; }, [transforms]);
  useEffect(() => { selectedRef.current = selected; }, [selected]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#111a22");
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100000);
    scene.userData.camera = camera;
    camera.position.set(900, 700, 1100);
    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
      stencil: false,
      depth: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);
    const orbit = new OrbitControls(camera, renderer.domElement);
    // Render only when something changes instead of burning a frame every tick.
    orbit.enableDamping = false;
    orbitRef.current = orbit;
    scene.add(new THREE.HemisphereLight(0xe4f0ff, 0x25313b, 2.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(800, 1200, 900);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x9bbfe0, 0.9);
    fill.position.set(-900, 400, -700);
    scene.add(fill);
    const grid = new THREE.GridHelper(4000, 80, 0x49616d, 0x263943);
    scene.add(grid);
    const axes = new THREE.AxesHelper(180);
    scene.add(axes);
    let renderRequest = 0;
    const invalidate = () => {
      if (renderRequest) return;
      renderRequest = requestAnimationFrame(() => {
        renderRequest = 0;
        renderer.render(scene, camera);
      });
    };
    scene.userData.invalidate = invalidate;
    orbit.addEventListener("change", invalidate);
    const gizmo = new TransformControls(camera, renderer.domElement);
    gizmo.setMode(mode);
    gizmo.addEventListener("change", invalidate);
    let pendingTransform: AssemblyTransform | null = null;
    let pendingId = "";
    gizmo.addEventListener("dragging-changed", event => {
      orbit.enabled = !event.value;
      if (!event.value && pendingTransform && pendingId) {
        const next = { ...transformsRef.current, [pendingId]: pendingTransform };
        transformsRef.current = next;
        onTransformsChangeRef.current(next);
        pendingTransform = null;
        pendingId = "";
      }
    });
    gizmo.addEventListener("objectChange", () => {
      const object = gizmo.object;
      const id = selectedRef.current;
      if (!object || !id) return;
      pendingId = id;
      pendingTransform = {
        position: [object.position.x, object.position.y, object.position.z],
        rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
        scale: [object.scale.x, object.scale.y, object.scale.z]
      };
    });
    transformRef.current = gizmo;
    scene.add(gizmo.getHelper());
    const resize = () => {
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      invalidate();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    invalidate();
    return () => {
      if (renderRequest) cancelAnimationFrame(renderRequest);
      observer.disconnect();
      gizmo.detach();
      gizmo.dispose();
      orbit.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
      sceneRef.current = null;
      transformRef.current = null;
      orbitRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (transformRef.current) transformRef.current.setMode(mode);
  }, [mode]);

  useEffect(() => {
    const gizmo = transformRef.current;
    const object = partsRef.current.find(part => part.id === selected)?.object;
    if (gizmo) {
      if (object) gizmo.attach(object);
      else gizmo.detach();
    }
  }, [selected, parts]);

  const focusAll = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const box = new THREE.Box3();
    for (const part of partsRef.current) box.expandByObject(part.object);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 100);
    const camera = (scene as any).userData.camera as THREE.PerspectiveCamera | undefined;
    if (camera) {
      camera.position.set(center.x + radius * 1.5, center.y + radius * 1.1, center.z + radius * 1.7);
      camera.lookAt(center);
    }
    if (orbitRef.current) orbitRef.current.target.copy(center);
    (scene.userData.invalidate as (() => void) | undefined)?.();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const scene = sceneRef.current;
      if (!scene) return;
      setBusy(true);
      setStatus("Reading original CAD geometry from this browser…");
      setErrors([]);
      for (const part of partsRef.current) scene.remove(part.object);
      partsRef.current = [];
      setParts([]);
      try {
        const stored = await getCadFiles(projectId);
        if (cancelled) return;
        const supported = stored.filter(file => CAD_EXTENSIONS.has(file.name.split(".").pop()?.toLowerCase() || ""));
        if (!supported.length) {
          setStatus(materials.some(material => CAD_EXTENSIONS.has(material.ext)) ? "CAD files are listed, but their local source data is missing. Re-import the original ZIP on this device." : "No supported CAD files found. Import a ZIP containing STEP, IGES, STL, OBJ or GLB files.");
          return;
        }
        setStatus("Initializing OpenCascade WebAssembly…");
        const occt = await OcctJS({
          locateFile(filename: string) {
            if (filename.endsWith(".wasm")) return occtWasmUrl;
            return filename;
          }
        });
        if (cancelled) return;
        const loaded: LoadedPart[] = [];
        const failures: string[] = [];
        let completed = 0;
        for (const asset of supported) {
          try {
            setStatus("Loading " + asset.name + "…");
            const object = await parseAsset(asset, occt);
            object.name = asset.name;
            object.userData.assetPath = asset.path;
            applyStoredTransform(object, transformsRef.current[asset.path]);
            loaded.push({ id: asset.path, name: asset.name, object });
          } catch (error) {
            failures.push(asset.name + ": " + (error instanceof Error ? error.message : "Import failed"));
          }
          completed++;
          setStatus(`Processed ${completed}/${supported.length} CAD files…`);
          // Yield between files so the browser can update progress and respond.
          await new Promise<void>(resolve => window.setTimeout(resolve, 0));
          if (cancelled) return;
        }
        if (cancelled) return;

        // Separate exports often all have a local origin at (0,0,0), so they
        // overlap even though no assembly placement data exists. Detect that
        // case and create a reversible exploded layout instead of stacking them.
        const withoutSavedPlacement = loaded.filter(part => !transformsRef.current[part.id]);
        let autoSpaced = false;
        if (withoutSavedPlacement.length > 1) {
          const boxes = withoutSavedPlacement.map(part => new THREE.Box3().setFromObject(part.object));
          const centers = boxes.map(box => box.getCenter(new THREE.Vector3()));
          const maxExtent = Math.max(1, ...boxes.map(box => {
            const size = box.getSize(new THREE.Vector3());
            return Math.max(size.x, size.y, size.z);
          }));
          const centerSpread = Math.max(...centers.map(center => center.length()));
          if (centerSpread < maxExtent * 0.2) {
            let cursorX = 0;
            let cursorZ = 0;
            let rowDepth = 0;
            const rowLimit = maxExtent * Math.sqrt(withoutSavedPlacement.length) * 2.5;
            for (let i = 0; i < withoutSavedPlacement.length; i++) {
              const part = withoutSavedPlacement[i];
              const box = boxes[i];
              const size = box.getSize(new THREE.Vector3());
              const center = box.getCenter(new THREE.Vector3());
              const width = Math.max(size.x, maxExtent * 0.04);
              const depth = Math.max(size.z, maxExtent * 0.04);
              if (cursorX > 0 && cursorX + width > rowLimit) {
                cursorX = 0;
                cursorZ += rowDepth + maxExtent * 0.12;
                rowDepth = 0;
              }
              part.object.position.x += cursorX + width / 2 - center.x;
              part.object.position.y -= center.y;
              part.object.position.z += cursorZ + depth / 2 - center.z;
              cursorX += width + maxExtent * 0.12;
              rowDepth = Math.max(rowDepth, depth);
            }
            autoSpaced = true;
          }
        }
        for (const part of loaded) scene.add(part.object);
        partsRef.current = loaded;
        setParts(loaded);
        setErrors(failures);
        (scene.userData.invalidate as (() => void) | undefined)?.();
        setSelected(loaded[0]?.id || "");
        selectedRef.current = loaded[0]?.id || "";
        if (loaded.length) {
          const box = new THREE.Box3();
          for (const part of loaded) box.expandByObject(part.object);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const radius = Math.max(size.x, size.y, size.z, 100);
          const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100000);
          camera.position.set(center.x + radius * 1.5, center.y + radius * 1.1, center.z + radius * 1.7);
          camera.lookAt(center);
          // The renderer camera is stored by the scene setup below.
          const activeCamera = scene.userData.camera as THREE.PerspectiveCamera | undefined;
          if (activeCamera) {
            activeCamera.position.copy(camera.position);
            activeCamera.lookAt(center);
            activeCamera.updateProjectionMatrix();
          }
          if (orbitRef.current) orbitRef.current.target.copy(center);
          (scene.userData.invalidate as (() => void) | undefined)?.();
          setStatus(loaded.length + " CAD file(s) loaded." + (autoSpaced
            ? " Parts without assembly placement data were automatically spaced out; arrange them into the final assembly manually."
            : " Original assembly coordinates retained where present."));
        } else {
          setStatus("No CAD geometry could be loaded.");
        }
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Could not load CAD assets.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [projectId, materials]);

  const partTree = buildPartTree(parts);\n\n  return <div className="assembly-workspace">
    <div className="assembly-toolbar">
      <div className="assembly-modes">
        <button className={mode === "translate" ? "active" : ""} onClick={() => setMode("translate")}>Move</button>
        <button className={mode === "rotate" ? "active" : ""} onClick={() => setMode("rotate")}>Rotate</button>
        <button className={mode === "scale" ? "active" : ""} onClick={() => setMode("scale")}>Scale</button>
      </div>
      <button onClick={focusAll} disabled={!parts.length}>Fit view</button>
      <button onClick={() => {
        const part = partsRef.current.find(item => item.id === selected);
        if (!part) return;
        applyStoredTransform(part.object);
        const next = { ...transformsRef.current };
        delete next[selected];
        transformsRef.current = next;
        onTransformsChangeRef.current(next);
      }} disabled={!selected}>Reset selected</button>
      <span>{parts.length} loaded part file(s)</span>
    </div>
    <div className="assembly-layout">
      <aside className="assembly-parts">
        <strong>CAD assembly tree</strong>
        {partTree.map(folder => <PartTreeBranch key={folder.path} folder={folder} depth={0} selected={selected} onSelect={setSelected} />)}
        {!parts.length && <p>CAD files from the imported ZIP will appear here, nested by their actual folders.</p>}
        <small>STEP / STP · IGES / IGS · STL · OBJ · GLB</small>
      </aside>
      <div className="assembly-viewport" ref={hostRef}>
        {!parts.length && <div className="assembly-empty">{busy ? "Preparing CAD viewer…" : status}</div>}
      </div>
    </div>
    <div className="assembly-status">{status}</div>
    {errors.length > 0 && <div className="assembly-errors">{errors.map(error => <div key={error}>{error}</div>)}</div>}
    <p className="assembly-note">STEP / IGES assembly coordinates are imported from the CAD hierarchy when supplied by the source file. Separately exported parts without placement metadata keep their source coordinates and may need manual alignment. Adjustments are saved as project transforms; original CAD files remain unchanged in this browser's IndexedDB.</p>
  </div>;
}
