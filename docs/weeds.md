# Possible weeds: what the check can and cannot do

Growell flags fields that **may** have weeds. It never says a field has weeds. This page explains why, how the check works, and where it is weak.

## The limit

Sentinel-2 sees the ground in squares of 10 m by 10 m. A smallholder field in Uganda is often 0.1 to 1 hectare, so 10 to 100 squares. Each square mixes crop, weeds and soil into one number. A weed is a few centimetres to a metre across. **The satellite cannot see a weed.**

What the satellite can see is the field's greenness (NDVI) and its leaf colour (red edge, NDRE). Weeds change both. So Growell looks for greenness that does not fit the crop and its age, and asks the farmer to walk the field and say what they found.

## The five signs

Code: `supabase/functions/_shared/weeds.ts`. Each sign is a small named function with its own tests in `tests/weeds.test.ts`.

| Sign | When it fires | Score | Why it points at weeds |
|---|---|---|---|
| Too green too early (`too_green_early`) | 2 to 5 weeks after planting, greener than a very good field of this crop at this age (the "high" line from `cropHealth.ts`) | 0.35 to 0.70, more the greener it is | Young crop plants are small and leave soil showing. Extra green at that age is usually something else growing. |
| Green when the field should be bare (`green_when_bare`) | Before the planting date with NDVI 0.4 or more, or 15% past the usual harvest time (up to 120 days after) with NDVI 0.45 or more | 0.30 to 0.60 | Bare or harvested soil reads about 0.1 to 0.2. Green at that time is weeds, grass, or a new crop the farmer has not told Growell about. The message says so. |
| Looks fine, red edge low (`red_edge_low`) | NDVI at or above the bottom of the crop's usual range, but NDRE is less than 0.45 times NDVI | 0.20 to 0.35 | Weeds mixed with a weak crop can keep the field green while the crop's own leaves are pale. Weak on its own: yellowing from lack of nutrients does the same. |
| More uneven, same greenness (`more_uneven`) | Since the last check (5 to 40 days ago) the spread of NDVI across the field rose by 0.04 or more, to at least 0.08, while the average changed by less than 8%. Not in the last quarter of the season. | 0.20 to 0.35 | A growing crop makes a field greener, not patchier. Weed patches make it patchier. Near harvest a field dries unevenly on its own, so that time is skipped. |
| Farmers nearby found weeds (`nearby_reports`) | Farmers growing the same crop within 5 km answered "Yes, weeds" (or picked "Weeds" as a drop's cause) in the last 30 days | 0.06 per field, at most 0.15 | Weeds spread with the season and the weather, so neighbours often have the same problem. Kept light on purpose. |

### Combining them

Each sign is treated as a chance between 0 and 1. They are combined as `1 - (1 - a)(1 - b)...`, so two weak signs add up, but the total never passes 1.

- Score 0.45 or more: an advisory, with "How sure: Low".
- Score 0.60 or more: "How sure: Medium".
- **Never "High".** The satellite cannot see weeds, so the app never claims to be very sure.
- Reports from nearby farmers on their own never raise an advisory. There must be a sign from the field's own image.

Examples (from the tests):
- Maize planted 4 weeks ago at NDVI 0.6 (a good young field reads up to about 0.5): too green too early, advisory.
- Green but low red edge on its own: score about 0.3, no advisory.
- Low red edge plus a field that got patchier: about 0.5, advisory.

### When the check does not run

- The reading is approximate (a small square at the centre of a very small field), because land around it mixes in.
- More than 30% of the field is under cloud, or fewer than 6 clear pixels.
- The field has no crop set.

## What happens with the result

The daily job (`daily-pipeline`) runs the check on every new clear image of a field.

- **When health dropped:** the weed score feeds the "Weeds competing" cause (`ruleWeeds` in `causes.ts`) as half its value, with its reasons. Weeds rarely cause a drop, so this usually stays low on the list.
- **When there is no drop:** a score of 0.45 or more becomes an **advisory**, not an alert.
  - It is saved in `weed_advisories` (patch_015) and shown on the Alerts page under "Worth a look".
  - It uses a calm sky-blue style with no severity and no red.
  - It sends one notification if the farmer has alert notifications on, with normal urgency, not high.
  - At most one advisory per field every 21 days. The database enforces this in `create_weed_advisory()`, so two runs cannot both send one.
- Every check, whether or not it found anything, is saved in `weed_checks`, with the numbers it used. The next check compares with it, and Part G learns from it.

## The farmer's answer

The advisory asks "Did you find weeds?": **Yes, weeds**, **No weeds** or **Not sure**, with an optional note. The answer is saved on the advisory (`answer`, `answer_note`, `answered_at`).

These answers are the labelled data for Part G: for each answer we know the five signs, the NDVI, the red edge and the spread at that time. With a few hundred answers, the thresholds above can be replaced with ones learned from Ugandan fields.

## Privacy

`nearby_weed_reports()` runs only for the daily job (service role), never for a farmer. It returns a number, not fields, names or places. The advisory says "Other farmers growing beans nearby found weeds", never who or where. A farmer's own answers are never counted for their own field.

## Known weak points

- **All thresholds are estimates** from general remote sensing and crop knowledge, not from Ugandan fields. They need checking against farmers' answers (Part F).
- **Intercropping** (beans with maize, coffee with bananas) looks just like weeds to the satellite. A mixed field will raise more advisories. The farmer's "No weeds" answers will show how often.
- **Wrong planting dates** break signs 1 and 2. If a farmer replanted and did not update the date, the field looks "green after harvest". The message tells them to update the date.
- **The red-edge sign overlaps with lack of nutrients.** That is why it is weak on its own.
- **Crops not on the list** have no expected range, so sign 1 cannot run for them.
- **Trees and bananas** skip signs 1 and 2: there is no "young and small" or "bare" time to compare with.
- **Weeds under a full canopy** (a closed maize field, a coffee garden) hardly change what the satellite sees. The check will miss them.

## Cost

The check needs one extra Sentinel Hub Statistical API request per field per new clear image (for the red edge and the spread). When a field has a drop, it reuses the request the cause check already makes. Images too cloudy to judge, and approximate readings, are skipped before the request is made.
