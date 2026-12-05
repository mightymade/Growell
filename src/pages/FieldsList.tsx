import { cropBg, cropStyle } from "../lib/cropColor";
import { isHealthy } from "../components/FieldsOverview";
import { useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import type { LayoutContext } from "../components/AppLayout";
import FieldListRow from "../components/FieldListRow";
import { Skeleton } from "../components/Skeleton";
import EmptyFields from "../components/EmptyFields";
import LoadError from "../components/LoadError";
import { SearchIcon } from "../components/icons";
import { useFieldRows } from "../hooks/useFieldRows";

type Filter = { id: string; label: string };

/**
 * Phone only: the list of the farmer's fields, the first thing the Fields
 * tab shows. A search box and filter chips narrow it down; each field is
 * a photo card. Computers skip this and open the last viewed field, since
 * the sidebar already lists every field.
 */
export default function FieldsList() {
  const navigate = useNavigate();
  const { fields, fieldsLoading, fieldsError, refetchFields } = useOutletContext<LayoutContext>();
  const { rows, loading } = useFieldRows(fields);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  const filters: Filter[] = useMemo(() => {
    const crops = [...new Set(rows.map((r) => r.crop_type).filter((c): c is string => !!c))];
    return [
      { id: "all", label: "All" },
      { id: "attention", label: "Needs attention" },
      { id: "healthy", label: "Healthy" },
      ...crops.map((c) => ({ id: `crop:${c}`, label: c })),
    ];
  }, [rows]);

  // Fields that need attention come first; the rest keep their usual order.
  const sorted = useMemo(() => [...rows].sort((a, b) => Number(b.openAlerts > 0) - Number(a.openAlerts > 0)), [rows]);

  const shown = sorted.filter((r) => {
    if (query.trim() && !r.field_name.toLowerCase().includes(query.trim().toLowerCase())) return false;
    if (filter === "attention") return r.openAlerts > 0;
    if (filter === "healthy") return isHealthy(r);
    if (filter.startsWith("crop:")) return r.crop_type === filter.slice(5);
    return true;
  });

  if (fieldsError) return <LoadError what="your fields" onRetry={refetchFields} />;

  if (fieldsLoading || (loading && fields.length > 0)) {
    return (
      <div className="space-y-3" role="status" aria-label="Loading your fields">
        <Skeleton className="h-12 w-full rounded-full" />
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-card bg-white p-3 ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
            <Skeleton className="h-[76px] w-[76px] shrink-0 rounded-thumb" />
            <div className="flex-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="mt-2 h-3 w-24" />
              <Skeleton className="mt-3 h-6 w-28 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (fields.length === 0) return <EmptyFields />;

  return (
    <>
      <p className="-mt-1 mb-4 text-sm text-ink/65 dark:text-parchment/65">
        {fields.length} {fields.length === 1 ? "field" : "fields"}. Tap one to see its crop health.
      </p>

      {fields.length > 3 && (
        <label className="mb-3 flex h-12 items-center gap-2 rounded-full bg-white px-4 ring-1 ring-line focus-within:ring-2 focus-within:ring-growth-600 dark:bg-night-900 dark:ring-white/10">
          <span className="text-ink/50 dark:text-parchment/50" aria-hidden>
            <SearchIcon size={18} />
          </span>
          <span className="sr-only">Search your fields</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your fields"
            className="h-full !min-h-0 w-full bg-transparent text-base text-ink outline-none placeholder:text-ink/45 dark:text-parchment dark:placeholder:text-parchment/45"
          />
        </label>
      )}

      <div className="no-scrollbar -mx-5 mb-4 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Filter fields">
        {filters.map((f) => {
          const on = filter === f.id;
          return (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={on}
              className={`h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${
                on
                  ? "bg-ink text-white dark:bg-parchment dark:text-night-950"
                  : "bg-white text-ink/75 ring-1 ring-line active:bg-parchment-dark dark:bg-night-900 dark:text-parchment/75 dark:ring-white/10"
              }`}
            >
              {f.id.startsWith("crop:") && (
                <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full align-[0.05em] ${cropBg}`} style={cropStyle(f.label)} aria-hidden />
              )}
              {f.label}
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-card bg-white p-8 text-center ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
          <p className="font-display text-base font-bold text-ink dark:text-parchment">No fields match</p>
          <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">Try another search or filter.</p>
          <button
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
            className="mt-4 h-11 rounded-full bg-parchment px-5 text-sm font-semibold text-ink dark:bg-white/5 dark:text-parchment"
          >
            Show all fields
          </button>
        </div>
      ) : (
        <div className="m-stagger space-y-3">
          {shown.map((r) => (
            <FieldListRow key={r.id} row={r} onOpen={(id) => navigate(`/fields/${id}`)} />
          ))}
        </div>
      )}
    </>
  );
}
