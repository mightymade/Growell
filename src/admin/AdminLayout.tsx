import { useEffect, type ComponentType } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { ActivityIcon, ChevronLeftIcon, GridIcon, HomeIcon, MapIcon, PulseIcon, UsersIcon, type IconProps } from "../components/icons";
import BottomTabBar from "../components/BottomTabBar";
import IdleWarningModal from "../components/IdleWarningModal";
import { useIdleLogout } from "../hooks/useIdleLogout";
import { useTheme } from "../hooks/useTheme";
import { roundButton } from "../lib/uiClasses";
import { OfflineBanner } from "../components/ShellStatus";

const NAV: { to: string; label: string; Icon: ComponentType<IconProps>; end?: boolean }[] = [
  { to: "/admin", label: "Overview", Icon: GridIcon, end: true },
  { to: "/admin/users", label: "Users", Icon: UsersIcon },
  { to: "/admin/fields", label: "Fields", Icon: MapIcon },
  { to: "/admin/activity", label: "Activity", Icon: ActivityIcon },
  { to: "/admin/health", label: "System health", Icon: PulseIcon },
];

function sectionFor(pathname: string) {
  return [...NAV].reverse().find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to))) ?? NAV[0];
}

function AdminBrand({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <img src="/logo.svg" alt="" className="h-6 w-6" />
      <span className={`font-display text-base font-semibold tracking-tight ${onDark ? "text-parchment" : "text-ink dark:text-parchment"}`}>Growell</span>
      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${onDark ? "bg-white/15 text-white" : "bg-canopy-900 text-white dark:bg-white/15"}`}>Admin</span>
    </span>
  );
}

const navItem = (active: boolean) =>
  `flex h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-growth-500 ${
    active
      ? "bg-growth-50 text-growth-700"
      : "text-ink/70 hover:bg-parchment hover:text-ink dark:text-parchment/70 dark:hover:bg-white/5 dark:hover:text-parchment"
  }`;

/**
 * The admin shell. Looks like the farmer app (same colours, type and
 * cards) but is clearly a different place: an "Admin" badge, its own five
 * sections, and a way back to the app. On phones the sidebar becomes the
 * app's floating tab bar (one tap to any section) and a round "back to
 * app" button in the top bar.
 */
export default function AdminLayout() {
  const { pathname } = useLocation();
  const idle = useIdleLogout();
  useTheme(); // keeps light or dark mode in step with the app's setting
  const current = sectionFor(pathname);

  useEffect(() => {
    document.title = `${current.label} | Growell Admin`;
  }, [current.label]);

  // New page, start at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById("admin-main")?.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="flex min-h-dvh flex-col bg-parchment dark:bg-night-950 md:fixed md:inset-0 md:min-h-0 md:flex-row">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[2000] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:shadow-e2">
        Skip to content
      </a>

      {/* Computers: sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col bg-white shadow-e1 dark:bg-night-900 md:flex">
        <div className="px-4 py-5">
          <Link to="/admin" className="rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-growth-500">
            <AdminBrand />
          </Link>
        </div>
        <nav aria-label="Admin" className="flex-1 space-y-1 overflow-y-auto px-3 pt-2">
          {NAV.map(({ to, label, Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => navItem(isActive)}>
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-canopy-900/10 p-3 dark:border-white/10">
          <Link to="/home" className={navItem(false)}>
            <ChevronLeftIcon size={18} />
            Back to app
          </Link>
        </div>
      </aside>

      {/* Phones: the same light top bar as the farmer app. */}
      <header className="phone-topbar sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-line bg-parchment/95 px-5 backdrop-blur dark:border-white/5 dark:bg-night-950/95 md:hidden">
        <Link to="/admin" className="flex h-11 items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-growth-500">
          <AdminBrand />
        </Link>
        {/* The way back to the farmer app; the sections are in the tab bar below. */}
        <Link to="/home" aria-label="Back to app" title="Back to app" className={roundButton}>
          <HomeIcon size={20} />
        </Link>
      </header>

      <OfflineBanner />
      <main id="admin-main" tabIndex={-1} className="admin-main min-w-0 flex-1 px-5 pb-10 pt-6 outline-none md:overflow-y-auto md:overscroll-contain md:px-8 md:py-8 tall:py-6">
        <div key={pathname} className="m-page mx-auto w-full max-w-[1280px] tall:h-full">
          <Outlet />
        </div>
      </main>

      {/* Phones: the farmer app's tab bar, with the five admin sections. */}
      <BottomTabBar label="Admin" tabs={NAV.map(({ to, label, Icon, end }) => ({ to, label, icon: Icon, end }))} />

      {idle.warning && <IdleWarningModal secondsLeft={idle.secondsLeft} onStaySignedIn={idle.staySignedIn} />}
    </div>
  );
}
