import type { ReactNode } from "react";
import type { WeatherSummary } from "../lib/types";
import { CloudRainIcon, DropletIcon, SunIcon, ThermometerIcon } from "./icons";

// Ten or more days in a row with under 1 mm of rain is worth watching.
const DRY_WATCH_DAYS = 10;

/** The latest day's weather for the field, and how long it has been dry, as four small tiles. */
export default function WeatherSummaryCard({
  weather,
  drySpellDays,
  className = "",
}: {
  weather: WeatherSummary | null;
  drySpellDays: number | null;
  className?: string;
}) {
  const num = (v: number | null | undefined, unit: string) => (v === null || v === undefined ? "No data" : `${v.toFixed(0)}${unit}`);
  const dryWatch = drySpellDays !== null && drySpellDays >= DRY_WATCH_DAYS;
  return (
    <section className={`rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0 ${className}`}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg font-bold tracking-tight text-ink dark:text-parchment md:text-sm">Latest weather</h3>
        {weather && (
          <span className="text-sm text-ink/65 dark:text-parchment/65 md:text-xs">
            {new Date(`${weather.record_date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
          </span>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-2">
        <Tile icon={<CloudRainIcon size={18} />} tint="bg-tint-sky text-sky-700" label="Rain" value={weather ? num(weather.rainfall_mm, " mm") : "No data"} />
        <Tile icon={<ThermometerIcon size={18} />} tint="bg-tint-peach text-laterite-700" label="Temperature" value={weather ? num(weather.temperature_c, " °C") : "No data"} />
        <Tile icon={<DropletIcon size={18} />} tint="bg-tint-lilac text-[#4B3BA8] dark:text-[#C9BEFF]" label="Air moisture" value={weather ? num(weather.humidity_pct, "%") : "No data"} />
        <Tile
          icon={<SunIcon size={18} />}
          tint={dryWatch ? "bg-tint-peach text-laterite-700" : "bg-tint-sand text-[#7A5A00] dark:text-[#E8C766]"}
          label={dryWatch ? "Days without rain, watch" : "Days without rain"}
          value={drySpellDays === null ? "No data" : `${drySpellDays} day${drySpellDays === 1 ? "" : "s"}`}
          watch={dryWatch}
        />
      </dl>
    </section>
  );
}

function Tile({ icon, tint, label, value, watch = false }: { icon: ReactNode; tint: string; label: string; value: string; watch?: boolean }) {
  return (
    <div className="flex flex-col rounded-[20px] bg-parchment p-3 dark:bg-white/5">
      <dt className="sr-only">{label}</dt>
      <span className={`flex h-9 w-9 items-center justify-center rounded-full ${tint}`} aria-hidden>
        {icon}
      </span>
      <dd className={`mt-3 font-display text-xl font-extrabold tabular-nums leading-7 ${watch ? "text-laterite-700 dark:text-laterite-600" : "text-ink dark:text-parchment"}`}>
        {value}
      </dd>
      <span className="text-xs font-medium text-ink/65 dark:text-parchment/65" aria-hidden>
        {label}
      </span>
    </div>
  );
}
