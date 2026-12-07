# Training data report

*Status, 6 December 2026: the tools are built and tested, but **no real data has been run through them yet**. The table below is empty on purpose. Run notebook 01 and paste in its `data_report_numbers.md`. Do not fill it with estimates.*

## 1. Labelled drops per cause

| Cause | From farmers | Weak (sample places) | Total |
|---|---|---|---|
| Not enough water (`drought`) | | | |
| Too much water (`excess_rainfall`) | | | |
| Pests or disease (`pest_disease`) | | | |
| Lacks nutrients (`nutrient`) | | | |
| Weeds competing (`weeds`) | | | |
| Normal ripening (`natural_senescence`) | | | |
| Harvested or cleared (`harvest_or_clearing`) | | | |
| Bad image (`data_problem`) | | | |
| Boundary includes other land (`boundary`) | | | |
| **All causes** | | | |
| Unlabelled drops | | | |

Also note: how many farmers and fields the Growell rows come from (`select count(distinct field_hash) from ml.drop_events where actual_cause_key is not null;`), how many answers were "Not sure", and how many old answers were free text only (`ml.label_counts`).

## 2. Where the labels come from

**Farmer labels.** A farmer answered an alert in Growell and picked the cause (Part C). These are the real ground truth: someone looked at the field.

**Weak labels.** For sample places across Uganda's cropland with no farmer, a cause is guessed from information the features do not contain (`ml/growell_ml/labels.py`):

| Weak label | Rule |
|---|---|
| `data_problem` | The drop image was cloudy (20% or more) or had few clear pixels, **and** the next clear image within 20 days was back to at least 92% of normal |
| `harvest_or_clearing` | Crop health fell below 0.30 and stayed there for the next readings over at least 3 weeks |
| `natural_senescence` | A drop of under 45% during the area's usual harvest period, with no bounce back |
| `drought` | During planting or growing time, inside a dry season documented by FEWS NET for that area, **and** CHIRPS rain under 60% of usual over 30 days |
| `excess_rainfall` | During planting or growing time, CHIRPS rain of 70 mm or more in 7 days, at least twice the usual |

Pests, nutrients, weeds and boundary problems **cannot** be weak-labelled. They only come from farmers.

## 3. The main gaps (expected; confirm with the numbers)

1. **Very few farmer labels.** Growell has only just started collecting answers with a cause picked (Part C), and a small pilot gives at most tens of answers a season.
2. **Pests, nutrients, weeds and boundary problems may have zero or a handful of examples.** These are exactly the causes the satellite finds hardest, and the ones farmers most need help with.
3. **Weak labels are skewed towards the easy causes.** Harvest, ripening and bad images are common and easy to recognise afterwards. In the demo run they were over 90% of weak labels. Real data will likely look similar.
4. **Weak drought labels depend on rain**, as do the drought features. CHIRPS (labels) and ERA5-Land (features) are different datasets, but both measure rain. Rules and models will look **better on weak drought labels than they really are**.
5. **No planting dates for sample places.** The "share of the season" feature is empty for them, so ripening is harder to tell from drought there than in Growell's own fields.
6. **Cloud.** Uganda's rainy seasons are also its cloudiest, so there are fewer clear images exactly when crops are growing. Many drops fall in the gaps.
7. **10 m pixels on small fields.** A sample square is about 1 hectare; many Ugandan plots are smaller and mixed with other crops, trees and paths.
8. **Places, not fields.** Sample places are random cropland pixels, not known fields with known crops. What grew there is mostly unknown, except maize places from WorldCereal 2021.

## 4. What this means for the results

- **Scores on weak labels are not the real accuracy.** They say how well a rule or model matches *other rules*. The honest measure is the farmer-labelled test set, even when it is small. Notebook 03 always shows both.
- **Macro F1 will be low**, because causes with few or no examples count fully. That is the right way to report it, not a flaw.
- **A model cannot learn causes it has no examples of.** Until farmers have answered enough alerts about pests, nutrients and weeds, the rules (with their stated "how sure") stay the best tool for those causes. Part G must keep falling back to the rules.
- **Small numbers mean wide error bars.** With 20 test examples, one more right or wrong changes accuracy by 5 points. Report the counts next to every score.

## 5. What would improve it

- **More farmer answers.** Ask pilot farmers to answer every alert. The short list of causes in Part C makes this quick.
- **Planting dates on every field.** They make ripening and harvest easy to separate from problems.
- **A field visit campaign:** 30 to 50 drops checked in person and photographed, across both seasons. This would give the first trustworthy pest and nutrient examples.
- **Ugandan crop-type labels** (for example the Dalberg 2017 dataset, see `DATA_SOURCES.md`), for better per-crop curves.
