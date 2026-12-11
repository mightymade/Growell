// Every message Growell sends goes through createNotification() (Part E):
//   1. The notifications row is written first, so the history exists even
//      when sending fails. The same dedupe key is never saved twice.
//   2. Each channel the farmer allows is tried (push to every device, SMS
//      when set up), and every attempt is logged in notification_deliveries.
//   3. During quiet hours, pushes wait; dispatchDue() (run every 15 minutes
//      by the notify function) sends them when quiet hours end, and retries
//      failed pushes with growing waits, up to 3 times. Devices that are
//      gone (404 or 410) are forgotten.
// The rules (who, which channel, when, retry or not) are in notifyRules.ts.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendPush, type VapidKeys } from "./webpush.ts";
import {
  inQuietHours,
  planChannels,
  prefsFromRow,
  pushRetryStep,
  quietEndsAt,
  type NotificationPrefs,
  type NotificationType,
  type Priority,
} from "./notifyRules.ts";
import { smsProvider, smsText, ugandaNumber } from "./sms.ts";
import { smsAlertText } from "./smsReply.ts";

/** The VAPID keys from the function's secrets, or null if not set up yet. */
export function vapidKeys(): VapidKeys | null {
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: Deno.env.get("VAPID_SUBJECT") || "mailto:growell@example.com" };
}

export type NewNotification = {
  farmerId: string;
  type: NotificationType;
  title: string;
  body: string;
  /** In-app route, such as "/alerts?field=..." */
  link: string;
  priority: Priority;
  /** Never sent twice for one farmer, e.g. "alert:<anomaly id>". */
  dedupeKey: string;
  fieldId?: string | null;
  anomalyId?: string | null;
  weedAdvisoryId?: string | null;
  /** Push notifications with the same tag replace each other on a device. */
  tag?: string;
};

export type CreateResult = {
  status: "created" | "duplicate" | "failed";
  id?: string;
  /** Devices that got it straight away. */
  pushed: number;
  queued: number;
  error?: string;
};

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };
type NotificationRow = { id: string; type: NotificationType; title: string; body: string; link: string | null; priority: Priority; farmer_id: string };

const MISSING_TABLE = new Set(["42P01", "PGRST205"]);
const nowIso = () => new Date().toISOString();

/** What opens when the push is tapped: the link, plus which notification it was. */
function pushUrl(n: { id: string; link: string | null }) {
  const link = n.link || "/notifications";
  return `${link}${link.includes("?") ? "&" : "?"}n=${n.id}`;
}

function pushPayload(n: NotificationRow, tag?: string) {
  return { title: n.title, body: n.body, url: pushUrl(n), tag: tag ?? `${n.type}-${n.id}`, kind: n.type, id: n.id };
}

async function loadPrefs(db: SupabaseClient, farmerId: string): Promise<NotificationPrefs> {
  const { data } = await db.from("notification_preferences").select("*").eq("farmer_id", farmerId).maybeSingle();
  return prefsFromRow(data as Record<string, unknown> | null);
}

/**
 * One push to one device, with the delivery row updated to match: sent,
 * queued for a retry, failed, or the device forgotten.
 */
async function attemptPush(db: SupabaseClient, deliveryId: string, attemptsBefore: number, sub: Sub, n: NotificationRow, keys: VapidKeys, tag?: string) {
  const r = await sendPush(sub, pushPayload(n, tag), keys, {
    urgency: n.priority === "high" ? "high" : "normal",
    topic: tag,
    ttl: n.type === "weekly_report" ? 3 * 86_400 : 86_400,
  });
  const attempts = attemptsBefore + 1;
  const step = pushRetryStep(r, attempts, new Date());
  await db
    .from("notification_deliveries")
    .update({
      status: step.status,
      attempts,
      error: step.error,
      next_attempt_at: step.nextAttemptAt?.toISOString() ?? null,
      sent_at: step.status === "sent" ? nowIso() : null,
      updated_at: nowIso(),
    })
    .eq("id", deliveryId);
  if (step.deleteSubscription) {
    await db.from("push_subscriptions").delete().eq("id", sub.id);
  } else if (step.status === "sent") {
    await db.from("push_subscriptions").update({ last_success_at: nowIso(), failures: 0 }).eq("id", sub.id);
  }
  return step.status === "sent";
}

async function attemptSms(db: SupabaseClient, deliveryId: string, attemptsBefore: number, farmerId: string, n: NotificationRow) {
  const provider = smsProvider();
  const { data: farmer } = await db.from("farmers").select("phone_number").eq("id", farmerId).maybeSingle();
  const to = ugandaNumber(farmer?.phone_number as string | null);
  const attempts = attemptsBefore + 1;
  if (!provider || !to) {
    await db.from("notification_deliveries").update({ status: "failed", attempts, error: provider ? "no Ugandan phone number" : "SMS is off", updated_at: nowIso() }).eq("id", deliveryId);
    return false;
  }
  // When replies are set up (sms-reply), alerts end with how to answer: 1 = right, 2 = wrong.
  const replies = typeof Deno !== "undefined" && !!Deno.env.get("SMS_REPLY_KEY");
  const r = await provider.send(to, n.type === "alert" && replies ? smsAlertText(n.title, n.body) : smsText(n.title, n.body));
  const step = pushRetryStep({ ok: r.ok, status: r.status, gone: false }, attempts, new Date());
  await db
    .from("notification_deliveries")
    .update({ status: step.status, attempts, error: r.error ?? step.error, next_attempt_at: step.nextAttemptAt?.toISOString() ?? null, sent_at: r.ok ? nowIso() : null, updated_at: nowIso() })
    .eq("id", deliveryId);
  return r.ok;
}

/** Saves the notification, then sends it the way the farmer chose. Never throws. */
export async function createNotification(db: SupabaseClient, input: NewNotification): Promise<CreateResult> {
  try {
    const { data, error } = await db
      .from("notifications")
      .upsert(
        {
          farmer_id: input.farmerId,
          type: input.type,
          title: input.title.slice(0, 160),
          body: input.body.slice(0, 1000),
          link: input.link,
          priority: input.priority,
          dedupe_key: input.dedupeKey,
          field_id: input.fieldId ?? null,
          anomaly_id: input.anomalyId ?? null,
          weed_advisory_id: input.weedAdvisoryId ?? null,
        },
        { onConflict: "farmer_id,dedupe_key", ignoreDuplicates: true },
      )
      .select("id, type, title, body, link, priority, farmer_id");
    if (error) {
      // patch_016 not run yet: send the push the old way, without history.
      if (MISSING_TABLE.has(error.code ?? "")) return await legacyPush(db, input);
      return { status: "failed", pushed: 0, queued: 0, error: error.message };
    }
    const row = (data as NotificationRow[] | null)?.[0];
    if (!row) return { status: "duplicate", pushed: 0, queued: 0 };

    const [prefs, { data: subs }] = await Promise.all([
      loadPrefs(db, input.farmerId),
      db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("farmer_id", input.farmerId),
    ]);
    const devices = (subs ?? []) as Sub[];
    const keys = vapidKeys();
    const plan = planChannels(input.type, input.priority, prefs, new Date(), {
      push: devices.length > 0 && keys !== null,
      email: false, // not set up: see docs/notifications.md
      sms: smsProvider() !== null,
    });

    let pushed = 0;
    let queued = 0;
    const base = { notification_id: row.id, farmer_id: input.farmerId };
    for (const p of plan) {
      if (p.channel === "in_app") {
        await db.from("notification_deliveries").insert({ ...base, channel: "in_app", status: "sent", attempts: 1, sent_at: nowIso() });
        continue;
      }
      if (p.channel === "email") continue; // not offered yet
      if (p.channel === "sms" && p.action === "skip" && !p.reason?.includes("not set up")) continue;
      if (p.action === "skip") {
        await db.from("notification_deliveries").insert({ ...base, channel: p.channel, status: "skipped", error: p.reason ?? null });
        continue;
      }
      const targets = p.channel === "push" ? devices : [null];
      for (const sub of targets) {
        const { data: d } = await db
          .from("notification_deliveries")
          .insert({
            ...base,
            channel: p.channel,
            status: "queued",
            subscription_id: sub?.id ?? null,
            next_attempt_at: (p.notBefore ?? new Date()).toISOString(),
            error: p.action === "queue" ? p.reason ?? null : null,
          })
          .select("id")
          .single();
        if (!d) continue;
        if (p.action === "queue") {
          queued++;
          continue;
        }
        const ok = p.channel === "push" ? await attemptPush(db, d.id, 0, sub!, row, keys!, input.tag) : await attemptSms(db, d.id, 0, input.farmerId, row);
        if (ok && p.channel === "push") pushed++;
      }
    }
    return { status: "created", id: row.id, pushed, queued };
  } catch (err) {
    console.warn("notification failed:", (err as Error).message);
    return { status: "failed", pushed: 0, queued: 0, error: (err as Error).message };
  }
}

/**
 * Sends what is due: pushes that waited for quiet hours, and retries.
 * Called every 15 minutes (notify function, kind "dispatch").
 */
export async function dispatchDue(db: SupabaseClient, limit = 200): Promise<{ due: number; sent: number; rescheduled: number; failed: number }> {
  const { data, error } = await db
    .from("notification_deliveries")
    .select("id, channel, attempts, farmer_id, subscription_id, notifications(id, type, title, body, link, priority, farmer_id, archived_at), push_subscriptions(id, endpoint, p256dh, auth)")
    .eq("status", "queued")
    .lte("next_attempt_at", nowIso())
    .order("next_attempt_at", { ascending: true })
    .limit(limit);
  if (error) {
    if (MISSING_TABLE.has(error.code ?? "")) return { due: 0, sent: 0, rescheduled: 0, failed: 0 };
    throw new Error(error.message);
  }
  const keys = vapidKeys();
  const prefsCache = new Map<string, NotificationPrefs>();
  let sent = 0;
  let rescheduled = 0;
  let failed = 0;
  for (const d of (data ?? []) as unknown as {
    id: string;
    channel: "push" | "sms";
    attempts: number;
    farmer_id: string;
    notifications: (NotificationRow & { archived_at: string | null }) | null;
    push_subscriptions: Sub | null;
  }[]) {
    const n = d.notifications;
    const fail = async (why: string) => {
      failed++;
      await db.from("notification_deliveries").update({ status: "failed", error: why, updated_at: nowIso() }).eq("id", d.id);
    };
    if (!n || n.archived_at) {
      await fail("notification archived");
      continue;
    }
    // Still quiet (for example a retry that fell at night)? Wait again, without using up a try.
    if (!prefsCache.has(d.farmer_id)) prefsCache.set(d.farmer_id, await loadPrefs(db, d.farmer_id));
    const prefs = prefsCache.get(d.farmer_id)!;
    const now = new Date();
    if (n.type !== "system" && inQuietHours(now, prefs) && !(n.priority === "high" && prefs.allowUrgentInQuiet)) {
      rescheduled++;
      await db.from("notification_deliveries").update({ next_attempt_at: quietEndsAt(now, prefs).toISOString(), updated_at: nowIso() }).eq("id", d.id);
      continue;
    }
    if (d.channel === "push") {
      if (!keys) {
        await fail("push is not set up on the server");
        continue;
      }
      if (!d.push_subscriptions) {
        await fail("device removed");
        continue;
      }
      if (await attemptPush(db, d.id, d.attempts, d.push_subscriptions, n, keys)) sent++;
    } else if (d.channel === "sms") {
      if (await attemptSms(db, d.id, d.attempts, d.farmer_id, n)) sent++;
    } else {
      await fail("channel not supported");
    }
  }
  return { due: (data ?? []).length, sent, rescheduled, failed };
}

/** Before patch_016: push straight to the farmer's devices, as Growell did before. */
async function legacyPush(db: SupabaseClient, input: NewNotification): Promise<CreateResult> {
  const keys = vapidKeys();
  if (!keys) return { status: "created", pushed: 0, queued: 0 };
  const { data: prefs } = await db.from("farmers").select("notify_alerts, notify_weekly").eq("id", input.farmerId).maybeSingle();
  if ((input.type === "alert" || input.type === "advisory") && prefs?.notify_alerts === false) return { status: "created", pushed: 0, queued: 0 };
  if (input.type === "weekly_report" && prefs?.notify_weekly === false) return { status: "created", pushed: 0, queued: 0 };
  if (input.priority === "low" || input.type === "new_image") return { status: "created", pushed: 0, queued: 0 };
  const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("farmer_id", input.farmerId);
  let pushed = 0;
  for (const s of (subs ?? []) as Sub[]) {
    const r = await sendPush(s, { title: input.title, body: input.body, url: input.link, tag: input.tag, kind: input.type }, keys, {
      urgency: input.priority === "high" ? "high" : "normal",
      topic: input.tag,
    });
    if (r.ok) pushed++;
    else if (r.gone) await db.from("push_subscriptions").delete().eq("id", s.id);
  }
  return { status: "created", pushed, queued: 0 };
}
