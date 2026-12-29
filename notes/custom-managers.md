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
