// Phone numbers. Plain code, no Deno: used by the app (Settings) and the server.

/** Ugandan numbers in the form the providers want: +2567XXXXXXXX. Null if it does not look like one. */
export function ugandaNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "256" + d.slice(1);
  if (!/^256[37]\d{8}$/.test(d)) return null;
  return "+" + d;
}
