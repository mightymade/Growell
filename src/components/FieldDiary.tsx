import { useId, useMemo, useState, type ComponentType } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addDiaryEntry,
  deleteDiaryEntry,
  DIARY_KINDS,
  DIARY_UNITS,
  fetchDiary,
  harvestTotals,
  KIND_LABEL,
  type DiaryEntry,
  type DiaryKind,
  type DiaryUnit,
} from "../lib/api/diary";
import { shortDay } from "../lib/chartStyle";
import DatePicker from "./DatePicker";
import Modal from "./Modal";
import { BusyLabel } from "./Busy";
import { CloudRainIcon, DropletIcon, EditIcon, FlowerIcon, LeafIcon, PlusIcon, SproutIcon, TrashIcon, WheatIcon } from "./icons";

type IconType = ComponentType<{ size?: number; className?: string }>;
const KIND_ICON: Record<DiaryKind, IconType> = {
  planted: SproutIcon,
  weeded: LeafIcon,
  watered: DropletIcon,
  fertilised: FlowerIcon,
  sprayed: CloudRainIcon,
  harvested: WheatIcon,
  note: EditIcon,
};
const UNIT_LABEL: Record<DiaryUnit, string> = { kg: "kg", bags: "bags", bunches: "bunches", basins: "basins", tonnes: "tonnes" };
const MAX_ROWS = 5;

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const amount = (e: Pick<DiaryEntry, "quantity" | "unit">) => (e.quantity != null && e.unit ? `${e.quantity.toLocaleString()} ${UNIT_LABEL[e.unit]}` : null);

/**
 * What the farmer did on this field and when, and how much they harvested.
 * Newest first, five at a time. Hidden until patch_020 is run.
 */
export default function FieldDiary({ fieldId, fieldName }: { fieldId: string; fieldName: string }) {
  const qc = useQueryClient();
  const key = ["diary", fieldId];
  const q = useQuery({ queryKey: key, queryFn: () => fetchDiary(fieldId) });
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [deleting, setDeleting] = useState<DiaryEntry | null>(null);

  const entries = useMemo(() => q.data?.entries ?? [], [q.data]);
  const year = new Date().getFullYear();
  const totals = useMemo(() => harvestTotals(entries.filter((e) => e.entry_date.startsWith(String(year)))), [entries, year]);

  const del = useMutation({
    mutationFn: (id: string) => deleteDiaryEntry(id),
    onSuccess: () => {
      setDeleting(null);
      qc.invalidateQueries({ queryKey: key });
    },
  });

  if (q.data?.missing) return null;
  const shown = showAll ? entries : entries.slice(0, MAX_ROWS);

  return (
    <div className="rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink/70 dark:text-parchment/70">Field diary</h3>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="-my-3 -mr-3 flex h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold text-growth-700 hover:underline active:bg-growth-50 dark:text-growth-500 md:-my-0 md:-mr-0 md:h-auto md:px-0 md:text-xs"
        >
          <PlusIcon size={16} />
          Add<span className="sr-only"> to the diary for {fieldName}</span>
        </button>
      </div>

      {totals.length > 0 && (
        <p className="mt-2 text-sm text-ink dark:text-parchment">
          <span className="text-ink/65 dark:text-parchment/65">Harvested in {year}: </span>
          <span className="font-semibold">{totals.map((t) => `${t.total.toLocaleString()} ${UNIT_LABEL[t.unit]}`).join(", ")}</span>
        </p>
      )}

      {q.isPending ? (
        <p className="mt-2 text-sm text-ink/60 dark:text-parchment/60">Loading…</p>
      ) : q.isError ? (
        <p className="mt-2 text-sm text-laterite-700">{q.error.message}</p>
      ) : entries.length === 0 ? (
        <p className="mt-2 text-sm text-ink/70 dark:text-parchment/70">
          Note what you do on this field, like planting, weeding or harvesting. It helps you remember, and helps explain changes in crop health.
        </p>
      ) : (
        <>
          <ul className="-mx-2 mt-2">
            {shown.map((e) => {
              const Icon = KIND_ICON[e.kind];
              const amt = amount(e);
              return (
                <li key={e.id} className="flex items-start gap-3 rounded-lg px-2 py-2">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-parchment text-ink/70 dark:bg-white/5 dark:text-parchment/70" aria-hidden>
                    <Icon size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink dark:text-parchment">
                      <span className="font-semibold">{KIND_LABEL[e.kind]}</span>
                      {amt && <span>, {amt}</span>}
                      <span className="text-ink/60 dark:text-parchment/60"> · {shortDay(e.entry_date)}</span>
                    </p>
                    {e.note && <p className="mt-0.5 break-words text-sm text-ink/70 dark:text-parchment/70">{e.note}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleting(e)}
                    className="-my-1.5 -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink/45 hover:bg-parchment hover:text-laterite-700 dark:text-parchment/45 dark:hover:bg-white/5 md:h-8 md:w-8"
                    aria-label={`Delete ${KIND_LABEL[e.kind].toLowerCase()} on ${shortDay(e.entry_date)}`}
                  >
                    <TrashIcon size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
          {entries.length > MAX_ROWS && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="mt-1 flex h-11 items-center text-sm font-semibold text-growth-700 hover:underline dark:text-growth-500 md:h-8 md:text-xs"
            >
              {showAll ? "Show fewer" : `Show all ${entries.length}`}
            </button>
          )}
        </>
      )}

      <AddEntry
        open={adding}
        fieldId={fieldId}
        fieldName={fieldName}
        onClose={() => setAdding(false)}
        onSaved={() => {
          setAdding(false);
          qc.invalidateQueries({ queryKey: key });
        }}
      />

      <Modal
        open={!!deleting}
        onClose={() => !del.isPending && setDeleting(null)}
        role="alertdialog"
        title="Delete this entry?"
        description={deleting ? `${KIND_LABEL[deleting.kind]} on ${shortDay(deleting.entry_date)}. This can't be undone.` : undefined}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleting(null)}
              disabled={del.isPending}
              className="h-10 rounded-lg border border-canopy-900/15 px-4 text-sm font-medium text-ink hover:bg-parchment dark:border-white/15 dark:text-parchment dark:hover:bg-white/5"
            >
              Keep it
            </button>
            <button
              type="button"
              onClick={() => deleting && del.mutate(deleting.id)}
              disabled={del.isPending}
              data-autofocus
              className="h-10 rounded-lg bg-laterite-700 px-4 text-sm font-semibold text-white hover:bg-laterite-700/90 disabled:opacity-50"
            >
              <BusyLabel busy={del.isPending} label="Delete" busyLabel="Deleting…" />
            </button>
          </>
        }
      >
        {del.isError && (
          <p role="alert" className="rounded-lg bg-laterite-50 px-3 py-2 text-sm text-laterite-700">
            {del.error.message}
          </p>
        )}
      </Modal>
    </div>
  );
}

/** The "Add to the diary" form: what, when, how much (harvests), and a note. */
function AddEntry({ open, fieldId, fieldName, onClose, onSaved }: { open: boolean; fieldId: string; fieldName: string; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<DiaryKind>("weeded");
  const [date, setDate] = useState(todayIso);
  const [note, setNote] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState<DiaryUnit>("kg");
  const [problem, setProblem] = useState<string | null>(null);
  const ids = { kind: useId(), note: useId(), qty: useId() };

  const save = useMutation({
    mutationFn: () =>
      addDiaryEntry({
        field_id: fieldId,
        entry_date: date,
        kind,
        note,
        quantity: kind === "harvested" ? Number(qty) : null,
        unit: kind === "harvested" ? unit : null,
      }),
    onSuccess: () => {
      setNote("");
      setQty("");
      setProblem(null);
      onSaved();
    },
  });

  function submit() {
    if (!date) return setProblem("Pick the day.");
    if (kind === "harvested") {
      const n = Number(qty);
      if (!qty || !Number.isFinite(n) || n <= 0) return setProblem("Enter how much you harvested.");
      if (n >= 1000000) return setProblem("That amount looks too big. Please check it.");
    }
    if (kind === "note" && !note.trim()) return setProblem("Write the note.");
    setProblem(null);
    save.mutate();
  }

  const input =
    "h-12 w-full rounded-lg border border-line bg-white px-3 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-growth-600 dark:border-white/15 dark:bg-night-950 dark:text-parchment md:h-10 md:text-sm";
  const error = problem ?? (save.isError ? save.error.message : null);

  return (
    <Modal
      open={open}
      onClose={() => !save.isPending && onClose()}
      size="md"
      title="Add to the diary"
      description={fieldName}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={save.isPending}
            className="h-10 rounded-lg border border-canopy-900/15 px-4 text-sm font-medium text-ink hover:bg-parchment dark:border-white/15 dark:text-parchment dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={save.isPending}
            className="h-10 rounded-lg bg-growth-600 px-4 text-sm font-semibold text-white hover:bg-growth-700 disabled:opacity-50"
          >
            <BusyLabel busy={save.isPending} label="Save" busyLabel="Saving…" />
          </button>
        </>
      }
    >
      <fieldset>
        <legend id={ids.kind} className="text-sm font-medium text-ink dark:text-parchment">
          What did you do?
        </legend>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-labelledby={ids.kind}>
          {DIARY_KINDS.map((k) => {
            const Icon = KIND_ICON[k];
            const on = kind === k;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setKind(k)}
                className={`flex h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors md:h-9 ${
                  on
                    ? "border-growth-600 bg-growth-600 text-white"
                    : "border-canopy-900/15 text-ink hover:bg-parchment dark:border-white/15 dark:text-parchment dark:hover:bg-white/5"
                }`}
              >
                <Icon size={16} />
                {KIND_LABEL[k]}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-4">
        <span className="text-sm font-medium text-ink dark:text-parchment" aria-hidden>
          When
        </span>
        <div className="mt-1">
          <DatePicker value={date} onChange={setDate} max={todayIso()} label="day it happened" />
        </div>
      </div>

      {kind === "harvested" && (
        <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
          <label htmlFor={ids.qty} className="col-span-2 text-sm font-medium text-ink dark:text-parchment">
            How much
          </label>
          <input id={ids.qty} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d.]/g, ""))} className={input} placeholder="For example 12" />
          <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value as DiaryUnit)} className={`${input} w-auto`}>
            {DIARY_UNITS.map((u) => (
              <option key={u} value={u}>
                {UNIT_LABEL[u]}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-4">
        <label htmlFor={ids.note} className="text-sm font-medium text-ink dark:text-parchment">
          Note {kind === "note" ? "" : <span className="font-normal text-ink/60 dark:text-parchment/60">(optional)</span>}
        </label>
        <textarea
          id={ids.note}
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 500))}
          rows={3}
          className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-growth-600 dark:border-white/15 dark:bg-night-950 dark:text-parchment md:text-sm"
          placeholder={kind === "sprayed" ? "What you sprayed, and why" : kind === "fertilised" ? "What you added, and how much" : "Anything worth remembering"}
        />
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-laterite-50 px-3 py-2 text-sm text-laterite-700">
          {error}
        </p>
      )}
    </Modal>
  );
}
