// Answers to alerts by text message, for farmers on basic phones.
//
// An alert SMS ends with "Reply 1 if right, 2 if wrong." The reply comes
// back to the sms-reply function, which reads it with parseSmsReply() and
// saves it like an answer in the app (patch_019, record_sms_reply()).
//
// Kept deliberately small: only "right", "wrong" and "stop" are understood.
// A farmer who wants to say what really happened does it in the app.

export type SmsReplyKind = "yes" | "no" | "stop";

const YES = new Set(["1", "yes", "y", "yeah", "yep", "ok", "okay", "right", "correct", "true", "yee", "ye", "kituufu"]);
const NO = new Set(["2", "no", "n", "nope", "wrong", "false", "nedda", "si kituufu", "not right", "not correct"]);
const STOP = new Set(["stop", "unsubscribe", "end", "cancel", "quit", "stop all", "stop growell"]);

/** What a reply means, or null if it is not one of the known answers. */
export function parseSmsReply(raw: string | null | undefined): SmsReplyKind | null {
  if (!raw) return null;
  // Lower case, letters, digits and single spaces only: "1.", " YES! " and "Yes please" all work.
  const t = raw.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (STOP.has(t)) return "stop";
  if (YES.has(t)) return "yes";
  if (NO.has(t)) return "no";
  const first = t.split(" ")[0];
  if (first === "stop") return "stop";
  if (first === "1" || ["yes", "yee", "ok", "okay", "correct", "right"].includes(first)) return "yes";
  if (first === "2" || ["no", "nedda", "wrong"].includes(first)) return "no";
  return null;
}

export const REPLY_HINT = " Reply 1 if right, 2 if wrong.";

/** An alert as one SMS (160 characters) that ends with how to answer. */
export function smsAlertText(title: string, body: string): string {
  const head = `Growell: ${title}. ${body}`.replace(/\s+/g, " ").trim();
  const room = 160 - REPLY_HINT.length;
  const cut = head.length <= room ? head : head.slice(0, room - 3).trimEnd() + "...";
  return cut + REPLY_HINT;
}

/** The short text sent back after a reply. Null: send nothing. */
export function smsConfirmation(result: string): string | null {
  switch (result) {
    case "saved_yes":
      return "Growell: Thank you. We saved that the alert was right.";
    case "saved_no":
      return "Growell: Thank you. We saved that the alert was wrong. Open Growell to tell us what you found.";
    case "stopped":
      return "Growell: You will get no more text messages. You can turn them on again in Growell, Settings.";
    case "no_open_alert":
      return "Growell: You have no alert waiting for an answer.";
    case "not_understood":
      return "Growell: Reply 1 if the alert was right, 2 if it was wrong, or STOP for no more texts.";
    default:
      // Unknown or shared number, a repeat, or an error: say nothing (and spend nothing).
      return null;
  }
}
