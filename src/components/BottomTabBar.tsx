import { NavLink, useLocation } from "react-router-dom";
import type { ComponentType } from "react";
import { HomeIcon, MapIcon, BellIcon, SettingsIcon, type IconProps } from "./icons";
import { useTypingOnPhone } from "../hooks/useIsPhone";
import { t } from "../i18n";

export type Tab = { to: string; label: string; icon: ComponentType<IconProps>; end?: boolean; badge?: number };

type Props = {
  openAlertCount?: number;
  /** Other tabs (the admin's five sections). Defaults to the farmer app's four. */
  tabs?: Tab[];
  label?: string;
};

// A function, so the labels follow the app's language.
const appTabs = (): Tab[] => [
  { to: "/home", label: t("nav.home"), icon: HomeIcon },
  { to: "/fields", label: t("nav.fields"), icon: MapIcon },
  { to: "/notifications", label: t("nav.notifications"), icon: BellIcon },
  { to: "/settings", label: t("nav.settings"), icon: SettingsIcon },
];

/**
 * Phone-only tab bar: a dark pill floating above the bottom edge. The
 * active tab sits in a filled circle that slides between tabs. Tapping the
 * tab you are already on scrolls back to the top. It slides away while you
 * type, so it never covers a form above the keyboard. Hidden from 768px
 * up, where the sidebar covers the same places.
 */
export default function BottomTabBar({ openAlertCount = 0, tabs: given, label: navLabel = "Primary" }: Props) {
  const { pathname } = useLocation();
  const typing = useTypingOnPhone();
  const tabs = given ?? appTabs().map((tab) => (tab.to === "/notifications" ? { ...tab, badge: openAlertCount } : tab));
  const activeIndex = tabs.findIndex(({ to, end }) => pathname === to || (!end && pathname.startsWith(`${to}/`)));

  return (
    <nav
      data-tabbar
      aria-label={navLabel}
      className={`phone-tabbar pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 transition-transform duration-panel ease-enter motion-reduce:transition-none md:hidden ${
        typing ? "translate-y-[150%]" : ""
      }`}
    >
      <div data-tour="nav" className="pointer-events-auto relative mx-auto flex h-16 max-w-md items-center rounded-full bg-ink p-2 shadow-float dark:bg-night-800 dark:shadow-none dark:ring-1 dark:ring-white/10">
        {/* The active circle. An equal share of the inner width per tab. */}
        {activeIndex >= 0 && (
          <span
            aria-hidden
            className="tab-indicator absolute left-2 top-2 flex h-12 items-center justify-center"
            style={{ width: `calc((100% - 16px) / ${tabs.length})`, transform: `translateX(${activeIndex * 100}%)` }}
          >
            <span className="h-12 w-12 rounded-full bg-white dark:bg-lime" />
          </span>
        )}
        {tabs.map(({ to, label, icon: Icon, end, badge = 0 }, i) => {
          const active = i === activeIndex;
          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={(e) => {
                // Already here: go back to the top instead of reloading.
                if (pathname === to) {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
              aria-label={badge > 0 ? `${label}, ${badge} new` : label}
              title={label}
              aria-current={active ? "page" : undefined}
              className={`relative z-[1] flex h-12 flex-1 items-center justify-center rounded-full transition-colors duration-pop ${
                active ? "text-ink" : "text-white/60 active:text-white"
              }`}
            >
              <span className="relative">
                <Icon size={24} />
                {badge > 0 && (
                  <span
                    className={`absolute -right-2 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-laterite-700 px-1 text-xs font-bold leading-none text-white ring-2 ${
                      active ? "ring-white dark:ring-lime" : "ring-ink dark:ring-night-800"
                    }`}
                  >
                    <span aria-hidden>{badge > 9 ? "9+" : badge}</span>
                  </span>
                )}
              </span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
