# Parkizmus Ovládač (Android)

Súkromná Android aplikácia na správu hry Parkizmus. Balík `sk.parkizmus.admin`, Android 8.0+ (minSdk 26).
Natívny obal s WebView servíruje pribalené rozhranie, zvuky a obrázky z `assets/web`. Sieť ide len na Supabase.

## Prístup bez hesla
Do APK sa pri zostavení vloží 256-bitový kľúč. Databáza drží len jeho SHA-256 v schéme `park_admin`.
Kto má APK, má prístup správcu, preto ho nikomu neposielaj a nedávaj na verejné miesto.
Po 8 zlých kľúčoch z jednej IP je táto IP 15 minút zablokovaná.

Tajné súbory sú mimo repozitára v `PARK_SECRETS` (predvolene `/workspace/ult184-admin/keystore`):
`admin-token`, `parkizmus-ovladac.p12`, `keystore.pass`. Podpisový kľúč treba zálohovať, bez neho sa aplikácia nedá aktualizovať.

## Zostavenie
```
admin-android/build.sh /cesta/Parkizmus-Ovladac.apk
```
Potrebuje JDK 17 (`PARK_JAVA`) a Android SDK s platformou 35 a build-tools 35 (`PARK_SDK`).

## Výmena kľúča
1. `admin-android/new-token.sh` vytvorí nový kľúč a vypíše SQL príkaz len s jeho hashom.
2. `admin-android/build.sh` zostaví nové APK.
3. V SQL editore Supabase spusti vypísané `select park_admin.set_token_hash('<sha256>');`. Staré APK tým prestane fungovať.
4. Nainštaluj nové APK.

Okamžité zablokovanie: `select park_admin.revoke_token();`

## Editor zvuku (1.3)
Zvuk spracúva natívne jadro (`Engine.java`, `Codec.java`, `AudioBridge.java`): MediaExtractor a MediaCodec dekódujú po blokoch do dočasného PCM súboru v cache, WebView dostáva len špičky priebehu a posiela zoznam úprav. Dĺžku vstupu obmedzuje len voľné miesto (asi 10 MB na minútu stereo na každú kópiu, najviac tri kópie). Výstup je AAC 160 kb/s (mono 96 kb/s) v .m4a alebo WAV a musí sa zmestiť do 50 MB limitu úložiska.

Náhľadové APK, ktoré nič nezapíše na server: `PARK_PREVIEW=1 admin-android/build.sh nahlad.apk`.
Testy jadra: `admin-android/test/run.sh`.

Knižnice tretích strán: Sonic (https://github.com/waywardgeek/sonic, Apache 2.0, commit b93885d) v `src/sonic/`; lamejs (https://github.com/gideonstele/lamejs, LGPL-3.0, LAME https://lame.sourceforge.io) len pre záložný export v prehliadači.
