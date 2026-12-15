import type { ForecastDay } from "../hooks/useWeatherForecast";
import type { WeatherSummary } from "../lib/types";
import { Skeleton } from "./Skeleton";
import { CloudRainIcon, CloudSunIcon, SunIcon } from "./icons";
import { formatDate, t, tw } from "../i18n";

// Ten or more days in a row with under 1 mm of rain is worth watching.
const DRY_WATCH_DAYS = 10;

/** A simple picture of the day: mostly dry, some rain, or a wet day. */
function DayIcon({ mm }: { mm: number }) {
  if (mm >= 5) return <CloudRainIcon size={20} />;
  if (mm >= 1) return <CloudSunIcon size={20} />;
  return <SunIcon size={20} />;
}

/**
 * The field's weather in one card: three numbers for now (temperature,
 * air moisture, days without rain), then the next five days as rain and
 * the high temperature.
 */
export default function WeatherCard({
  forecast,
  loading,
  weather,
  drySpellDays,
  className = "",
  tourTarget,
}: {
  /** Marks the card for the tutorial. */
  tourTarget?: string;
  forecast: ForecastDay[];
  loading: boolean;
  weather: WeatherSummary | null;
  drySpellDays: number | null;
  className?: string;
}) {
  const dayLabel = (dateStr: string) =>
    formatDate(new Date(dateStr + "T00:00:00Z"), { weekday: "short", timeZone: "UTC" });
  const num = (v: number | null | undefined, unit: string) => (v === null || v === undefined ? "–" : `${v.toFixed(0)}${unit}`);
  const dryWatch = drySpellDays !== null && drySpellDays >= DRY_WATCH_DAYS;

  return (
    <section
      data-tour={tourTarget}
      aria-labelledby="weather-title"
      className={`flex flex-col rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0 ${className}`}
    >
      <h3 id="weather-title" className="text-sm font-semibold text-ink/70 dark:text-parchment/70 max-lg:sr-only">
        {t("tour.weatherT")}
      </h3>

      <dl className="grid grid-cols-3 gap-2 lg:mt-3">
        <Stat label={t("wx.temp")} value={num(weather?.temperature_c, "°C")} />
        <Stat label={t("wx.humidity")} value={num(weather?.humidity_pct, "%")} />
        <Stat
          label={dryWatch ? t("wx.dryWatch") : t("wx.dry")}
          value={drySpellDays === null ? "–" : String(drySpellDays)}
          watch={dryWatch}
        />
      </dl>

      <div className="my-4 h-px bg-line dark:bg-white/10" aria-hidden />

      {loading && forecast.length === 0 ? (
        <div className="grid grid-cols-5 gap-2" role="status" aria-label={t("wx.loading")}>
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-[92px] rounded-2xl" />
          ))}
        </div>
      ) : forecast.length === 0 ? (
        <p className="text-sm text-ink/65 dark:text-parchment/65">{t("wx.unavailable")}</p>
      ) : (
        <ul className="grid grid-cols-5 gap-2" aria-label={t("wx.next5")}>
          {forecast.map((day, i) => {
            const today = i === 0;
            return (
              <li
                key={day.date}
                className={`flex flex-col items-center gap-1 rounded-2xl py-3 text-center ${
                  today ? "bg-ink text-white dark:bg-parchment dark:text-night-950" : "text-ink dark:text-parchment"
                }`}
              >
                <span className={`text-xs font-semibold ${today ? "" : "text-ink/65 dark:text-parchment/65"}`}>{today ? tw("Today") : dayLabel(day.date)}</span>
                <span className={today ? "text-lime dark:text-sky-700" : "text-sky-700 dark:text-[#A9CBE0]"} aria-hidden>
                  <DayIcon mm={day.rainfallMm} />
                </span>
                <span className="text-sm font-bold tabular-nums">
                  {day.rainfallMm.toFixed(0)}
                  <span className="text-xs font-semibold"> mm</span>
                </span>
                <span className={`text-xs tabular-nums ${today ? "opacity-80" : "text-ink/65 dark:text-parchment/65"}`}>
                  <span className="sr-only">{t("wx.high")} </span>
                  {day.tempMaxC.toFixed(0)}°
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value, watch = false }: { label: string; value: string; watch?: boolean }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs font-medium text-ink/65 dark:text-parchment/65">{label}</dt>
      <dd className={`font-display text-xl font-extrabold tabular-nums ${watch ? "text-laterite-700 dark:text-laterite-600" : "text-ink dark:text-parchment"}`}>
        {value}
      </dd>
    </div>
  );
}
