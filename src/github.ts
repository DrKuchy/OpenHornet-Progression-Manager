import type { ProjectData } from "./types";
export type GitHubConfig = { owner: string; repo: string; branch: string; token: string };
const path = "openhornet-data.json";
async function api(url: string, token?: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, headers: { "Accept": "application/vnd.github+json", ...(token ? { "Authorization": `Bearer ${token}` } : {}), "X-GitHub-Api-Version": "2022-11-28", ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  if (!response.ok) throw new Error(`GitHub API ${response.status}: ${(await response.text()).slice(0,200)}`);
  return response.status === 204 ? null : response.json();
}
export async function loadProject(config: GitHubConfig): Promise<ProjectData | null> {
  const url = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${path}?ref=${encodeURIComponent(config.branch)}`;
  try {
    const file = await api(url, config.token);
    const bytes = Uint8Array.from(atob(file.content.replace(/\n/g,"")), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as ProjectData;
  } catch (e) { if (e instanceof Error && e.message.includes("404")) return null; throw e; }
}
export async function saveProject(config: GitHubConfig, data: ProjectData) {
  const base = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${path}`;
  let sha: string | undefined;
  try { sha = (await api(`${base}?ref=${encodeURIComponent(config.branch)}`,config.token)).sha; }
  catch (e) { if (!(e instanceof Error) || !e.message.includes("404")) throw e; }
  const bytes = new TextEncoder().encode(JSON.stringify(data,null,2));
  let binary = ""; bytes.forEach(b => binary += String.fromCharCode(b));
  await api(base,config.token,{method:"PUT",body:JSON.stringify({message:"Update OpenHornet project progress",content:btoa(binary),branch:config.branch,...(sha?{sha}:{})})});
}