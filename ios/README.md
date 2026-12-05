# Genshin Build Checker — aplikasi iOS (offline, tanpa hosting)

UI web yang sama (`backend/public/index.html`) + seluruh backend (route & service di `backend/src`)
di-bundle ke dalam aplikasi dan jalan lokal di WKWebView. Tidak butuh server/Docker.

- `fetch("/api/...")` dari UI diproses di dalam halaman (`web/server-entry.ts`, shim `express`)
- `node:fs` → jembatan native (`GenshinBuild/Bridge.swift`): baca data bawaan bundle (`scrape-data`,
  Enka store), tulis cache ke Application Support
- HTTP keluar (Enka.Network, Enka store GitHub) → `URLSession` native (tanpa CORS)
- Internet cuma perlu untuk ambil build dari UID (Enka). Kalkulator/data referensi offline.
- Tidak ada: LLM (`--llm`) dan `/api/history` (khusus instance hosting)

## Build

Otomatis lewat GitHub Actions (`.github/workflows/ios.yml`) tiap push ke `main` yang menyentuh
`backend/` atau `ios/` → Release `build-<n>` berisi `GenshinBuild.ipa`.

Lokal (Linux, tanpa Xcode) cuma bisa bundle + uji JS-nya:

```bash
cd backend && npm ci && cd ..
node ios/scripts/build-web.mjs   # -> ios/build-web/{Web,Data}
node ios/scripts/test-web.mjs    # semua endpoint diuji pakai fixture UID
```

## Pasang di iPhone

Release `build-<n>` → download `GenshinBuild.ipa` → Share → LiveContainer.
