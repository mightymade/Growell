import { Area, AreaChart, Bar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useId } from "react";
import { useTheme } from "../hooks/useTheme";
import { useIsPhone } from "../hooks/useIsPhone";
import { AXIS_FONT, CHART_MARGIN, chartColors } from "../lib/chartStyle";
import ChartTooltip, { KeyDot } from "../components/ChartTooltip";
import { card } from "./ui";
import { shortDate } from "./format";

type Point = { key: string; count: number };

/** A clean round top for the scale: 4, 8, 10, 20, 40, 50, 100… */
function niceTop(max: number) {
  const steps = [4, 8, 10, 20, 40, 50, 80, 100, 200, 400, 500, 1000];
  return steps.find((s) => s >= max) ?? Math.ceil(max / 1000) * 1000;
}

/**
 * A single-series count chart (bars or a line) in a card, drawn the same
 * way as the farmer app's charts: a small title, one big number, then the
 * plot across the card's full width. No side axis; two light lines carry
 * their value. Hovering shows the exact number; screen readers get a
 * one-line summary.
 */
export function CountChart({
  title,
  summary,
  data,
  kind,
  unit,
  tooltipTitle,
  headline,
  tone = "health",
  height = 200,
  fill = false,
}: {
  title: string;
  summary: string;
  data: Point[];
  kind: "bar" | "line";
  /** Words after the number in the tooltip, e.g. "new users". */
  unit: (n: number) => string;
  tooltipTitle: (key: string) => string;
  /** The big number over the plot, and the words beside it. */
  headline?: { value: string; caption: string };
  tone?: "health" | "alert" | "rain";
  height?: number;
  /** Fill the card's height on a computer screen with room, like the farmer charts. */
  fill?: boolean;
}) {
  const { isDark } = useTheme();
  const c = chartColors(isDark);
  const color = c[tone];
  const gradientId = useId().replace(/:/g, "");
  const top = niceTop(Math.max(1, ...data.map((d) => d.count)));
  const isPhone = useIsPhone();
  // A few evenly spaced date labels, so they never run together.
  const tickEvery = Math.max(1, Math.ceil(data.length / (isPhone ? 3 : 4)));
  const ticks = data.filter((_, i) => (data.length - 1 - i) % tickEvery === 0).map((d) => d.key);

  const tooltip = (
    <Tooltip
      cursor={kind === "bar" ? { fill: c.grid } : { stroke: c.marker, strokeWidth: 1 }}
      content={({ active, payload }) => {
        if (!active || !payload?.length) return null;
        const p = payload[0].payload as Point;
        return (
          <ChartTooltip title={tooltipTitle(p.key)}>
            <p className="flex items-center gap-2">
              <KeyDot color={color} />
              <span className="font-semibold tabular-nums">{p.count}</span> {unit(p.count)}
            </p>
          </ChartTooltip>
        );
      }}
    />
  );
  const axes = (
    <>
      {/* Only the top line is labelled: no bar reaches above it, so the label is never covered. */}
      <ReferenceLine y={top / 2} stroke={c.grid} />
      <ReferenceLine y={top} stroke={c.grid} label={{ value: String(top), position: "insideBottomRight", fill: c.axisText, fontSize: 11 }} />
      <XAxis
        dataKey="key"
        ticks={ticks}
        interval={0}
        tickFormatter={(k: string) => shortDate(k)}
        tick={{ ...AXIS_FONT, fill: c.axisText }}
        tickLine={false}
        axisLine={{ stroke: c.grid }}
        tickMargin={8}
        padding={{ left: 20, right: 20 }}
      />
      <YAxis hide allowDecimals={false} domain={[0, top]} />
    </>
  );

  return (
    <section className={`${card} flex flex-col p-5 md:p-4 tall:min-h-0 ${fill ? "tall:h-full" : ""}`} aria-label={title}>
      <h2 className="shrink-0 text-sm font-semibold text-ink/70 dark:text-parchment/70">{title}</h2>
      {headline && (
        <p className="mt-1 flex shrink-0 flex-wrap items-baseline gap-x-2">
          <span className="font-display text-[28px] font-extrabold leading-9 tracking-tight tabular-nums text-ink dark:text-parchment">{headline.value}</span>
          <span className="text-sm text-ink/65 dark:text-parchment/65">{headline.caption}</span>
        </p>
      )}
      <p className="sr-only">{summary}</p>
      <div
        className={`-mx-1 mt-3 ${fill ? "h-[200px] tall:h-0 tall:min-h-[120px] tall:grow tall:basis-0" : ""}`}
        style={fill ? undefined : { height }}
        aria-hidden
      >
        <ResponsiveContainer width="100%" height="100%">
          {kind === "bar" ? (
            <BarChart data={data} margin={CHART_MARGIN} barCategoryGap="30%">
              {axes}
              {tooltip}
              <Bar dataKey="count" fill={color} radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false} />
            </BarChart>
          ) : (
            <AreaChart data={data} margin={CHART_MARGIN}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              {axes}
              {tooltip}
              <Area
                type="monotone"
                dataKey="count"
                stroke={color}
                strokeWidth={2}
                strokeLinecap="round"
                fill={`url(#${gradientId})`}
                dot={false}
                activeDot={{ r: 4, fill: color, stroke: c.surface, strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  );
}
