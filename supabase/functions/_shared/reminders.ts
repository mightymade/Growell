// Harvest and planting reminders (Part E). Pure code: the daily job decides
// who gets one, the tests check the dates. The dedupe key makes sure each
// reminder is sent once, however many days the job sees it.
import { nextPhase, zoneFor, type Zone } from "./seasons.ts";

const DAY = 86_400_000;

export type Reminder = { dedupeKey: string; title: string; body: string; link: string; fieldId: string | null };

/** "YYYY-MM-DD" to a Date at midnight UTC. */
const day = (s: string) => Date.parse(s.slice(0, 10) + "T00:00:00Z");

/** Sent once per planting, when the usual harvest is 10 to 17 days away. */
export function harvestReminder(
  field: { id: string; field_name: string; planted_date: string | null },
  crop: { name: string; days: number; perennial?: boolean } | null,
  today: string,
): Reminder | null {
  if (!crop || crop.perennial || crop.days >= 365 || !field.planted_date) return null;
  const planted = day(field.planted_date);
  if (!Number.isFinite(planted)) return null;
  const harvest = planted + crop.days * DAY;
  const daysLeft = Math.round((harvest - day(today)) / DAY);
  if (daysLeft < 10 || daysLeft > 17) return null;
  const weeks = Math.round(daysLeft / 7);
  return {
    dedupeKey: `harvest:${field.id}:${field.planted_date}`,
    title: `Harvest is about ${weeks} weeks away`,
    body: `${field.field_name}: ${crop.name.toLowerCase()} planted on ${field.planted_date} is usually ready in about ${weeks} weeks. Get bags, drying space and labour ready.`,
    link: `/fields/${field.id}`,
    fieldId: field.id,
  };
}

/**
 * Sent once per season, 7 to 14 days before planting usually starts in the
 * farmer's area. Uganda's seasons differ by place: two rainy seasons in most
 * of the country, one long one in the north (see seasons.ts). Fields in
 * different zones get one reminder per zone.
 */
export function plantingReminders(centres: { lat: number; lon: number }[], today: string): Reminder[] {
  const [y, m, d] = today.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const zones = new Set<Zone>(centres.map((c) => zoneFor(c.lat, c.lon).zone).filter((z) => z !== "outside"));
  const out: Reminder[] = [];
  for (const zone of zones) {
    const next = nextPhase(zone, date);
    if (!next || next.phase.kind !== "plant" || next.inDays < 7 || next.inDays > 14) continue;
    const start = next.start.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
    const where = zone === "unimodal" ? "in the north, where there is one long rainy season" : "where your fields are";
    out.push({
      dedupeKey: `planting:${zone}:${next.start.getFullYear()}:${next.phase.season}`,
      title: "Your next planting season starts soon",
      body: `${next.phase.season} planting usually starts around ${start} ${where}. Get your land, seed and fertiliser ready, and plant once the rain is steady.`,
      link: "/home",
      fieldId: null,
    });
  }
  return out;
}
