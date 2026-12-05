import { useAnimateOnce } from "../hooks/useAnimateOnce";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { CAUSE_COLOR, causeLabel } from "../lib/alertText";

const UNKNOWN = "unknown";
const UNKNOWN_COLOR = "#A9B5AC";

/**
 * Alerts split by likely cause, as a donut. Each cause keeps the same
 * colour it has everywhere else, and the legend chips name every colour
 * with its count, so colour is never the only clue.
 */
export default function AlertBreakdownDonut({
  alerts,
  title = "Alert history",
}: {
  alerts: { status: string; cause_type?: string | null }[];
  title?: string;
}) {
  const animate = useAnimateOnce();
  const counts = new Map<string, number>();
  for (const a of alerts) {
    const k = a.cause_type ?? UNKNOWN;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const data = [...counts.entries()].map(([cause, value]) => ({ cause, value })).sort((a, b) => b.value - a.value);
  const color = (c: string) => (c === UNKNOWN ? UNKNOWN_COLOR : CAUSE_COLOR[c] ?? UNKNOWN_COLOR);
  const label = (c: string) => (c === UNKNOWN ? "Cause unknown" : causeLabel(c));

  return (
    <div className="rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0">
      <h2 className="mb-3 font-display text-lg font-bold tracking-tight text-ink dark:text-parchment md:text-sm md:font-semibold">{title}</h2>
      {alerts.length === 0 ? (
        <div className="flex h-40 items-center justify-center text-sm text-ink/70 dark:text-parchment/70">No alerts yet.</div>
      ) : (
        <>
          <div className="relative h-44" role="img" aria-label={`${alerts.length} alerts: ${data.map((d) => `${d.value} ${label(d.cause)}`).join(", ")}`}>
            <div aria-hidden className="h-full w-full"><ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  // The chart is a picture; the legend and label carry the numbers.
                  rootTabIndex={-1}
                  isAnimationActive={animate}
                  animationDuration={600}
                  animationEasing="ease-out"
                  data={data}
                  dataKey="value"
                  nameKey="cause"
                  innerRadius={56}
                  outerRadius={76}
                  paddingAngle={4}
                  cornerRadius={6}
                  stroke="none"
                >
                  {data.map((d) => (
                    <Cell key={d.cause} fill={color(d.cause)} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer></div>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-[28px] font-extrabold leading-8 tabular-nums text-ink dark:text-parchment">{alerts.length}</span>
              <span className="text-xs text-ink/65 dark:text-parchment/65">{alerts.length === 1 ? "alert" : "alerts"}</span>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {data.map((d) => (
              <span key={d.cause} className="inline-flex h-8 items-center gap-2 rounded-full bg-parchment px-3 text-xs font-semibold text-ink/80 dark:bg-white/5 dark:text-parchment/80">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color(d.cause) }} aria-hidden />
                {label(d.cause)}
                <span className="tabular-nums text-ink/55 dark:text-parchment/55">{d.value}</span>
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
