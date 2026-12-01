---
name: home-solar
description: Answer questions about one anonymized house's rooftop solar and battery what-ifs from the home-solar soul - load it, search by month or question, then quote the note's kWh numbers.
---

# Home solar (home-solar soul)

Use this when someone asks how much the panels make, how much power is bought, or how many battery packs to add.

1. If `solar_search` is not available, call `soul_load` with `home-solar` first.
2. A named month ("มกราคม 2026", "April 2025"): call `solar_get` with id `month-YYYY-MM` directly; the small vectors blur month names. Otherwise call `solar_search` with the question as asked (for example "แบต 2 ก้อนพอไหม", "January typical day"), `k` 3.
3. Call `solar_get` on the best hit and answer from that note only, in kWh and kW. Name the month and the number of days behind the typical day.
4. No money: the data has no tariff. A typical day hides bad days; say so when the question is "will it always be enough".
