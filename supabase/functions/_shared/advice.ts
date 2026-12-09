// "What to do now": a few practical, checkable steps for each likely cause,
// with where the advice comes from. Shared by the web app (the alert card)
// and the daily job. The one-line summary saved with each alert is still
// adviceFor() in causes.ts.
//
// Rules for this text:
// - Plain words a farmer can act on today. No product names, no doses:
//   for sprays and fertiliser amounts, point to the extension officer, a
//   registered dealer or MAAIF's crop guides.
// - Every step is something you can look at or do in the field.
// - Sources are public guides from FAO, MAAIF, research centres and
//   government extension services.
import type { CauseKey } from "./causes.ts";
import type { CropGroup } from "./crops.ts";

export type AdviceSource = { name: string; url: string };
export type Advice = { steps: string[]; avoid?: string; sources: AdviceSource[] };

const SRC = {
  faoFaw: {
    name: "FAO: How to manage fall armyworm, a quick guide for smallholders",
    url: "https://ges.research.ncsu.edu/wp-content/uploads/2018/10/FAW-How-to-Manage-FAW-Guidance-note-4-Allan-Hruska.pdf",
  },
  icipeFaw: {
    name: "icipe: Fall armyworm identification, management and control",
    url: "https://technologytransfer.icipe.org/wp-content/uploads/2021/04/Fall-Armyworm-Brochure-Identification-Management-and-Control-1.pdf",
  },
  faoWater: {
    name: "FAO: Soil and water conservation, a study guide for farmer field schools",
    url: "https://www.fao.org/3/a-bl061e.pdf",
  },
  waterlogging: {
    name: "Government of Western Australia: Managing waterlogging in crops",
    url: "https://agric.wa.gov.au/waterlogging/managing-waterlogging-crops-and-pastures",
  },
  yellowing: {
    name: "Manitoba Agriculture: Yellowing of lower corn leaves, nitrogen or drought?",
    url: "https://gov.mb.ca/agriculture/crops/seasonal-reports/pubs/yellowing-lower-corn-leaves.pdf",
  },
  maaifGuides: {
    name: "MAAIF: Maize and beans training manuals",
    url: "https://www.agriculture.go.ug/acdp-farmer-guides",
  },
  maaifExtension: {
    name: "MAAIF: Agricultural extension services",
    url: "https://www.agriculture.go.ug/directorate-of-agricultural-extension-services/",
  },
} satisfies Record<string, AdviceSource>;

const ASK_OFFICER = "Take a clear photo and show it to your sub-county agricultural extension officer before you buy anything.";

const BASE: Record<CauseKey, Advice> = {
  drought: {
    steps: [
      "Dig a small hole next to a few plants, as deep as your hand. If the soil is dry at that depth, the crop is short of water.",
      "If you can water, do it early in the morning or in the evening, at the base of the plants, so less is lost to the sun.",
      "Cover the soil between the rows with mulch, such as dry grass or crop leftovers, to keep the moisture in.",
      "Pull weeds now. They take the little water there is.",
    ],
    avoid: "Don't add fertiliser to dry soil. Wait until it rains or you have watered.",
    sources: [SRC.faoWater, SRC.maaifExtension],
  },
  excess_rainfall: {
    steps: [
      "Walk the field and look for standing water, especially in low spots.",
      "Open shallow channels so water can run off the field, and clear any that are blocked.",
      "Keep off very wet soil where you can. Walking and digging in it packs it down and makes drainage worse.",
      "Once the field has drained, look at the lower leaves. Yellowing after heavy rain can mean the rain washed plant food out of the soil.",
    ],
    avoid: "Ask your extension officer before adding fertiliser to a field that is still waterlogged.",
    sources: [SRC.waterlogging, SRC.maaifExtension],
  },
  pest_disease: {
    steps: [
      "Go early in the morning, when insects are easier to find.",
      "Walk the field in a W shape and stop at 5 places, away from the edges. At each place, look closely at 10 plants in a row.",
      "Look under the leaves and on the stems for insects, eggs, holes, spots or rotting.",
      ASK_OFFICER,
    ],
    avoid: "Don't spray before you know what the problem is. If you do spray, use a product a registered dealer recommends for that pest, and follow the label.",
    sources: [SRC.faoFaw, SRC.maaifExtension],
  },
  nutrient: {
    steps: [
      "Look at the older, lower leaves. Yellowing that starts at the tip and runs down the middle of the leaf in a V shape can mean the crop needs nitrogen.",
      "If the yellowing is on the youngest leaves instead, it may be a different nutrient. Take a photo for your extension officer.",
      "Check the soil is moist. Dry soil can cause the same yellowing even when there is food in the soil.",
      "Ask your extension officer which manure or fertiliser to use and how much. MAAIF's crop guides give the amounts for maize and beans.",
    ],
    sources: [SRC.yellowing, SRC.maaifGuides],
  },
  weeds: {
    steps: [
      "Walk between the rows and look for weeds as tall as the crop, or taller.",
      "Weed by hand or hoe while the weeds are small, before they flower and drop seed.",
      "Leave pulled weeds between the rows to dry, as long as they have not flowered yet.",
    ],
    sources: [SRC.faoFaw, SRC.maaifExtension],
  },
  natural_senescence: {
    steps: [
      "Check whether the crop is close to harvest: grains, pods or cobs drying, and leaves yellowing from the bottom up.",
      "If it is, this is normal. Plan your harvest, and get bags and a dry storage place ready.",
      "If the crop is still far from harvest, or only part of the field is drying, walk the field and look for pests or water problems.",
    ],
    sources: [SRC.maaifGuides],
  },
  harvest_or_clearing: {
    steps: [
      "If you harvested or cleared the field, you don't need to do anything.",
      "If not, go and look as soon as you can. Animals, fire or someone else clearing the land can cause a sudden drop like this.",
      "When you plant again, update the crop and planting date in Growell so your alerts stay right.",
    ],
    sources: [],
  },
  data_problem: {
    steps: [
      "Nothing to do yet. Growell checks again on the next clear satellite image, usually within a few days.",
      "If you are near the field, a quick look will tell you whether something is really wrong.",
    ],
    sources: [],
  },
  boundary: {
    steps: [
      "Open the field in Growell and check that the outline covers only your crop, not paths, trees, buildings or a neighbour's field.",
      "If it doesn't, redraw the outline.",
      "Very small fields are hard to see from space, so their readings can jump about. A field bigger than about a quarter of an acre gives steadier readings.",
    ],
    sources: [],
  },
};

/** Extra steps for some crop groups, shown before the general ones. */
const BY_GROUP: Partial<Record<CauseKey, Partial<Record<CropGroup, string[]>>>> = {
  pest_disease: {
    Cereals: [
      "In maize, sorghum and millet, look into the funnel of young leaves at the top of the plant. Holes and fresh droppings like wet sawdust are signs of fall armyworm.",
    ],
  },
  weeds: {
    Cereals: [
      "In maize, sorghum and millet, look for Striga (witchweed): small plants with pink or purple flowers growing at the base of the crop. Pull them before they flower.",
    ],
  },
  excess_rainfall: {
    "Roots and tubers": ["In the wettest spot, dig up one or two plants and check the roots for soft, rotting parts."],
    "Beans and pulses": ["Beans suffer quickly in wet soil. Look for yellow, wilting plants in low spots and check their roots for rot."],
  },
};

const EXTRA_SOURCES: Partial<Record<CauseKey, Partial<Record<CropGroup, AdviceSource[]>>>> = {
  pest_disease: { Cereals: [SRC.icipeFaw] },
};

/** The steps for one cause, with crop-specific ones first when the crop is known. */
export function adviceSteps(cause: CauseKey, cropGroup?: CropGroup | null): Advice {
  const base = BASE[cause];
  if (!base) return { steps: [], sources: [] };
  const extra = (cropGroup && BY_GROUP[cause]?.[cropGroup]) || [];
  const more = (cropGroup && EXTRA_SOURCES[cause]?.[cropGroup]) || [];
  // The crop-specific step goes after "when and how to walk the field", so the steps still read in order.
  const at = cause === "pest_disease" ? 2 : extra.length ? 1 : 0;
  const steps = [...base.steps.slice(0, at), ...extra, ...base.steps.slice(at)];
  return { steps, avoid: base.avoid, sources: [...more, ...base.sources] };
}

export const ADVICE_CAUSES = Object.keys(BASE) as CauseKey[];
