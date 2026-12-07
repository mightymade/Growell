import { useAnimateOnce } from "../hooks/useAnimateOnce";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import type { NdviPoint } from "../lib/types";
import { useTheme } from "../hooks/useTheme";
import { MIN_RELIABLE_HECTARES } from "../lib/fieldSize";
import { healthTrend } from "../lib/ndviColor";
import { findCrop } from "../lib/cropStages";
import { daysBetween, expectedNdvi, judgeField, judgementNote } from "../lib/cropHealth";
import { AXIS_FONT, CHART_MARGIN, X_TICK_COUNT, chartColors, dayTime, insetTicks, localISO, shortDay, type ChartRange } from "../lib/chartStyle";
import ChartTooltip, { KeyDot } from "./ChartTooltip";

type Props = {
  data: NdviPoint[];
  anomalyDates?: string[];
  /** Lets the empty and "rough reading" notes mention small fields. */
  areaHectares?: number | null;
  /** Marked on the chart, so readings before and after planting are easy to tell apart. */
  plantedDate?: string | null;
  /** The field's crop: health is judged against what is usual for it. */
  cropType?: string | null;
  /** What the last automatic check found, shown when there is no reading. */
  lastCheck?: { message: string; failed: boolean; at: string } | null;
  /** True while a check is running. */
  checking?: boolean;
  /** Shared with the rain chart, so dates line up when they are stacked. */
  range: ChartRange;
};

// Health words sit in bands between these scores (see lib/ndviColor.ts).
// Each line is labelled with the word for the band above it.
const BAND_LINES: [number, string][] = [[0.2, "Fair"], [0.4, "Good"], [0.6, "Very good"]];

/**
 * Crop health over the season. Leads with today's health in a word, then a
 * single thin line over a faint wash on a real time axis (readings are
 * days apart, not evenly spaced). The side shows Poor / Fair / Good /
 * Very good bands instead of raw scores. Drops Growell alerted on are
 * marked with an orange dot.
 */
export default function NdviChart({ data, anomalyDates = [], areaHectares = null, plantedDate = null, cropType = null, lastCheck = null, checking = false, range }: Props) {
  const animate = useAnimateOnce();
  const { isDark } = useTheme();
  const c = chartColors(isDark);
  const anomalySet = new Set(anomalyDates);

  const points = data.map((d, i) => {
    const ndvi = Number(d.ndvi_value);
    const j = judgeField(cropType, plantedDate, d.capture_date, ndvi);
    return {
      t: dayTime(d.capture_date),
      date: d.capture_date,
      ndvi,
      word: j.word,
      isAnomaly: anomalySet.has(d.capture_date),
      isLast: i === data.length - 1,
      band: j.expected ? ([j.expected.low, j.expected.high] as [number, number]) : undefined,
    };
  });

  const latest = points[points.length - 1];
  const latestJudgement = latest ? judgeField(cropType, plantedDate, latest.date, latest.ndvi) : null;
  const note = latestJudgement ? judgementNote(latestJudgement, cropType) : null;
  const trend = points.length >= 2 ? healthTrend(points[points.length - 2].ndvi, latest.ndvi) : null;
  const isSmallField = areaHectares !== null && areaHectares < MIN_RELIABLE_HECTARES;
  const latestIsApproximate = data.length > 0 && data[data.length - 1].is_approximate === true;
  const showApproximate = data.length > 0 && (latestIsApproximate || isSmallField);
  const approximateHint = latestIsApproximate
    ? "Your drawn boundary gave no clear pixels, so this reading comes from a small square around the centre of your field."
    : `This field is under ${MIN_RELIABLE_HECTARES} ha, so nearby ground mixes into the reading. Watch the trend more than any single value.`;

  // The same period as the rain chart below it, so dates line up.
  const domain: [number, number] = [dayTime(range.start), dayTime(range.end)];
  const ticks = insetTicks(domain[0], domain[1], X_TICK_COUNT);
  const plantedT = plantedDate ? dayTime(plantedDate) : null;
  const showPlanted = plantedT !== null && plantedT >= domain[0] && plantedT <= domain[1];
  // The newest clear image was taken before the crop was planted.
  const latestBeforePlanting = !!latest && !!plantedDate && latest.date < plantedDate;
  const top = Math.max(0.8, Math.ceil(Math.max(0, ...points.map((p) => p.ndvi)) * 10) / 10);

  // The usual range for this crop across the season, as a shaded band,
  // sampled every 4 days between the readings. Shown only when the crop can
  // be judged; then the plain Poor to Very good labels are left off, because
  // what counts as good changes as the crop grows.
  const crop = findCrop(cropType);
  const bandRows: { t: number; band: [number, number] }[] = [];
  // A reading already carries its band, so skip days that have one (two
  // rows on one day gave the chart duplicate keys).
  const readingDays = new Set(points.map((p) => p.t));
  for (let t = domain[0]; t <= domain[1]; t += 4 * 86_400_000) {
    if (readingDays.has(t)) continue;
    const day = localISO(t);
    const e = expectedNdvi(crop, daysBetween(plantedDate, day));
    if (e) bandRows.push({ t, band: [e.low, e.high] });
  }
  // Close the band at the end of the axis, so it does not stop a few days short.
  if (bandRows.length > 0 && bandRows[bandRows.length - 1].t < domain[1] && !readingDays.has(domain[1])) {
    const e = expectedNdvi(crop, daysBetween(plantedDate, localISO(domain[1])));
    if (e) bandRows.push({ t: domain[1], band: [e.low, e.high] });
  }
  const showBand = bandRows.length > 1;
  const chartData = showBand ? [...points, ...bandRows].sort((a, b) => a.t - b.t) : points;

  function renderDot(props: any) {
    const { cx, cy, payload } = props;
    if (payload.ndvi === undefined || (!payload.isAnomaly && !payload.isLast) || cy == null) return <g key={payload.t} />;
    return (
      <circle
        key={payload.date}
        cx={cx}
        cy={cy}
        r={4}
        fill={payload.isAnomaly ? c.alert : c.health}
        stroke={c.surface}
        strokeWidth={2}
      />
    );
  }

  const summary = latest
    ? `Crop health is ${latest.word.toLowerCase()} (reading ${latest.ndvi.toFixed(2)}) on ${shortDay(latest.date)}, from ${points.length} satellite readings since ${shortDay(points[0].date)}.${note ? ` ${note}.` : ""}`
    : "";

  return (
    <section className="flex h-full min-h-0 flex-col rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0" aria-labelledby="health-chart-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="health-chart-title" className="text-sm font-semibold text-ink/70 dark:text-parchment/70">
            <span className="lg:hidden">Season trend</span>
            <span className="max-lg:hidden">Crop health</span>
          </h3>
          {latest ? (
            // Phones show the word on the health card just above.
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2 max-md:hidden">
              <span className="font-display text-[28px] font-extrabold tracking-tight tabular-nums text-ink dark:text-parchment">{latest.word}</span>
              <span className="text-sm text-ink/65 dark:text-parchment/65">
                {trend && trend.label !== "Steady" ? `${trend.label.toLowerCase()}, ` : ""}
                {shortDay(latest.date)}
              </span>
            </p>
          ) : (
            <p className="mt-1 font-display tracking-tight text-2xl font-semibold text-ink/65 dark:text-parchment/65">No reading yet</p>
          )}
        </div>
        {showApproximate && (
          <span className="shrink-0 rounded-full bg-sky-100 px-2 py-1 text-xs font-medium text-sky-700" title={approximateHint}>
            Rough reading<span className="sr-only">. {approximateHint}</span>
          </span>
        )}
      </div>

      {points.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 px-6 py-10 text-center text-sm text-ink/70 dark:text-parchment/70">
          <p className="font-medium text-ink dark:text-parchment">No clear satellite image yet</p>
          <p className="max-w-xs">Growell checks every day. Cloudy passes are skipped.</p>
          {checking ? (
            <p className="mt-2 max-w-xs text-sky-700 dark:text-sky-100">Checking for images now…</p>
          ) : (
            lastCheck && (
              <p className={`mt-2 max-w-xs ${lastCheck.failed ? "text-laterite-700 dark:text-laterite-600" : ""}`}>
                <span className="font-medium">Checked at {checkTime(lastCheck.at)}.</span> {lastCheck.message}
                {lastCheck.failed && " Growell will try again."}
              </p>
            )
          )}
          {isSmallField && (
            <p className="mt-2 max-w-xs">This field is small, so its readings will be marked rough when they arrive.</p>
          )}
        </div>
      ) : (
        <>
          <p className="sr-only">{summary}</p>
          {latestBeforePlanting && (
            <p className="mt-2 text-xs text-ink/65 dark:text-parchment/65">Latest image is from before planting.</p>
          )}
          {/* On computers the plot has no height of its own (h-0) and takes
              whatever the card is given, so the page can fit one screen. */}
          <div className="-mx-1 mt-3 h-[200px] lg:h-0 lg:min-h-[160px] lg:grow lg:basis-0" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={CHART_MARGIN}>
                <defs>
                  <linearGradient id="healthWash" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={c.health} stopOpacity={0.24} />
                    <stop offset="100%" stopColor={c.health} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                {!showBand &&
                  BAND_LINES.map(([y, word]) => (
                    <ReferenceLine
                      key={y}
                      y={y}
                      stroke={c.grid}
                      strokeWidth={1}
                      label={{ value: word, position: "insideBottomRight", fill: c.axisText, fontSize: 11 }}
                    />
                  ))}
                {showBand && (
                  <Area
                    isAnimationActive={false}
                    type="monotone"
                    dataKey="band"
                    stroke="none"
                    fill={isDark ? "rgba(242, 244, 243, 0.08)" : "rgba(22, 36, 28, 0.07)"}
                    connectNulls
                    activeDot={false}
                  />
                )}
                {showPlanted && (
                  <ReferenceLine
                    x={plantedT!}
                    stroke={c.axisText}
                    strokeDasharray="3 3"
                    strokeWidth={1}
                    label={{ value: "Planted", position: "insideTopLeft", fill: c.axisText, fontSize: 12 }}
                  />
                )}
                <XAxis
                  dataKey="t"
                  type="number"
                  scale="time"
                  domain={domain}
                  allowDataOverflow
                  ticks={ticks}
                  interval={0}
                  tickFormatter={shortDay}
                  tick={{ ...AXIS_FONT, fill: c.axisText }}
                  axisLine={{ stroke: c.grid }}
                  tickLine={false}
                  tickMargin={8}
                />
                <YAxis hide domain={[0, top]} />
                <Tooltip
                  cursor={{ stroke: c.marker, strokeWidth: 1 }}
                  content={({ active, payload }) => {
                    const p = active && payload?.[0]?.payload;
                    if (!p || p.ndvi === undefined) return null;
                    return (
                      <ChartTooltip title={shortDay(p.date)}>
                        <p className="flex items-center gap-2">
                          <KeyDot color={c.health} />
                          <span className="font-semibold">{p.word}</span>
                          <span className="opacity-70">reading {p.ndvi.toFixed(2)}</span>
                        </p>
                        {p.isAnomaly && (
                          <p className="flex items-center gap-2">
                            <KeyDot color={c.alert} />
                            Drop detected, alert sent
                          </p>
                        )}
                      </ChartTooltip>
                    );
                  }}
                />
                <Area
                  isAnimationActive={animate}
                  animationDuration={600}
                  animationEasing="ease-out"
                  type="monotone"
                  dataKey="ndvi"
                  connectNulls
                  stroke={c.health}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="url(#healthWash)"
                  dot={renderDot}
                  activeDot={{ r: 5, fill: c.health, stroke: c.surface, strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {(anomalyDates.length > 0 || showBand || note) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink/65 dark:text-parchment/65">
              {showBand && (
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-4 rounded-sm bg-ink/10 dark:bg-white/15" aria-hidden />
                  Usual for {cropType?.toLowerCase()}
                </span>
              )}
              {anomalyDates.length > 0 && (
                <span className="flex items-center gap-2">
                  <KeyDot color={c.alert} />
                  Drop detected
                </span>
              )}
              {!showBand && note && <span>{note}</span>}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function checkTime(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
