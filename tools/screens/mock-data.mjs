// Fake data for the screen harness. Everything here is made up, but shaped
// like the real Supabase tables, so every screen renders with realistic
// Ugandan fields, readings, weather and alerts.

export const TODAY = new Date(Date.UTC(2026, 11, 5));
export const D = (n) => new Date(TODAY.getTime() - n * 86400000).toISOString().slice(0, 10);
export const UID = "11111111-1111-1111-1111-111111111111";
export const EMAIL = "sarah@growell.ug";

const poly = (lat, lon, s = 0.0012) => ({
  type: "Polygon",
  coordinates: [[[lon, lat], [lon + s * 1.3, lat + s * 0.2], [lon + s * 1.1, lat + s], [lon - s * 0.1, lat + s * 0.9], [lon, lat]]],
});

const BASE_FIELDS = [
  ["f1", "North plot", "Maize", "0.42", 0.3533, 32.7553, 70],
  ["f2", "River field", "Beans", "0.18", 0.3561, 32.7581, 40],
  ["f3", "Cassava strip", "Cassava", "0.25", 0.3502, 32.7521, 150],
  ["f4", "Coffee garden", "Coffee", "0.31", 0.3549, 32.7612, 400],
];

// Extra fields for the "many" scenario: long names, every kind of crop.
const MANY_EXTRA = [
  ["f5", "Grandmother's matooke plantation behind the church", "Banana", "1.20", 0.3581, 32.7501, 300],
  ["f6", "Sweet potato rows", "Sweet potatoes", "0.08", 0.3512, 32.7642, 60],
  ["f7", "Groundnuts by the road", "Groundnuts", "0.22", 0.3591, 32.7633, 30],
  ["f8", "Upper hill sorghum", "Sorghum", "0.65", 0.3472, 32.7571, 95],
  ["f9", "Tomatoes", "Tomatoes", "0.05", 0.3522, 32.7681, 50],
  ["f10", "School demonstration garden plot number two", "Maize", "0.12", 0.3601, 32.7541, 15],
  ["f11", "Sunflower block", "Sunflower", "2.40", 0.3452, 32.7611, 85],
  ["f12", "Irish potatoes", "Irish potatoes", "0.30", 0.3622, 32.7592, 100],
];

const field = ([id, name, crop, ha, lat, lon, planted]) => ({
  id, field_name: name, crop_type: crop, area_hectares: ha, boundary_coords: poly(lat, lon),
  planted_date: D(planted), created_at: D(Math.min(planted + 20, 200)), _planted: planted,
});

function ndviSeries(fid, plantedDays, drop = false, scale = 1) {
  const out = [];
  const n = Math.min(plantedDays, 200);
  for (let d = n; d >= 0; d -= 5) {
    const age = plantedDays - d;
    let v = 0.18 + 0.62 * (1 / (1 + Math.exp(-(age - 35) / 10)));
    if (drop && d < 12) v -= (0.16 * (12 - d)) / 12;
    v += 0.02 * Math.sin(d);
    out.push({ field_id: fid, capture_date: D(d), ndvi_value: String(+(v * scale).toFixed(3)), is_approximate: false, cloud_cover_pct: 5 });
  }
  return out;
}

function weather(fid) {
  const rows = [];
  for (let d = 0; d < 160; d++) {
    const rain = Math.max(0, +(6 * Math.sin(d / 5) + 3 - (d < 10 ? 8 : 0)).toFixed(1));
    rows.push({ field_id: fid, record_date: D(d), rainfall_mm: rain, temperature_c: +(24 + 3 * Math.sin(d / 7)).toFixed(1), humidity_pct: Math.round(68 + 10 * Math.sin(d / 9)) });
  }
  return rows;
}

// Ranked causes for the mock alerts, like the daily job saves them (Part C).
const REASONS = {
  drought: ["Only 3 mm of rain in 14 days. Usual here is about 41 mm.", "No good rain for 12 days.", "The satellite's moisture reading for the leaves is low."],
  excess_rainfall: ["Heavy rain: 78 mm in the last 7 days.", "Only part of the field dropped, which fits water standing in low spots."],
  pest_disease: ["The drop is in patches: about 30% of the field is clearly worse than the rest.", "Rain has been about normal, so the weather does not explain the drop."],
  nutrient: ["The red-edge reading is low for this greenness, which often means yellowing leaves."],
  natural_senescence: ["The crop is 92% of the way to harvest, when leaves dry naturally."],
  data_problem: ["Some cloud or haze over the field (18%)."],
};
const SECOND = { drought: ["pest_disease", 21, "nutrient", 9], excess_rainfall: ["pest_disease", 24, "data_problem", 8], pest_disease: ["nutrient", 18, "drought", 11], natural_senescence: ["nutrient", 14, "pest_disease", 12] };
const causesFor = (cause, conf) => {
  const [c2, p2, c3, p3] = SECOND[cause] ?? ["pest_disease", 20, "nutrient", 10];
  return [
    { cause_type: cause, confidence_pct: conf, rank: 1, evidence: REASONS[cause] ?? [] },
    { cause_type: c2, confidence_pct: p2, rank: 2, evidence: (REASONS[c2] ?? []).slice(0, 1) },
    { cause_type: c3, confidence_pct: p3, rank: 3, evidence: (REASONS[c3] ?? []).slice(0, 1) },
  ];
};

const anomaly = (id, fid, name, days, status, cause, conf, sev, viewed, msg) => ({
  id, field_id: fid, date_detected: D(days), severity: sev, status, ndvi_drop_pct: 18,
  fields: { id: fid, field_name: name },
  alerts: [{ id: "al-" + id, message_text: msg, date_sent: D(days) + "T07:00:00Z", viewed_flag: viewed }],
  inferred_causes: causesFor(cause, conf),
});

const BASE_ANOM = [
  anomaly("a1", "f1", "North plot", 1, "open", "drought", 62, "moderate", false,
    "Crop health in North plot dropped 18% below normal for its stage. There has been little rain for 9 days. Check the soil and water if you can."),
  anomaly("a2", "f2", "River field", 32, "reviewed", "excess_rainfall", 75, "low", true,
    "Crop health in River field dipped after heavy rain. Check for standing water and clear drains."),
  anomaly("a3", "f3", "Cassava strip", 60, "reviewed", "pest_disease", 64, "high", true,
    "Patches of Cassava strip look weaker than the rest. Walk the field and look under the leaves for pests."),
  anomaly("a4", "f4", "Coffee garden", 90, "dismissed", "natural_senescence", 70, "low", true,
    "Crop health in Coffee garden dipped a little. This looks like the normal end of the season."),
];

export const FARMER = {
  id: UID, name: "Sarah Namukasa", phone_number: "0776 268 808", location: "Mukono", avatar_url: null,
  is_active: true, date_registered: D(120), terms_version: "2026-12-09",
  notify_alerts: true, notify_weekly: true,
};

// [type, title, body, link, priority, hours ago, read]
const NOTIFS = [
  ["alert", "North plot: possible dry stress", "Crop health dropped 18% below this field's usual level. Tap to see what to do.", "/alerts?field=f1&alert=al1", "normal", 2, false],
  ["advisory", "River field: possible weeds", "Your beans field looks greener than young beans usually does. This can mean weeds. Walk the field to check.", "/alerts?field=f2", "normal", 5, false],
  ["new_image", "New satellite image for Coffee garden", "A clear image from 4 Dec. Crop health: good.", "/fields/f4", "normal", 9, true],
  ["weekly_report", "Your weekly field report", "4 fields: 1 very good, 2 good, 1 fair. North plot dropped 18%. 1 alert needs your answer.", "/home", "normal", 30, true],
  ["harvest_reminder", "Harvest is about 2 weeks away", "Cassava strip: cassava planted on 8 Jul is usually ready in about 2 weeks. Get bags, drying space and labour ready.", "/fields/f3", "normal", 52, false],
  ["new_image", "New satellite image for North plot", "A clear image from 1 Dec. Crop health: good.", "/fields/f1", "normal", 100, true],
  ["system", "Growell notifications are on", "This is how alerts about your fields will reach you.", "/settings/notifications", "normal", 120, true],
  ["planting_reminder", "Your next planting season starts soon", "Short rains (Season B) planting usually starts around 1 September where your fields are. Get your land, seed and fertiliser ready.", "/home", "normal", 24 * 20, true],
  ["alert", "River field: too much water", "Crop health dropped 21% below this field's usual level. Tap to see what to do.", "/alerts?field=f2", "high", 24 * 32, true],
  ["weekly_report", "Your weekly field report", "4 fields: 2 very good, 2 good. None dropped this week.", "/home", "normal", 24 * 37, true],
];

/** Build the tables for one scenario. */
export function buildData(scenario) {
  const many = scenario === "many";
  const fields = (many ? [...BASE_FIELDS, ...MANY_EXTRA] : BASE_FIELDS).map(field);
  const sat = fields.flatMap((f, i) => ndviSeries(f.id, f._planted, f.id === "f1", i === 3 ? 0.95 : 1));
  let anomalies = [...BASE_ANOM];
  if (many) {
    const causes = ["drought", "excess_rainfall", "pest_disease", "natural_senescence"];
    for (let i = 0; i < 26; i++) {
      const f = fields[i % fields.length];
      const open = i < 5;
      anomalies.push(anomaly(`m${i}`, f.id, f.field_name, 2 + i * 4, open ? "open" : "reviewed", causes[i % 4], 55 + (i % 4) * 8,
        ["low", "moderate", "high"][i % 3], !open,
        `Crop health in ${f.field_name} dropped ${12 + (i % 9)}% below this field's usual level. Walk the field to check.`));
    }
  }
  if (scenario === "allclear") anomalies = anomalies.filter((a) => a.status !== "open");
  const empty = scenario === "empty";
  return {
    fields: empty ? [] : fields,
    satellite_images: empty ? [] : sat,
    anomalies: empty ? [] : anomalies,
    farmers: [FARMER],
    weather_records: empty ? [] : fields.flatMap((f) => weather(f.id)),
    farmer_feedback: [],
    drop_evidence: empty ? [] : [{
      anomaly_id: "a1", ndvi: 0.45, baseline_ndvi: 0.55, drop_pct: 18, cloud_pct: 3, share_below: 0.72,
      rain_7d: 0, rain_14d: 3, rain_30d: 22, rain_14d_normal: 41, rain_30d_normal: 88, days_since_rain: 12, tmax_7d: 31,
      rain_daily: Array.from({ length: 30 }, (_, i) => ({ date: D(30 - i), mm: i < 12 ? [6, 0, 4, 1, 0, 8, 0, 2, 0, 1, 0, 0][i] : 0 })),
    }],
    alerts: [],
    push_subscriptions: [],
    // Part E: the notification history, relative to the real clock so the
    // Today / Yesterday / This week / Earlier groups look right.
    notifications: empty ? [] : [
      // "notifmany": a busy day, to check the bell's 9+ badge.
      ...(scenario === "notifmany" ? Array.from({ length: 11 }, (_, i) => ["new_image", `New satellite image ${i + 1}`, "A clear image. Crop health: good.", "/fields/f1", "normal", 0.05 * (i + 1), false]) : []),
      ...NOTIFS,
    ].map((n, i) => ({
      id: `n${i + 1}`, type: n[0], title: n[1], body: n[2], link: n[3], priority: n[4] ?? "normal",
      created_at: new Date(Date.now() - n[5] * 3600_000).toISOString(),
      read_at: n[6] ? new Date(Date.now() - (n[5] - 0.5) * 3600_000).toISOString() : null,
      archived_at: null, field_id: null,
    })),
    notification_preferences: [],
    // Field diary (patch_020): a few entries on the first field.
    field_diary: empty ? [] : [
      ["d1", "f1", 2, "weeded", "Second weeding, between the rows.", null, null],
      ["d2", "f1", 20, "fertilised", "Top dressing with manure.", null, null],
      ["d3", "f1", 40, "weeded", null, null, null],
      ["d4", "f2", 5, "harvested", "First picking.", 6, "bags"],
    ].map(([id, field_id, ago, kind, note, quantity, unit]) => ({
      id, field_id, farmer_id: UID, entry_date: D(ago), kind, note, quantity, unit, created_at: new Date(Date.now() - ago * 86400000).toISOString(),
    })),
    // Part D: possible-weeds notes. The mock server does no joins, so the
    // field is embedded the way PostgREST returns it.
    weed_advisories: empty || scenario === "allclear" ? [] : [
      {
        id: "w1", field_id: "f2", image_date: D(2), created_at: D(1) + "T07:00:00Z", score: 0.56, level: "low",
        signals: [
          { key: "too_green_early", score: 0.48, reason: "Planted about 4 weeks ago, but the field is greener than young beans usually is. The crop is still small, so the extra green may be weeds." },
          { key: "nearby_reports", score: 0.06, reason: "Other farmers growing beans nearby found weeds in the last month." },
        ],
        title: "Possible weeds",
        message_text: "Your beans field looks greener than young beans usually does. This can mean weeds. Walk the field to check, and weed early while the weeds are small.",
        viewed_flag: false, answer: null, answer_note: null,
        fields: { field_name: "River field", crop_type: "Beans", deleted_at: null },
      },
      {
        id: "w2", field_id: "f4", image_date: D(40), created_at: D(39) + "T07:00:00Z", score: 0.47, level: "low",
        signals: [
          { key: "red_edge_low", score: 0.27, reason: "The field looks green, but the red-edge reading, which follows the crop's leaf colour, is lower than this greenness usually gives. Weeds mixed with a weaker crop can do this." },
          { key: "more_uneven", score: 0.27, reason: "Since the last clear image the field has become patchier, while its overall greenness stayed the same. Weed patches can do this." },
        ],
        title: "Possible weeds",
        message_text: "Your coffee field looks green, but some signs suggest the crop may be weaker than it looks. This can mean weeds. Walk the field to check.",
        viewed_flag: true, answer: "yes", answer_note: "Couch grass under the trees",
        fields: { field_name: "Coffee garden", crop_type: "Coffee", deleted_at: null },
      },
    ],
  };
}

// Small answers for the admin pages, so they can be checked too.
export const ADMIN = {
  admin_overview: {
    total_users: 48, new_users_7d: 5, new_users_30d: 17, active_users_7d: 29, live_fields: 112, deleted_fields: 6, total_ha: 61.4, open_alerts: 9,
    fields_by_crop: [{ crop: "Maize", count: 41, ha: 22.1 }, { crop: "Beans", count: 25, ha: 9.3 }, { crop: "Coffee", count: 18, ha: 14.2 }, { crop: "Cassava", count: 16, ha: 8.8 }, { crop: "Matooke", count: 12, ha: 7.0 }],
    signups_per_week: Array.from({ length: 10 }, (_, i) => ({ week: D(70 - i * 7), count: 2 + ((i * 3) % 6) })),
    actions_per_day: Array.from({ length: 30 }, (_, i) => ({ day: D(30 - i), count: 20 + ((i * 7) % 25) })),
    last_run: { at: D(0) + "T05:00:00Z", details: { fields_checked: 112, new_images: 37, failures: 2, alerts_created: 3, duration_ms: 48200 } },
    log_started: D(120),
  },
  admin_users: { total: 2, rows: [
    { id: UID, name: "Sarah Namukasa", email: EMAIL, joined: D(120), last_sign_in_at: D(0), last_active: D(0), is_active: true, field_count: 4, total_ha: 1.16, open_alerts: 1 },
    { id: "u2", name: "Okello James", email: "okello@example.ug", joined: D(60), last_sign_in_at: D(3), last_active: D(3), is_active: true, field_count: 2, total_ha: 0.9, open_alerts: 0 },
  ] },
  admin_health: {
    runs: Array.from({ length: 7 }, (_, i) => ({ id: i, at: D(i) + "T05:00:00Z", details: { fields_checked: 110, new_images: 30 + i, failures: i % 3, alerts_created: i % 2, duration_ms: 45000 } })),
    stale_fields: [], failures_per_day: Array.from({ length: 14 }, (_, i) => ({ day: D(14 - i), count: i % 3 })),
  },
  admin_alert_accuracy: { alerts: 40, answered: 28, confirmed: 21, by_cause: [
    { cause: "drought", answered: 12, confirmed: 10 }, { cause: "excess_rainfall", answered: 8, confirmed: 6 }, { cause: "pest_disease", answered: 8, confirmed: 5 }] },
  admin_audit_count: 0,
  admin_audit_log: { rows: [], has_more: false },
};

// Admin pages for one user, the field list and one field.
const adminField = ([id, name, crop, ha, lat, lon, planted], i) => ({
  id, name, crop, area_ha: Number(ha), planting_date: D(planted), created_at: D(planted + 5), deleted_at: null,
  owner_id: i % 3 === 2 ? "u2" : UID, owner_name: i % 3 === 2 ? "Okello James" : "Sarah Namukasa",
  owner_email: i % 3 === 2 ? "okello@example.ug" : EMAIL,
  latest_ndvi: [0.62, 0.48, 0.71, 0.33, 0.55][i % 5], last_image: D(3 + (i % 4)), open_alerts: i === 0 ? 1 : 0,
  centroid: { lat, lng: lon },
});
const ADMIN_FIELDS = [...BASE_FIELDS, ...MANY_EXTRA].map(adminField);
ADMIN.admin_fields = { total: ADMIN_FIELDS.length, rows: ADMIN_FIELDS };
ADMIN.admin_user = {
  ...ADMIN.admin_users.rows[0], phone: "+256 772 000 111", location: "Mukono", avatar_url: null, total_actions: 214,
  fields: ADMIN_FIELDS.filter((f) => f.owner_id === UID).slice(0, 4).map(({ owner_id, owner_name, owner_email, centroid, ...f }) => f),
};
ADMIN.admin_field = {
  ...ADMIN_FIELDS[0], boundary: poly(BASE_FIELDS[0][4], BASE_FIELDS[0][5]),
  ndvi: Array.from({ length: 14 }, (_, i) => ({ capture_date: D(70 - i * 5), ndvi_value: Math.round((0.25 + 0.4 * Math.sin((i / 13) * Math.PI)) * 100) / 100, is_approximate: false })),
  alerts: [
    { id: "al1", date_detected: D(4), severity: "moderate", status: "open", drop_pct: 18, cause: "drought", message: "Crop health dropped 18% below normal for its stage.", answer: null },
    { id: "al0", date_detected: D(40), severity: "low", status: "reviewed", drop_pct: 9, cause: "excess_rainfall", message: "Crop health dipped after heavy rain.", answer: "Yes, that was it" },
  ],
};
