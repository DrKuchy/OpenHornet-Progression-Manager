# OpenHornet Progression Manager (OPM)

Open-source project and build-progress tracker for OpenHornet cockpit builds. OPM is built with React, TypeScript and Vite.

## Use your own project copy

1. Open [the OPM repository](https://github.com/DrKuchy/OpenHornet-Progression-Manager).
2. Click **Fork** to create your own copy under your GitHub account.
3. Use the `development` branch as the source branch. If GitHub opens your fork on `main`, switch to `development` in the branch selector. Enable GitHub Pages with **Settings → Pages → GitHub Actions**; the included workflow deploys `development`.
4. Open your deployed OPM instance, or run it locally.
5. In **Settings**, enter the owner, repository and branch of your fork.
6. Create a GitHub fine-grained personal access token for that repository. Grant **Contents: Read and write** and enter it in OPM.
7. Import your OpenHornet ZIP or update your progress, then click **Publish progress**.

When OPM is hosted on GitHub Pages, it detects the fork owner and repository from the Pages URL. Check the repository settings before publishing. When using the original public OPM website, change the repository fields to your own fork first.

## Publishing and account ownership

- Every user publishes to their own configured repository.
- GitHub records the commit under the account that owns the personal access token.
- Publishing to the original `DrKuchy/OpenHornet-Progression-Manager` repository is blocked in the app.
- The token is held in browser memory only. It is not stored in local storage or committed to the repository.
- Public repositories can be loaded without a token. A token is required to publish.
- The app writes `openhornet-data.json` to the selected branch. Each fork therefore has its own independent progress data.
- Do not share your personal access token. Use a fine-grained token restricted to your fork.

## Local development

Requirement: Node.js 20 or newer.

```powershell
npm install
npm run dev
```

Build:

```powershell
npm run build
```

## Features

- ZIP import and local analysis of the OpenHornet file structure
- Automatic grouping of assemblies and materials
- Classification of CAD models, drawings, wiring diagrams, manuals, images and other files
- Interactive visual assembly graph and task progress
- Local browser workspace and JSON backup
- Per-user GitHub synchronization

## Data and privacy

ZIP archives are processed locally in the browser. Original archive contents, CAD models and documents are not uploaded. Only the generated project metadata and progress JSON are published to the user's configured repository.

Progress is stored as one JSON file. Concurrent edits from multiple browser sessions can overwrite each other; automatic merge conflict resolution is not currently implemented.

## Development branch and deployment

The active development branch is `development`. The GitHub Actions workflow builds and deploys this branch to GitHub Pages. Configure **Settings → Pages → GitHub Actions** in the repository.

