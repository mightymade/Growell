import { formatDate } from "../i18n";
/**
 * One look for every chart. Recharts needs literal colours, not CSS
 * classes, so these are picked per theme here.
 *
 * Series colours were checked with the dataviz palette validator against
 * the card surface in each theme (lightness, colour strength, colour-blind
 * separation, contrast): green for crop health, blue for rain.
 */
export type ChartColors = {
  health: string;
  rain: string;
  alert: string;
  grid: string;
  axisText: string;
  surface: string;
  marker: string;
};

export function chartColors(isDark: boolean): ChartColors {
  return isDark
    ? {
        health: "#3DBE74",
        rain: "#4A9AD0",
        alert: "#E07A4F",
        grid: "rgba(255, 255, 255, 0.06)",
        axisText: "rgba(242, 244, 243, 0.65)",
        surface: "#151E18",
        marker: "rgba(242, 244, 243, 0.45)",
      }
    : {
        health: "#15884A",
        rain: "#2B79AD",
        alert: "#C1592D",
        grid: "#E9ECE5",
        axisText: "rgba(22, 36, 28, 0.65)",
        surface: "#FFFFFF",
        marker: "rgba(22, 36, 28, 0.35)",
      };
}

export const AXIS_FONT = { fontSize: 12, fontFamily: "inherit" } as const;

/** "Jul 16" */
export function shortDay(d: Date | number | string): string {
  const date = typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00`) : new Date(d);
  return formatDate(date, { month: "short", day: "numeric" });
}

/**
 * The field page stacks the crop health and rain charts, so a farmer can
 * read straight down from a dip in health to the rain under it. Both use
 * these, so the same date sits at the same place in both plots.
 */
// No side axis: scale labels sit inside the plot, so the chart uses the
// card's full width instead of leaving an empty strip on the right.
export const CHART_MARGIN = { top: 20, right: 4, left: 4, bottom: 0 } as const;
export const X_TICK_COUNT = 4;

/** The period both stacked charts cover, as plain ISO dates. */
export type ChartRange = { start: string; end: string };

/**
 * Date labels for the stacked charts: one in the middle of each of `count`
 * equal parts of the period. Unlike labels at the very edges, these never
 * get dropped for lack of room, so both charts always show all of them.
 */
export function insetTicks(min: number, max: number, count: number): number[] {
  if (max <= min) return [min];
  const part = (max - min) / count;
  return Array.from({ length: count }, (_, i) => Math.round(min + part * (i + 0.5)));
}

/** A calendar date as a timestamp at local midnight (how both charts place dates). */
export function dayTime(iso: string): number {
  return new Date(`${iso.slice(0, 10)}T00:00:00`).getTime();
}

/**
 * "YYYY-MM-DD" for a time on the device's own calendar. Use this, not
 * toISOString().slice(0, 10), which gives the UTC date: in Uganda (UTC+3)
 * that is still yesterday until 3am, and is a day early for any local
 * midnight such as dayTime().
 */
export function localISO(t: number | Date = new Date()): string {
  const d = typeof t === "number" ? new Date(t) : t;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
