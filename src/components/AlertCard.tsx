import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchDropEvidence, submitAlertFeedback, type DropEvidenceRow } from "../lib/api/alerts";
import { ALERTS_KEY, type FieldAlert } from "../hooks/useAllFieldAlerts";
import { ANSWER_OPTIONS, CAUSE_COLOR, CAUSE_TINT, SEVERITY_LABEL, SEVERITY_STYLE, causeLabel, causeText, formatAlertDate } from "../lib/alertText";
import { ChevronDownIcon } from "./icons";
import { BellIcon } from "./icons";
import { BusyLabel } from "./Busy";
import Modal from "./Modal";
import { ADVICE_CAUSES, adviceSteps, type Advice } from "../../supabase/functions/_shared/advice";
import type { CauseKey } from "../../supabase/functions/_shared/causes";
import { findCrop } from "../../supabase/functions/_shared/crops";
import { t } from "../i18n";
import { useIsPhone } from "../hooks/useIsPhone";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const STATUS: Record<string, { text: string; cls: string }> = {
  open: { text: "Needs your answer", cls: "bg-laterite-50 text-laterite-700" },
  reviewed: { text: "You confirmed this", cls: "bg-growth-100 text-growth-700" },
  dismissed: { text: "You said this was wrong", cls: "bg-canopy-900/10 text-ink/70 dark:bg-white/10 dark:text-parchment/70" },
};

// 48px on phones (thumb size), the compact 32px on computers.
const smallButton =
  "h-12 rounded-full px-4 text-sm font-medium transition-colors active:scale-[0.98] md:h-8 md:rounded-md md:px-3 md:text-xs md:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-growth-600 disabled:opacity-50";

/**
 * One alert on the Alerts page: which field, when, the likely cause, what
 * to do, and the farmer's answer. Answering saves farmer feedback (used to
 * measure accuracy). An answer can be changed later; the new one replaces
 * the old.
 */
export default function AlertCard({
  alert,
  isNew = false,
  highlighted = false,
  onOpenField,
  onAnswered,
}: {
  alert: FieldAlert;
  /** Unread when the farmer opened this page. */
  isNew?: boolean;
  /** Opened from a notification: scroll to it and outline it briefly. */
  highlighted?: boolean;
  onOpenField: () => void;
  /** Called once an answer is saved. */
  onAnswered?: () => void;
}) {
  const [mode, setMode] = useState<"idle" | "correcting" | "changing">("idle");
  const isPhone = useIsPhone();
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  // Plays a short fade-out before the answer is applied, so the card
  // visibly leaves this section instead of vanishing. It then rises into
  // the other section (cards enter with .m-in).
  const [leaving, setLeaving] = useState(false);
  const answer = (accurate: boolean) => {
    if (alert.status !== "open" || reducedMotion()) {
      mutation.mutate(accurate);
      return;
    }
    setLeaving(true);
    setTimeout(() => mutation.mutate(accurate), 160);
  };
  const sendPicked = () => {
    if (picked) answer(picked === alert.cause_type);
  };
  const ref = useRef<HTMLElement>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlighted]);

  const mutation = useMutation<"reviewed" | "dismissed", Error, boolean, { previous?: FieldAlert[] }>({
    mutationFn: (accurate) =>
      submitAlertFeedback({ anomalyId: alert.anomaly_id, alertId: alert.id, farmerId: alert.farmer_id, accurate, causeKey: picked, note }),
    // The answer shows straight away and is put back if saving fails.
    onMutate: async (accurate) => {
      await queryClient.cancelQueries({ queryKey: ALERTS_KEY });
      const previous = queryClient.getQueryData<FieldAlert[]>(ALERTS_KEY);
      queryClient.setQueryData<FieldAlert[]>(ALERTS_KEY, (old) =>
        (old ?? []).map((a) => (a.id === alert.id ? { ...a, viewed: true, status: accurate ? "reviewed" : "dismissed" } : a)),
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      setLeaving(false);
      if (ctx?.previous) queryClient.setQueryData(ALERTS_KEY, ctx.previous);
    },
    onSuccess: () => {
      setMode("idle");
      setNote("");
      setPicked(null);
      setJustSaved(true);
      onAnswered?.();
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ALERTS_KEY });
      queryClient.invalidateQueries({ queryKey: ["fieldDetail", alert.field_id] });
    },
  });

  useEffect(() => {
    if (!justSaved) return;
    const t = setTimeout(() => setJustSaved(false), 3000);
    return () => clearTimeout(t);
  }, [justSaved]);

  const status = STATUS[alert.status] ?? STATUS.open;
  const cause = causeText(alert.cause_type, alert.confidence_pct);
  const asking = alert.status === "open" || mode === "changing";

  return (
    <article
      ref={ref}
      aria-labelledby={`alert-${alert.id}-title`}
      className={`${leaving ? "m-out" : "m-in"} rounded-card bg-white p-4 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:-mx-3 md:rounded-lg md:border-b md:border-canopy-900/5 md:bg-transparent md:px-3 md:py-4 md:ring-0 md:last:border-0 md:dark:border-white/5 md:dark:bg-transparent ${
        highlighted ? "!ring-2 !ring-growth-500/50 md:bg-growth-50 md:dark:bg-white/5" : ""
      }`}
    >
      {/* Phones: field and date, then the likely cause on its own tinted tile. */}
      <div className="md:hidden">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${CAUSE_TINT[alert.cause_type ?? ""] ?? "bg-parchment text-ink/70 dark:bg-white/5 dark:text-parchment/70"}`}
            aria-hidden
          >
            <BellIcon size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 id={`alert-${alert.id}-title`} className="text-base font-semibold leading-6">
              <button onClick={onOpenField} className="-my-2.5 inline-block py-2.5 text-left text-ink active:text-growth-700 dark:text-parchment" title={`Open ${alert.field_name}`}>
                {alert.field_name}
              </button>
            </h3>
            <p className="text-sm text-ink/60 dark:text-parchment/60">
              {formatAlertDate(alert.date_detected)}, {SEVERITY_LABEL[alert.severity].toLowerCase()}
            </p>
          </div>
          {isNew ? (
            <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-tint-peach px-2.5 text-xs font-semibold text-laterite-700">
              <span className="h-1.5 w-1.5 rounded-full bg-laterite-600" aria-hidden />
              New
            </span>
          ) : (
            alert.status !== "open" && (
              <span className={`inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold ${status.cls}`}>{alert.status === "reviewed" ? "Confirmed" : "Not this cause"}</span>
            )
          )}
        </div>

        {alert.cause_type && (
          <div className={`mt-3 rounded-[20px] p-3 ${CAUSE_TINT[alert.cause_type] ?? CAUSE_TINT.natural_senescence}`}>
            <p className="text-xs font-semibold">{t("alert.likelyCause")}</p>
            <div className="mt-0.5 flex items-center justify-between gap-3">
              <p className="font-display text-lg font-extrabold leading-6">{causeLabel(alert.cause_type)}</p>
              {alert.confidence_pct != null && <p className="text-sm font-semibold tabular-nums">{t("alert.sure", { pct: Math.round(alert.confidence_pct) })}</p>}
            </div>
            {alert.confidence_pct != null && (
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/70 dark:bg-white/10" aria-hidden>
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${Math.min(100, Math.max(0, alert.confidence_pct))}%`, backgroundColor: CAUSE_COLOR[alert.cause_type] ?? "#7A887F" }}
                />
              </span>
            )}
          </div>
        )}
        <p className="mt-3 text-[15px] leading-6 text-ink/80 dark:text-parchment/80">{alert.message_text}</p>
      </div>

      <div className="hidden md:block">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {isNew && (
          <span className="flex items-center gap-1 text-xs font-semibold text-laterite-700">
            <span className="h-2 w-2 rounded-full bg-laterite-600" aria-hidden />
            New
          </span>
        )}
        <span className={`rounded-full px-2 py-1 text-xs font-medium ${SEVERITY_STYLE[alert.severity]}`}>
          {SEVERITY_LABEL[alert.severity]}
        </span>
        <h3 className="text-sm font-semibold">
          <button
            onClick={onOpenField}
            className="inline-flex min-h-11 min-w-11 items-center text-base md:min-w-0 text-ink hover:text-growth-700 hover:underline dark:text-parchment dark:hover:text-growth-500 md:min-h-0 md:text-sm"
            title={`Open ${alert.field_name}`}
          >
            {alert.field_name}
          </button>
        </h3>
        <span className="text-xs text-ink/65 dark:text-parchment/65">{formatAlertDate(alert.date_detected)}</span>
        <span className={`basis-full rounded-full px-2 py-1 text-xs font-medium sm:ml-auto sm:basis-auto ${status.cls} w-fit`}>{status.text}</span>
      </div>

      {cause && <p className="mt-3 hidden text-xs font-medium text-ink/70 dark:text-parchment/70 md:block">{cause}</p>}
      <p className="mt-1 hidden max-w-3xl text-sm leading-relaxed text-ink/85 dark:text-parchment/85 md:block">{alert.message_text}</p>
      </div>

      {/* Answered alerts stay short: the other causes show again when changing the answer. */}
      {(alert.status === "open" || mode !== "idle") && <OtherCauses alert={alert} />}
      <MoreAboutAlert alert={alert} />

      {asking && mode !== "correcting" && (
        <div
          data-tour="answer"
          className="mt-3 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center"
          role="group"
          aria-label={`Was the alert for ${alert.field_name} right?`}
        >
          <span className="col-span-2 text-sm font-semibold text-ink dark:text-parchment md:font-normal md:text-xs md:text-ink/65 md:dark:text-parchment/65">{t("alert.wasThisRight")}</span>
          <button
            onClick={() => answer(true)}
            disabled={mutation.isPending}
            className={`${smallButton} bg-growth-600 font-semibold text-white hover:bg-growth-700 md:bg-growth-50 md:font-medium md:text-growth-700 md:hover:bg-growth-100 md:dark:bg-growth-500 md:dark:text-night-950 md:dark:hover:bg-growth-500/90`}
          >
            <span className="md:hidden">{t("alert.yesRight")}</span>
            <span className="hidden md:inline">{t("alert.yes")}</span>
          </button>
          <button
            onClick={() => setMode("correcting")}
            disabled={mutation.isPending}
            className={`${smallButton} border border-line font-semibold text-ink/80 md:font-medium hover:bg-parchment dark:border-white/15 dark:text-parchment/80 dark:hover:bg-white/5`}
          >
            <span className="md:hidden">{t("alert.somethingElse")}</span>
            <span className="hidden md:inline">{t("alert.noSomethingElse")}</span>
          </button>
          {mode === "changing" && (
            <button onClick={() => setMode("idle")} className={`${smallButton} col-span-2 text-ink/65 hover:text-ink dark:text-parchment/65`}>
              Cancel
            </button>
          )}
          {mutation.isPending && (
            <span className="col-span-2 text-xs text-ink/65 dark:text-parchment/65" role="status">
              Saving…
            </span>
          )}
        </div>
      )}

      {/* Phones: the answer box opens in a bottom sheet. */}
      {isPhone && (
        <Modal
          open={mode === "correcting"}
          onClose={() => !mutation.isPending && setMode(alert.status === "open" ? "idle" : "changing")}
          title="What actually happened?"
          description={`Pick what you found in ${alert.field_name}. Your answer teaches Growell to get the cause right next time.`}
        >
          <AnswerForm
            alert={alert}
            picked={picked}
            setPicked={setPicked}
            note={note}
            setNote={setNote}
            busy={mutation.isPending}
            error={mutation.isError ? mutation.error.message : null}
            onSubmit={sendPicked}
            sheet
          />
        </Modal>
      )}

      {mode === "correcting" && !isPhone && (
        <div className="mt-3 max-w-xl">
          <AnswerForm
            alert={alert}
            picked={picked}
            setPicked={setPicked}
            note={note}
            setNote={setNote}
            busy={mutation.isPending}
            error={null}
            onSubmit={sendPicked}
            onCancel={() => setMode(alert.status === "open" ? "idle" : "changing")}
          />
        </div>
      )}

      {alert.status !== "open" && mode === "idle" && (
        <div className="mt-3 flex items-center gap-3">
          {justSaved ? (
            <span className="text-xs font-medium text-growth-700" role="status">
              Thanks, your answer is saved.
            </span>
          ) : (
            <button
              onClick={() => setMode("changing")}
              className="-ml-3 h-11 rounded-lg px-3 text-sm font-medium text-ink/70 underline-offset-2 hover:text-ink hover:underline active:bg-parchment dark:text-parchment/70 dark:hover:text-parchment dark:active:bg-white/5 md:ml-0 md:h-auto md:px-0 md:text-xs md:text-ink/65 md:dark:text-parchment/65"
            >
              Change your answer
            </button>
          )}
        </div>
      )}

      {mutation.isError && (
        <p className="mt-2 text-xs text-laterite-700" role="alert">
          {mutation.error.message}
        </p>
      )}
    </article>
  );
}

/** The next most likely causes after the top one, each with how sure and the main reason. */
function OtherCauses({ alert }: { alert: FieldAlert }) {
  const others = alert.causes.filter((c) => c.rank > 1).slice(0, 2);
  if (others.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold text-ink/70 dark:text-parchment/70">{t("alert.otherCauses")}</p>
      <ul className="mt-1.5 space-y-1.5">
        {others.map((c) => (
          <li key={c.cause} className="flex items-start gap-2 text-sm">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: CAUSE_COLOR[c.cause] ?? CAUSE_COLOR.unknown }} aria-hidden />
            <span className="min-w-0">
              <span className="font-semibold text-ink dark:text-parchment">{causeLabel(c.cause)}</span>
              {c.pct != null && <span className="text-ink/65 dark:text-parchment/65">, {t("alert.sure", { pct: Math.round(c.pct) })}</span>}
              {c.reasons[0] && <span className="block text-ink/70 dark:text-parchment/70">{c.reasons[0]}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Panel = "todo" | "why";

/**
 * Two short links under the alert: "What to do now" (practical steps for
 * the likely cause, with sources) and "Why we think this" (the reasons and
 * the rain). One opens at a time, below the links, so the card stays calm.
 */
function MoreAboutAlert({ alert }: { alert: FieldAlert }) {
  const [open, setOpen] = useState<Panel | null>(null);
  const panelId = useId();
  const top = alert.causes[0];
  const reasons = top?.reasons ?? [];
  const advice = alert.cause_type && (ADVICE_CAUSES as string[]).includes(alert.cause_type)
    ? adviceSteps(alert.cause_type as CauseKey, findCrop(alert.crop_type)?.group)
    : null;
  // Old alerts have no reasons and no saved evidence: nothing to open there.
  const hasWhy = reasons.length > 0 || alert.causes.length > 1;
  const hasTodo = !!advice && advice.steps.length > 0 && alert.status !== "dismissed";
  if (!hasWhy && !hasTodo) return null;
  const toggle = (p: Panel) => setOpen((v) => (v === p ? null : p));
  const link = "-ml-2 flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-semibold text-growth-700 hover:underline dark:text-growth-500 md:min-h-8";
  const chevron = (p: Panel) => (
    <span className={`transition-transform motion-reduce:transition-none ${open === p ? "rotate-180" : ""}`} aria-hidden>
      <ChevronDownIcon size={16} />
    </span>
  );
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-x-4">
        {hasTodo && (
          <button type="button" onClick={() => toggle("todo")} aria-expanded={open === "todo"} aria-controls={panelId} className={link}>
            {t("alert.whatToDo")}
            {chevron("todo")}
          </button>
        )}
        {hasWhy && (
          <button type="button" onClick={() => toggle("why")} aria-expanded={open === "why"} aria-controls={panelId} className={link}>
            {t("alert.why")}
            {chevron("why")}
          </button>
        )}
      </div>
      <div id={panelId}>
        {open === "todo" && advice && <WhatToDo advice={advice} />}
        {open === "why" && <WhyWeThinkThis alert={alert} reasons={reasons} />}
      </div>
    </div>
  );
}

/** Numbered steps for the likely cause, a "don't", and where the advice comes from. */
function WhatToDo({ advice }: { advice: Advice }) {
  return (
    <div className="mt-1 rounded-2xl bg-parchment p-3 text-sm text-ink/85 dark:bg-white/5 dark:text-parchment/85 md:rounded-lg">
      <ol className="space-y-2">
        {advice.steps.map((step, i) => (
          <li key={step} className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-growth-600/15 text-xs font-bold text-growth-800 dark:bg-growth-500/20 dark:text-growth-500" aria-hidden>
              {i + 1}
            </span>
            <span className="pt-0.5 leading-5">{step}</span>
          </li>
        ))}
      </ol>
      {advice.avoid && (
        <p className="mt-3 rounded-lg bg-laterite-50 px-3 py-2 text-ink/85 dark:text-parchment/85">
          <span className="font-semibold">Avoid: </span>
          {advice.avoid}
        </p>
      )}
      <p className="mt-3 text-xs text-ink/65 dark:text-parchment/65">
        Not sure? Your sub-county agricultural extension officer can visit and advise.
      </p>
      {advice.sources.length > 0 && (
        <details className="mt-2 text-xs text-ink/65 dark:text-parchment/65">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium md:min-h-8">Where this advice comes from</summary>
          <ul className="mt-1 space-y-1 pl-1">
            {advice.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-growth-700 dark:hover:text-growth-500">
                  {s.name}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** The reasons for the top cause and the rain compared with normal. */
function WhyWeThinkThis({ alert, reasons }: { alert: FieldAlert; reasons: string[] }) {
  const evidence = useQuery({
    queryKey: ["dropEvidence", alert.anomaly_id],
    queryFn: () => fetchDropEvidence(alert.anomaly_id),
    staleTime: Infinity,
  });
  return (
    <div className="mt-1 rounded-2xl bg-parchment p-3 text-sm text-ink/80 dark:bg-white/5 dark:text-parchment/80 md:rounded-lg">
      {reasons.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : (
        <p>This alert was made before Growell saved its reasons.</p>
      )}
      {evidence.isPending && <p className="mt-2 text-xs text-ink/60 dark:text-parchment/60">Loading the rain record…</p>}
      {evidence.data && <RainVsUsual e={evidence.data} />}
      <p className="mt-2 text-xs text-ink/60 dark:text-parchment/60">
        These are estimates from the satellite and the weather. Please check in the field before you act.
      </p>
    </div>
  );
}

/**
 * Rain in each of the last four weeks against the usual week at this time
 * of year. Bars for this year, one dashed line for the usual amount.
 */
function RainVsUsual({ e }: { e: DropEvidenceRow }) {
  const days = e.rain_daily ?? [];
  if (days.length < 21) return null;
  const last28 = days.slice(-28);
  const weeks = [0, 1, 2, 3]
    .map((w) => last28.slice(w * 7, w * 7 + 7))
    .filter((w) => w.length > 0)
    .map((w) => ({ mm: w.reduce((s, d) => s + Number(d.mm || 0), 0), end: w[w.length - 1].date }));
  const usualWeek = e.rain_30d_normal != null ? (e.rain_30d_normal / 30) * 7 : null;
  const max = Math.max(5, usualWeek ?? 0, ...weeks.map((w) => w.mm)) * 1.15;
  const W = 280;
  const H = 96;
  const bw = 36;
  const gap = (W - weeks.length * bw) / (weeks.length + 1);
  const y = (mm: number) => H - (mm / max) * H;
  const total = weeks.reduce((s, w) => s + w.mm, 0);
  const label = `Rain in the last ${weeks.length} weeks: ${weeks.map((w) => `${Math.round(w.mm)} mm`).join(", ")}.${
    usualWeek != null ? ` A usual week here at this time of year has about ${Math.round(usualWeek)} mm.` : ""
  }`;
  return (
    <figure className="mt-3">
      <figcaption className="text-xs font-semibold text-ink dark:text-parchment">
        Rain, last 4 weeks: {Math.round(total)} mm
        {e.rain_30d_normal != null && <span className="font-normal text-ink/65 dark:text-parchment/65"> (usual for 30 days: about {Math.round(e.rain_30d_normal)} mm)</span>}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="mt-1 h-auto w-full max-w-[280px]" role="img" aria-label={label}>
        {weeks.map((w, i) => {
          const x = gap + i * (bw + gap);
          const h = Math.max(2, H - y(w.mm));
          return (
            <g key={w.end}>
              <rect x={x} y={H - h} width={bw} height={h} rx={4} className="fill-[#2B79AD] dark:fill-[#4A9AD0]" />
              <text x={x + bw / 2} y={H + 14} textAnchor="middle" className="fill-current text-[11px]" opacity={0.7}>
                {Math.round(w.mm)} mm
              </text>
            </g>
          );
        })}
        {usualWeek != null && (
          <line x1={0} x2={W} y1={y(usualWeek)} y2={y(usualWeek)} strokeDasharray="4 4" strokeWidth={1.5} className="stroke-current" opacity={0.55} />
        )}
      </svg>
      <p className="mt-1 flex flex-wrap gap-x-4 text-xs text-ink/65 dark:text-parchment/65">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#2B79AD] dark:bg-[#4A9AD0]" aria-hidden />
          Rain each week
        </span>
        {usualWeek != null && (
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-current opacity-60" aria-hidden />
            Usual week
          </span>
        )}
      </p>
    </figure>
  );
}

/** Pick what really happened from the list of causes, with an optional note. */
function AnswerForm({
  alert,
  picked,
  setPicked,
  note,
  setNote,
  busy,
  error,
  onSubmit,
  onCancel,
  sheet = false,
}: {
  alert: FieldAlert;
  picked: string | null;
  setPicked: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  onCancel?: () => void;
  sheet?: boolean;
}) {
  const name = `cause-${alert.id}`;
  const options: { key: string; label: string }[] = [
    ...ANSWER_OPTIONS.map((k) => ({ key: k, label: causeLabel(k) ?? k })),
    { key: "not_sure", label: "Not sure" },
  ];
  return (
    <form
      className={sheet ? "pb-[calc(16px+env(safe-area-inset-bottom,0px))]" : ""}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <fieldset disabled={busy}>
        <legend className="sr-only">What actually happened in {alert.field_name}?</legend>
        <div className={`grid gap-2 ${sheet ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
          {options.map((o) => {
            const on = picked === o.key;
            return (
              <label
                key={o.key}
                className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 text-sm ring-1 transition-colors md:min-h-10 md:rounded-lg ${
                  on ? "bg-growth-50 font-semibold text-ink ring-growth-600 dark:bg-growth-700/20 dark:text-parchment dark:ring-growth-500" : "text-ink ring-line hover:bg-parchment dark:text-parchment dark:ring-white/15 dark:hover:bg-white/5"
                }`}
              >
                <input
                  type="radio"
                  name={name}
                  value={o.key}
                  checked={on}
                  onChange={() => setPicked(o.key)}
                  className="h-5 w-5 shrink-0 accent-growth-600"
                />
                {o.key !== "not_sure" && (
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: CAUSE_COLOR[o.key] ?? CAUSE_COLOR.unknown }} aria-hidden />
                )}
                <span className="min-w-0 flex-1">{o.label}</span>
                {o.key === alert.cause_type && <span className="text-xs font-normal text-ink/60 dark:text-parchment/60">Growell's guess</span>}
              </label>
            );
          })}
        </div>
        <label htmlFor={`note-${alert.id}`} className="mt-3 block text-sm font-medium text-ink dark:text-parchment">
          Anything to add? <span className="font-normal text-ink/60 dark:text-parchment/60">(optional)</span>
        </label>
        <textarea
          id={`note-${alert.id}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="For example: armyworms on the lower leaves"
          maxLength={500}
          rows={sheet ? 2 : 2}
          className="mt-1 w-full rounded-2xl border border-line bg-transparent px-4 py-3 text-base focus:border-growth-500 focus:outline-none focus:ring-[3px] focus:ring-growth-500/15 disabled:opacity-50 dark:border-white/15 md:rounded-lg md:py-2 md:text-sm"
        />
      </fieldset>
      <div className={`mt-3 flex gap-2 ${sheet ? "" : "justify-end"}`}>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy} className={`${smallButton} text-ink/65 hover:text-ink dark:text-parchment/65`}>
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={busy || !picked}
          className={
            sheet
              ? "h-[52px] w-full rounded-full bg-growth-600 text-base font-semibold text-white active:bg-growth-700 disabled:opacity-50"
              : `${smallButton} bg-growth-600 font-semibold text-white hover:bg-growth-700`
          }
        >
          <BusyLabel busy={busy} label="Send answer" busyLabel="Sending…" />
        </button>
      </div>
      {!picked && <p className="mt-2 text-xs text-ink/60 dark:text-parchment/60">Pick one to send your answer.</p>}
      {error && (
        <p className="mt-2 text-sm text-laterite-700" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
