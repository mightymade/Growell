import { useMemo } from "react";
import Tour, { type TourStep } from "../components/Tour";
import PushPrompt from "../components/PushPrompt";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useAllFieldAlerts } from "../hooks/useAllFieldAlerts";
import { useFieldSnapshots } from "../hooks/useFieldSnapshots";
import type { LayoutContext } from "../components/AppLayout";
import IconStatCard from "../components/IconStatCard";
import NotificationBell from "../components/NotificationBell";
import { HomeSkeleton } from "../components/Skeleton";
import SatelliteStatCard from "../components/SatelliteStatCard";
import FieldsOverview from "../components/FieldsOverview";
import FieldListRow from "../components/FieldListRow";
import { useFarmerProfile } from "../hooks/useFarmerProfile";
import { useFieldRows } from "../hooks/useFieldRows";
import { useIsPhone } from "../hooks/useIsPhone";
import PhoneHome from "../components/PhoneHome";
import EmptyFields from "../components/EmptyFields";

/** "Good morning" / "Good afternoon" / "Good evening" by the phone's clock. */
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? t("greet.morning") : h < 17 ? t("greet.afternoon") : t("greet.evening");
}
import RecentAlertsCard from "../components/RecentAlertsCard";
import YearAtAGlance from "../components/YearAtAGlance";
import LoadError from "../components/LoadError";
import { LeafIcon, BellIcon, MapIcon, PlusIcon } from "../components/icons";
import { t } from "../i18n";

/**
 * The "at a glance across everything" view. Everything here comes from the
 * shared cache: fields and alerts are already loaded by the layout, and the
 * per-field numbers now arrive in two queries for all fields together.
 */
const HOME_TOUR: TourStep[] = [
  { target: "status", title: "How your fields are", body: "This line sums up all your fields. Green is all well; orange means a field needs you." },
  { target: "numbers", title: "Your numbers", body: "How many fields you have, alerts waiting for your answer, and when the next satellite image is due." },
  { target: "field", title: "Open a field", body: "Tap a field to see its map, crop health over the season and the weather there." },
  { target: "bell", title: "Today's notifications", body: "The bell shows what Growell told you today. The number is how many came in." },
  { target: "nav", title: "Getting around", body: "Home, all your fields, every notification and alert, and your settings." },
];

export default function Home() {
  const navigate = useNavigate();
  const { fields, fieldsLoading, fieldsError, refetchFields } = useOutletContext<LayoutContext>();
  const { alerts, loading: alertsLoading, error: alertsError, refetch: refetchAlerts } = useAllFieldAlerts();
  const ids = useMemo(() => fields.map((f) => f.id), [fields]);
  const { data: snap, loading: snapLoading } = useFieldSnapshots(ids);

  const snapshots = useMemo(
    () =>
      fields.map((f) => ({
        id: f.id,
        field_name: f.field_name,
        crop_type: f.crop_type,
        planted_date: f.planted_date,
        area_hectares: f.area_hectares,
        latestNdvi: snap?.latestNdvi[f.id] ?? null,
        prevNdvi: snap?.prevNdvi[f.id] ?? null,
        lastImage: snap?.lastPassByField[f.id] ?? null,
      })),
    [fields, snap],
  );

  const openAlerts = alerts.filter((a) => a.status === "open");
  const fieldsNeedingAttention = new Set(openAlerts.map((a) => a.field_id)).size;

  const { profile } = useFarmerProfile();
  const firstName = profile?.name?.trim().split(/\s+/)[0] ?? "";
  const { rows } = useFieldRows(fields);
  const isPhone = useIsPhone();

  const lastDates = useMemo(() => Object.values(snap?.lastPassByField ?? {}), [snap]);

  if (fieldsLoading || alertsLoading || snapLoading) return <HomeSkeleton />;
  // A failed load must never look like "no fields yet".
  if (fieldsError) return <LoadError what="your fields" onRetry={refetchFields} className="mt-2" headingLevel={1} />;

  // Phones get their own layout: a hero tile, a month strip and a bento grid.
  if (isPhone) {
    if (fields.length === 0) {
      return (
        <div>
          <h1 className="mb-5 font-display text-[32px] font-extrabold leading-[38px] tracking-tight text-ink dark:text-parchment">
            Welcome{firstName ? `, ${firstName}` : ""}
          </h1>
          <EmptyFields />
        </div>
      );
    }
    return (
      <>
        {alertsError && <LoadError compact what="your alerts" onRetry={refetchAlerts} className="mb-4" />}
        <PhoneHome fields={fields} rows={rows} alerts={alerts} openAlerts={openAlerts} lastDates={lastDates} />
        <Tour id="home" steps={HOME_TOUR} />
      </>
    );
  }

  return (
    <div>
      {/* Phones: the top bar already says Growell and holds Add field. */}
      <div className="mb-5 md:hidden">
        <p className="text-2xl font-semibold tracking-tight text-ink dark:text-parchment">
          {greeting()}
          {firstName ? `, ${firstName}` : ""}
        </p>
        <p className="mt-1 text-sm text-ink/70 dark:text-parchment/70">
          {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        </p>
      </div>
      <div className="mb-6 hidden items-center justify-between md:flex">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink dark:text-parchment">Overview</h1>
        <div className="flex items-center gap-2">
          {fields.length > 0 && (
            <button
              onClick={() => navigate("/fields/new")}
              className="flex items-center gap-2 rounded-lg bg-growth-600 px-3 py-2 text-sm font-semibold text-white hover:bg-growth-600/90"
            >
              <PlusIcon size={15} />
              <span className="hidden sm:inline">Add field</span>
            </button>
          )}
          {/* On phones the bell is already in the top bar. */}
          <div className="hidden md:block">
            <NotificationBell />
          </div>
        </div>
      </div>


      {fields.length > 0 && <PushPrompt />}

      {fields.length === 0 ? (
        <EmptyFields />
      ) : (
        <>
          <div data-tour="numbers" className="mb-6 grid grid-cols-2 gap-3 md:mb-4 md:gap-4 lg:grid-cols-4">
            <IconStatCard icon={<MapIcon />} iconTint="growth" label="Your fields" value={String(fields.length)} />
            <IconStatCard
              icon={<BellIcon />}
              iconTint="laterite"
              label="Alerts to answer"
              value={String(openAlerts.length)}
              trend={{ label: openAlerts.length > 0 ? "Answer" : "All clear", positive: openAlerts.length === 0 }}
            />
            <IconStatCard icon={<LeafIcon />} iconTint="sky" label="Fields needing attention" value={String(fieldsNeedingAttention)} />
            <SatelliteStatCard lastDates={lastDates} />
          </div>

          <YearAtAGlance fields={fields} />

          {/* Phones: the same rows as the Fields tab, at most four. */}
          <section className="mb-6 md:hidden" aria-labelledby="home-fields">
            <div className="mb-2 flex items-center justify-between">
              <h2 id="home-fields" className="text-base font-semibold text-ink dark:text-parchment">
                Your fields
              </h2>
              {fields.length > 4 && (
                <button
                  onClick={() => navigate("/fields")}
                  className="-mr-3 flex h-11 items-center rounded-lg px-3 text-sm font-medium text-growth-700 active:bg-growth-50 dark:text-growth-500"
                >
                  See all {fields.length}
                </button>
              )}
            </div>
            <div className="divide-y divide-canopy-900/5 overflow-hidden rounded-card md:rounded-xl bg-white shadow-e1 dark:divide-white/5 dark:bg-night-900">
              {rows.slice(0, 4).map((r) => (
                <FieldListRow key={r.id} row={r} onOpen={(id) => navigate(`/fields/${id}`)} />
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Tour id="home" steps={HOME_TOUR} />
            <div className="hidden md:contents">
            <FieldsOverview
              rows={snapshots.map((f) => ({
                id: f.id,
                field_name: f.field_name,
                crop_type: f.crop_type,
                area_hectares: f.area_hectares,
                planted_date: f.planted_date,
                latestNdvi: f.latestNdvi,
                prevNdvi: f.prevNdvi,
                lastImage: f.lastImage,
                openAlerts: openAlerts.filter((a) => a.field_id === f.id).length,
              }))}
              onOpen={(id) => navigate(`/fields/${id}`)}
              wide={alerts.length === 0}
            />
            </div>

            {alerts.length > 0 && (
              <RecentAlertsCard
                alerts={alerts.slice(0, isPhone ? 3 : 4)}
                openCount={openAlerts.length}
                onOpenAlert={(a) => navigate(`/notifications?show=alerts&field=${a.field_id}&alert=${a.id}`)}
                onViewAll={() => navigate("/notifications")}
              />
            )}
          </div>
        </>
      )}

    </div>
  );
}
