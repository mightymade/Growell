import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { adminApi } from "../api";
import { FieldsMap } from "../maps";
import { TableSkeleton } from "./UsersPage";
import { fullDate, hectares } from "../format";
import { Badge, EmptyState, ErrorState, Health, PageHeader, Pagination, When, btnGhost, card, num, rowLink, td, th, useUrlSearch, useUrlState } from "../ui";
import SearchFilterBar, { barIconButton } from "../../components/SearchFilterBar";
import { cropBg, cropStyle } from "../../lib/cropColor";
import { Skeleton } from "../../components/Skeleton";
import { ListIcon, MapIcon } from "../../components/icons";

const PAGE = 25;
const MAP_LIMIT = 2000;

const STATUSES = [
  { value: "live", label: "Live fields" },
  { value: "alerts", label: "With open alerts" },
  { value: "deleted", label: "Deleted" },
  { value: "all", label: "All fields" },
];

export default function FieldsPage() {
  const navigate = useNavigate();
  const url = useUrlState();
  const view = url.get("view", "table") === "map" ? "map" : "table";
  const search = url.get("q");
  const [text, setText] = useUrlSearch(url);
  const crop = url.get("crop");
  const status = url.get("status", "live");
  const offset = Math.max(0, Number(url.get("page", "0")) || 0);
  const filtered = !!(search || crop || status !== "live");

  const q = useQuery({
    queryKey: ["admin", "fields", view, search, crop, status, view === "map" ? 0 : offset],
    queryFn: () =>
      adminApi.fields({ search, crop, status, limit: view === "map" ? MAP_LIMIT : PAGE, offset: view === "map" ? 0 : offset }),
    placeholderData: keepPreviousData,
  });
  const rows = q.data?.rows ?? [];
  const crops = q.data?.crops ?? [];

  return (
    <div className="flex flex-col tall:h-full tall:min-h-0">
      <PageHeader title="Fields" description="Every field farmers have drawn, with its latest crop health." />

      <SearchFilterBar
        status={q.data ? `${q.data.total.toLocaleString("en-GB")} ${q.data.total === 1 ? "field" : "fields"}` : ""}
        query={text}
        onQuery={setText}
        searchLabel="Search by field, ID or owner"
        filterLabel="Filter fields"
        onClear={() => url.set({ q: null, crop: null, status: null })}
        extra={
          <button
            type="button"
            className={barIconButton}
            onClick={() => url.set({ view: view === "table" ? "map" : null }, true)}
            aria-label={view === "table" ? "Show on a map" : "Show as a list"}
            title={view === "table" ? "Show on a map" : "Show as a list"}
          >
            {view === "table" ? <MapIcon size={18} /> : <ListIcon size={18} />}
          </button>
        }
        groups={[
          { title: "Show", value: status, defaultValue: "live", onChange: (v) => url.set({ status: v === "live" ? null : v }), items: STATUSES.map((o) => ({ id: o.value, label: o.label })) },
          {
            title: "Crop",
            value: crop,
            defaultValue: "",
            onChange: (v) => url.set({ crop: v || null }),
            items: [{ id: "", label: "All crops" }, ...[...crops].sort().map((c) => ({ id: c, label: c, dot: <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${cropBg}`} style={cropStyle(c)} aria-hidden /> }))],
          },
        ]}
      />

      {q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        view === "map" ? <Skeleton className="h-[560px] w-full" /> : <TableSkeleton />
      ) : rows.length === 0 ? (
        <div className={card}>
          <EmptyState
            title={filtered ? "No fields match these filters" : "No fields yet"}
            hint={filtered ? "Try another crop or status." : "Fields appear here when farmers draw them."}
            action={filtered ? <button className={btnGhost} onClick={() => url.set({ q: null, crop: null, status: null })}>Clear filters</button> : undefined}
          />
        </div>
      ) : view === "map" ? (
        <div className="h-[calc(100dvh-260px)] min-h-[420px] tall:h-0 tall:min-h-[360px] tall:grow tall:basis-0">
          <FieldsMap fields={rows} onOpen={(id) => navigate(`/admin/fields/${id}`)} />
        </div>
      ) : (
        <div className={`${card} flex flex-col overflow-hidden tall:min-h-0 tall:grow tall:basis-0 ${q.isPlaceholderData ? "opacity-60 transition-opacity" : ""}`}>
          <div className="relative hidden min-h-0 flex-1 overflow-auto md:block">
            <table className="w-full min-w-[980px]">
              <caption className="sr-only">Fields, {q.data.total} in total</caption>
              <thead>
                <tr>
                  <th scope="col" className={th}>Field</th>
                  <th scope="col" className={th}>Owner</th>
                  <th scope="col" className={th}>Crop</th>
                  <th scope="col" className={`${th} ${num}`}>Area</th>
                  <th scope="col" className={th}>Planted</th>
                  <th scope="col" className={th}>Crop health</th>
                  <th scope="col" className={th}>Last image</th>
                  <th scope="col" className={`${th} ${num}`}>Open alerts</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.id} className={`${rowLink} h-14 ${f.deleted_at ? "text-ink/60" : ""}`} onClick={() => navigate(`/admin/fields/${f.id}`)}>
                    <td className={td}>
                      <Link to={`/admin/fields/${f.id}`} className="flex max-w-[260px] items-center gap-2 rounded font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-growth-500">
                        {f.name}
                        {f.deleted_at && <Badge tone="delete">Deleted</Badge>}
                      </Link>
                    </td>
                    <td className={td}>
                      <Link
                        to={`/admin/users/${f.owner_id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="whitespace-nowrap rounded hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-growth-500"
                      >
                        {f.owner_name}
                      </Link>
                    </td>
                    <td className={td}>
                      <span className="inline-flex items-center gap-2 whitespace-nowrap">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${cropBg}`} style={cropStyle(f.crop ?? "Other")} aria-hidden />
                        {f.crop ?? "Other"}
                      </span>
                    </td>
                    <td className={`${td} ${num}`}>{hectares(f.area_ha)}</td>
                    <td className={`${td} whitespace-nowrap`}>{f.planting_date ? fullDate(f.planting_date) : <span className="text-ink/65 dark:text-parchment/65">Not set</span>}</td>
                    <td className={td}><Health ndvi={f.latest_ndvi} /></td>
                    <td className={td}><When iso={f.last_image} fallback="None yet" /></td>
                    <td className={`${td} ${num}`}>
                      {f.open_alerts > 0 ? <Badge tone="delete">{f.open_alerts}</Badge> : <span className="text-ink/65 dark:text-parchment/65">0</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phones: one calm row per field. Crop colour, name and health on top; crop, size and owner under it. */}
          <ul className="divide-y divide-canopy-900/5 dark:divide-white/5 md:hidden">
            {rows.map((f) => (
              <li key={f.id}>
                <Link to={`/admin/fields/${f.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 active:bg-parchment dark:active:bg-white/5">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${cropBg}`} style={cropStyle(f.crop ?? "Other")} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium text-ink dark:text-parchment">{f.name}</span>
                      {f.deleted_at && <Badge tone="delete">Deleted</Badge>}
                      {f.open_alerts > 0 && (
                        <Badge tone="delete">
                          {f.open_alerts}
                          <span className="sr-only"> open alert{f.open_alerts === 1 ? "" : "s"}</span>
                        </Badge>
                      )}
                    </span>
                    <span className="block truncate text-sm text-ink/65 dark:text-parchment/65">
                      {f.crop ?? "Other"}, {hectares(f.area_ha)}. {f.owner_name}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm text-ink/75 dark:text-parchment/75">
                    <Health ndvi={f.latest_ndvi} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <div className="shrink-0"><Pagination offset={offset} limit={PAGE} total={q.data.total} noun="fields" onChange={(o) => url.set({ page: o ? String(o) : null }, false)} /></div>
        </div>
      )}
    </div>
  );
}
