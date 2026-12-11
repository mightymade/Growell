import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import {
  fetchNotifyPrefs,
  pushState,
  saveNotifyPrefs,
  sendTestPush,
  turnOffPush,
  turnOnPush,
  type NotifyPrefs,
  type PushState,
} from "../lib/push";
import { fetchPrefs, savePrefs } from "../lib/api/notifications";
import { NOTIFICATION_TYPES, TYPE_LABEL, channelOn, type NotificationPrefs, type NotificationType } from "../../supabase/functions/_shared/notifyRules";
import { BusyLabel } from "./Busy";
import { SMS_ON } from "../lib/features";
import { ugandaNumber } from "../../supabase/functions/_shared/phone";
import { useFarmerProfile } from "../hooks/useFarmerProfile";
import { Link } from "react-router-dom";
import { CheckIcon } from "./icons";

const btn =
  "inline-flex h-12 w-full items-center justify-center rounded-full md:rounded-lg border border-canopy-900/12 px-4 text-base font-medium text-ink transition-colors hover:bg-parchment active:bg-parchment disabled:opacity-50 dark:border-white/15 dark:text-parchment dark:hover:bg-white/5 md:h-10 md:w-auto md:text-sm";
const primary =
  "inline-flex h-12 w-full items-center justify-center rounded-full md:rounded-lg bg-growth-600 px-4 text-base font-semibold text-white transition-colors hover:bg-growth-700 disabled:opacity-50 md:h-10 md:w-auto md:text-sm";
const select =
  "h-12 rounded-lg border border-line bg-white px-3 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-growth-600 disabled:opacity-50 dark:border-white/15 dark:bg-night-950 dark:text-parchment md:h-10 md:text-sm";

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

/** Where to find the notification setting in the browser the farmer is using. */
function blockedHelp(): string {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "In Edge: click the lock next to the web address, then Permissions for this site, and set Notifications to Allow.";
  if (/Firefox\//.test(ua)) return "In Firefox: click the lock next to the web address, find Send notifications (Blocked), click the X to clear it, then reload and turn them on here.";
  if (/Android/.test(ua) && /Chrome\//.test(ua)) return "In Chrome on Android: tap the lock or settings icon next to the web address, tap Permissions, then Notifications, and choose Allow.";
  if (/Chrome\//.test(ua)) return "In Chrome: click the icon next to the web address, find Notifications, and choose Allow. Then reload this page.";
  if (/Safari\//.test(ua)) return "In Safari on a Mac: open Safari, then Settings, then Websites, then Notifications, find Growell and choose Allow.";
  return "Open this browser's site settings for Growell, find Notifications, and choose Allow. Then come back here.";
}

/**
 * Settings, Notifications:
 * - this device's notifications (on, off, blocked, with help for each browser state) and a test;
 * - a grid of what to be told about against how (push, in the app, text, email);
 * - quiet hours (Kampala time) and language.
 * Before patch_016 only the two old switches are shown.
 */
export default function NotificationSettings() {
  const [state, setState] = useState<PushState | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [legacy, setLegacy] = useState<NotifyPrefs | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const { profile } = useFarmerProfile();
  const smsTo = ugandaNumber(profile?.phone_number);

  useEffect(() => {
    pushState().then(setState);
    fetchPrefs()
      .then(async ({ prefs: p, missing }) => {
        if (!missing) return setPrefs(p);
        const { data } = await supabase.auth.getSession();
        const id = data.session?.user.id ?? null;
        setUserId(id);
        if (id) setLegacy(await fetchNotifyPrefs(id));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load your settings."));
  }, []);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(t);
  }, [saved]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function update(next: NotificationPrefs) {
    const before = prefs;
    setPrefs(next);
    setError(null);
    try {
      await savePrefs(next);
      setSaved(true);
    } catch (err) {
      setPrefs(before);
      setError(err instanceof Error ? err.message : "Couldn't save that setting.");
    }
  }

  const toggle = (type: NotificationType, channel: "push" | "sms") => {
    if (!prefs) return;
    const on = channelOn(prefs, type, channel);
    update({ ...prefs, channels: { ...prefs.channels, [type]: { ...prefs.channels[type], [channel]: !on } } });
  };
  const togglePush = (type: NotificationType) => toggle(type, "push");

  async function toggleLegacy(key: keyof NotifyPrefs) {
    if (!userId || !legacy) return;
    const next = { ...legacy, [key]: !legacy[key] };
    setLegacy(next);
    try {
      await saveNotifyPrefs(userId, { [key]: next[key] });
    } catch (err) {
      setLegacy(legacy);
      setError(err instanceof Error ? err.message : "Couldn't save that setting.");
    }
  }

  const quietOff = prefs ? prefs.quietStart === prefs.quietEnd : false;

  return (
    <div className="space-y-8">
      {/* This device */}
      <section aria-labelledby="ns-device" className="flex flex-wrap items-center justify-between gap-4 border-b border-canopy-900/5 pb-8 dark:border-white/5">
        <div className="max-w-lg">
          <h3 id="ns-device" className="text-base font-semibold text-ink dark:text-parchment md:text-sm">
            Notifications on this device
          </h3>
          <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65" aria-live="polite">
            {state === null && "Checking…"}
            {state === "on" && "On. Messages appear in this device's notification bar, even when Growell is closed."}
            {state === "off" && "Off. Turn on to get messages in this device's notification bar, even when Growell is closed."}
            {state === "blocked" && `Blocked in this browser's settings. ${blockedHelp()}`}
            {state === "unsupported" && "This browser can't show notifications. Try Chrome, Edge, Firefox or Safari. You will still see everything in Growell's notification history."}
            {state === "ios-needs-install" &&
              "On iPhone and iPad, first add Growell to your Home Screen: tap the Share button, then Add to Home Screen. Open Growell from the new icon, then turn notifications on here."}
          </p>
        </div>
        {state === "off" && (
          <button type="button" className={primary} disabled={busy} onClick={() => run(async () => setState(await turnOnPush()))}>
            <BusyLabel busy={busy} label="Turn on" busyLabel="Turning on…" />
          </button>
        )}
        {state === "on" && (
          <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row">
            <button
              type="button"
              className={btn}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const n = await sendTestPush();
                  setNote(
                    n > 0
                      ? "Test sent. It should appear in a few seconds, and in your notification history."
                      : "No device received it. Check that push is on for Growell messages below, or turn notifications off and on again.",
                  );
                })
              }
            >
              Send me a test notification
            </button>
            <button type="button" className={btn} disabled={busy} onClick={() => run(async () => setState(await turnOffPush()))}>
              Turn off
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="w-full rounded-lg bg-laterite-50 px-3 py-2 text-sm text-laterite-700">
            {error}
          </p>
        )}
        {note && (
          <p role="status" className="w-full text-sm text-growth-700 dark:text-growth-500">
            {note}
          </p>
        )}
      </section>

      {prefs && (
        <>
          {/* What, and how */}
          <section aria-labelledby="ns-grid">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 id="ns-grid" className="text-base font-semibold text-ink dark:text-parchment md:text-sm">
                What to tell me about, and how
              </h3>
              <span role="status" className={`text-xs font-medium text-growth-700 transition-opacity dark:text-growth-500 ${saved ? "opacity-100" : "opacity-0"}`}>
                Saved
              </span>
            </div>
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-canopy-900/5 text-xs text-ink/65 dark:border-white/5 dark:text-parchment/65">
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    Message
                  </th>
                  <th scope="col" className="w-16 px-1 py-2 text-center font-semibold">
                    Push
                  </th>
                  {/* With texts on, phones drop this always-on column to leave room for the names. */}
                  <th scope="col" className={`w-16 px-1 py-2 text-center font-semibold ${SMS_ON ? "hidden md:table-cell" : ""}`}>
                    In app
                  </th>
                  <th scope="col" className={`w-16 px-1 py-2 text-center font-semibold ${SMS_ON ? "" : "hidden md:table-cell"}`}>
                    Text (SMS)
                  </th>
                  <th scope="col" className="hidden w-16 px-1 py-2 text-center font-semibold md:table-cell">
                    Email
                  </th>
                </tr>
              </thead>
              <tbody>
                {NOTIFICATION_TYPES.map((type) => {
                  const t = TYPE_LABEL[type];
                  const on = channelOn(prefs, type, "push");
                  return (
                    <tr key={type} className="border-b border-canopy-900/5 last:border-0 dark:border-white/5">
                      <th scope="row" className="py-3 pr-3 font-normal">
                        <span className="block text-base font-semibold text-ink dark:text-parchment md:text-sm md:font-medium">{t.label}</span>
                        <span className="block text-sm text-ink/60 dark:text-parchment/60 md:text-xs">{t.note}</span>
                      </th>
                      <td className="px-1 py-3 text-center">
                        <Switch checked={on} onChange={() => togglePush(type)} label={`${t.label}: push notifications`} />
                      </td>
                      <td className={`px-1 py-3 text-center ${SMS_ON ? "hidden md:table-cell" : ""}`}>
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-growth-100 text-growth-700 dark:bg-white/10 dark:text-growth-500" title="Always kept in your history">
                          <CheckIcon size={14} />
                          <span className="sr-only">Always kept in your history</span>
                        </span>
                      </td>
                      <td className={`px-1 py-3 text-center ${SMS_ON ? "" : "hidden md:table-cell"}`}>
                        {SMS_ON ? (
                          <Switch
                            checked={!!smsTo && channelOn(prefs, type, "sms")}
                            disabled={!smsTo}
                            onChange={() => toggle(type, "sms")}
                            label={smsTo ? `${t.label}: text messages` : `${t.label}: text messages, add a phone number first`}
                          />
                        ) : (
                          <Switch checked={false} disabled onChange={() => undefined} label={`${t.label}: text message, not available yet`} />
                        )}
                      </td>
                      <td className="hidden px-1 py-3 text-center md:table-cell">
                        <Switch checked={false} disabled onChange={() => undefined} label={`${t.label}: email, not available yet`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-xs leading-5 text-ink/60 dark:text-parchment/60">
              Everything is always kept in your notification history. Push applies to every device you turned notifications on for.{" "}
              {SMS_ON ? "Email is not available yet." : "Text messages and email are not available yet."}
            </p>
            {SMS_ON && (
              <p className="mt-2 text-xs leading-5 text-ink/60 dark:text-parchment/60" data-testid="sms-note">
                {smsTo ? (
                  <>
                    Texts go to {smsTo}. To answer an alert by text, reply 1 if it was right or 2 if it was wrong. Reply STOP to end all texts. A reply costs
                    the same as a normal text.
                  </>
                ) : (
                  <>
                    To get text messages, add a Ugandan phone number in{" "}
                    <Link to="/settings/profile" className="font-medium text-growth-700 underline dark:text-growth-500">
                      your profile
                    </Link>
                    .
                  </>
                )}
              </p>
            )}
          </section>

          {/* Quiet hours */}
          <section aria-labelledby="ns-quiet" className="border-t border-canopy-900/5 pt-8 dark:border-white/5">
            <h3 id="ns-quiet" className="text-base font-semibold text-ink dark:text-parchment md:text-sm">
              Quiet hours
            </h3>
            <p className="mt-1 max-w-lg text-sm text-ink/65 dark:text-parchment/65">
              No push notifications at night. Anything that arrives waits until the morning. Times are Uganda time.
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm font-medium text-ink dark:text-parchment">
                From
                <select
                  className={select}
                  value={quietOff ? "off" : prefs.quietStart}
                  onChange={(e) =>
                    update(e.target.value === "off" ? { ...prefs, quietStart: "00:00", quietEnd: "00:00" } : { ...prefs, quietStart: e.target.value, quietEnd: quietOff ? "07:00" : prefs.quietEnd })
                  }
                >
                  <option value="off">No quiet hours</option>
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium text-ink dark:text-parchment">
                Until
                <select className={select} disabled={quietOff} value={prefs.quietEnd} onChange={(e) => update({ ...prefs, quietEnd: e.target.value })}>
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="mt-4 flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-lg py-2">
              <span>
                <span className="block text-base font-semibold text-ink dark:text-parchment md:text-sm md:font-normal">Let urgent alerts through</span>
                <span className="block text-sm text-ink/60 dark:text-parchment/60 md:text-xs">A big drop in crop health still reaches you during quiet hours.</span>
              </span>
              <Switch checked={prefs.allowUrgentInQuiet} disabled={quietOff} onChange={() => update({ ...prefs, allowUrgentInQuiet: !prefs.allowUrgentInQuiet })} />
            </label>
          </section>

          {/* Language */}
          <section aria-labelledby="ns-lang" className="border-t border-canopy-900/5 pt-8 dark:border-white/5">
            <label id="ns-lang" className="flex flex-col gap-1 text-base font-semibold text-ink dark:text-parchment md:text-sm">
              Language of messages
              <select className={`${select} max-w-xs font-normal`} value={prefs.language} onChange={(e) => update({ ...prefs, language: e.target.value === "lg" ? "lg" : "en" })}>
                <option value="en">English</option>
                <option value="lg" disabled>
                  Luganda (coming later)
                </option>
              </select>
            </label>
          </section>
        </>
      )}

      {legacy && (
        <fieldset className="space-y-1">
          <legend className="mb-2 text-sm font-medium text-ink dark:text-parchment">What to tell me about</legend>
          {(
            [
              ["notify_alerts", "Problems with my crops", "When the satellite spots a drop in a field's health."],
              ["notify_weekly", "Weekly field report", "Every Monday morning: how each field is doing, and any alerts waiting."],
            ] as const
          ).map(([key, label, sub]) => (
            <label key={key} className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-lg py-2">
              <span>
                <span className="block text-base font-semibold text-ink dark:text-parchment md:text-sm md:font-normal">{label}</span>
                <span className="block text-sm text-ink/60 dark:text-parchment/60 md:text-xs">{sub}</span>
              </span>
              <Switch checked={legacy[key]} onChange={() => toggleLegacy(key)} />
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

/** An on/off switch. Inside a label it takes the label's text; on its own it needs `label`. */
function Switch({ checked, onChange, disabled = false, label }: { checked: boolean; onChange: () => void; disabled?: boolean; label?: string }) {
  return (
    <span className="relative inline-flex">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={onChange} aria-label={label} className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
      <span
        aria-hidden
        className={`pointer-events-none relative inline-block h-8 w-[52px] shrink-0 rounded-full transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-growth-500 peer-disabled:opacity-40 md:h-6 md:w-11 ${
          checked ? "bg-growth-600" : "bg-canopy-900/20 dark:bg-white/20"
        }`}
      >
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all md:top-0.5 md:h-5 md:w-5 ${checked ? "left-[24px] md:left-[22px]" : "left-1 md:left-0.5"}`} />
      </span>
    </span>
  );
}
