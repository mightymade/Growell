// The farmer's notification history (Part E, patch_016). Row level
// security means these only ever return the signed-in farmer's own rows.
import { supabase } from "../supabase";
import type { NotificationType } from "../notificationText";
import type { NotificationPrefs, Priority } from "../../../supabase/functions/_shared/notifyRules";
import { prefsFromRow } from "../../../supabase/functions/_shared/notifyRules";

export type NotificationItem = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  priority: Priority;
  created_at: string;
  read_at: string | null;
  archived_at: string | null;
  field_id: string | null;
};

/** patch_016 not run yet. Callers then fall back to the alerts list. */
export class NotificationsMissing extends Error {}

const MISSING = new Set(["42P01", "PGRST205", "PGRST202", "42883"]);
const COLUMNS = "id, type, title, body, link, priority, created_at, read_at, archived_at, field_id";

function check(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (MISSING.has(error.code ?? "")) throw new NotificationsMissing(error.message);
  throw new Error(error.message);
}

export const PAGE_SIZE = 20;

/** Newest first. `before` is the created_at of the last item already shown. */
export async function fetchNotifications(
  opts: { before?: string; since?: string; types?: NotificationType[] | null; limit?: number; archived?: boolean; search?: string } = {},
): Promise<NotificationItem[]> {
  let q = supabase
    .from("notifications")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(opts.limit ?? PAGE_SIZE);
  q = opts.archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  if (opts.types && opts.types.length > 0) q = q.in("type", opts.types);
  if (opts.before) q = q.lt("created_at", opts.before);
  if (opts.since) q = q.gte("created_at", opts.since);
  // Characters that have a meaning in the filter syntax are dropped, so a search can never change the query.
  const word = (opts.search ?? "").replace(/[,()*%\\]/g, " ").trim();
  if (word) q = q.or(`title.ilike.*${word}*,body.ilike.*${word}*`);
  const { data, error } = await q;
  check(error);
  return (data ?? []) as NotificationItem[];
}

export async function fetchUnreadCount(): Promise<number> {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null)
    .is("archived_at", null);
  check(error);
  return count ?? 0;
}

export async function markNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids).is("read_at", null);
  check(error);
}

export async function markNotificationUnread(id: string): Promise<void> {
  const { error } = await supabase.from("notifications").update({ read_at: null }).eq("id", id);
  check(error);
}

export async function markAllNotificationsRead(): Promise<void> {
  const { error } = await supabase.rpc("mark_all_notifications_read");
  check(error);
}

export async function setArchived(id: string, archived: boolean): Promise<void> {
  const { error } = await supabase.from("notifications").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  check(error);
}

/** Opened from a push on the device: read, and counted as clicked. */
export async function notificationOpened(id: string): Promise<void> {
  const { error } = await supabase.rpc("notification_opened", { p_id: id });
  if (error && !MISSING.has(error.code ?? "")) console.warn("could not mark the notification opened:", error.message);
}

// ---- Preferences --------------------------------------------------------------

export async function fetchPrefs(): Promise<{ prefs: NotificationPrefs; missing: boolean }> {
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) throw new Error("Please log in again.");
  const { data, error } = await supabase.from("notification_preferences").select("*").eq("farmer_id", uid).maybeSingle();
  if (error) {
    if (MISSING.has(error.code ?? "")) return { prefs: prefsFromRow(null), missing: true };
    throw new Error(error.message);
  }
  return { prefs: prefsFromRow(data as Record<string, unknown> | null), missing: false };
}

export async function savePrefs(p: NotificationPrefs): Promise<void> {
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) throw new Error("Please log in again.");
  const { error } = await supabase.from("notification_preferences").upsert(
    {
      farmer_id: uid,
      channels: p.channels,
      quiet_start: p.quietStart,
      quiet_end: p.quietEnd,
      allow_urgent_in_quiet: p.allowUrgentInQuiet,
      timezone: p.timezone,
      language: p.language,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "farmer_id" },
  );
  if (error) throw new Error("Couldn't save that setting. Please try again.");
}
