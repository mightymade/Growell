import { useFieldSnapshots } from "../hooks/useFieldSnapshots";
import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { NOTIF_KEY, useLiveNotifications, useUnreadNotifications } from "../hooks/useNotifications";
import { notificationOpened } from "../lib/api/notifications";
import { TYPE_STYLE } from "../lib/notificationText";
import { useFields } from "../hooks/useFields";
import { useFarmerProfile } from "../hooks/useFarmerProfile";
import { useAllFieldAlerts } from "../hooks/useAllFieldAlerts";
import { useLiveAlerts } from "../hooks/useLiveAlerts";
import { useWeedAdvisories } from "../hooks/useWeedAdvisories";
import NewAlertToast, { type ToastData } from "./NewAlertToast";
import { OfflineBanner, RefreshBar } from "./ShellStatus";
import Sidebar from "./Sidebar";
import BottomTabBar from "./BottomTabBar";
import AddFieldFab from "./AddFieldFab";
import MobileTopBar from "./MobileTopBar";
import DeactivatedGate from "./DeactivatedGate";
import IdleWarningModal from "./IdleWarningModal";
import ConsentGate from "./ConsentGate";
import { usePendingPhoto } from "../hooks/usePendingPhoto";
import { PageSkeleton } from "./Skeleton";
import { useIdleLogout } from "../hooks/useIdleLogout";

export type LayoutContext = {
  fields: ReturnType<typeof useFields>["fields"];
  fieldsLoading: boolean;
  /** The field list failed to load and there is no saved copy. */
  fieldsError: boolean;
  refetchFields: () => Promise<void>;
};

/**
 * The persistent shell around every authenticated page except Add Field
 * (which intentionally stays a full-screen focused task with no
 * chrome). Fetches the field list once here rather than in each page.
 */
export default function AppLayout() {
  usePendingPhoto();
  const navigate = useNavigate();
  const location = useLocation();
  const { profile, refetch: refetchProfile } = useFarmerProfile();
  const { fields, loading: fieldsLoading, error: fieldsError, refetch: refetchFields } = useFields();
  const { alerts, loading: alertsLoading } = useAllFieldAlerts();
  // Start loading the latest reading per field now, alongside the field
  // list, so Home and the Fields list do not wait for one after the other.
  useFieldSnapshots([]);
  // Live updates, the new-alert toast, and the unread count in the tab title.
  const live = useLiveAlerts(alerts, !alertsLoading);
  const idle = useIdleLogout();

  // Red counts on navigation mean "new since you last looked", so they
  // clear once the farmer has seen the alerts. How many still need an
  // answer is shown separately on Home and the Alerts page.
  // New possible-weeds notes (Part D) count too.
  const { advisories } = useWeedAdvisories();
  const unreadCount = live.unread + advisories.filter((a) => !a.viewed).length;

  // Part E: every notification type. Live updates, the toast, the polite
  // announcement and the tab title all come from the notifications table.
  // Before patch_016 the alert toast above is used instead.
  const notifications = useUnreadNotifications();
  // One badge for the one inbox: unread notifications (alerts make a notification too).
  // Without the notifications table, unread alerts and weed notes stand in.
  const inboxCount = notifications.missing ? unreadCount : notifications.count;
  const liveN = useLiveNotifications(!notifications.missing);
  useEffect(() => {
    const n = notifications.missing ? live.unread : notifications.count;
    document.title = n > 0 ? `(${n}) Growell` : "Growell";
  }, [notifications.missing, notifications.count, live.unread]);

  const toast: ToastData | null = notifications.missing
    ? live.toast && {
        key: live.toast.key,
        count: live.toast.count,
        title: live.toast.count === 1 ? `New alert on ${live.toast.first.field_name}` : `${live.toast.count} new alerts`,
        body: live.toast.count === 1 ? live.toast.first.message_text : `Including ${live.toast.first.field_name}. Open Alerts to see them all.`,
        urgent: live.toast.first.severity === "high",
        viewLabel: live.toast.count === 1 ? "View alert" : "View alerts",
      }
    : liveN.toast && {
        key: liveN.toast.key,
        count: liveN.toast.count,
        title: liveN.toast.count === 1 ? liveN.toast.first.title : `${liveN.toast.count} new notifications`,
        body: liveN.toast.count === 1 ? liveN.toast.first.body : `Including ${TYPE_STYLE[liveN.toast.first.type]?.name.toLowerCase() ?? "news"}: ${liveN.toast.first.title}.`,
        urgent: liveN.toast.first.priority === "high",
        viewLabel: liveN.toast.count === 1 ? "View" : "See all",
      };
  const dismissToast = notifications.missing ? live.dismissToast : liveN.dismissToast;

  // Opened from a push notification: ?n=<id> marks it read and counts the
  // click, then the address is tidied up. Works even when the app was closed.
  const queryClient = useQueryClient();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("n");
    if (!id) return;
    params.delete("n");
    const rest = params.toString();
    navigate(`${location.pathname}${rest ? `?${rest}` : ""}`, { replace: true });
    notificationOpened(id).then(() => queryClient.invalidateQueries({ queryKey: NOTIF_KEY }));
  }, [location.search, location.pathname, navigate, queryClient]);

  // Phones scroll the whole page. Remember where each screen was scrolled
  // to, so going back to a tab returns to the same place; new screens
  // start at the top.
  const scrollMemory = useRef(new Map<string, number>());
  useEffect(() => {
    const save = () => scrollMemory.current.set(location.pathname, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [location.pathname]);
  useLayoutEffect(() => {
    window.scrollTo(0, scrollMemory.current.get(location.pathname) ?? 0);
  }, [location.pathname]);

  // While the farmer looks at the first screen, quietly download the code for
  // the other tabs, so tapping them is instant instead of waiting on the network.
  // It waits a few seconds so it never competes with the first screen, and it
  // is skipped when the phone asks to save data or the connection is very
  // slow, because then every megabyte matters more than speed.
  useEffect(() => {
    const conn = (navigator as any).connection as { saveData?: boolean; effectiveType?: string } | undefined;
    if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? "")) return;
    const idle = (window as any).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 0));
    const t = setTimeout(
      () =>
        idle(() => {
          import("../pages/FieldDetail");
          import("../components/NdviChart");
          import("../pages/NotificationsPage");
          import("../pages/Account");
        }),
      4000,
    );
    return () => clearTimeout(t);
  }, []);

  // Checked here, not just at login — a session opened before the
  // farmer deactivated elsewhere shouldn't still see the full app.
  if (profile && !profile.is_active) {
    return <DeactivatedGate onReactivated={refetchProfile} />;
  }

  return (
    <div className="app-shell flex min-h-dvh flex-col bg-parchment dark:bg-night-950 md:fixed md:inset-0 md:min-h-0 md:flex-row md:overflow-clip">
      <RefreshBar />
      {/* Phones: a top bar naming the screen, pinned to the top. Moving
          between screens is the bottom tab bar's job, so nothing here
          repeats it. */}
      <MobileTopBar fields={fields} />

      <Sidebar notificationCount={inboxCount} fields={fields} />

      {/* min-w-0 lets this column shrink to the space beside the sidebar.
          Without it, wide content (the map, charts) pushed the field page
          past the right edge of a laptop screen. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="hidden md:block">
          <OfflineBanner />
        </div>
        {/* On phones the page scrolls between the pinned bars; phone-main
            pads it so nothing hides under either of them. */}
        <main className="phone-main flex-1 px-5 md:min-h-0 md:overflow-y-auto md:overscroll-contain md:p-6">
          <div className="mb-4 md:hidden [&:empty]:hidden">
            <OfflineBanner />
          </div>
          <Suspense fallback={<PageSkeleton />}>
            {/* Keyed by path so each page fades and rises in on arrival. */}
            <div key={location.pathname} className="m-page md:h-full">
              <Outlet context={{ fields, fieldsLoading, fieldsError, refetchFields } satisfies LayoutContext} />
            </div>
          </Suspense>
        </main>
        <AddFieldFab show={fields.length > 0} />
        <BottomTabBar openAlertCount={inboxCount} />
      </div>

      <NewAlertToast
        toast={toast}
        onDismiss={dismissToast}
        onView={(t) => {
          dismissToast();
          if (notifications.missing) {
            const first = live.toast?.first;
            navigate(t.count === 1 && first ? `/notifications?show=alerts&field=${first.field_id}&alert=${first.id}` : "/notifications");
          } else {
            const first = liveN.toast?.first;
            navigate(t.count === 1 && first?.link ? first.link : "/notifications");
          }
        }}
      />
      {/* New notifications, read out politely by screen readers. */}
      <p aria-live="polite" className="sr-only">
        {notifications.missing ? (live.toast ? toast?.title : "") : liveN.announcement}
      </p>

      {idle.warning && <IdleWarningModal secondsLeft={idle.secondsLeft} onStaySignedIn={idle.staySignedIn} />}
      <ConsentGate />
    </div>
  );
}
