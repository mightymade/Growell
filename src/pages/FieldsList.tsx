import { cropBg, cropStyle } from "../lib/cropColor";
import { isHealthy } from "../components/FieldsOverview";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import type { LayoutContext } from "../components/AppLayout";
import FieldListRow from "../components/FieldListRow";
import { Skeleton } from "../components/Skeleton";
import EmptyFields from "../components/EmptyFields";
import LoadError from "../components/LoadError";
import { CheckIcon, CloseIcon, FilterIcon, SearchIcon } from "../components/icons";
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const searchWrap = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const filterWrap = useRef<HTMLDivElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  // Set when the search closes on purpose, so focus goes back to the icon.
  const refocusSearch = useRef(false);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
    else if (refocusSearch.current) {
      refocusSearch.current = false;
      searchButton.current?.focus();
    }
  }, [searchOpen]);

  function closeSearch() {
    setQuery("");
    refocusSearch.current = true;
    setSearchOpen(false);
  }

  function closeFilter(returnFocus = true) {
    setFilterOpen(false);
    if (returnFocus) filterButton.current?.focus();
  }

  // While the filter menu is open: focus the ticked item, close on Escape
  // or on a tap anywhere outside it.
  useEffect(() => {
    if (!filterOpen) return;
    const menu = document.getElementById("field-filter-menu");
    (menu?.querySelector<HTMLElement>("[data-checked]") ?? menu?.querySelector<HTMLElement>("[role=menuitemradio]"))?.focus();
    const onDown = (e: PointerEvent) => {
      if (!filterWrap.current?.contains(e.target as Node)) closeFilter(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") closeFilter();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [filterOpen]);

  function onMenuKey(e: KeyboardEvent<HTMLDivElement>) {
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitemradio]")];
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % items.length;
    else if (e.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else if (e.key === "Tab") closeFilter(false);
    if (next >= 0) {
      e.preventDefault();
      items[next].focus();
    }
  }

  const filters: Filter[] = useMemo(() => {
    const crops = [...new Set(rows.map((r) => r.crop_type).filter((c): c is string => !!c))];
    return [
      { id: "all", label: "All" },
      { id: "attention", label: "Needs attention" },
      { id: "healthy", label: "Healthy" },
      ...crops.map((c) => ({ id: `crop:${c}`, label: c })),
    ];
  }, [rows]);

  const groups = [
    { title: "Show", items: filters.filter((f) => !f.id.startsWith("crop:")) },
    { title: "Crop", items: filters.filter((f) => f.id.startsWith("crop:")) },
  ].filter((g) => g.items.length > 0);
  const activeLabel = filters.find((f) => f.id === filter)?.label ?? "All";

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
      <div className="relative mb-4 flex h-12 items-center">
        <p className="min-w-0 flex-1 truncate pr-28 text-sm font-semibold text-ink/65 dark:text-parchment/65" aria-live="polite">
          {shown.length === fields.length
            ? `${fields.length} ${fields.length === 1 ? "field" : "fields"}`
            : `${shown.length} of ${fields.length} fields`}
        </p>

        <div
          ref={searchWrap}
          className={`absolute right-14 top-0 h-12 overflow-hidden rounded-full bg-white ring-1 ring-line transition-[width] duration-200 ease-out motion-reduce:transition-none dark:bg-night-900 dark:ring-white/10 ${
            searchOpen ? "focus-within:ring-2 focus-within:ring-growth-600" : ""
          }`}
          style={{ width: searchOpen ? "calc(100% - 3.5rem)" : "3rem" }}
          onBlur={(e) => {
            if (!query.trim() && !e.currentTarget.contains(e.relatedTarget as Node | null)) setSearchOpen(false);
          }}
        >
          {searchOpen ? (
            <label className="flex h-full items-center gap-2 pl-4 pr-1">
              <span className="shrink-0 text-ink/50 dark:text-parchment/50" aria-hidden>
                <SearchIcon size={18} />
              </span>
              <span className="sr-only">Search your fields</span>
              <input
                ref={searchInput}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    closeSearch();
                  }
                }}
                placeholder="Search your fields"
                className="h-full !min-h-0 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink/45 [&::-webkit-search-cancel-button]:hidden dark:text-parchment dark:placeholder:text-parchment/45"
              />
              <button
                type="button"
                onClick={closeSearch}
                aria-label="Close search"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink/60 active:bg-parchment-dark dark:text-parchment/60 dark:active:bg-white/10"
              >
                <CloseIcon size={16} />
              </button>
            </label>
          ) : (
            <button
              ref={searchButton}
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search your fields"
              className="grid h-full w-full place-items-center text-ink/75 active:bg-parchment-dark dark:text-parchment/75 dark:active:bg-white/10"
            >
              <SearchIcon size={18} />
            </button>
          )}
        </div>

        <div ref={filterWrap} className="absolute right-0 top-0">
          <button
            ref={filterButton}
            type="button"
            onClick={() => setFilterOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={filterOpen}
            aria-controls="field-filter-menu"
            aria-label={filter === "all" ? "Filter fields" : `Filter fields, showing ${activeLabel}`}
            className={`relative grid h-12 w-12 place-items-center rounded-full ring-1 transition-colors ${
              filter !== "all" || filterOpen
                ? "bg-ink text-white ring-ink dark:bg-parchment dark:text-night-950 dark:ring-parchment"
                : "bg-white text-ink/75 ring-line active:bg-parchment-dark dark:bg-night-900 dark:text-parchment/75 dark:ring-white/10"
            }`}
          >
            <FilterIcon size={18} />
            {filter !== "all" && (
              <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-growth-500 ring-2 ring-ink dark:ring-parchment" aria-hidden />
            )}
          </button>

          {filterOpen && (
            // Catches the tap that closes the menu, so it does not also open the field card underneath.
            <div className="fixed inset-0 z-20" aria-hidden onClick={() => closeFilter(false)} />
          )}

          {filterOpen && (
            <div
              id="field-filter-menu"
              role="menu"
              aria-label="Filter fields"
              onKeyDown={onMenuKey}
              className="m-drop absolute right-0 top-14 z-30 max-h-[60vh] w-64 origin-top-right overflow-y-auto rounded-2xl bg-white p-2 shadow-e2 ring-1 ring-line dark:bg-night-800 dark:ring-white/10"
            >
              {groups.map((g) => (
                <div key={g.title} role="group" aria-label={g.title} className="py-1">
                  <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-ink/65 dark:text-parchment/65" aria-hidden>
                    {g.title}
                  </p>
                  {g.items.map((f) => {
                    const on = filter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        data-checked={on || undefined}
                        onClick={() => {
                          setFilter(f.id);
                          closeFilter();
                        }}
                        className={`flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-growth-600 ${
                          on
                            ? "bg-parchment font-semibold text-ink dark:bg-white/10 dark:text-parchment"
                            : "text-ink/80 active:bg-parchment dark:text-parchment/80 dark:active:bg-white/5"
                        }`}
                      >
                        {f.id.startsWith("crop:") ? (
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${cropBg}`} style={cropStyle(f.label)} aria-hidden />
                        ) : null}
                        <span className="min-w-0 flex-1 truncate">{f.label}</span>
                        {on && (
                          <span className="shrink-0 text-growth-700 dark:text-growth-400" aria-hidden>
                            <CheckIcon size={16} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-card bg-white p-8 text-center ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
          <p className="font-display text-base font-bold text-ink dark:text-parchment">No fields match</p>
          <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">Try another search or filter.</p>
          <button
            onClick={() => {
              setQuery("");
              setFilter("all");
              setSearchOpen(false);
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
