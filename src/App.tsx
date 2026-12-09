import { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import ReactFlow, { Background, BaseEdge, Controls, Handle, MiniMap, Position, type EdgeProps, type Node, type Edge } from "reactflow";
import "reactflow/dist/style.css";
import { Activity, Archive, Box, CheckCircle2, Cloud, File, FileText, Folder, FolderOpen, FolderTree, GitBranch, HardDrive, LayoutDashboard, LockKeyhole, Package, Search, Settings, Upload, Wrench } from "lucide-react";
import { categories, classifyFile } from "./classifier";
import AssemblyViewer from "./AssemblyViewer";
import { saveCadFiles } from "./assemblyStorage";
import { loadProject, saveProject, type GitHubConfig } from "./github";
import type { BuildGroup, Material, ProjectData } from "./types";
type Page = "dashboard"|"tree"|"3d"|"materials"|"tasks"|"import"|"settings";
const blank: ProjectData = {schemaVersion:1,projectName:"OpenHornet",importedAt:"",groups:[],materials:[]};
const labels = {planned:"Planned",active:"In progress",done:"Complete",blocked:"Blocked"};
const legacyCategories: Record<string, Material["category"]> = {
 "CAD-Modell":"CAD Model",
 "Technische Zeichnung":"Technical Drawing",
 "Anleitung":"Assembly Instructions",
 "Schaltplan":"Wiring Diagram",
 "Bild / Referenz":"Image / Reference",
 "Firmware / Code":"Firmware / Code",
 "Tabelle / Stückliste":"Spreadsheet / Bill of Materials",
 "Dokument":"Document",
 "Sonstige Datei":"Other File"
};
const normalizeProjectData = (project: ProjectData): ProjectData => ({
 ...project,
 materials: project.materials.map(material => ({
  ...material,
  category: legacyCategories[material.category] || material.category
 }))
});
const uid = () => crypto.randomUUID();
const progressOf = (g:BuildGroup) => g.tasks.length ? Math.round(g.tasks.filter(t=>t.done).length/g.tasks.length*100) : g.status==="done"?100:0;
const UPSTREAM_OWNER = "DrKuchy";
const UPSTREAM_REPO = "OpenHornet-Progression-Manager";
function initialRepositoryConfig() {
 const host = window.location.hostname.toLowerCase();
 const isGithubPages = host.endsWith(".github.io");
 const detectedOwner = isGithubPages ? host.slice(0, -".github.io".length) : "";
 const detectedRepo = isGithubPages ? window.location.pathname.split("/").filter(Boolean)[0] || "" : "";
 const detected = { owner: detectedOwner, repo: detectedRepo, branch: "main" };
 try {
  const saved = JSON.parse(localStorage.getItem("opm-config") || "null");
  if (saved && !(saved.owner === UPSTREAM_OWNER && saved.repo === UPSTREAM_REPO)) {
   return { owner: saved.owner || "", repo: saved.repo || "", branch: saved.branch || "main" };
  }
 } catch {}
 return detected;
}
export default function App() {
 const [page,setPage]=useState<Page>("dashboard");
 const [data,setData]=useState<ProjectData>(()=>{try{const stored=JSON.parse(localStorage.getItem("opm-data")||"null")||blank;return normalizeProjectData(stored)}catch{return blank}});
 const [selected,setSelected]=useState("");
 const [graphFocus,setGraphFocus]=useState("root");
 const [query,setQuery]=useState("");
 const [taskQuery,setTaskQuery]=useState("");
 const [filter,setFilter]=useState("All categories");
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("Local workspace ready");
 const [config,setConfig]=useState(initialRepositoryConfig);
 const [token,setToken]=useState("");
 const zipRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{let cancelled=false;if(!config.owner||!config.repo){setMessage("Set your personal GitHub repository in Settings to sync progress.");return;}setMessage("Loading repository progress…");loadProject({...config,token:""}).then(loaded=>{if(cancelled)return;if(loaded){saveLocal(normalizeProjectData(loaded));setSelected(loaded.groups[0]?.id||"");setMessage("Repository progress loaded.");}else setMessage("No saved progress in this repository yet.");}).catch(e=>{if(!cancelled)setMessage(e instanceof Error?e.message:"Could not load repository progress.");});return()=>{cancelled=true;};},[]);
 const saveLocal=(next:ProjectData)=>{setData(next);localStorage.setItem("opm-data",JSON.stringify(next));};
 const total=data.groups.reduce((n,g)=>n+g.tasks.length,0), done=data.groups.reduce((n,g)=>n+g.tasks.filter(t=>t.done).length,0);
 const filtered=useMemo(()=>data.materials.filter(m=>(filter==="All categories"||m.category===filter)&&(`${m.name} ${m.path}`).toLowerCase().includes(query.toLowerCase())),[data.materials,filter,query]);
 const filteredTaskGroups=useMemo(()=>data.groups.map(g=>({...g,tasks:g.tasks.filter(t=>(`${t.title} ${g.name} ${g.path}`).toLowerCase().includes(taskQuery.toLowerCase()))})).filter(g=>g.tasks.length>0),[data.groups,taskQuery]);
 const active=data.groups.find(g=>g.id===selected)||data.groups[0];
 const graph=useMemo(()=>makeGraph(data,graphFocus),[data,graphFocus]);
 const nodeTypes=useMemo(()=>({folder:GraphNode,file:GraphNode}),[]);
 const edgeTypes=useMemo(()=>({fileSpine:FileSpineEdge}),[]);
 async function importZip(file?:File){
  if(!file)return;setBusy(true);setMessage("Analyzing archive…");
  try{
   const zip=await JSZip.loadAsync(file), paths=Object.keys(zip.files).filter(p=>!zip.files[p].dir&&!p.startsWith("__MACOSX/")&&!p.split("/").pop()?.startsWith("."));
   const folders=new Set<string>();
   for(const p of paths){const parts=p.split("/").filter(Boolean);if(parts.length===1)folders.add("Other files");else for(let i=1;i<parts.length;i++)folders.add(parts.slice(0,i).join("/"));}
   const map=new Map<string,BuildGroup>();
   const groups=[...folders].sort((a,b)=>a.split("/").length-b.split("/").length||a.localeCompare(b)).map(path=>{const parts=path.split("/"),parent=parts.length>1?parts.slice(0,-1).join("/"):null;const g:BuildGroup={id:uid(),name:parts.at(-1)!,path,parentId:parent?map.get(parent)?.id||null:null,status:"planned",tasks:["Review source files","Identify required components","Prepare assembly","Complete assembly","Verify integration"].map(title=>({id:uid(),title,done:false}))};map.set(path,g);return g;});
   const projectName=file.name.replace(/\.zip$/i,"");
   const reuseAssemblyProject=data.projectName===projectName&&!!data.assemblyProjectId;
   const assemblyProjectId=reuseAssemblyProject?data.assemblyProjectId!:uid();
   const assemblyTransforms=reuseAssemblyProject?(data.assemblyTransforms||{}):{};
   const cadExtensions=new Set(["step","stp","iges","igs","stl","obj","glb"]);
   const cadFiles:Array<{path:string;name:string;blob:Blob}>=[];
   for(const path of paths){const ext=path.split(".").pop()?.toLowerCase()||"";if(cadExtensions.has(ext)){cadFiles.push({path,name:path.split("/").pop()||path,blob:await zip.files[path].async("blob")});}}
   await saveCadFiles(assemblyProjectId,cadFiles);
   const materials:Material[]=paths.map(path=>{const parts=path.split("/"),folder=parts.length>1?parts.slice(0,-1).join("/"):"Other files",name=parts.at(-1)!,entry=zip.files[path];return{id:uid(),name,path,ext:name.includes(".")?name.split(".").pop()!.toLowerCase():"",category:classifyFile(path),size:(entry as any)._data?.uncompressedSize||0,groupId:map.get(folder)?.id||""};});
   const next={schemaVersion:2 as const,projectName,importedAt:new Date().toISOString(),groups,materials,assemblyProjectId,assemblyTransforms};saveLocal(next);setSelected(groups[0]?.id||"");setGraphFocus("root");setPage("dashboard");setMessage(`Imported ${materials.length} files across ${groups.length} groups.`);
  }catch(e){setMessage(e instanceof Error?e.message:"Could not read ZIP archive.");}finally{setBusy(false);if(zipRef.current)zipRef.current.value="";}
 }
 const update=(gid:string,patch:Partial<BuildGroup>)=>saveLocal({...data,groups:data.groups.map(g=>g.id===gid?{...g,...patch}:g)});
 const toggle=(gid:string,tid:string,checked:boolean)=>saveLocal({...data,groups:data.groups.map(g=>g.id===gid?{...g,tasks:g.tasks.map(t=>t.id===tid?{...t,done:checked}:t),status:g.tasks.every(t=>t.id===tid?checked:t.done)?"done":"active"}:g)});
 const category=(mid:string,c:Material["category"])=>saveLocal({...data,materials:data.materials.map(m=>m.id===mid?{...m,category:c}:m)});
 async function sync(mode:"load"|"save"){if(!config.owner.trim()||!config.repo.trim()){setMessage("Enter your own GitHub repository in Settings first.");return;}if(mode==="save"&&config.owner.toLowerCase()===UPSTREAM_OWNER.toLowerCase()&&config.repo.toLowerCase()===UPSTREAM_REPO.toLowerCase()){setMessage("Publishing to the original project is disabled. Use your own fork.");return;}if(mode==="save"&&!token){setMessage("Enter a fine-grained token for your own repository.");return;}setBusy(true);try{const cfg:GitHubConfig={...config,owner:config.owner.trim(),repo:config.repo.trim(),branch:config.branch.trim()||"main",token:mode==="save"?token:""};if(mode==="save"){await saveProject(cfg,data);setMessage("Progress published to your own GitHub repository.");}else{const loaded=await loadProject(cfg);if(loaded){saveLocal(normalizeProjectData(loaded));setSelected(loaded.groups[0]?.id||"");setMessage("Your repository progress was loaded.");}else setMessage("No saved progress in this repository yet.");}}catch(e){setMessage(e instanceof Error?e.message:"GitHub sync failed.");}finally{setBusy(false);}}
 const nav:[Page,string,any][]=[["dashboard","Overview",LayoutDashboard],["tree","Build tree",GitBranch],["3d","3D View",Box],["materials","Materials",Package],["tasks","Tasks",Wrench],["import","ZIP import",Archive],["settings","Settings",Settings]];
 return <div className="shell">
  <aside className="sidebar"><div className="brand"><div className="brand-icon"><Wrench/></div><div><b>OPENHORNET</b><span>PROGRESSION MANAGER <i>OPM / 0.5.0</i></span></div></div><div className="nav-caption">PROJECT CONTROL</div><nav>{nav.map(([key,label,Icon])=><button key={key} className={page===key?"nav active":"nav"} onClick={()=>setPage(key)}><Icon size={17}/>{label}</button>)}</nav><div className="sidebar-foot"><span className="pulse"/> PUBLIC BUILD PROJECT<br/><small>PERSONAL GITHUB WORKSPACE</small></div></aside>
  <main><header><div><small>PROJECT / OPENHORNET</small><h1>{nav.find(n=>n[0]===page)?.[1]}</h1></div><div className="header-actions"><span>{message}</span><button className="primary" onClick={()=>sync("save")} disabled={busy}><Cloud size={16}/> Publish progress</button></div></header>
  {page==="dashboard"&&<section className="content"><div className="intro"><div><small>SYSTEM OVERVIEW / OPM</small><h2>{data.projectName}</h2><p>OpenHornet cockpit build · public progress workspace</p></div><button onClick={()=>setPage("import")}><Upload size={16}/> Import source ZIP</button></div><div className="stats"><Stat icon={<Activity/>} label="Overall progress" value={total?Math.round(done/total*100)+"%":"—"} detail={done+" of "+total+" tasks completed"}/><Stat icon={<FolderTree/>} label="Build groups" value={data.groups.length} detail="Detected from source folders"/><Stat icon={<Package/>} label="Materials" value={data.materials.length} detail="Classified project files"/><Stat icon={<CheckCircle2/>} label="Completed tasks" value={done} detail="Across all build groups"/></div><div className="panel dashboard-3d"><div className="dashboard-3d-heading"><h3><Box size={17}/> CAD assembly editor</h3><button onClick={()=>setPage("3d")}>Open CAD editor <Box size={15}/></button></div><p className="assembly-note">Load and position original STEP, IGES, STL, OBJ and GLB geometry in the interactive assembly workspace. The previous schematic block preview has been replaced by the real CAD viewer.</p></div><div className="panel"><h3><GitBranch size={17}/> Build status</h3>{data.groups.length?data.groups.slice(0,8).map(g=><div className="group-line" key={g.id}><b>{g.name}</b><div className="bar"><span style={{width:progressOf(g)+"%"}}/></div><small>{progressOf(g)}%</small></div>):<Empty text="No build structure yet. Import your OpenHornet ZIP archive to generate the initial tree."/>}</div></section>}
  {page==="tree"&&<section className="content"><div className="section-title"><h2>Visual build tree</h2><p>Folder-derived assembly groups and their progress.</p></div><div className="graph-shell"><div className="graph-legend"><span><i className="legend-folder main"/> Main module</span><span><i className="legend-folder sub"/> Submodule</span><span><i className="legend-folder deep"/> Nested module</span><span><i className="legend-file cad"/> CAD</span><span><i className="legend-file doc"/> Document</span><span><i className="legend-file image"/> Image</span></div><div className="flow"><ReactFlow key={graphFocus} nodes={graph.nodes} edges={graph.edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} fitView fitViewOptions={{padding:0.12}} minZoom={0.01} maxZoom={4} onNodeClick={(_,n)=>{if(n.type==="folder"){setGraphFocus(n.id);if(n.id!=="root")setSelected(n.id);}}} nodesDraggable={false} nodesConnectable={false} elementsSelectable><Background color="#34444d" gap={24}/><Controls/><MiniMap nodeColor={n=>String((n.data as any).color||"#557")}/></ReactFlow></div><div className="graph-selection">{active?<><strong>{active.name}</strong><span>{active.path}</span><select value={active.status} onChange={e=>update(active.id,{status:e.target.value as BuildGroup["status"]})}>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><b>{progressOf(active)}% complete</b>{active.tasks.map(t=><label className="task" key={t.id}><input type="checkbox" checked={t.done} onChange={e=>toggle(active.id,t.id,e.target.checked)}/>{t.title}</label>)}</>:<Empty text="Select a module in the graph to inspect its progress."/>}</div></div></section>}
  {page==="3d"&&<section className="content"><div className="section-title"><h2>CAD assembly editor</h2><p>Inspect real CAD geometry and manually correct part placement.</p></div><AssemblyViewer projectId={data.assemblyProjectId||""} materials={data.materials} transforms={data.assemblyTransforms||{}} onTransformsChange={assemblyTransforms=>saveLocal({...data,assemblyTransforms})}/></section>}
  {page==="materials"&&<section className="content"><div className="section-title"><h2>Material manager</h2><p>Detected files, drawings, manuals and CAD assets.</p></div><div className="panel"><div className="toolbar"><div className="search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search files…"/></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option>All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></div>{filtered.map(m=><div className="material" key={m.id}><FileText size={17}/><div><b>{m.name}</b><small>{m.path}</small></div><select value={m.category} onChange={e=>category(m.id,e.target.value as Material["category"])}>{categories.map(c=><option key={c}>{c}</option>)}</select><small>{(m.size/1024).toFixed(1)} KB</small></div>)}{!filtered.length&&<Empty text="No materials match this filter."/ >}</div></section>}
  {page==="tasks"&&<section className="content"><div className="section-title"><h2>Build tasks</h2><p>Search and track work packages across all detected groups.</p></div><div className="panel"><div className="toolbar"><div className="search"><Search size={16}/><input value={taskQuery} onChange={e=>setTaskQuery(e.target.value)} placeholder="Search build tasks or groups…"/></div><small className="task-count">{filteredTaskGroups.reduce((n,g)=>n+g.tasks.length,0)} matching tasks</small></div>{filteredTaskGroups.map(g=><div className="task-group" key={g.id}><h3>{g.name}</h3>{g.tasks.map(t=><label className="task" key={t.id}><input type="checkbox" checked={t.done} onChange={e=>toggle(g.id,t.id,e.target.checked)}/>{t.title}</label>)}</div>)}{!data.groups.length&&<Empty text="Import your OpenHornet ZIP to generate tasks."/ >}{data.groups.length>0&&!filteredTaskGroups.length&&<Empty text="No build tasks match your search."/ >}</div></section>}
  {page==="import"&&<section className="content"><div className="section-title"><h2>Import OpenHornet files</h2><p>Analyze a ZIP archive and turn its folder structure into build groups.</p></div><div className="panel upload" onClick={()=>zipRef.current?.click()}><Archive size={36}/><h3>Select ZIP archive</h3><p>Files are parsed locally in this browser. Original archive contents are not uploaded.</p><button className="primary"><Upload size={16}/> Choose ZIP</button><input ref={zipRef} hidden type="file" accept=".zip" onChange={e=>importZip(e.target.files?.[0])}/>{busy&&<p>Analyzing…</p>}</div></section>}
  {page==="settings"&&<section className="content"><div className="section-title"><h2>Repository settings</h2><p>Connect your own fork or GitHub repository. Your changes are published only there.</p></div><div className="panel settings"><h3><HardDrive size={18}/> Your GitHub repository</h3><Field label="Owner" value={config.owner} onChange={v=>setConfig({...config,owner:v})}/><Field label="Repository" value={config.repo} onChange={v=>setConfig({...config,repo:v})}/><Field label="Branch" value={config.branch} onChange={v=>setConfig({...config,branch:v})}/><Field label="Fine-grained personal access token" secret value={token} onChange={setToken}/><div className="actions"><button onClick={()=>{localStorage.setItem("opm-config",JSON.stringify(config));setMessage("Repository settings saved locally.");}}>Save settings</button><button className="primary" disabled={busy} onClick={()=>sync("load")}><Cloud size={16}/> Load repository progress</button></div><p className="security"><LockKeyhole size={17}/> Fork this project on GitHub, then enter your fork's owner, repository and branch above. Create a fine-grained token for that repository with Contents: Read and write. The token stays in memory only and is never saved in local storage or committed. Publishing to the original DrKuchy repository is blocked; Publish writes only to the repository configured above.</p></div></section>}
  </main>
 </div>;
}
function Stat({icon,label,value,detail}:{icon:React.ReactNode,label:string,value:string|number,detail:string}){return <div className="stat"><div>{icon}</div><small>{label}</small><strong>{value}</strong><p>{detail}</p></div>}
function Empty({text}:{text:string}){return <div className="empty">{text}</div>}
function ThreeDView({groups,compact=false}:{groups:BuildGroup[];compact?:boolean}){
 const [mode,setMode]=useState<"isometric"|"front"|"top">("isometric");
 return <div className={compact?"three-d-wrap compact":"three-d-wrap"}>
  <div className="three-d-toolbar">
   <div><button className={mode==="isometric"?"view-mode active":"view-mode"} onClick={()=>setMode("isometric")}>Isometric</button><button className={mode==="front"?"view-mode active":"view-mode"} onClick={()=>setMode("front")}>Front</button><button className={mode==="top"?"view-mode active":"view-mode"} onClick={()=>setMode("top")}>Top</button></div>
   <span>{groups.length} build modules</span>
  </div>
  <div className={"three-d-scene scene-"+mode}>
   {groups.map((g,i)=><div className="three-d-block" key={g.id} style={{"--depth":Math.min(g.path.split("/").length-1,4),"--index":i} as React.CSSProperties}>
    <div className="three-d-top"><b>{g.name}</b><span>{progressOf(g)}%</span></div>
    <div className="three-d-front"><span>{g.tasks.filter(t=>t.done).length}/{g.tasks.length} tasks complete</span><i><em style={{width:progressOf(g)+"%"}}/></i></div>
    <div className="three-d-side"/>
   </div>)}
   {!groups.length&&<Empty text="Import a ZIP archive to generate the 3D build view."/>}
  </div>
 </div>
}
function Field({label,value,onChange,secret}:{label:string,value:string,onChange:(v:string)=>void,secret?:boolean}){return <label className="field"><span>{label}</span><input type={secret?"password":"text"} value={value} onChange={e=>onChange(e.target.value)}/></label>}

function makeGraph(data:ProjectData,focusId:string):{nodes:Node[];edges:Edge[]}{
 const groups=data.groups,materials=data.materials,nodes:Node[]=[],edges:Edge[]=[];
 const byId=new Map(groups.map(g=>[g.id,g]));
 const childrenById=new Map<string,BuildGroup[]>();
 const filesById=new Map<string,Material[]>();
 for(const g of groups){const list=childrenById.get(g.parentId||"")||[];list.push(g);childrenById.set(g.parentId||"",list);}
 for(const file of materials){const list=filesById.get(file.groupId||"")||[];list.push(file);filesById.set(file.groupId||"",list);}
 const children=(id:string)=>childrenById.get(id)||[];
 const files=(id:string)=>filesById.get(id)||[];
 const focused=focusId!=="root"&&byId.has(focusId);
 const pathToFocus:string[]=[];
 if(focused){let current:BuildGroup|undefined=byId.get(focusId);const seen=new Set<string>();while(current&&!seen.has(current.id)){seen.add(current.id);pathToFocus.unshift(current.id);current=current.parentId?byId.get(current.parentId):undefined;}}
 const pathSet=new Set(pathToFocus),pathChild=new Map<string,string>();
 for(let i=0;i<pathToFocus.length-1;i++)pathChild.set(pathToFocus[i],pathToFocus[i+1]);
 const subtree=new Set<string>();
 const addSubtree=(id:string)=>{if(subtree.has(id))return;subtree.add(id);for(const child of children(id))addSubtree(child.id);};
 if(focused)addSubtree(focusId);
 const visibleChildren=(id:string)=>focused&&pathSet.has(id)&&id!==focusId?(pathChild.has(id)?children(id).filter(g=>g.id===pathChild.get(id)):[]):children(id).filter(g=>!focused||subtree.has(g.id));
 const visibleFiles=(id:string)=>focused&&!subtree.has(id)?[]:files(id);
 const roots=focused?(pathToFocus.length?[byId.get(pathToFocus[0])!]:[]):children("").filter(g=>!g.parentId);
 const rootFiles=focused?[]:files("");
 const X_GAP=225, Y_GAP=132, FILE_GAP=54, NODE_WIDTH=204, FILE_WIDTH=190;
 // A folder with many files reserves one horizontal slot; its files form a vertical column.
 const spanCache=new Map<string,number>();
 const measure=(g:BuildGroup):number=>{
  const cached=spanCache.get(g.id);if(cached!==undefined)return cached;
  const childSpan=visibleChildren(g.id).reduce((n,c)=>n+measure(c),0);
  const ownFiles=visibleFiles(g.id).length;
  const fileSpan=ownFiles>0?1:0;
  const result=Math.max(1,childSpan+fileSpan);
  spanCache.set(g.id,result);return result;
 };
 const total=roots.reduce((n,g)=>n+measure(g),0)+rootFiles.length;
 const rootCenter=Math.max(1,total)*X_GAP/2;
 nodes.push({id:"root",type:"folder",position:{x:rootCenter-NODE_WIDTH/2,y:0},sourcePosition:Position.Bottom,targetPosition:Position.Top,data:{label:"OpenHornet Project",color:"#83b99a",meta:groups.length+" folders · "+materials.length+" files"}});
 const addFolderEdge=(parent:string,child:string)=>edges.push({id:parent+"-"+child,source:parent,target:child,type:"smoothstep",style:{stroke:"#526d69",strokeWidth:1.7}});
 const addFileEdge=(parent:string,child:string)=>edges.push({id:parent+"-"+child,source:child,target:parent,sourceHandle:"right",targetHandle:"files-bottom",type:"fileSpine",style:{stroke:"#46565e",strokeWidth:1.55}});
 const placeFiles=(list:Material[],parent:string,startSlot:number,level:number)=>{
  // Every folder gets one compact file column, regardless of how many files it contains.
  // This keeps the graph narrow; files never consume horizontal layout slots.
  const center=(startSlot+0.5)*X_GAP;
  list.forEach((file,i)=>{
   const id="file-"+file.id,fc=fileColor(file);
   nodes.push({id,type:"file",position:{x:center-FILE_WIDTH/2,y:level*Y_GAP+i*FILE_GAP},targetPosition:Position.Left,sourcePosition:Position.Right,data:{label:file.name,color:fc.color,meta:fc.label}});
   addFileEdge(parent,id);
  });
  return 1;
 };
 const place=(g:BuildGroup,level:number,parent:string,startSlot:number)=>{
  const childGroups=visibleChildren(g.id),ownFiles=visibleFiles(g.id),width=measure(g);
  const center=(startSlot+width/2)*X_GAP;
  const color=level===1?"#86c49b":level===2?"#8db8e3":"#d6b17c";
  nodes.push({id:g.id,type:"folder",position:{x:center-NODE_WIDTH/2,y:level*Y_GAP},sourcePosition:Position.Bottom,targetPosition:Position.Top,data:{label:g.name,color,meta:progressOf(g)+"% · "+(childGroups.length+ownFiles.length)+" items",selected:g.id===focusId}});
  addFolderEdge(parent,g.id);
  let slot=startSlot;
  for(const child of childGroups){place(child,level+1,g.id,slot);slot+=measure(child);}
  if(ownFiles.length)placeFiles(ownFiles,g.id,slot,level+1);
 };
 let slot=0;
 for(const g of roots){place(g,1,"root",slot);slot+=measure(g);}
 if(rootFiles.length)placeFiles(rootFiles,"root",slot,1);
 return{nodes,edges};
}
function FileSpineEdge({sourceX,sourceY,targetX,targetY,style}:EdgeProps){
 // Shared spine runs from the folder bottom to the right of the vertical file column.
 const trunkX=sourceX+28;
 const path="M "+targetX+" "+targetY+" H "+trunkX+" V "+sourceY+" H "+sourceX;
 return <BaseEdge path={path} style={style}/>;
}
function fileColor(file:Material){const e=file.ext.toLowerCase();if(["step","stp","stl","obj","3mf","iges","igs","f3d","f3z","sldprt","sldasm"].includes(e))return{color:"#80b6e4",label:"CAD · "+e.toUpperCase()};if(["pdf","doc","docx","odt","txt","md"].includes(e))return{color:"#c5a0df",label:"DOCUMENT · "+e.toUpperCase()};if(["png","jpg","jpeg","webp","gif","bmp"].includes(e))return{color:"#e0bd79",label:"IMAGE · "+e.toUpperCase()};if(["dwg","dxf","svg"].includes(e))return{color:"#82c7c0",label:"DRAWING · "+e.toUpperCase()};if(["csv","xls","xlsx","ods"].includes(e))return{color:"#d5d080",label:"TABLE · "+e.toUpperCase()};if(["ino","c","cpp","h","py","js","ts","json","xml"].includes(e))return{color:"#8fc9a9",label:"CODE · "+e.toUpperCase()};return{color:"#aab6bd",label:e?e.toUpperCase():"FILE"};}
function GraphNode({data,type}:{data:any;type?:string}){const folder=type==="folder";return <div className={folder?"graph-node folder-node":"graph-node file-node"} style={{"--node-accent":data.color} as React.CSSProperties}>{folder?<><Handle type="target" position={Position.Top} className="graph-handle"/><Handle type="source" id="files" position={Position.Right} className="graph-handle"/></>:<Handle type="source" id="right" position={Position.Right} className="graph-handle"/>}<span className="graph-node-icon">{folder?<Folder size={17}/>:<File size={16}/>}</span><span className="graph-node-text"><b>{data.label}</b><small>{data.meta}</small></span>{folder&&<><Handle type="target" id="files-bottom" position={Position.Bottom} className="graph-handle"/><Handle type="source" position={Position.Bottom} className="graph-handle"/></>}</div>}
function TreeFolder({group,groups,materials,depth,selected,onSelect}:{group:BuildGroup;groups:BuildGroup[];materials:Material[];depth:number;selected:string;onSelect:(id:string)=>void}){
 const [open,setOpen]=useState(depth<=2);
 const children=groups.filter(g=>g.parentId===group.id);
 const files=materials.filter(m=>m.groupId===group.id);
 const hasChildren=children.length>0||files.length>0;
 return <div className={`tree-folder depth-${Math.min(depth,3)}`}>
  <div className={selected===group.id?"tree-entry folder-entry selected":"tree-entry folder-entry"} onClick={()=>{onSelect(group.id);setOpen(v=>!v);}}>
   <span className="tree-twisty">{hasChildren?(open?"▾":"▸"):"·"}</span><span className="tree-folder-shape"><Folder size={16}/></span><span className="tree-name">{group.name}</span><span className="tree-meta">{progressOf(group)}%</span>
  </div>
  {open&&hasChildren&&<div className="tree-nested">{children.map(child=><TreeFolder key={child.id} group={child} groups={groups} materials={materials} depth={depth+1} selected={selected} onSelect={onSelect}/>)}{files.map(file=><div className={`tree-entry file-entry file-${fileCategoryClass(file)}`} key={file.id}><span className="tree-twisty">·</span><span className="tree-file-shape"><File size={15}/></span><span className="tree-name">{file.name}</span><span className="tree-meta">{file.ext?file.ext.toUpperCase():"FILE"}</span></div>)}</div>}
 </div>;
}
function fileCategoryClass(file:Material){const e=file.ext.toLowerCase();if(["step","stp","stl","obj","3mf","iges","igs","f3d","f3z","sldprt","sldasm"].includes(e))return "cad";if(["pdf","doc","docx","odt","txt","md"].includes(e))return "document";if(["png","jpg","jpeg","webp","gif","bmp","svg"].includes(e))return "image";if(["dwg","dxf","svg"].includes(e))return "drawing";if(["csv","xls","xlsx","ods"].includes(e))return "table";if(["ino","c","cpp","h","py","js","ts","json","xml"].includes(e))return "code";return "other";}
