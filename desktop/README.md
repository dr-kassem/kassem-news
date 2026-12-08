# Kassem News Desktop (Windows EXE)

Small Electron wrapper that opens the live Kassem News site.

## Prerequisites

- Node.js 20+
- npm

## Run locally

```bash
cd desktop
npm install
npm start
```

## Build Windows installer (.exe)

```bash
cd desktop
npm install
npm run dist
```

Output goes to `desktop/dist/`.

## Notes

- The app loads `https://kassem-news.onrender.com` by default.
- To point at another URL: set `KASSEM_APP_URL` before starting/building.
- External links open in the default browser.
- Building on Windows is recommended for the Windows installer.
