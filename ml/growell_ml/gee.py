"""Google Earth Engine extraction for the notebooks (runs in Colab).

Big pulls go through Export.table.toDrive tasks, which run on Google's side
and write CSV files to your Google Drive, so Colab never times out. Each
task covers one year, to keep it small. Typical cost for 200 places and
2019 to 2025: a few EECU-hours, well inside the free Community tier
(150 EECU-hours a month).

Datasets (licences in ml/DATA_SOURCES.md):
- COPERNICUS/S2_SR_HARMONIZED: Sentinel-2 surface reflectance, SCL cloud mask.
- ESA/WorldCover/v200: cropland (class 40), to choose sample places.
- ESA/WorldCereal/2021/MODELS/v100: maize map 2021, for maize sample places.
- ECMWF/ERA5_LAND/DAILY_AGGR: daily rain and hottest temperature (features).
- UCSB-CHG/CHIRPS/DAILY: daily rain (weak drought and flood labels only).
- USDOS/LSIB_SIMPLE/2017: Uganda's border (US State Department, public domain).
"""
from __future__ import annotations

import time

import ee  # Colab has this already

from .features import parse_histogram  # noqa: F401  (kept here for older notebooks)

# Same cloud mask as the app uses for a normal-sized field
# (sentinel.ts: SCL_ALWAYS_EXCLUDE + SCL_RELAXED_FOR_SMALL_FIELDS).
SCL_EXCLUDE = [0, 1, 3, 6, 7, 8, 9, 10]
BUFFER_M = 50  # a 100 m square around each sample place: about 1 hectare, 100 pixels
HIST = (-0.2, 1.0, 60)  # NDVI histogram: from, to, bins (0.02 wide)


def init(project: str):
    try:
        ee.Initialize(project=project)
    except Exception:
        ee.Authenticate()
        ee.Initialize(project=project)


def uganda() -> ee.Geometry:
    return ee.FeatureCollection("USDOS/LSIB_SIMPLE/2017").filter(ee.Filter.eq("country_na", "Uganda")).geometry()


def cropland_mask() -> ee.Image:
    return ee.ImageCollection("ESA/WorldCover/v200").first().select("Map").eq(40)


def maize_mask() -> ee.Image:
    wc = (ee.ImageCollection("ESA/WorldCereal/2021/MODELS/v100")
          .filter(ee.Filter.eq("product", "maize"))
          .filter(ee.Filter.eq("season", "tc-maize-main")))
    return wc.select("classification").mosaic().eq(100)


def sample_places(n_per_zone: int, seed: int = 42, maize_only: bool = False) -> ee.FeatureCollection:
    """Random cropland places in Uganda, the same number in each rain zone
    (two seasons in most of Uganda, one long season from 3 degrees north)."""
    mask = cropland_mask()
    if maize_only:
        mask = mask.And(maize_mask())
    zone = ee.Image.pixelLonLat().select("latitude").gte(3).rename("zone").updateMask(mask).toInt()
    pts = zone.stratifiedSample(
        numPoints=n_per_zone, classBand="zone", region=uganda(), scale=30, seed=seed, geometries=True, tileScale=8
    )

    def tag(f):
        c = f.geometry().coordinates()
        return f.set({"lon": c.get(0), "lat": c.get(1)})

    return pts.map(tag)


def _indices(img: ee.Image) -> ee.Image:
    scl = img.select("SCL")
    clear = scl.remap(SCL_EXCLUDE, [0] * len(SCL_EXCLUDE), 1)
    b = img.select(["B4", "B5", "B8", "B8A", "B11"]).divide(10000)
    ndvi = b.normalizedDifference(["B8", "B4"]).rename("ndvi")
    ndre = b.normalizedDifference(["B8A", "B5"]).rename("ndre")
    ndmi = b.normalizedDifference(["B8A", "B11"]).rename("ndmi")
    allpx = ee.Image.constant(1).rename("all").clip(img.geometry())
    return ndvi.addBands([ndre, ndmi]).updateMask(clear).addBands(allpx).copyProperties(img, ["system:time_start"])


def s2_task(places: ee.FeatureCollection, year: int, folder: str, prefix: str) -> ee.batch.Task:
    """One CSV row per place and clear-enough Sentinel-2 image in `year`:
    mean NDVI, NDRE, NDMI over clear pixels, NDVI spread, clear and total
    pixel counts, and an NDVI histogram (for the share of the field below
    its usual level)."""
    squares = places.map(lambda f: f.setGeometry(f.geometry().buffer(BUFFER_M).bounds()))
    col = (ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
           .filterBounds(squares.geometry())
           .filterDate(f"{year}-01-01", f"{year + 1}-01-01")
           .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 80)))
    reducer = (ee.Reducer.mean()
               .combine(ee.Reducer.stdDev(), sharedInputs=True)
               .combine(ee.Reducer.count(), sharedInputs=True))
    hist = ee.Reducer.fixedHistogram(*HIST)

    def per_image(img):
        idx = _indices(img)
        date = ee.Date(img.get("system:time_start")).format("YYYY-MM-dd")
        stats = idx.reduceRegions(collection=squares, reducer=reducer, scale=10, tileScale=4)
        hists = idx.select("ndvi").reduceRegions(collection=squares, reducer=hist, scale=10, tileScale=4)
        joined = ee.Join.inner().apply(stats, hists, ee.Filter.equals(leftField="place_id", rightField="place_id"))
        return joined.map(lambda j: ee.Feature(None, ee.Feature(j.get("primary")).toDictionary()
                                              .combine(ee.Dictionary({"histogram": ee.Feature(j.get("secondary")).get("histogram")}))
                                              .set("date", date)))

    rows = col.map(per_image).flatten()
    cols = ["place_id", "date", "ndvi_mean", "ndvi_stdDev", "ndvi_count", "ndre_mean", "ndmi_mean", "all_count", "histogram"]
    return ee.batch.Export.table.toDrive(collection=rows, description=f"{prefix}_s2_{year}", folder=folder,
                                         fileNamePrefix=f"{prefix}_s2_{year}", fileFormat="CSV", selectors=cols)


def weather_task(places: ee.FeatureCollection, year: int, folder: str, prefix: str, source: str = "era5") -> ee.batch.Task:
    """Daily rain (mm) per place for one year, and the hottest temperature
    (C) for ERA5-Land. source: "era5" (features) or "chirps" (labels)."""
    if source == "era5":
        col = ee.ImageCollection("ECMWF/ERA5_LAND/DAILY_AGGR").filterDate(f"{year}-01-01", f"{year + 1}-01-01")
        col = col.map(lambda i: i.select("total_precipitation_sum").multiply(1000).rename("rain")
                      .addBands(i.select("temperature_2m_max").subtract(273.15).rename("tmax"))
                      .copyProperties(i, ["system:time_start"]))
        scale, cols = 11132, ["place_id", "date", "rain", "tmax"]
        reducer = ee.Reducer.first().forEach(["rain", "tmax"])
    else:
        col = ee.ImageCollection("UCSB-CHG/CHIRPS/DAILY").filterDate(f"{year}-01-01", f"{year + 1}-01-01")
        col = col.map(lambda i: i.select("precipitation").rename("rain").copyProperties(i, ["system:time_start"]))
        scale, cols = 5566, ["place_id", "date", "rain"]
        # One band: without this the column would be called "first".
        reducer = ee.Reducer.first().setOutputs(["rain"])

    def per_day(img):
        date = ee.Date(img.get("system:time_start")).format("YYYY-MM-dd")
        return img.reduceRegions(collection=places, reducer=reducer, scale=scale).map(lambda f: f.set("date", date))

    rows = col.map(per_day).flatten()
    return ee.batch.Export.table.toDrive(collection=rows, description=f"{prefix}_{source}_{year}", folder=folder,
                                         fileNamePrefix=f"{prefix}_{source}_{year}", fileFormat="CSV", selectors=cols)


def places_task(places: ee.FeatureCollection, folder: str, prefix: str) -> ee.batch.Task:
    return ee.batch.Export.table.toDrive(collection=places, description=f"{prefix}_places", folder=folder,
                                         fileNamePrefix=f"{prefix}_places", fileFormat="CSV",
                                         selectors=["place_id", "lat", "lon", "zone"])


def number_places(places: ee.FeatureCollection, prefix: str) -> ee.FeatureCollection:
    """Gives every place a stable id like 'ug-0001'."""
    lst = places.toList(places.size())
    idx = ee.List.sequence(0, places.size().subtract(1))
    return ee.FeatureCollection(idx.map(lambda i: ee.Feature(lst.get(i)).set(
        "place_id", ee.String(prefix).cat("-").cat(ee.Number(i).add(1).format("%04d")))))


def run_and_wait(tasks: list, poll_s: int = 30, log=print):
    for t in tasks:
        t.start()
    log(f"started {len(tasks)} export tasks; you can watch them at https://code.earthengine.google.com/tasks")
    while True:
        states = [t.status()["state"] for t in tasks]
        done = sum(s in ("COMPLETED", "FAILED", "CANCELLED") for s in states)
        log(f"{done}/{len(tasks)} finished ({', '.join(sorted(set(states)))})")
        if done == len(tasks):
            break
        time.sleep(poll_s)
    failed = [t.status() for t in tasks if t.status()["state"] != "COMPLETED"]
    for f in failed:
        log(f"FAILED: {f.get('description')}: {f.get('error_message')}")
    return not failed
