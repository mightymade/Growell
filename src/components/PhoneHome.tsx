import { judgeField } from "../lib/cropHealth";
import { isHealthy } from "./FieldsOverview";
import { useNavigate } from "react-router-dom";
import type { Field } from "../lib/types";
import type { FieldAlert } from "../hooks/useAllFieldAlerts";
import type { FieldRow } from "./FieldsOverview";
import { passInfo, inDaysText, shortDate } from "../lib/satellite";
import CropThumb from "./CropThumb";
import FieldListRow from "./FieldListRow";
import RecentAlertsCard from "./RecentAlertsCard";
import YearAtAGlance from "./YearAtAGlance";
import PushPrompt from "./PushPrompt";
import { AnimatedValue } from "./IconStatCard";
import { ArrowUpRightIcon, BellIcon, MapIcon, SatelliteIcon, LeafIcon } from "./icons";

/** What the hero tile says a field "may be" for each likely cause. */
const CAUSE_PHRASE: Record<string, string> = {
  drought: "short of water",
  excess_rainfall: "getting too much water",
  pest_disease: "affected by a pest or disease",
  natural_senescence: "ripening naturally",
};

type Props = {
  fields: Field[];
  rows: FieldRow[];
  alerts: FieldAlert[];
  openAlerts: FieldAlert[];
  lastDates: (string | null | undefined)[];
};

/**
 * Home on phones: a greeting, one bright tile with the most important
 * thing today, the farming year as a month strip, a bento grid of the
 * numbers that matter, the fields as photo cards and the latest alerts.
 */
export default function PhoneHome({ fields, rows, alerts, openAlerts, lastDates }: Props) {
  const navigate = useNavigate();
  const first = openAlerts[0] ?? null;
  const firstField = first ? fields.find((f) => f.id === first.field_id) ?? null : null;
  const score = (r: (typeof rows)[number]) => judgeField(r.crop_type, r.planted_date, r.lastImage, r.latestNdvi ?? 0).score;
  const healthiest = [...rows].filter((r) => r.latestNdvi !== null).sort((a, b) => score(b) - score(a))[0] ?? rows[0];
  const heroField = firstField ?? (healthiest ? fields.find((f) => f.id === healthiest.id) ?? null : null);

  const attention = rows.filter((r) => r.openAlerts > 0);
  const healthy = rows.filter(isHealthy).length;
  const watch = rows.length - healthy - attention.length;

  const pass = passInfo(lastDates);
  const nextWords = pass.hasImage ? inDaysText(pass.daysUntilNext as number) : "Unknown";
  const nextText = nextWords.charAt(0).toUpperCase() + nextWords.slice(1);
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div>
      <div className="mb-5">
        <h1 className="font-display text-[32px] font-extrabold leading-[38px] tracking-tight text-ink dark:text-parchment">Your fields today</h1>
        <p className="mt-1 text-sm font-medium text-ink/65 dark:text-parchment/65">{today}</p>
      </div>

      {/* Hero: shown only when an alert needs an answer (no "All clear" card). */}
      {first && (
      <button
        onClick={() => navigate(first ? `/alerts?field=${first.field_id}&alert=${first.id}` : "/fields")}
        className="tappable relative mb-7 flex min-h-[168px] w-full items-stretch gap-3 overflow-hidden rounded-hero bg-lime p-5 text-left text-night-950"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="inline-flex h-7 w-fit items-center gap-1.5 rounded-full bg-night-950/10 px-3 text-xs font-semibold">
            {first ? <BellIcon size={14} /> : <LeafIcon size={14} />}
            {first ? "Needs you" : "Today"}
          </span>
          <span className="mt-3 font-display text-2xl font-extrabold leading-7 tracking-tight">
            {first ? `${openAlerts.length} ${openAlerts.length === 1 ? "alert needs" : "alerts need"} your answer` : "All clear"}
          </span>
          <span className="mt-1.5 text-sm font-medium leading-5 text-night-950/75">
            {first
              ? `${first.field_name} may be ${CAUSE_PHRASE[first.cause_type ?? ""] ?? "having a problem"}. Tap to check.`
              : `No problems found in your ${fields.length} ${fields.length === 1 ? "field" : "fields"}.`}
          </span>
        </span>
        <span className="relative flex shrink-0 flex-col items-end justify-between">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-night-950 text-lime" aria-hidden>
            <ArrowUpRightIcon size={20} />
          </span>
          {heroField && <CropThumb fieldId={heroField.id} cropType={heroField.crop_type} size={84} className="!ring-night-950/10" />}
        </span>
      </button>
      )}

      <YearAtAGlance fields={fields} />

      {/* The numbers, as a bento grid. */}
      <div className="mb-7 grid grid-cols-2 gap-3">
        <button
          onClick={() => navigate("/fields")}
          className="tappable row-span-2 flex flex-col rounded-card bg-tint-mint p-5 text-left text-ink dark:text-parchment"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/70 text-growth-700 dark:bg-white/10 dark:text-growth-500" aria-hidden>
            <MapIcon size={20} />
          </span>
          <span className="mt-auto pt-6 font-display text-[40px] font-extrabold leading-none tabular-nums">
            <AnimatedValue value={String(fields.length)} />
          </span>
          <span className="mt-1 text-sm font-semibold">{fields.length === 1 ? "Field" : "Your fields"}</span>
          {rows.length > 0 && (
            <>
              <span className="mt-3 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden>
                {healthy > 0 && <span className="h-full rounded-full bg-growth-500" style={{ flex: healthy }} />}
                {watch > 0 && <span className="h-full rounded-full bg-[#D99A2B]" style={{ flex: watch }} />}
                {attention.length > 0 && <span className="h-full rounded-full bg-laterite-600" style={{ flex: attention.length }} />}
              </span>
              <span className="mt-2 text-xs font-medium text-ink/70 dark:text-parchment/70">
                {healthy} healthy{watch > 0 ? `, ${watch} to watch` : ""}
                {attention.length > 0 ? `, ${attention.length} ${attention.length === 1 ? "needs" : "need"} attention` : ""}
              </span>
            </>
          )}
        </button>

        <button
          onClick={() => navigate("/alerts")}
          className={`tappable flex flex-col rounded-card p-4 text-left text-ink dark:text-parchment ${openAlerts.length ? "bg-tint-peach" : "bg-tint-lilac"}`}
        >
          <span className="flex items-start justify-between">
            <span className={`font-display text-[28px] font-extrabold leading-8 tabular-nums ${openAlerts.length ? "text-laterite-700" : ""}`}>
              <AnimatedValue value={String(openAlerts.length)} />
            </span>
            <span className={`flex h-8 w-8 items-center justify-center rounded-full bg-white/70 dark:bg-white/10 ${openAlerts.length ? "text-laterite-700" : ""}`} aria-hidden>
              <BellIcon size={16} />
            </span>
          </span>
          <span className="mt-1 text-sm font-semibold leading-5">{openAlerts.length ? "Alerts to answer" : "No alerts to answer"}</span>
        </button>

        <div
          title={pass.hasImage ? `Next pass expected around ${shortDate(pass.nextDate as Date)}. Cloudy passes are skipped.` : undefined}
          className="flex flex-col rounded-card bg-tint-sky p-4 text-ink dark:text-parchment"
        >
          <span className="flex items-start justify-between">
            <span className="font-display text-lg font-extrabold leading-8">{nextText}</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/70 text-sky-700 dark:bg-white/10" aria-hidden>
              <SatelliteIcon size={16} />
            </span>
          </span>
          <span className="mt-1 text-sm font-semibold leading-5">Next image</span>
        </div>

        {/* Only when a field needs attention (no "0, none right now" tile). */}
        {attention.length > 0 && (
        <button
          onClick={() => navigate(attention.length === 1 ? `/fields/${attention[0].id}` : "/fields")}
          className="tappable col-span-2 flex items-center gap-4 rounded-card bg-tint-sand p-4 text-left text-ink dark:text-parchment"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Fields needing attention</span>
            <span className="mt-0.5 line-clamp-2 text-sm text-ink/70 dark:text-parchment/70">
              {nameList(attention.map((r) => r.field_name))}
            </span>
          </span>
          {attention.length > 0 && (
            <span className="flex shrink-0 -space-x-3" aria-hidden>
              {attention.slice(0, 3).map((r) => (
                <span key={r.id} className="rounded-2xl ring-2 ring-tint-sand dark:ring-night-950">
                  <CropThumb fieldId={r.id} cropType={r.crop_type} size={40} />
                </span>
              ))}
            </span>
          )}
          <span className="font-display text-[28px] font-extrabold leading-8 tabular-nums">{attention.length}</span>
        </button>
        )}
      </div>

      <section className="mb-7" aria-labelledby="home-fields">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="home-fields" className="font-display text-lg font-bold tracking-tight text-ink dark:text-parchment">
            Your fields
          </h2>
          <button
            onClick={() => navigate("/fields")}
            className="-mr-3 flex h-11 items-center rounded-full px-3 text-sm font-semibold text-growth-700 active:bg-growth-50 dark:text-growth-500 dark:active:bg-white/5"
          >
            See all
          </button>
        </div>
        <div className="m-stagger space-y-3">
          {[...rows].sort((a, b) => Number(b.openAlerts > 0) - Number(a.openAlerts > 0)).slice(0, 4).map((r) => (
            <FieldListRow key={r.id} row={r} onOpen={(id) => navigate(`/fields/${id}`)} />
          ))}
        </div>
      </section>

      {alerts.length > 0 && (
      <div className="mb-7">
        <RecentAlertsCard
          alerts={alerts.slice(0, 3)}
          openCount={openAlerts.length}
          onOpenAlert={(a) => navigate(`/alerts?field=${a.field_id}&alert=${a.id}`)}
          onViewAll={() => navigate("/alerts")}
        />
      </div>
      )}

      <PushPrompt />
    </div>
  );
}

/** "None right now", "A", "A and B", or "A and 4 more". Short, so the
 *  count is never cut off by a long field name. */
function nameList(names: string[]): string {
  if (names.length === 0) return "None right now";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} and ${names.length - 1} more`;
}
