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
