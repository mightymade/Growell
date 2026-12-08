import { cropBg, cropStyle } from "../lib/cropColor";
import { isHealthy } from "../components/FieldsOverview";
import { useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import type { LayoutContext } from "../components/AppLayout";
import FieldListRow from "../components/FieldListRow";
import { Skeleton } from "../components/Skeleton";
import EmptyFields from "../components/EmptyFields";
import LoadError from "../components/LoadError";
import SearchFilterBar from "../components/SearchFilterBar";
import { useFieldRows } from "../hooks/useFieldRows";

type Filter = { id: string; label: string };

/**
 * Phone only: the list of the farmer's fields, the first thing the Fields
 * tab shows. A search icon grows into a search box and a filter icon opens
 * a small menu; each field is a photo card. Computers skip this and open the last viewed field, since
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
      <SearchFilterBar
        status={
          shown.length === fields.length
            ? `${fields.length} ${fields.length === 1 ? "field" : "fields"}`
            : `${shown.length} of ${fields.length} fields`
        }
        query={query}
        onQuery={setQuery}
        searchLabel="Search your fields"
        filterLabel="Filter fields"
        groups={[
          { title: "Show", value: filter.startsWith("crop:") ? "" : filter, defaultValue: "all", onChange: setFilter, items: filters.filter((f) => !f.id.startsWith("crop:")) },
          {
            title: "Crop",
            value: filter,
            defaultValue: filter.startsWith("crop:") ? "" : filter,
            onChange: setFilter,
            items: filters
              .filter((f) => f.id.startsWith("crop:"))
              .map((f) => ({ ...f, dot: <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${cropBg}`} style={cropStyle(f.label)} aria-hidden /> })),
          },
        ]}
      />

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
