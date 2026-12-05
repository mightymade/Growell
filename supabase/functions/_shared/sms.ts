// Text messages (SMS), for farmers on basic phones. OFF until you turn it on:
// it costs money per message.
//
// To turn it on later (ask first, see docs/notifications.md):
//   supabase secrets set SMS_ENABLED=true AT_USERNAME=... AT_API_KEY=... [AT_SENDER_ID=...]
// Africa's Talking (https://africastalking.com) supports all Ugandan networks.
// Another provider only needs a new SmsProvider below.

export type SmsResult = { ok: boolean; status: number; error?: string };

export interface SmsProvider {
  name: string;
  send(to: string, text: string): Promise<SmsResult>;
}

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

/** One SMS is 160 characters. Longer messages cost more, so they are cut. */
export function smsText(title: string, body: string): string {
  const t = `Growell: ${title}. ${body}`.replace(/\s+/g, " ").trim();
  return t.length <= 160 ? t : t.slice(0, 157).trimEnd() + "...";
}

class AfricasTalking implements SmsProvider {
  name = "africastalking";
  constructor(private username: string, private apiKey: string, private from?: string) {}

  async send(to: string, text: string): Promise<SmsResult> {
    const host = this.username === "sandbox" ? "api.sandbox.africastalking.com" : "api.africastalking.com";
    const form = new URLSearchParams({ username: this.username, to, message: text });
    if (this.from) form.set("from", this.from);
    try {
      const res = await fetch(`https://${host}/version1/messaging`, {
        method: "POST",
        headers: { apiKey: this.apiKey, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
      });
      if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}` };
      const data = await res.json().catch(() => null);
      const recipient = data?.SMSMessageData?.Recipients?.[0];
      const ok = recipient?.statusCode === 100 || recipient?.statusCode === 101 || recipient?.status === "Success";
      return ok ? { ok: true, status: res.status } : { ok: false, status: 400, error: recipient?.status ?? "not accepted" };
    } catch (err) {
      return { ok: false, status: 0, error: (err as Error).message };
    }
  }
}

/** The configured provider, or null when SMS is off. */
export function smsProvider(): SmsProvider | null {
  const env = (k: string) => (typeof Deno !== "undefined" ? Deno.env.get(k) : undefined);
  if (env("SMS_ENABLED") !== "true") return null;
  const user = env("AT_USERNAME");
  const key = env("AT_API_KEY");
  if (!user || !key) return null;
  return new AfricasTalking(user, key, env("AT_SENDER_ID") || undefined);
}
