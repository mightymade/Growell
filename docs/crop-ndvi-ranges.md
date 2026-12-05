# Usual NDVI for each crop and stage

Growell judges a reading against what is usual for the field's own crop at that point in its season, instead of one scale for every crop. The numbers live in `supabase/functions/_shared/cropHealth.ts`, which the app and the server both use. This page says where they come from and how sure we are.

**Status: estimates.** They are good enough to stop young maize being called "Fair" and coffee always looking worse than beans. They are not measured on Ugandan fields yet. Part F (training data from Uganda) is meant to replace them.

## What a reading means here

Every number is the **average NDVI over a whole field**, from Sentinel-2 at 10 m, after clouds are removed. A field average is lower than the NDVI of a single healthy leaf or a perfect plot, because soil, paths, weeds and field edges are mixed in. This matters a lot on small fields.

## Sources

1. **Smallholder crops in Kamuli district, Eastern Uganda.** Harmonized Landsat and Sentinel-2 NDVI time series, March to May season 2022. Published in *Remote Sensing Applications: Society and Environment* 35 (2024), DLR (elib.dlr.de/208311). The highest field NDVI of the season (maxNDVI) was:

   | Crop | maxNDVI |
   |---|---|
   | Banana | 0.47 |
   | Banana and coffee | 0.49 |
   | Cassava | 0.55 |
   | Coffee | 0.48 |
   | Cotton | 0.46 |
   | Maize | 0.49 |
   | Maize and beans | 0.50 |
   | Maize and cassava | 0.44 |
   | Maize and groundnuts | 0.46 |
   | Rice | 0.49 |
   | Sugarcane | 0.46 |
   | Sweet potato | 0.48 |

   These are the only Ugandan, field-level, per-crop numbers found. They anchor the **typical** peak values below. They are season peaks averaged over many fields, using 30 m Landsat as well as Sentinel-2, so a single well-managed field seen at 10 m can be higher. That is why the **high** values reach about 0.7.

2. **General NDVI ranges.**
   - USGS (*NDVI, the Foundation for Remote Sensing Phenology*): bare rock or sand about 0.1 or less; sparse vegetation or senescing crops about 0.2 to 0.5; dense vegetation and crops at peak about 0.6 to 0.9.
   - NASA ARSET (*Spectral Indices Q&A*, 2023): bare soil usually 0.1 to 0.2; healthy dense canopy above 0.5. It also stresses that the season, the plant type and the region change what a value means.
   - These set the start of the season (bare or freshly planted ground, about 0.12 to 0.32) and the top of the range.

3. **Shape of the bean season.** Field studies of common beans (Gutiérrez-Rodríguez et al., 2004 and 2006, AGRIS/FAO and CIMMYT) found NDVI highest during flowering and pod filling, about 50 to 84 days after sowing, and falling as plants approached maturity. Growell's pulse curve peaks at 65% to 85% of the season to match.

## The ranges

Each crop group follows a curve through its season, at points given as a share of the days from planting to harvest (from the crop list in `crops.ts`). Each point has three values:
- **low**: the bottom of normal
- **typical**: a typical healthy field
- **high**: a very good field

Between points the values are joined with straight lines.

| Group | Season point | low | typical | high | Confidence |
|---|---|---|---|---|---|
| Cereals (maize, sorghum, millet, rice); also seasonal cash and oil crops | planting | 0.12 | 0.20 | 0.32 | general ranges |
| | 15% | 0.18 | 0.28 | 0.42 | estimate, needs field checking |
| | 45% | 0.35 | 0.50 | 0.70 | estimate, needs field checking |
| | 60% (peak) | 0.40 | 0.55 | 0.78 | typical anchored on Kamuli maize 0.49 to 0.50 |
| | 80% | 0.32 | 0.48 | 0.70 | estimate, needs field checking |
| | harvest | 0.18 | 0.32 | 0.55 | estimate, needs field checking |
| Beans and pulses | planting | 0.12 | 0.20 | 0.32 | general ranges |
| | 30% | 0.22 | 0.35 | 0.52 | estimate, needs field checking |
| | 65% (peak) | 0.35 | 0.50 | 0.70 | timing from bean studies; values estimate |
| | 85% | 0.33 | 0.48 | 0.68 | estimate, needs field checking |
| | harvest | 0.20 | 0.33 | 0.52 | estimate, needs field checking |
| Roots and tubers (cassava, sweet potatoes, yams) | planting | 0.12 | 0.20 | 0.32 | general ranges |
| | 20% | 0.25 | 0.38 | 0.55 | estimate, needs field checking |
| | 40% to 80% | 0.38 | 0.52 | 0.72 | typical anchored on Kamuli cassava 0.55, sweet potato 0.48 |
| | harvest | 0.30 | 0.45 | 0.65 | estimate, needs field checking |
| Vegetables | planting | 0.12 | 0.20 | 0.32 | general ranges |
| | 30% | 0.22 | 0.35 | 0.52 | estimate, needs field checking |
| | 60% to 85% | 0.32 | 0.48 | 0.68 | estimate, needs field checking |
| | harvest | 0.25 | 0.40 | 0.60 | estimate, needs field checking |
| Trees and long-lived crops (coffee, bananas, tea, fruit trees, sugarcane, pineapples, fodder), before the first harvest | all year | 0.25 | 0.38 | 0.60 | estimate, needs field checking |
| The same, once established | all year | 0.35 | 0.48 | 0.70 | typical anchored on Kamuli coffee 0.48, banana 0.47 |

## Turning a reading into a score and a word

The reading is placed on these points and joined with straight lines (`scoreStops`):

| Reading | Score | Word |
|---|---|---|
| 0 | 0 | Poor |
| half of low | 15 | Poor |
| three quarters of low | 35 | Fair |
| low (bottom of normal) | 55 | Good |
| typical | 80 | Very good |
| high or above | 100 | Very good |

The words use the same cut-offs as before: Poor under 25, Fair under 50, Good under 75, Very good from 75. When a crop cannot be judged, the reading uses the plain scale (score = reading ÷ 0.8 × 100). That gives exactly the old words, cut at NDVI 0.2, 0.4 and 0.6.

## When the plain scale is used instead

- **The crop is not on the list** (a crop the farmer typed in). Shown with no extra note.
- **No planting date for a seasonal crop.** The app says "Add a planting date for a fairer reading". Trees and long-lived crops are still judged without a date, as an established garden, because they stay green all year.
- **A reading from before planting, or long after harvest** (more than 20% past the expected harvest day). The field is probably bare, harvested or replanted.

## Known limits

- The curves are per crop **group**, not per crop. Irish potatoes and cassava share a curve, though potatoes grow much faster. The curve is stretched to each crop's own season length, which helps, but the shape is shared.
- **Intercropping** (maize with beans, very common in Uganda) is judged as the crop the farmer chose. In Kamuli, maize with beans peaked a little higher than maize alone, and maize with cassava a little lower.
- **Two seasons a year:** a crop planted in the second rains is treated the same as one in the first.
- **Small fields** (under 0.25 ha) mix in nearby ground, so their readings run lower. The app already marks them "Rough reading".
