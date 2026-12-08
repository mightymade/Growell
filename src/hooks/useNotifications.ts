import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationsRead,
  NotificationsMissing,
  PAGE_SIZE,
  setArchived,
  markNotificationUnread,
  type NotificationItem,
} from "../lib/api/notifications";
import { markAlertsViewed } from "../lib/api/alerts";
import { ALERTS_KEY, useAllFieldAlerts, type FieldAlert } from "./useAllFieldAlerts";
import { FILTERS, type NotificationFilter } from "../lib/notificationText";

export const NOTIF_KEY = ["notifications"] as const;

const noRetryIfMissing = (count: number, err: unknown) => !(err instanceof NotificationsMissing) && count < 2;

/** Before patch_016 there is no notification table: show the alerts as notifications instead. */
const LEGACY = "alert:";
function alertsAsItems(alerts: FieldAlert[]): NotificationItem[] {
  return alerts.map((a) => ({
    id: LEGACY + a.id,
    type: "alert",
    title: `${a.field_name}: crop health dropped`,
    body: a.message_text,
    link: `/notifications?show=alerts&field=${a.field_id}&alert=${a.id}`,
    priority: a.severity === "high" ? "high" : a.severity === "low" ? "low" : "normal",
    created_at: a.date_sent,
    read_at: a.viewed ? a.date_sent : null,
    archived_at: null,
    field_id: a.field_id,
  }));
}

/** The newest 10, for the bell. */
/** Midnight at the start of today on this device, as an ISO time. */
function startOfToday() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString();
}

/** The bell: today's notifications only (on this device's calendar), newest first. */
export function useNotificationFeed() {
  const since = startOfToday();
  const q = useQuery({
    // The day is part of the key, so the bell starts fresh after midnight.
    queryKey: [...NOTIF_KEY, "feed", since],
    queryFn: () => fetchNotifications({ since, limit: 50 }),
    staleTime: 30_000,
    refetchInterval: 5 * 60_000,
    retry: noRetryIfMissing,
  });
  const missing = q.error instanceof NotificationsMissing;
  const { alerts, loading: alertsLoading } = useAllFieldAlerts();
  return {
    items: missing ? alertsAsItems(alerts).filter((n) => new Date(n.created_at) >= new Date(since)) : q.data ?? [],
    loading: missing ? alertsLoading : q.isPending && !q.isError,
    error: q.isError && !missing && q.data === undefined,
    missing,
  };
}

/** How many are unread (all types). Drives the bell, the tab badge and the tab title. */
export function useUnreadNotifications(): { count: number; missing: boolean } {
  const q = useQuery({ queryKey: [...NOTIF_KEY, "unread"], queryFn: fetchUnreadCount, staleTime: 30_000, refetchInterval: 5 * 60_000, retry: noRetryIfMissing });
  const missing = q.error instanceof NotificationsMissing;
  const { alerts } = useAllFieldAlerts();
  if (missing) return { count: alerts.filter((a) => !a.viewed && a.status === "open").length, missing };
  return { count: q.data ?? 0, missing };
}

/** The history page: newest first, 20 at a time, optionally narrowed by kind and by words in the title or text. */
export function useNotificationHistory(filter: NotificationFilter, archived = false, search = "") {
  const types = FILTERS.find((f) => f.id === filter)?.types ?? null;
  const word = search.trim();
  const q = useInfiniteQuery({
    queryKey: [...NOTIF_KEY, "history", filter, archived, word],
    queryFn: ({ pageParam }) => fetchNotifications({ before: pageParam ?? undefined, types, archived, search: word }),
    placeholderData: (prev) => prev,
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length < PAGE_SIZE ? undefined : last[last.length - 1].created_at),
    retry: noRetryIfMissing,
  });
  const missing = q.error instanceof NotificationsMissing;
  const { alerts, loading: alertsLoading } = useAllFieldAlerts();
  const legacy = missing
    ? (filter === "all" || filter === "alerts") && !archived
      ? alertsAsItems(alerts).filter((n) => !word || `${n.title} ${n.body}`.toLowerCase().includes(word.toLowerCase()))
      : []
    : null;
  return {
    items: legacy ?? (q.data?.pages.flat() ?? []),
    loading: missing ? alertsLoading : q.isPending && !q.isError,
    error: q.isError && !missing && q.data === undefined,
    missing,
    hasMore: !missing && Boolean(q.hasNextPage),
    loadingMore: q.isFetchingNextPage,
    loadMore: () => q.fetchNextPage(),
    refetch: () => q.refetch(),
  };
}

/** Changes every cached copy of one notification at once, so the bell and the page agree straight away. */
function patchCached(qc: QueryClient, ids: Set<string>, change: Partial<NotificationItem>) {
  const patch = (n: NotificationItem) => (ids.has(n.id) ? { ...n, ...change } : n);
  qc.setQueriesData<NotificationItem[]>({ queryKey: [...NOTIF_KEY, "feed"] }, (old) => old?.map(patch));
  qc.setQueriesData<{ pages: NotificationItem[][]; pageParams: unknown[] }>({ queryKey: [...NOTIF_KEY, "history"] }, (old) =>
    old ? { ...old, pages: old.pages.map((p) => p.map(patch)) } : old,
  );
}

/** Mark read, mark unread, mark all read, archive and unarchive, with the screen updating at once. */
export function useNotificationActions() {
  const qc = useQueryClient();
  const settle = () => {
    qc.invalidateQueries({ queryKey: NOTIF_KEY });
    qc.invalidateQueries({ queryKey: ALERTS_KEY });
  };
  const markRead = useMutation({
    mutationFn: async (items: NotificationItem[]) => {
      const unread = items.filter((n) => !n.read_at);
      const legacy = unread.filter((n) => n.id.startsWith(LEGACY)).map((n) => n.id.slice(LEGACY.length));
      const real = unread.filter((n) => !n.id.startsWith(LEGACY)).map((n) => n.id);
      await Promise.all([legacy.length ? markAlertsViewed(legacy) : null, markNotificationsRead(real)]);
    },
    onMutate: (items) => {
      patchCached(qc, new Set(items.map((n) => n.id)), { read_at: new Date().toISOString() });
      qc.setQueryData<number>([...NOTIF_KEY, "unread"], (c) => (c === undefined ? c : Math.max(0, c - items.filter((n) => !n.read_at).length)));
    },
    onSettled: settle,
  });
  const markUnread = useMutation({
    mutationFn: (n: NotificationItem) => markNotificationUnread(n.id),
    onMutate: (n) => patchCached(qc, new Set([n.id]), { read_at: null }),
    onSettled: settle,
  });
  const markAll = useMutation({
    mutationFn: async (legacyItems: NotificationItem[]) => {
      if (legacyItems.length > 0) await markAlertsViewed(legacyItems.map((n) => n.id.slice(LEGACY.length)));
      else await markAllNotificationsRead();
    },
    onMutate: () => {
      const stamp = new Date().toISOString();
      qc.setQueriesData<NotificationItem[]>({ queryKey: [...NOTIF_KEY, "feed"] }, (old) => old?.map((n) => ({ ...n, read_at: n.read_at ?? stamp })));
      qc.setQueryData<number>([...NOTIF_KEY, "unread"], 0);
    },
    onSettled: settle,
  });
  const archive = useMutation({
    mutationFn: ({ n, archived }: { n: NotificationItem; archived: boolean }) => setArchived(n.id, archived),
    onMutate: ({ n, archived }) => patchCached(qc, new Set([n.id]), { archived_at: archived ? new Date().toISOString() : null }),
    onSettled: settle,
  });
  return { markRead, markUnread, markAll, archive };
}

export type NotificationToast = { key: number; count: number; first: NotificationItem };

/**
 * Live updates (Supabase Realtime on notifications). New ones appear in the
 * bell and the page without a refresh, raise the toast, and are announced
 * politely to screen readers. Row level security means a farmer only hears
 * about their own.
 */
export function useLiveNotifications(enabled: boolean) {
  const qc = useQueryClient();
  const [toast, setToast] = useState<NotificationToast | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const pending = useRef<NotificationItem[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user.id;
      if (!uid || cancelled) return;
      channel = supabase
        .channel(`growell-notifications-${uid}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `farmer_id=eq.${uid}` }, (payload) => {
          const n = payload.new as NotificationItem;
          qc.invalidateQueries({ queryKey: NOTIF_KEY });
          if (n.type === "alert") qc.invalidateQueries({ queryKey: ALERTS_KEY });
          // Several at once (the daily check) become one toast.
          pending.current.push(n);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            const batch = pending.current.filter((x) => x.priority !== "low" || x.type === "system");
            pending.current = [];
            if (batch.length === 0) return;
            setToast({ key: Date.now(), count: batch.length, first: batch[0] });
            setAnnouncement(batch.length === 1 ? `New notification: ${batch[0].title}` : `${batch.length} new notifications`);
          }, 600);
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `farmer_id=eq.${uid}` }, () => {
          qc.invalidateQueries({ queryKey: NOTIF_KEY });
        })
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      if (channel) supabase.removeChannel(channel);
    };
  }, [enabled, qc]);

  return { toast, dismissToast: () => setToast(null), announcement };
}
