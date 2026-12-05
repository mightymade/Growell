// The rules for who gets told what, how and when. Pure code with no
// imports, so the server (Deno), the tests (Node) and the app can share it.
//
// - Types and priorities of notifications.
// - Each farmer's choices: which channels for which type, and quiet hours.
// - planChannels(): for one notification, which channels send now, which
//   wait until quiet hours end, and which are skipped (and why).
// - pushRetryStep(): what to do after a push attempt (sent, retry later,
//   give up, or forget the device).

export const NOTIFICATION_TYPES = [
  "alert",
  "advisory",
  "weekly_report",
  "new_image",
  "harvest_reminder",
  "planting_reminder",
  "account",
  "system",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const CHANNELS = ["push", "in_app", "email", "sms"] as const;
export type Channel = (typeof CHANNELS)[number];

export type Priority = "high" | "normal" | "low";

/** How each type reads in Settings. */
export const TYPE_LABEL: Record<NotificationType, { label: string; note: string }> = {
  alert: { label: "Drops in crop health", note: "When the satellite spots a field doing worse than usual." },
  advisory: { label: "Things worth a look", note: "For example, a field that may have weeds." },
  weekly_report: { label: "Weekly field report", note: "Monday mornings: how each field is doing." },
  new_image: { label: "New satellite images", note: "When a new clear picture of a field arrives." },
  harvest_reminder: { label: "Harvest reminders", note: "About 2 weeks before a crop's usual harvest." },
  planting_reminder: { label: "Planting season", note: "When the next planting season is about to start where your fields are." },
  account: { label: "Account", note: "Changes to your account and sign-ins." },
  system: { label: "Growell messages", note: "Test messages and news about the app." },
};

export type NotificationPrefs = {
  /** Per type, per channel. Missing values fall back to DEFAULT_CHANNELS. */
  channels: Partial<Record<NotificationType, Partial<Record<Channel, boolean>>>>;
  /** "HH:MM" in the farmer's time zone. Start after end means it runs past midnight. */
  quietStart: string;
  quietEnd: string;
  /** Let high-priority alerts through during quiet hours. */
  allowUrgentInQuiet: boolean;
  timezone: string;
  /** English for now; Luganda ("lg") later. */
  language: "en" | "lg";
};

/** On unless the farmer turns it off. New satellite images are many, so they stay in the app unless asked for. */
export const DEFAULT_CHANNELS: Record<NotificationType, Record<Channel, boolean>> = {
  alert: { push: true, in_app: true, email: false, sms: false },
  advisory: { push: true, in_app: true, email: false, sms: false },
  weekly_report: { push: true, in_app: true, email: false, sms: false },
  new_image: { push: false, in_app: true, email: false, sms: false },
  harvest_reminder: { push: true, in_app: true, email: false, sms: false },
  planting_reminder: { push: true, in_app: true, email: false, sms: false },
  account: { push: true, in_app: true, email: false, sms: false },
  system: { push: true, in_app: true, email: false, sms: false },
};

export const DEFAULT_PREFS: NotificationPrefs = {
  channels: {},
  quietStart: "21:00",
  quietEnd: "07:00",
  allowUrgentInQuiet: true,
  timezone: "Africa/Kampala",
  language: "en",
};

export function channelOn(prefs: NotificationPrefs, type: NotificationType, channel: Channel): boolean {
  if (channel === "in_app") return true; // history is always kept
  return prefs.channels[type]?.[channel] ?? DEFAULT_CHANNELS[type][channel];
}

// ---- Quiet hours ------------------------------------------------------------

/** "21:30" -> 1290. Bad input gives null. */
export function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Minutes since local midnight in a time zone (Africa/Kampala by default). */
export function localMinutes(now: Date, timezone = "Africa/Kampala"): number {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  }
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return (h % 24) * 60 + m;
}

/** Today's date ("YYYY-MM-DD") in a time zone. */
export function localDate(now: Date, timezone = "Africa/Kampala"): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  }
}

/** Is it quiet time now? Handles quiet hours that run past midnight. */
export function inQuietHours(now: Date, prefs: Pick<NotificationPrefs, "quietStart" | "quietEnd" | "timezone">): boolean {
  const start = toMinutes(prefs.quietStart);
  const end = toMinutes(prefs.quietEnd);
  if (start === null || end === null || start === end) return false; // no quiet hours
  const t = localMinutes(now, prefs.timezone);
  return start < end ? t >= start && t < end : t >= start || t < end;
}

/** When the current quiet hours end (the next time it is quietEnd locally). */
export function quietEndsAt(now: Date, prefs: Pick<NotificationPrefs, "quietEnd" | "timezone">): Date {
  const end = toMinutes(prefs.quietEnd) ?? 7 * 60;
  const t = localMinutes(now, prefs.timezone);
  const wait = (end - t + 1440) % 1440 || 1440;
  const out = new Date(now.getTime() + wait * 60_000);
  out.setUTCSeconds(0, 0);
  return out;
}

// ---- Which channels, now or later ---------------------------------------------

export type ChannelPlan = {
  channel: Channel;
  action: "send" | "queue" | "skip";
  /** For "queue": not before this time. */
  notBefore?: Date;
  /** For "skip" and "queue": why, in plain words (saved with the delivery). */
  reason?: string;
};

/** What this server can send on right now. */
export type Available = { push: boolean; email: boolean; sms: boolean };

export function planChannels(
  type: NotificationType,
  priority: Priority,
  prefs: NotificationPrefs,
  now: Date,
  available: Available,
): ChannelPlan[] {
  const quiet = inQuietHours(now, prefs);
  const urgentPasses = priority === "high" && prefs.allowUrgentInQuiet;
  // A test message is sent because the farmer just pressed the button.
  const ignoresQuiet = type === "system";
  return CHANNELS.map((channel): ChannelPlan => {
    if (channel === "in_app") return { channel, action: "send" };
    if (!channelOn(prefs, type, channel)) return { channel, action: "skip", reason: "turned off in settings" };
    if (priority === "low") return { channel, action: "skip", reason: "low priority: in the app only" };
    if (!available[channel]) return { channel, action: "skip", reason: channel === "push" ? "no device has notifications on" : `${channel} is not set up` };
    if (quiet && !urgentPasses && !ignoresQuiet) return { channel, action: "queue", notBefore: quietEndsAt(now, prefs), reason: "quiet hours" };
    return { channel, action: "send" };
  });
}

// ---- Push: retry or give up ------------------------------------------------------

/** Total tries for one push: the first, then up to 3 retries. */
export const MAX_PUSH_ATTEMPTS = 4;
/** Wait before retry 1, 2 and 3, in minutes. */
export const RETRY_AFTER_MIN = [5, 30, 120];

export type PushOutcome = { ok: boolean; status: number; gone: boolean };
export type RetryStep = {
  status: "sent" | "queued" | "failed";
  nextAttemptAt: Date | null;
  /** The browser unsubscribed or the app was removed (404 or 410). */
  deleteSubscription: boolean;
  error: string | null;
};

/** After a push attempt (attempts = how many tries so far, this one included). */
export function pushRetryStep(r: PushOutcome, attempts: number, now: Date): RetryStep {
  if (r.ok) return { status: "sent", nextAttemptAt: null, deleteSubscription: false, error: null };
  if (r.gone) return { status: "failed", nextAttemptAt: null, deleteSubscription: true, error: `device gone (${r.status})` };
  // Network errors (0), too many requests and server errors may pass later.
  const retryable = r.status === 0 || r.status === 429 || r.status >= 500;
  if (!retryable) return { status: "failed", nextAttemptAt: null, deleteSubscription: false, error: `push refused (${r.status})` };
  if (attempts >= MAX_PUSH_ATTEMPTS) return { status: "failed", nextAttemptAt: null, deleteSubscription: false, error: `gave up after ${attempts} tries (${r.status})` };
  const wait = RETRY_AFTER_MIN[Math.min(attempts - 1, RETRY_AFTER_MIN.length - 1)];
  return { status: "queued", nextAttemptAt: new Date(now.getTime() + wait * 60_000), deleteSubscription: false, error: `try ${attempts} failed (${r.status})` };
}

// ---- Preferences from the database ----------------------------------------------

/** Turns a notification_preferences row (or nothing) into prefs with defaults. */
export function prefsFromRow(row: Record<string, unknown> | null | undefined): NotificationPrefs {
  if (!row) return { ...DEFAULT_PREFS };
  const hhmm = (v: unknown, d: string) => (typeof v === "string" && toMinutes(v.slice(0, 5)) !== null ? v.slice(0, 5) : d);
  return {
    channels: (row.channels && typeof row.channels === "object" ? row.channels : {}) as NotificationPrefs["channels"],
    quietStart: hhmm(row.quiet_start, DEFAULT_PREFS.quietStart),
    quietEnd: hhmm(row.quiet_end, DEFAULT_PREFS.quietEnd),
    allowUrgentInQuiet: row.allow_urgent_in_quiet === undefined ? true : Boolean(row.allow_urgent_in_quiet),
    timezone: typeof row.timezone === "string" && row.timezone ? row.timezone : DEFAULT_PREFS.timezone,
    language: row.language === "lg" ? "lg" : "en",
  };
}
