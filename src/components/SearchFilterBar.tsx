import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CheckIcon, CloseIcon, FilterIcon, SearchIcon } from "./icons";

export type FilterItem = { id: string; label: string; dot?: ReactNode };
/** One choice per group (radio), or several (multi: ticks stay open so more can be picked). */
export type FilterGroup =
  | { title: string; multi?: false; value: string; defaultValue: string; onChange: (id: string) => void; items: FilterItem[] }
  | { title: string; multi: true; values: string[]; onToggle: (id: string) => void; items: FilterItem[] };

const isOn = (g: FilterGroup, id: string) => (g.multi ? g.values.includes(id) : g.value === id);
const isActive = (g: FilterGroup) => (g.multi ? g.values.length > 0 : g.value !== g.defaultValue);

/**
 * One row above a list: a line of status text on the left, then a round
 * search icon that grows into a search box and a round filter icon that
 * opens a small menu. Used by the Fields list and the Notifications page,
 * so both behave the same.
 *
 * Search: the X, Escape, or leaving it empty closes it. Closing clears it.
 * Filter menu: one tick per group; picking closes the menu. Arrow keys
 * move, Escape or a tap outside closes, focus returns to the icon. A dot
 * on the icon means a filter is on.
 */
export default function SearchFilterBar({
  status,
  query,
  onQuery,
  searchLabel,
  filterLabel,
  groups,
  extra,
  onClear,
}: {
  /** Shown as "Clear filters" at the foot of the menu while any filter is on. */
  onClear?: () => void;
  /** Round icon buttons that sit just left of the search icon (for example Export, or Map view). */
  extra?: ReactNode;
  status: ReactNode;
  query: string;
  onQuery: (q: string) => void;
  searchLabel: string;
  filterLabel: string;
  groups: FilterGroup[];
}) {
  const [searchOpen, setSearchOpen] = useState(query !== "");
  const [filterOpen, setFilterOpen] = useState(false);
  const searchWrap = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const filterWrap = useRef<HTMLDivElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  // Set when the search closes on purpose, so focus goes back to the icon.
  const refocusSearch = useRef(false);

  const shownGroups = groups.filter((g) => g.items.length > 0);
  const active = shownGroups.filter(isActive);
  const activeText = active
    .flatMap((g) => (g.multi ? g.items.filter((i) => g.values.includes(i.id)).map((i) => i.label) : [g.items.find((i) => i.id === g.value)?.label]))
    .filter(Boolean)
    .join(", ");

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
    else if (refocusSearch.current) {
      refocusSearch.current = false;
      searchButton.current?.focus();
    }
  }, [searchOpen]);

  // If the page clears the search (a "Show all" button), fold the box away unless it is in use.
  useEffect(() => {
    if (query === "" && searchOpen && !searchWrap.current?.contains(document.activeElement)) setSearchOpen(false);
  }, [query, searchOpen]);

  function closeSearch() {
    onQuery("");
    refocusSearch.current = true;
    setSearchOpen(false);
  }

  function closeFilter(returnFocus = true) {
    setFilterOpen(false);
    if (returnFocus) filterButton.current?.focus();
  }

  // While the menu is open: focus the ticked item, close on Escape or a tap outside.
  useEffect(() => {
    if (!filterOpen) return;
    const menu = document.getElementById(menuId);
    (menu?.querySelector<HTMLElement>("[data-checked]") ?? menu?.querySelector<HTMLElement>("[role=menuitemradio],[role=menuitemcheckbox]"))?.focus();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterOpen]);

  function onMenuKey(e: KeyboardEvent<HTMLDivElement>) {
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitemradio],[role=menuitemcheckbox]")];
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

  return (
    <div data-tour="find" className="relative mb-4 flex h-12 items-center">
      <div className="flex min-w-0 flex-1 items-center gap-2 pr-28">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink/65 dark:text-parchment/65" aria-live="polite">
          {status}
        </p>
        {extra}
      </div>

      <div
        ref={searchWrap}
        className={`absolute right-14 top-0 z-10 h-12 overflow-hidden rounded-full bg-white ring-1 ring-line transition-[width] duration-200 ease-out motion-reduce:transition-none dark:bg-night-900 dark:ring-white/10 ${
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
            <span className="sr-only">{searchLabel}</span>
            <input
              ref={searchInput}
              type="search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  closeSearch();
                }
              }}
              placeholder={searchLabel}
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
            aria-label={searchLabel}
            className="grid h-full w-full place-items-center text-ink/75 hover:bg-parchment active:bg-parchment-dark dark:text-parchment/75 dark:hover:bg-white/5 dark:active:bg-white/10"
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
          aria-controls={menuId}
          aria-label={active.length === 0 ? filterLabel : `${filterLabel}, showing ${activeText}`}
          className={`relative grid h-12 w-12 place-items-center rounded-full ring-1 transition-colors ${
            active.length > 0 || filterOpen
              ? "bg-ink text-white ring-ink dark:bg-parchment dark:text-night-950 dark:ring-parchment"
              : "bg-white text-ink/75 ring-line hover:bg-parchment active:bg-parchment-dark dark:bg-night-900 dark:text-parchment/75 dark:ring-white/10 dark:hover:bg-white/5"
          }`}
        >
          <FilterIcon size={18} />
          {active.length > 0 && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-growth-500 ring-2 ring-ink dark:ring-parchment" aria-hidden />}
        </button>

        {filterOpen && (
          // Catches the tap that closes the menu, so it does not also open what is underneath.
          <div className="fixed inset-0 z-20" aria-hidden onClick={() => closeFilter(false)} />
        )}

        {filterOpen && (
          <div
            id={menuId}
            role="menu"
            aria-label={filterLabel}
            onKeyDown={onMenuKey}
            className="m-drop absolute right-0 top-14 z-30 max-h-[60vh] w-64 origin-top-right overflow-y-auto rounded-2xl bg-white p-2 shadow-e2 ring-1 ring-line dark:bg-night-800 dark:ring-white/10"
          >
            {shownGroups.map((g) => (
              <div key={g.title} role="group" aria-label={g.title} className="py-1">
                <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-ink/65 dark:text-parchment/65" aria-hidden>
                  {g.title}
                </p>
                {g.items.map((f) => {
                  const on = isOn(g, f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      role={g.multi ? "menuitemcheckbox" : "menuitemradio"}
                      aria-checked={on}
                      data-checked={(!g.multi && on) || undefined}
                      onClick={() => {
                        if (g.multi) g.onToggle(f.id);
                        else {
                          g.onChange(f.id);
                          closeFilter();
                        }
                      }}
                      className={`flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-growth-600 ${
                        on
                          ? "bg-parchment font-semibold text-ink dark:bg-white/10 dark:text-parchment"
                          : "text-ink/80 hover:bg-parchment active:bg-parchment dark:text-parchment/80 dark:hover:bg-white/5 dark:active:bg-white/5"
                      }`}
                    >
                      {f.dot}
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
            {onClear && active.length > 0 && (
              <div className="mt-1 border-t border-line pt-2 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    closeFilter();
                  }}
                  className="flex h-11 w-full items-center justify-center rounded-lg text-sm font-semibold text-growth-700 hover:bg-parchment dark:text-growth-500 dark:hover:bg-white/5"
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** A round icon button that matches the search and filter icons, for the bar's `extra` slot. */
export const barIconButton =
  "grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-ink/75 ring-1 ring-line transition-colors hover:bg-parchment active:bg-parchment-dark disabled:opacity-50 dark:bg-night-900 dark:text-parchment/75 dark:ring-white/10 dark:hover:bg-white/5";
