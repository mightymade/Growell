import { useCallback, useSyncExternalStore } from "react";
import { useFarmerProfile } from "./useFarmerProfile";

/**
 * One-time tips for new users. Each tip has an id; once the farmer taps
 * "Got it" it never shows again for that account on this device. The list
 * lives in localStorage (best effort: if storage is blocked, tips simply
 * show until dismissed in this visit). Settings can bring them all back.
 */
const listeners = new Set<() => void>();
const memory = new Map<string, string[]>();

function keyFor(userId: string) {
  return `growell:tips:${userId}`;
}
function read(userId: string): string[] {
  if (memory.has(userId)) return memory.get(userId)!;
  let ids: string[] = [];
  try {
    ids = JSON.parse(localStorage.getItem(keyFor(userId)) ?? "[]");
    if (!Array.isArray(ids)) ids = [];
  } catch {
    ids = [];
  }
  memory.set(userId, ids);
  return ids;
}
function write(userId: string, ids: string[]) {
  memory.set(userId, ids);
  try {
    if (ids.length) localStorage.setItem(keyFor(userId), JSON.stringify(ids));
    else localStorage.removeItem(keyFor(userId));
  } catch {
    /* storage blocked: kept in memory for this visit */
  }
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Whether a tip should show, and how to dismiss it. Hidden until the account is known. */
export function useTip(id: string) {
  const { profile } = useFarmerProfile();
  const uid = profile?.id ?? null;
  const seen = useSyncExternalStore(subscribe, () => (uid ? read(uid).includes(id) : true));
  const dismiss = useCallback(() => {
    if (uid && !read(uid).includes(id)) write(uid, [...read(uid), id]);
  }, [uid, id]);
  return { show: !seen, dismiss };
}

/** Settings: how many tips were dismissed, and a way to show them all again. */
export function useTipsReset() {
  const { profile } = useFarmerProfile();
  const uid = profile?.id ?? null;
  const count = useSyncExternalStore(subscribe, () => (uid ? read(uid).length : 0));
  const reset = useCallback(() => {
    if (uid) write(uid, []);
  }, [uid]);
  return { dismissedCount: count, reset };
}
