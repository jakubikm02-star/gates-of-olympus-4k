# Vlastní manažéri (ULT-204)

Pravidlá a šablóny: `src/lib/slot/custom-managers.ts`. Efekty v hre: `custom-managers-live.ts`. Editor: `src/admin/managers/`.

## Pripraviť manažéra bez dizajnu
Po nasadení migrácie `20261229_ult204_custom_managers.sql` spusti ako vlastník databázy:

```sql
select park_admin.mgr_prepare('cm0vratnica01', $j$ {
  "name": "Teta z vrátnice",
  "desc": "Popis do zbierky (max 160).",
  "headline": "Teta nepustila odťahovku",
  "quips": ["A priepustku máte?"],
  "brief": "Zadanie pre dizajnéra (max 400). Hráči ho nevidia.",
  "template": "odtah", "base": 6, "step": 1.5, "cap": 36,
  "maxUses": 1, "currency": "predpis", "amount": 1,
  "versus": false, "vsHp": 0, "vsDmg": 0
} $j$);
```
Ten istý JSON sa dá vložiť aj v Ovládači cez „Vložiť pripraveného“.

- id: `cm` + 8–16 malých písmen alebo číslic. Opakované volanie prepíše texty a mechaniku, dizajn ostane.
- template: odtah, spektrum, zasah, tiket, pro, kontraband, peniaze, bonus.
- base, step, cap v percentách (max 50). maxUses 1–3 (odtah, spektrum, zasah). amount 1–3. vsHp, vsDmg max 20.
- currency: predpis, cip, gastrace, paas, pokuta, zlaty_rj45, pervitin.
- Limity textov: name 28, desc 160, headline 40, najviac 8 hlášok po 90 znakov.
- Zapnúť sa dá až s obrázkami card (512×512), portrait (480×640) a face (256×256). Scény t1–t9 sú nepovinné.

## Úprava hlášok v Ovládači (1.4.1)
V bežnom režime môže Martin v záložke Texty (alebo cez „Upraviť hlášky“ v záložke Dizajn) upravovať, pridávať a odstraňovať hlášky. Platí to pre koncept, čakanie na dizajn aj zapnutého a vypnutého manažéra. Najviac 8 hlášok po 90 znakov; prázdne sa pri uložení odstránia, minimum nie je.
Mechanika, šance, Versus, meno, popis, nadpis oznamu a zadanie pre dizajn ostávajú iba na čítanie. Úplný režim správcu odomyká dlhé podržanie (1,2 s) nadpisu Dielňa manažérov alebo mena manažéra.
Ukladá sa cez `public.park_admin_mgr_quips` (migrácia `20261230_ult204_custom_manager_quips.sql`), ktorá mení iba `data.quips` a pri súbežnej zmene hlášok uloženie odmietne. Staršie APK naďalej používajú `park_admin_mgr_put`.
Opakované `park_admin.mgr_prepare` prepíše aj hlášky, ktoré Martin upravil; pred ním načítaj aktuálne hlášky z databázy.
