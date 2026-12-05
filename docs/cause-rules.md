# How Growell guesses the cause of a drop

When a field's crop health drops more than 15% below its own usual level, the daily job collects evidence about the drop. It then scores nine possible causes and saves the most likely ones, ranked, with the reasons behind each.

- The scoring is in `supabase/functions/_shared/causes.ts`.
- The evidence is collected in `supabase/functions/_shared/evidence.ts`.
- The tests are in `tests/causes.test.ts`.

**Status: rules, with estimated thresholds.** The thresholds come from general crop and remote sensing knowledge. They have not been tuned on Ugandan fields. Farmers' answers (which cause really happened) are now saved as a key, and Part F uses them to tune these numbers. Part G trains a model that has to beat these rules before it replaces them.

## The evidence

| Evidence | Where it comes from | What it suggests |
|---|---|---|
| Cloud share of the image, clear pixels, "approximate" reading | The main Sentinel-2 reading | A bad or partial image, not the crop |
| NDMI, leaf moisture: (B8A − B11) / (B8A + B11) | Sentinel-2, same date and cloud mask | Low: the leaves are short of water |
| NDRE, red edge: (B8A − B05) / (B8A + B05) | Sentinel-2, same date and cloud mask | Low for its greenness: yellowing, so nutrients or early disease |
| Spread of NDVI across the field (standard deviation) | Sentinel-2, clear pixels only | High: the field is uneven |
| Share of the field more than 20% below its usual level | Sentinel-2, each clear pixel against 80% of the field's baseline | 0.1 to 0.6: patches (pests, disease, low spots). Above 0.6: field-wide (weather, ripening) |
| Rain over the last 7, 14 and 30 days | Weather saved for the field (Open-Meteo) | Little rain: dry stress. A lot: waterlogging |
| Usual rain for the same 14 and 30 days | Open-Meteo archive, the same days in each of the last 10 years | Turns "3 mm" into "3 mm when 41 mm is usual" |
| Days since a good rain (5 mm or more) | Weather saved for the field | A long dry spell |
| Hottest day in the last week | Open-Meteo | Heat adds to dry stress |
| Share of the season gone | Planting date and the crop's days to harvest | Close to harvest, leaves dry naturally |

Each part is fetched separately. If one fails, it is left empty and the rules use the rest; a missing part never stops the alert. All of it is saved in the `drop_evidence` table, one row per drop, and the farmer can download it with their data.

## The rules

Each cause starts from a small base score and gains points when its evidence fits. Then:
1. The scores are turned into percentages that add up to 100.
2. The top three, plus any other cause above 10%, are saved as separate rows in `inferred_causes`, with `rank`, `confidence_pct`, `evidence` (the reasons, in plain English) and `source = 'rules'`.

| Cause | Base | Points added when |
|---|---|---|
| Not enough water (`drought`) | 0.05 | Rain in 14 days under 40% of usual: +0.6, or under 70%: +0.3 (with no usual known, under 10 mm: +0.35). No good rain for 10 or more days: +0.3, or 7 to 9 days: +0.15. NDMI under 0.05: +0.25. Hottest day 30 °C or more: +0.1. Field-wide: +0.1 |
| Too much water (`excess_rainfall`) | 0.03 | 60 mm or more in 7 days: +0.55, or 35 mm or more: +0.3. Rain in 14 days 1.8 times usual or more: +0.25. Patchy: +0.15 |
| Pests or disease (`pest_disease`) | 0.12 | Patchy (10% to 60% of the field clearly worse, and an uneven field): +0.4. Rain about normal (70% to 150% of usual): +0.25 |
| Lacks nutrients (`nutrient`) | 0.05 | NDRE under 0.45 times NDVI: +0.35. A gentle field-wide drop (under 25%) with normal rain: +0.15. Mid-season: +0.05 |
| Weeds (`weeds`) | 0.03 | Early season, an uneven field and a mild drop: +0.12. Plus half the possible-weeds score from the weed check, with its reasons (see `docs/weeds.md`) |
| Normal ripening (`natural_senescence`) | 0 | Seasonal crop at 85% of its season or more: +0.8, or 75% to 84%: +0.4. Field-wide: +0.1. Never for trees |
| Harvested or cleared (`harvest_or_clearing`) | 0.02 | A drop of 45% or more to a reading under 0.25: +0.55. Harvest time and a reading under 0.3: +0.3 |
| Cloud, haze or a bad reading (`data_problem`) | 0.05 | Cloud over 30%: +0.6, or 15% to 30%: +0.25. Fewer than 6 clear pixels: +0.35. Approximate reading: +0.2. A 45% or larger drop with some cloud: +0.15 |
| Boundary includes other land (`boundary`) | 0.02 | A very uneven field (spread 0.18 or more): +0.2. Field under 0.25 ha: +0.08 |

**What the farmer sees:**
- **The top cause** decides the alert's message and its severity.
- **A likely bad image** ("Cloud, haze or a bad reading" as the top cause) gets low severity and no phone notification, so farmers are not alarmed by a cloudy picture.
- **Normal ripening** is also low severity with no notification, as before.

## Checked cases (`npm test`)

| Case | Top cause |
|---|---|
| Dry spell: 2 mm in 14 days, 16 days without rain, low NDMI, hot, field-wide | Not enough water (79%) |
| Flood: 95 mm in a week, patchy | Too much water |
| Patchy drop with normal rain | Pests or disease (72%) |
| 38% cloud, 4 clear pixels, 48% drop | Cloud, haze or a bad reading (65%) |
| Day 110 of a 120-day crop, field-wide | Normal ripening (54%) |
| Coffee (a tree) | Never normal ripening |
| Every piece of evidence missing | Still ranks, does not fail |

## Known limits

- The thresholds are estimates, not learned. Some will be wrong for some crops and regions until Part F tunes them.
- **NDMI and NDRE use 20 m bands**, so on very small fields they mix in the land around the field.
- **"Usual rain" comes from a weather model**, not a rain gauge at the field.
- **Pests and disease are guessed partly by elimination** ("the weather does not explain it"). The satellite cannot see insects.
- **The percentages are shares of the rule scores**, not calibrated probabilities. "62% sure" means "clearly the strongest of the nine", not "right 62 times in 100". Part G calibrates them.
