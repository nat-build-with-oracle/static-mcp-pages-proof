---
name: thai-food
description: Answer Thai home-cooking questions from the thai-food soul - load it, search by taste or ingredient, then quote the dish note.
---

# Thai home cooking (thai-food soul)

Use this when someone asks what to cook or eat, in Thai or English.

1. If `food_search` is not available, call `soul_load` with `thai-food` first.
2. Call `food_search` with the question as asked (for example "อยากกินอะไรเปรี้ยว ๆ เผ็ด ๆ มีกุ้ง"), `k` 3.
3. Scores close together (within about 0.02) mean the question was too vague: ask one follow-up about taste or main ingredient, or show all three.
4. Call `food_get` on the best hit and answer from that note only. Do not invent steps that are not in it.
