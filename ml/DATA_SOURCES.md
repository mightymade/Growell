# Data sources for Part F

Every source below was looked up and its licence checked on **6 December 2026**. "Used" means the notebooks read it; "Reference" means it informs a rule or a check but no data is downloaded.

All of them allow use in a student project. Most need a citation, so the "Credit" column says what to write in your report.

| Source | What for | Used? | Licence | Credit |
|---|---|---|---|---|
| **Growell's own data** (`ml.drop_events`, `ml.ndvi_series`, `ml.ndre_series`, `ml.weed_labels`, from `patch_017`) | Real drops in Ugandan fields with the cause the farmer picked: the best labels | Used | Yours. Farmers agreed to Growell's privacy policy; see "Privacy" below | n/a |
| **Sentinel-2 L2A**, `COPERNICUS/S2_SR_HARMONIZED` in Earth Engine | NDVI, NDRE, NDMI history for sample places (2019 to 2025) | Used | Copernicus Sentinel Data Terms and Conditions: free and open | "Contains modified Copernicus Sentinel data [years]" |
| **ERA5-Land daily aggregates**, `ECMWF/ERA5_LAND/DAILY_AGGR` | Daily rain and hottest temperature for the features (same family as the Open-Meteo weather the app uses) | Used | Copernicus Climate Change Service licence; acknowledgement and citation required | Muñoz Sabater, J. (2019): ERA5-Land monthly/hourly data. Copernicus Climate Change Service (C3S) Climate Data Store. Plus the C3S acknowledgement line from the Earth Engine page |
| **CHIRPS v2.0 daily**, `UCSB-CHG/CHIRPS/DAILY` | Daily rain, used **only** for weak drought and flood labels, so labels and features come from different rain data | Used | Public domain: the authors waived all copyright | Funk, C. et al. (2015). The climate hazards infrared precipitation with stations, a new environmental record for monitoring extremes. *Scientific Data* 2, 150066. doi:10.1038/sdata.2015.66 |
| **ESA WorldCover 10 m v200** (2021), `ESA/WorldCover/v200` | Where cropland is (class 40), to choose sample places | Used | CC BY 4.0 | Zanaga, D. et al. (2022). ESA WorldCover 10 m 2021 v200. doi:10.5281/zenodo.7254221 |
| **ESA WorldCereal 10 m v100** (2021), `ESA/WorldCereal/2021/MODELS/v100` | Where maize was grown in the 2021 main season, for maize growth curves (notebook 02) | Used | CC BY 4.0 | Van Tricht, K. et al. (2023). WorldCereal: a dynamic open-source system for global-scale, seasonal, and reproducible crop and irrigation mapping. *Earth Syst. Sci. Data*. doi:10.5194/essd-2023-184 |
| **LSIB 2017 simplified**, `USDOS/LSIB_SIMPLE/2017` | Uganda's border | Used | US public domain, no restrictions | US Department of State, Office of the Geographer |
| **FEWS NET Uganda reports** | Dates and regions of documented poor rainy seasons, for weak drought labels (see list below) | Reference | Public information, may be copied unless marked otherwise; attribution asked, no implied endorsement | Cite each report used (below) |
| **Open-Meteo** (already in the app) | The app's weather, forecast and "usual rain" | Not in the notebooks | CC BY 4.0 data; free API for non-commercial use | Zippenfenig, P. (2023). Open-Meteo.com Weather API. doi:10.5281/zenodo.7970649. The landing page already credits it |
| **Google Earth Engine** | Where the notebooks run their heavy work | Tool | Free for noncommercial and academic use; Community tier gives 150 EECU-hours a month | Gorelick, N. et al. (2017). Google Earth Engine. *Remote Sensing of Environment* 202, 18 to 27 |

## FEWS NET reports used for weak drought labels

Only seasons a report describes plainly are used. The regions are rough boxes (`ml/growell_ml/labels.py`). A drop is only labelled "drought" if CHIRPS also shows less than 60% of usual rain over the 30 days before it.

| Window | Area | What the report says | Report |
|---|---|---|---|
| March to June 2022 | Two-season (bimodal) areas | Below-average first-season rain; delayed planting; harvest about 30 to 50% of normal | [Uganda Food Security Outlook Update, August 2022](https://fews.net/east-africa/uganda/food-security-outlook-update/august-2022) |
| April to September 2020, 2021, 2022 | Karamoja | Three consecutive seasons of below-average rain, 2020 to 2022 | [Uganda Food Security Outlook Update, April 2023](https://fews.net/east-africa/uganda/food-security-outlook-update/april-2023) |
| March to April 2023 | Northern and eastern Uganda | Dry spell delayed ploughing and planting | Same April 2023 report |
| March to May 2024 | Two-season areas | Below-average and erratic first-season rain, mixed local results | [Uganda Food Security Outlook, June 2024](https://fews.net/east-africa/uganda/food-security-outlook/june-2024) |

## Sources looked at but not used (yet)

| Source | Why not | Licence |
|---|---|---|
| **Dalberg Data Insights Crop Type Uganda** (2017), on [Source Cooperative](https://source.coop/radiantearth/african-crops-uganda-01), doi:10.34911/rdnt.eii04x. This is one of the old Radiant MLHub collections | It does exist and is Ugandan. But: (1) it was collected near the 2017 harvest only; (2) Earth Engine's Sentinel-2 surface reflectance did not yet cover all of Africa in 2017 to 2018; (3) its ShareAlike licence would apply to anything built from it. Worth adding later for crop-type curves; the notebooks accept any GeoJSON of crop points | CC BY-SA 4.0, as listed in [WorldCereal's licence table](https://zenodo.org/records/7609546/files/_In-situ-data-World-Cereal%20-%20license%20-%20CC-BY-SA.pdf). Source Cooperative's page shows no licence itself, so confirm through the DOI before use |
| **CropHarvest** (NASA Harvest) | A global crop / non-crop label set; whether it has Ugandan crop-type labels was not checked | CC BY-SA 4.0 |
| **FAO Crop Calendar** ([cropcalendar.apps.fao.org](https://cropcalendar.apps.fao.org)) and the **MAAIF maize training manual** (which includes the FAO maize calendar as an annex) | Reference for planting and harvest windows. The season dates in `supabase/functions/_shared/seasons.ts` were written from typical rainfall calendars and **have not yet been checked line by line** against these. Do that before the final report | FAO content is copyright FAO; quoting dates with a citation is fine |
| **NARO publications** | Not searched in detail for this part. Useful for crop-by-crop days to maturity | Varies by publication |

## Privacy (Growell's own data)

- The export (`patch_017`) contains no names, phone numbers, emails, notes or boundaries.
  - Field ids are replaced by salted hashes.
  - Places are rounded to about 5 km.
  - Deleted fields and deactivated accounts are left out.
- **Decision for you:** the privacy policy says Growell uses data "to measure how well Growell works" and "to check how often our alerts are right". It does not clearly say that farmers' answers are used to **train a model that improves Growell**.
  - Before using farmer answers to train the Part G model, consider adding one line to "How we use it".
  - The policy itself says that a change in how data is used means asking farmers to read and accept again.
