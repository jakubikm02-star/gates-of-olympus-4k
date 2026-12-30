# Ovládač: živý sync s hrou (ULT-212)

- Hra pri každom builde zapíše `/admin/deck-manifest.json` (`scripts/admin-deck-manifest.mjs`, plugin `adminDeckManifestPlugin` vo `vite.config.ts`).
  Obsah: symboly (id, slot, tier, názov, obrázok na produkcii, hláška), tiery, dieliky, dropy, token, predvolené hlášky a zoznam zvukov (katalóg, skupiny, sloty) + hash obsahu.
  Len verejné herné dáta, žiadne kľúče.
- Hlavičky: `vercel.json` dáva `/admin/*` CORS `Access-Control-Allow-Origin: *` a `no-cache`.
- Ovládač (`src/admin/live-deck.ts`): načíta manifest pri štarte, pri návrate do aplikácie (`onResume` → `window.parkResume`), pri návrate siete a tlačidlom Obnoviť.
  Posledná dobrá kópia je v localStorage, bez spojenia platí pribalená verzia. Stav ukazuje lišta nad Symbolmi, Zvukmi a Hrou.
- Obrázky sa načítajú z produkcie; pri chybe sa použije pribalená kópia, ak existuje.
- Nové zvukové sloty udalostí (`ev_*`) sa zaregistrujú cez `registerAdminEvents` v `audio.ts`, takže sa dajú nastaviť a nahrať bez nového APK.
- Android: WebView povoľuje sieť a obrázky len zo Supabase a `https://parkizmus.vercel.app` (CSP + `shouldInterceptRequest`).
- Nová karta Zostavy sa tak objaví v Ovládači bez nového APK, hneď ako je nasadená hra.
