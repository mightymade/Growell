import type { ReactNode } from "react";
import Tip from "./Tip";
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
 * Home on phones, most important first: one line saying how the fields
 * are, the alert to answer (if any), three numbers in one card, the
 * fields, then the farming year and past alerts.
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

  // The one line that answers "how are my fields?", worst news first.
  const n = rows.length;
  const status =
    attention.length > 0
      ? { text: `${attention.length} ${attention.length === 1 ? "field needs" : "fields need"} you`, tone: "text-laterite-700 dark:text-[#F2A982]" }
      : watch > 0
        ? { text: `${watch} ${watch === 1 ? "field" : "fields"} to watch`, tone: "text-[#8A5F00] dark:text-[#E8C766]" }
        : { text: n === 1 ? "Your field is healthy" : `All ${n} fields healthy`, tone: "text-growth-700 dark:text-growth-500" };

  return (
    <div className="space-y-8">
      {/* 1. How are my fields? */}
      <header>
        <p className="text-sm font-medium text-ink/65 dark:text-parchment/65">{today}</p>
        <h1 className={`mt-1 font-display text-[28px] font-extrabold leading-[34px] tracking-tight ${status.tone}`}>{status.text}</h1>
        {n > 0 && (
          <div className="mt-3 flex h-2 w-full gap-1 overflow-hidden rounded-full" role="img" aria-label={healthSummary(healthy, watch, attention.length)}>
            {healthy > 0 && <span className="h-full rounded-full bg-growth-500" style={{ flex: healthy }} />}
            {watch > 0 && <span className="h-full rounded-full bg-[#D99A2B]" style={{ flex: watch }} />}
            {attention.length > 0 && <span className="h-full rounded-full bg-laterite-600" style={{ flex: attention.length }} />}
          </div>
        )}
      </header>

      {n > 0 && (
        <Tip id="home-status" title="Home at a glance">
          The line at the top says whether any field needs you. Tap a field to see its crop health.
        </Tip>
      )}

      {/* 2. What should I do? Only when an alert is waiting. */}
      {first && (
        <button
          onClick={() => navigate(`/notifications?show=alerts&field=${first.field_id}&alert=${first.id}`)}
          className="tappable flex w-full items-center gap-4 rounded-hero bg-lime p-4 text-left text-night-950"
        >
          {heroField && <CropThumb fieldId={heroField.id} cropType={heroField.crop_type} size={56} className="!ring-night-950/10" />}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-lg font-extrabold leading-6">{first.field_name}</span>
            <span className="block text-sm font-medium text-night-950/75">
              May be {CAUSE_PHRASE[first.cause_type ?? ""] ?? "having a problem"}
            </span>
          </span>
          <span className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full bg-night-950 px-4 text-sm font-semibold text-lime">
            Answer
            {openAlerts.length > 1 && <span className="text-lime/70">+{openAlerts.length - 1}</span>}
          </span>
        </button>
      )}

      {/* 3. The numbers, grouped in one card. */}
      <ul aria-label="Summary" className="grid grid-cols-3 divide-x divide-line rounded-card bg-white py-3 ring-1 ring-line dark:divide-white/10 dark:bg-night-900 dark:ring-white/5">
        <Stat label={n === 1 ? "Field" : "Fields"} onClick={() => navigate("/fields")}>
          <AnimatedValue value={String(n)} />
        </Stat>
        <Stat label="To answer" onClick={() => navigate("/notifications")} tone={openAlerts.length ? "text-laterite-700 dark:text-[#F2A982]" : ""}>
          <AnimatedValue value={String(openAlerts.length)} />
        </Stat>
        <Stat
          label="Next image"
          title={pass.hasImage ? `Next pass expected around ${shortDate(pass.nextDate as Date)}. Cloudy passes are skipped.` : undefined}
          small
        >
          {nextText}
        </Stat>
      </ul>

      {/* 4. The fields themselves. */}
      <section aria-labelledby="home-fields">
        <div className="mb-3 flex h-11 items-center justify-between">
          <h2 id="home-fields" className="font-display text-lg font-bold tracking-tight text-ink dark:text-parchment">
            Your fields
          </h2>
          {n > 3 && (
            <button
              onClick={() => navigate("/fields")}
              className="-mr-3 flex h-11 items-center rounded-full px-3 text-sm font-semibold text-growth-700 active:bg-growth-50 dark:text-growth-500 dark:active:bg-white/5"
            >
              See all {n}
            </button>
          )}
        </div>
        <div className="m-stagger space-y-3">
          {[...rows].sort((a, b) => Number(b.openAlerts > 0) - Number(a.openAlerts > 0)).slice(0, 3).map((r) => (
            <FieldListRow key={r.id} row={r} onOpen={(id) => navigate(`/fields/${id}`)} />
          ))}
        </div>
      </section>

      {/* 5. Background: where we are in the year, and past alerts. */}
      <YearAtAGlance fields={fields} compact />

      {alerts.length > 0 && (
        <RecentAlertsCard
          alerts={alerts.slice(0, 3)}
          openCount={openAlerts.length}
          onOpenAlert={(a) => navigate(`/notifications?show=alerts&field=${a.field_id}&alert=${a.id}`)}
          onViewAll={() => navigate("/notifications")}
        />
      )}

      <PushPrompt />
    </div>
  );
}

function Stat({
  label,
  children,
  onClick,
  title,
  tone = "",
  small = false,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  tone?: string;
  small?: boolean;
}) {
  const body = (
    <>
      <span
        className={`flex h-8 items-center font-display font-extrabold tabular-nums text-ink dark:text-parchment ${small ? "text-lg" : "text-[28px]"} ${tone}`}
      >
        {children}
      </span>
      <span className="text-xs font-medium text-ink/65 dark:text-parchment/65">{label}</span>
    </>
  );
  const cls = "flex flex-col items-center gap-1 px-2 text-center";
  return onClick ? (
    <li className="px-1">
      <button onClick={onClick} className={`${cls} tappable min-h-14 w-full justify-center rounded-xl active:bg-parchment dark:active:bg-white/5`}>
        {body}
      </button>
    </li>
  ) : (
    <li className={`${cls} justify-center`} title={title}>
      {body}
    </li>
  );
}

function healthSummary(healthy: number, watch: number, attention: number) {
  const parts = [`${healthy} healthy`];
  if (watch) parts.push(`${watch} to watch`);
  if (attention) parts.push(`${attention} ${attention === 1 ? "needs" : "need"} attention`);
  return parts.join(", ");
}
