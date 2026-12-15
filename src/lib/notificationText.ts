// How each kind of notification looks in the bell and the history page.
import type { ComponentType } from "react";
import { ActivityIcon, BellIcon, CloudRainIcon, SatelliteIcon, SettingsIcon, SproutIcon, UserIcon, WheatIcon } from "../components/icons";
import type { NotificationType } from "../../supabase/functions/_shared/notifyRules";
import { t } from "../i18n";

export type { NotificationType };
export { NOTIFICATION_TYPES, TYPE_LABEL } from "../../supabase/functions/_shared/notifyRules";

export const TYPE_STYLE: Record<NotificationType, { Icon: ComponentType<{ size?: number }>; tile: string; name: string }> = {
  alert: { Icon: BellIcon, tile: "bg-tint-peach text-laterite-700 dark:text-laterite-100", name: "Alert" },
  advisory: { Icon: SproutIcon, tile: "bg-tint-sky text-sky-700 dark:text-[#9CC8E6]", name: "Worth a look" },
  weekly_report: { Icon: ActivityIcon, tile: "bg-tint-mint text-growth-700 dark:text-growth-500", name: "Weekly report" },
  new_image: { Icon: SatelliteIcon, tile: "bg-tint-lilac text-[#4B3F8F] dark:text-[#C9BFF5]", name: "New image" },
  harvest_reminder: { Icon: WheatIcon, tile: "bg-tint-sand text-[#6B5414] dark:text-[#E8D18F]", name: "Harvest" },
  planting_reminder: { Icon: CloudRainIcon, tile: "bg-tint-sand text-[#6B5414] dark:text-[#E8D18F]", name: "Planting" },
  account: { Icon: UserIcon, tile: "bg-parchment text-ink/75 dark:bg-white/10 dark:text-parchment/75", name: "Account" },
  system: { Icon: SettingsIcon, tile: "bg-parchment text-ink/75 dark:bg-white/10 dark:text-parchment/75", name: "Growell" },
};

export type NotificationFilter = "all" | "alerts" | "reports" | "fields" | "account";

export const FILTERS: { id: NotificationFilter; label: string; types: NotificationType[] | null }[] = [
  { id: "all", label: t("fields.all"), types: null },
  { id: "alerts", label: t("notif.alerts"), types: ["alert", "advisory"] },
  { id: "reports", label: t("notif.reports"), types: ["weekly_report"] },
  { id: "fields", label: t("notif.fieldUpdates"), types: ["new_image", "harvest_reminder", "planting_reminder"] },
  { id: "account", label: t("notif.account"), types: ["account", "system"] },
];

export type DayGroup = "Today" | "Yesterday" | "This week" | "Earlier";

/** Which heading a notification goes under, by the device's own calendar. */
export function dayGroup(iso: string, now = new Date()): DayGroup {
  const d = new Date(iso);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return "This week";
  return "Earlier";
}

/** Items in order, cut into the four day groups (empty groups left out). */
export function groupByDay<T extends { created_at: string }>(items: T[], now = new Date()): { group: DayGroup; items: T[] }[] {
  const out: { group: DayGroup; items: T[] }[] = [];
  for (const item of items) {
    const g = dayGroup(item.created_at, now);
    const last = out[out.length - 1];
    if (last && last.group === g) last.items.push(item);
    else out.push({ group: g, items: [item] });
  }
  return out;
}
