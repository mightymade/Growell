import type { ForecastDay } from "../hooks/useWeatherForecast";
import { Skeleton } from "./Skeleton";
import { CloudRainIcon, CloudSunIcon, SunIcon } from "./icons";

/** A simple picture of the day: mostly dry, some rain, or a wet day. */
function DayIcon({ mm }: { mm: number }) {
  if (mm >= 5) return <CloudRainIcon size={22} />;
  if (mm >= 1) return <CloudSunIcon size={22} />;
  return <SunIcon size={22} />;
}

/**
 * The next five days as a row of day pills: day, a weather picture, rain
 * and high/low temperature. Today is the filled pill.
 */
export default function ForecastStrip({
  forecast,
  loading,
  className = "",
}: {
  forecast: ForecastDay[];
  loading: boolean;
  className?: string;
}) {
  const dayLabel = (dateStr: string) =>
    new Date(dateStr + "T00:00:00Z").toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });

  return (
    <section className={`flex flex-col rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0 ${className}`}>
      <h3 className="mb-3 font-display text-lg font-bold tracking-tight text-ink dark:text-parchment md:text-sm">Next 5 days</h3>
      {loading && forecast.length === 0 ? (
        <div className="grid grid-cols-5 gap-2" role="status" aria-label="Loading forecast">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-[112px] rounded-[22px]" />
          ))}
        </div>
      ) : forecast.length === 0 ? (
        <p className="text-sm text-ink/70 dark:text-parchment/70">Forecast unavailable.</p>
      ) : (
        <ul className="grid flex-1 grid-cols-5 content-center gap-2">
          {forecast.map((day, i) => {
            const today = i === 0;
            return (
              <li
                key={day.date}
                className={`flex flex-col items-center gap-1.5 rounded-[22px] px-1 py-3 text-center ${
                  today ? "bg-ink text-white dark:bg-parchment dark:text-night-950" : "bg-parchment text-ink dark:bg-white/5 dark:text-parchment"
                }`}
              >
                <span className={`text-xs font-semibold ${today ? "" : "text-ink/65 dark:text-parchment/65"}`}>{today ? "Today" : dayLabel(day.date)}</span>
                <span className={today ? "text-lime dark:text-sky-700" : "text-sky-700 dark:text-[#A9CBE0]"} aria-hidden>
                  <DayIcon mm={day.rainfallMm} />
                </span>
                <span className="text-sm font-bold tabular-nums">{day.rainfallMm.toFixed(0)} mm</span>
                <span className={`text-xs tabular-nums ${today ? "opacity-80" : "text-ink/65 dark:text-parchment/65"}`}>
                  {day.tempMaxC.toFixed(0)}°/{day.tempMinC.toFixed(0)}°
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
