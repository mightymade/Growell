// One colour per kind of crop, so a farmer can tell fields apart at a
// glance. The colour is never the only clue: the crop name is always shown
// next to it.
//
// Six colours, not one per crop: with more, neighbours in a list could not
// be told apart, especially by colour-blind farmers. The set was checked
// with the dataviz palette validator (every pair, light and dark):
// - full colour vision: every pair 15 or more apart (OKLab x100), so none look alike;
// - red-green colour blindness: closest pair 6.9 (light) and 6.0 (dark), which
//   is allowed because the crop name is always printed beside the colour;
// - none of them is an alert cause colour or a health status colour
//   (green, amber, laterite), so a crop colour never looks like a warning.
// Yellow and pink are lighter than 3:1 on white; they are only used next to
// the crop name, never alone. Details: docs/design-system.md.
import { findCrop } from "./cropStages";

export type CropColor = { key: string; label: string; light: string; dark: string };

const FAMILIES: Record<string, CropColor> = {
  grains: { key: "grains", label: "Grains", light: "#C2A300", dark: "#D9BC2E" },
  pulses: { key: "pulses", label: "Beans and pulses", light: "#B0283F", dark: "#E0566E" },
  roots: { key: "roots", label: "Roots and tubers", light: "#7A3FA8", dark: "#8F63DB" },
  vegetables: { key: "vegetables", label: "Vegetables", light: "#00A08A", dark: "#2BA894" },
  fruit: { key: "fruit", label: "Fruit and bananas", light: "#E26FA8", dark: "#F09AC2" },
  trees: { key: "trees", label: "Cash, oil and fodder crops", light: "#2F7FE0", dark: "#6BBAF5" },
};

/** A crop that is not on the list, or no crop set: a quiet grey. */
export const OTHER_CROP: CropColor = { key: "other", label: "Other crops", light: "#8A918B", dark: "#9AA39C" };

const BY_GROUP: Record<string, string> = {
  Cereals: "grains",
  "Beans and pulses": "pulses",
  "Roots and tubers": "roots",
  Vegetables: "vegetables",
  Bananas: "fruit",
  Fruits: "fruit",
  "Cash crops": "trees",
  "Oil crops": "trees",
  Fodder: "trees",
};

export function cropColor(cropType: string | null | undefined): CropColor {
  const crop = findCrop(cropType);
  return (crop && FAMILIES[BY_GROUP[crop.group]]) || OTHER_CROP;
}

/** Inline style that sets --crop for light mode and --crop-dark for dark
 *  mode. Use with the classes in cropDotClass / cropTextClass. */
export function cropStyle(cropType: string | null | undefined): React.CSSProperties {
  const c = cropColor(cropType);
  return { ["--crop" as string]: c.light, ["--crop-dark" as string]: c.dark };
}

/** Background in the crop's colour, right for the current theme. */
export const cropBg = "bg-[var(--crop)] dark:bg-[var(--crop-dark)]";
/** Border in the crop's colour, right for the current theme. */
export const cropBorder = "border-[var(--crop)] dark:border-[var(--crop-dark)]";
