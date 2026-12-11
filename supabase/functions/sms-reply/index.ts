// Replies to alert text messages (Africa's Talking "incoming messages" callback).
//
// The farmer replies 1 (right), 2 (wrong) or STOP. This saves the answer
// with record_sms_reply() (patch_019) and, if SMS sending is on, sends a
// one-line thank-you. It always answers the provider with 200 so the
// provider does not keep retrying; problems are in the function logs and
// the sms_inbound table.
//
// OFF until SMS_REPLY_KEY is set. Setup (docs/notifications.md):
//   supabase functions deploy sms-reply --no-verify-jwt
//   supabase secrets set SMS_REPLY_KEY=<a long random value>
//   In Africa's Talking: SMS, Inbox callback URL =
//     https://<project>.supabase.co/functions/v1/sms-reply?key=<the same value>

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { parseSmsReply, smsConfirmation } from "../_shared/smsReply.ts";
import { smsProvider, ugandaNumber } from "../_shared/sms.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

function sameKey(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const ok = (note: string) => new Response(note, { status: 200, headers: { "Content-Type": "text/plain" } });

Deno.serve(async (req) => {
  const secret = Deno.env.get("SMS_REPLY_KEY") ?? "";
  if (!secret) return new Response("SMS replies are off", { status: 503 });
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const url = new URL(req.url);
  if (!sameKey(url.searchParams.get("key") ?? "", secret)) return new Response("Forbidden", { status: 403 });

  // Africa's Talking posts a form: from, to, text, date, id, linkId.
  let form: URLSearchParams;
  try {
    const type = req.headers.get("content-type") ?? "";
    form = type.includes("json") ? new URLSearchParams(Object.entries(await req.json()).map(([k, v]) => [k, String(v)])) : new URLSearchParams(await req.text());
  } catch {
    return ok("unreadable");
  }
  const from = form.get("from") ?? "";
  const text = (form.get("text") ?? "").slice(0, 300);
  const kind = parseSmsReply(text);

  const { data, error } = await db.rpc("record_sms_reply", {
    p_from: from,
    p_text: text,
    p_kind: kind,
    p_provider_id: form.get("id") || null,
  });
  if (error) {
    console.error(`record_sms_reply failed: ${error.message}`);
    return ok("error");
  }
  const result = String(data);

  const reply = smsConfirmation(result);
  const provider = smsProvider();
  const to = ugandaNumber(from);
  if (reply && provider && to) {
    const r = await provider.send(to, reply);
    if (!r.ok) console.warn(`thank-you SMS failed: ${r.error}`);
  }
  return ok(result);
});
