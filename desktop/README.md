# Parkizmus pre PC (Electron)

Tenký Windows obal okolo https://parkizmus.vercel.app – nasadenie webu sa prejaví samo, bez preinštalovania.
Nie je súčasťou Vite/Vercel buildu (vlastný package.json, ignorované v tsconfig, eslint a .vercelignore).

## Build (Linux, potrebuje wine)

```
cd desktop
npm ci
npx electron-builder --win --x64 --publish never
```

Výstup: `release/Parkizmus-Setup.exe` (NSIS inštalátor) a `release/Parkizmus-Portable.exe`.
Binárky sa necommitujú – nahrávajú sa ako asset GitHub Release (tag `desktop-vX.Y.Z`, pevné mená súborov),
web odkazuje na `https://github.com/jakubikm02-star/gates-of-olympus-4k/releases/latest/download/Parkizmus-Setup.exe`.

Web rozpozná aplikáciu podľa prípony user agenta ` ParkizmusDesktop/<verzia>`.
