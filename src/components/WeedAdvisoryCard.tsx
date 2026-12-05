import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { answerWeedAdvisory, WEED_ANSWERS, type WeedAdvisory, type WeedAnswer } from "../lib/api/weeds";
import { WEED_ADVISORIES_KEY } from "../hooks/useWeedAdvisories";
import { formatAlertDate } from "../lib/alertText";
import { ChevronDownIcon, SproutIcon } from "./icons";

const button =
  "h-12 whitespace-nowrap rounded-full px-2 text-sm font-semibold transition-colors md:px-3 active:scale-[0.98] md:h-9 md:rounded-md md:font-medium md:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50";

const SURE: Record<WeedAdvisory["level"], { word: string; filled: number }> = {
  low: { word: "Low", filled: 1 },
  medium: { word: "Medium", filled: 2 },
};

/**
 * A "possible weeds" note on the Alerts page. Calmer than a drop alert on
 * purpose: a sky-blue tile, no severity, no red. Says how sure the app is
 * (never more than medium, because the satellite cannot see weeds
 * directly) and asks the farmer to walk the field and answer.
 */
export default function WeedAdvisoryCard({
  advisory,
  isNew = false,
  onOpenField,
  onAnswered,
}: {
  advisory: WeedAdvisory;
  isNew?: boolean;
  onOpenField: () => void;
  onAnswered?: () => void;
}) {
  const queryClient = useQueryClient();
  const [changing, setChanging] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(advisory.answer_note ?? "");
  const [whyOpen, setWhyOpen] = useState(false);
  const whyId = useId();
  const noteId = useId();
  const titleId = `weeds-${advisory.id}-title`;

  const mutation = useMutation<void, Error, WeedAnswer, { previous?: WeedAdvisory[] }>({
    mutationFn: (answer) => answerWeedAdvisory(advisory.id, answer, note),
    onMutate: async (answer) => {
      await queryClient.cancelQueries({ queryKey: WEED_ADVISORIES_KEY });
      const previous = queryClient.getQueryData<WeedAdvisory[]>(WEED_ADVISORIES_KEY);
      queryClient.setQueryData<WeedAdvisory[]>(WEED_ADVISORIES_KEY, (old) =>
        (old ?? []).map((a) => (a.id === advisory.id ? { ...a, answer, answer_note: note.trim() || null, viewed: true } : a)),
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(WEED_ADVISORIES_KEY, ctx.previous);
    },
    onSuccess: () => {
      setChanging(false);
      setNoteOpen(false);
      onAnswered?.();
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: WEED_ADVISORIES_KEY }),
  });

  const asking = advisory.answer === null || changing;
  const sure = SURE[advisory.level];
  const saved = WEED_ANSWERS.find((a) => a.value === advisory.answer);

  return (
    <article
      aria-labelledby={titleId}
      className="m-in rounded-card bg-tint-sky p-4 dark:bg-night-900 dark:ring-1 dark:ring-white/5 md:rounded-lg md:p-4"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-sky-700 dark:bg-white/10 dark:text-[#9CC8E6]" aria-hidden>
          <SproutIcon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="font-display text-base font-bold leading-6 text-ink dark:text-parchment">
            {advisory.title}
          </h3>
          <p className="text-sm text-ink/65 dark:text-parchment/65">
            <button
              onClick={onOpenField}
              className="-my-2.5 inline-block py-2.5 font-medium text-ink underline-offset-2 hover:underline dark:text-parchment"
              title={`Open ${advisory.field_name}`}
            >
              {advisory.field_name}
            </button>
            , image of {formatAlertDate(advisory.image_date)}
          </p>
        </div>
        {isNew && (
          <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-white px-2.5 text-xs font-semibold text-sky-700 dark:bg-white/10 dark:text-[#9CC8E6]">
            New
          </span>
        )}
      </div>

      <p className="mt-3 text-[15px] leading-6 text-ink/85 dark:text-parchment/85 md:text-sm">{advisory.message_text}</p>

      <div className="mt-3 flex items-center gap-3 text-sm">
        <span className="font-semibold text-ink dark:text-parchment">How sure: {sure.word}</span>
        <span className="flex gap-1" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className={`h-1.5 w-6 rounded-full ${i < sure.filled ? "bg-sky-600 dark:bg-[#9CC8E6]" : "bg-white dark:bg-white/15"}`} />
          ))}
        </span>
      </div>
      <p className="mt-1 text-xs leading-5 text-ink/65 dark:text-parchment/65">
        The satellite cannot see weeds. It only sees that the field looks different from what this crop usually looks like.
      </p>

      {advisory.signals.length > 0 && (
        <div className="mt-2">
          <button
            onClick={() => setWhyOpen((v) => !v)}
            aria-expanded={whyOpen}
            aria-controls={whyId}
            className="-ml-2 inline-flex h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-sky-700 hover:underline dark:text-[#9CC8E6] md:h-9"
          >
            Why we think this
            <span className={`transition-transform motion-reduce:transition-none ${whyOpen ? "rotate-180" : ""}`} aria-hidden>
              <ChevronDownIcon size={16} />
            </span>
          </button>
          {whyOpen && (
            <ul id={whyId} className="mt-1 space-y-1.5 text-sm text-ink/80 dark:text-parchment/80">
              {advisory.signals.map((s) => (
                <li key={s.key} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-600 dark:bg-[#9CC8E6]" aria-hidden />
                  <span>{s.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {asking ? (
        <div className="mt-3">
          <p id={`${titleId}-q`} className="text-sm font-semibold text-ink dark:text-parchment">
            Did you find weeds?
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2 md:flex md:flex-wrap" role="group" aria-labelledby={`${titleId}-q`}>
            {WEED_ANSWERS.map((a) => (
              <button
                key={a.value}
                onClick={() => mutation.mutate(a.value)}
                disabled={mutation.isPending}
                aria-pressed={advisory.answer === a.value}
                className={`${button} ${
                  a.value === "yes"
                    ? "bg-sky-700 text-white hover:bg-sky-600 dark:bg-[#9CC8E6] dark:text-night-950"
                    : "bg-white text-ink hover:bg-white/70 dark:bg-white/10 dark:text-parchment dark:hover:bg-white/15"
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
          {noteOpen ? (
            <div className="mt-3">
              <label htmlFor={noteId} className="text-sm font-medium text-ink dark:text-parchment">
                Note (optional)
              </label>
              <textarea
                id={noteId}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="For example: couch grass between the rows"
                className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-base text-ink placeholder:text-ink/45 dark:placeholder:text-parchment/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-white/15 dark:bg-night-950 dark:text-parchment md:text-sm"
              />
              <p className="mt-1 text-xs text-ink/65 dark:text-parchment/65">Then pick your answer above.</p>
            </div>
          ) : (
            <button
              onClick={() => setNoteOpen(true)}
              className="-ml-2 mt-1 h-11 rounded-lg px-2 text-sm font-medium text-ink/70 hover:text-ink hover:underline dark:text-parchment/70 md:h-9"
            >
              Add a note
            </button>
          )}
          {changing && (
            <button onClick={() => setChanging(false)} className="ml-2 h-11 rounded-lg px-2 text-sm font-medium text-ink/70 hover:text-ink dark:text-parchment/70 md:h-9">
              Cancel
            </button>
          )}
          {mutation.isPending && (
            <p className="mt-1 text-xs text-ink/65 dark:text-parchment/65" role="status">
              Saving…
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex h-7 items-center rounded-full bg-white px-3 text-xs font-semibold text-ink dark:bg-white/10 dark:text-parchment">
            {saved?.saved ?? "Answered"}
          </span>
          {advisory.answer_note && <span className="text-sm text-ink/70 dark:text-parchment/70">"{advisory.answer_note}"</span>}
          <button
            onClick={() => setChanging(true)}
            className="-ml-1 h-11 rounded-lg px-1 text-sm font-medium text-ink/70 underline-offset-2 hover:text-ink hover:underline dark:text-parchment/70 md:h-auto md:text-xs"
          >
            Change your answer
          </button>
        </div>
      )}

      {mutation.isError && (
        <p className="mt-2 text-xs text-laterite-700 dark:text-laterite-100" role="alert">
          {mutation.error.message}
        </p>
      )}
    </article>
  );
}
