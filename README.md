# OpenHornet Progression Manager

**OPM** is a public progress-tracking workspace for the OpenHornet cockpit build. It combines a visual build tree, structured assembly tasks, material/file classification and project progress tracking.

## Run locally

Requirements: Node.js 20+ and Git.

```powershell
npm install
npm run dev
```

## Import the OpenHornet source archive

Open **ZIP Import** in the app and select the OpenHornet folder archive. The app reads the folder structure locally in the browser, detects file types, proposes build groups and classifies manuals, drawings, CAD files, images, firmware and other documents. The proposed assembly order is a starting point and should be reviewed against the actual OpenHornet documentation.

ZIP contents are not uploaded automatically. The app initially stores project metadata and file structure, not the original binary CAD or archive contents.

## Public progress and editing

The repository is public, so visitors can view the source and the published project data. Only repository collaborators with write permission can change the official project state.

The app's GitHub synchronization uses a fine-grained personal access token entered by the owner in Settings. The token is held in memory only and is not saved to browser storage or committed to this repository. For security, grant only **Contents: Read and write** access to this repository. Never paste a token into source code, a committed configuration file or an issue.

The shared project data is stored in `openhornet-data.json` in this repository. Visitors can read the public data; they cannot modify the official copy without repository write access.

## Publish with GitHub Pages

1. Open **Settings → Pages** in this repository.
2. Select **GitHub Actions** as the build and deployment source.
3. Pushes to `main` trigger the workflow in `.github/workflows/deploy.yml`.
4. The app will be published at:

   https://drkuchy.github.io/OpenHornet-Progression-Manager/

## Current scope and limitations

- ZIP parsing and file classification are heuristic; verify the generated build groups and tasks.
- PDF content is not semantically analyzed.
- CAD formats such as STEP, STL, DWG and DXF are detected and listed but are not rendered in 3D yet.
- Original ZIP and CAD binary files are not uploaded to GitHub.
- The generated assembly plan is a proposal, not an authoritative OpenHornet assembly sequence.
- Concurrent editing and merge-conflict resolution are not implemented yet.

## Tech stack

React, TypeScript, Vite, React Flow, JSZip and Lucide.
