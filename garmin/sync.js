// Fetches new activities, vitals, sleep and performance values from Garmin's Personal API
// and saves them in the private data repository. Runs in GitHub Actions, see garmin.yml.
// The log of a run may only ever contain counts, never health values, keys or tokens.
"use strict";
const FIT = require("../fit.js");

const DAY = 864e5, HISTORY = 90, REREAD = 7, BATCH = 40, CHUNK = 28;
const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;
const isNum = x => typeof x === "number" && isFinite(x);
const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d));

/* ---------- activities ---------- */
// The first match counts. null: not training, or not a session of its own.
const KINDS = [
  [/transition|breathwork|breathing|meditation|motor|atv|driving|racing|flying|boating|sailing|snowmobil/i, null],
  [/strength/, { type: "strength" }],
  [/mobility|stretching|flexibility|calisthenics/, { type: "mobility" }],
  [/multi_?sport|triathlon|duathlon|swimrun/, { type: "cardio", sport: "Other" }],
  [/swimming|swim/, { type: "cardio", sport: "Swim" }],
  [/(^|_)(cycling|biking|ride|bike|bmx|cyclocross)(_|$)/, { type: "cardio", sport: "Ride" }],
  [/(^|_)(running|run)(_|$)/, { type: "cardio", sport: "Run" }],
  [/walking|hiking|rucking/, { type: "cardio", sport: "Walk or hike" }],
  [/(^|_)rowing(_|$)/, { type: "cardio", sport: "Row" }],
  [/cardio|elliptical|stair|skiing|skating|snowshoe|paddling|kayak|paddleboard/, { type: "cardio", sport: "Other" }],
  [/soccer/, { type: "class", name: "Football" }], [/hiit/, { type: "class", name: "HIIT" }], [/mixed_martial/, { type: "class", name: "Martial arts" }],
  [/^(other|uncategorized|fitness_equipment)$/, { type: "class", name: "Training" }]
];
function kindOf(key, distance) {
  key = String(key || "other");
  const hit = KINDS.find(([re]) => re.test(key)); if (hit && (!hit[1] || hit[1].type !== "class")) return hit[1];
  if (distance > 0) return { type: "cardio", sport: "Other" };
  const words = key.replace(/_v\d+$/, "").replace(/_/g, " ");
  return hit ? hit[1] : { type: "class", name: words[0].toUpperCase() + words.slice(1) };
}
// The same details that the form offers for each kind of session.
const detailsFor = k => k.type === "mobility" ? [] : k.type !== "cardio" ? ["hr"] : k.sport === "Run" || k.sport === "Ride" ? ["hr", "ap", "np", "up", "down"] : k.sport === "Walk or hike" ? ["hr", "up", "down", "pack"] : ["hr"];

const code = s => String(s || "").toUpperCase().replace(/[^A-Z]+/g, "_");
// "Bench press" becomes "Barbell bench press" when Garmin names one exact exercise for the group.
function exactNames(exercises, sets) {
  return exercises.map(x => {
    const subs = [...new Set((sets || []).filter(q => code(q.category) === code(x.name)).map(q => q.subCategory || ""))];
    if (subs.length !== 1 || !subs[0]) return x;
    const n = subs[0].toLowerCase().replace(/_/g, " ").trim(); return { ...x, name: n[0].toUpperCase() + n.slice(1) };
  });
}
// Garmin's fastest times inside a run, in seconds.
function splits(a) {
  const o = {}; for (const d of [1000, 5000, 10000, 21098]) { const v = a["fastestSplit_" + d]; if (isNum(v) && v > 0) o[d] = round(v, 1); }
  return Object.keys(o).length ? o : null;
}
// a: entry of the activity list, more: summaryDTO of the activity, read: result of FIT.read
function toSession(a, more, read) {
  const k = kindOf(a.activityType?.typeKey, a.distance), date = String(a.startTimeLocal || "").slice(0, 10);
  if (!k || !isDay(date) || !a.activityId) return null;
  more ||= {}; const f = read?.session, same = f && f.type === k.type && f.sport === k.sport, o = {}, set = (n, v, d = 0) => { if (isNum(v) && v >= 0) o[n] = round(v, d); };
  set("min", a.duration / 60, 2); if (!o.min) delete o.min;
  if (k.type === "cardio" && a.distance > 0) set("km", a.distance / 1000, 3);
  const pack = more.beginPackWeight ?? a.beginPackWeight, all = {};
  const grab = (n, v, d) => { if (isNum(v) && (v > 0 || n === "up" || n === "down" && v >= 0)) all[n] = round(v, d || 0); };
  grab("hr", a.averageHR); grab("ap", a.avgPower); grab("np", a.normPower); grab("up", a.elevationGain); grab("down", a.elevationLoss); grab("pack", pack / 1000, 1);
  for (const n of detailsFor(k)) { const v = (same ? f[n] : null) ?? all[n]; if (v != null) o[n] = v; }
  // 0 to 100 in steps of 10, ten times the usual scale from 1 to 10.
  const rpe = more.directWorkoutRpe, effort = Math.round(rpe >= 10 ? rpe / 10 : rpe || f?.effort || 0); if (effort >= 1 && effort <= 10) o.effort = effort;
  if (same && f.fit) o.fit = f.fit;
  if ((k.type === "strength" || k.type === "mobility") && f?.exercises) o.exercises = exactNames(f.exercises, a.summarizedExerciseSets);
  const fast = k.sport === "Run" && splits(a); if (fast) o.fast = fast;
  if (!o.min && !o.km) return null;
  const at = isNum(a.beginTimestamp) ? a.beginTimestamp : Date.parse(String(a.startTimeGMT || date).replace(" ", "T") + (a.startTimeGMT ? "Z" : ""));
  // The start time counts as time of the edit. So every change made in the app is newer and wins.
  return { id: "garmin-" + a.activityId, ...k, date, created: at, updated: at, garmin: a.activityId, ...o };
}
const near = (x, n) => x.type === n.type && (x.type !== "cardio" || x.sport === n.sport) && x.date === n.date && (!x.min || !n.min || Math.abs(x.min - n.min) <= Math.max(5, .2 * n.min));
const FILL = ["min", "km", "hr", "ap", "np", "up", "down", "pack", "effort", "fit", "fast"];
// Which session each activity went to. Remembered, so a deleted session doesn't come back.
function noteHandled(items, handled) { for (const x of Object.values(items)) if (x.garmin && !x.deleted) handled[x.garmin] = x.id; return handled; }
function isDone(id, items, handled) {
  if (items["garmin-" + id]) return true;
  const x = items[handled[id]]; return !!x && (!!x.deleted || x.garmin === id);
}
// Changes items. Returns how many activities were added or used to complete a session logged by hand.
function addSessions(items, sessions, handled) {
  let n = 0; noteHandled(items, handled);
  for (const s of sessions) {
    if (isDone(s.garmin, items, handled)) continue;
    const mine = items[handled[s.garmin]] || Object.values(items).filter(x => x.id !== "settings" && !x.deleted && !x.garmin && near(x, s)).sort((a, b) => Math.abs((a.min || 0) - s.min) - Math.abs((b.min || 0) - s.min))[0];
    if (mine) {
      const x = { ...mine, garmin: s.garmin, updated: mine.updated + 1 };
      for (const f of FILL) if (x[f] == null && s[f] != null) x[f] = s[f];
      if (!x.exercises?.some(e => e.sets?.length) && s.exercises) x.exercises = s.exercises;
      items[x.id] = x; handled[s.garmin] = x.id;
    } else { items[s.id] = s; handled[s.garmin] = s.id; }
    n++;
  }
  return n;
}

// Runs imported before the app knew about fastest times get them once. Nothing else in them changes.
function addSplits(items, runs, handled) {
  let n = 0;
  for (const [id, fast] of runs) {
    const x = items["garmin-" + id] || items[handled[id]];
    if (x && !x.deleted && x.garmin === id && x.sport === "Run" && x.fast == null) { items[x.id] = { ...x, fast, updated: x.updated + 1 }; n++; }
  }
  return n;
}

/* ---------- vitals ---------- */
// Limits only keep out values that can't be real.
const LIMITS = { rhr: [25, 130], hrv: [5, 300], kg: [25, 300], sleep: [.1, 24], score: [1, 100], deep: [0, 24], light: [0, 24], rem: [0, 24], awake: [0, 24], stress: [0, 100], battery: [1, 100], vo2: [10, 100], vo2b: [10, 100], ftp: [40, 600], runFtp: [40, 800], pace: [2, 15], lthr: [80, 220], maxhr: [100, 240] };
const fits = (f, v) => isNum(v) && v >= LIMITS[f][0] && v <= LIMITS[f][1];
const hours = s => isNum(s) ? round(s / 3600, 2) : null;
// Turns the answers into {day: {field: value}}.
function toDays({ daily, hrv, sleep, weight, vo2 }) {
  const days = {}, set = (d, f, v, n = 0) => { if (!isDay(d) || !isNum(v)) return; v = round(v, n); if (fits(f, v)) (days[d] ??= {})[f] = v; };
  for (const x of daily?.data || []) { set(x.calendarDate, "rhr", x.heartRate?.restingValue); set(x.calendarDate, "stress", x.stress?.avgLevel); set(x.calendarDate, "battery", x.bodyBattery?.maxValue); }
  for (const x of hrv?.hrvSummaries || []) set(x.calendarDate, "hrv", x.lastNightAvg);
  for (const x of sleep || []) {
    if (!(x.sleepTimeSeconds > 0)) continue; const d = x.calendarDate;
    set(d, "sleep", hours(x.sleepTimeSeconds), 2); set(d, "score", x.sleepScores?.overall?.value);
    for (const [f, k] of [["deep", "deepSleepSeconds"], ["light", "lightSleepSeconds"], ["rem", "remSleepSeconds"], ["awake", "awakeSleepSeconds"]]) set(d, f, hours(x[k]), 2);
  }
  // The documentation says kilograms, other Garmin services answer in grams.
  for (const x of weight?.dailyWeightSummaries || []) { const w = x.latestWeight?.weight; set(x.summaryDate, "kg", w > 1000 ? w / 1000 : w, 1); }
  for (const x of vo2 || []) for (const [k, f] of [["generic", "vo2"], ["cycling", "vo2b"]]) { const y = x?.[k]; if (y) set(y.calendarDate, f, y.vo2MaxPreciseValue ?? y.vo2MaxValue, 1); }
  return days;
}
// g holds what Garmin last wrote. A value that differs from it, or was removed, is the person's own.
function addVitals(items, days) {
  let n = 0;
  for (const [date, values] of Object.entries(days)) {
    const id = "v-" + date, cur = items[id]; if (cur?.deleted) continue;
    const next = { ...cur, id, date }, g = { ...cur?.g }; let hit = false;
    for (const [f, v] of Object.entries(values)) {
      const mine = cur?.[f] == null ? f in g : cur[f] !== g[f];
      if (mine || g[f] === v) continue;
      next[f] = g[f] = v; hit = true;
    }
    if (hit) { items[id] = { ...next, g, updated: cur ? cur.updated + 1 : Date.parse(date) }; n++; }
  }
  return n;
}

/* ---------- thresholds ---------- */
// seen: {field: [[day, value], ...]}, only the first and last day of each stretch with the same value.
function observe(seen, f, date, v) {
  if (!isDay(date) || !fits(f, v)) return;
  const a = (seen[f] || []).filter(x => x[0] !== date); a.push([date, v]); a.sort((x, y) => x[0] < y[0] ? -1 : 1);
  seen[f] = a.filter((x, i) => !(a[i - 1]?.[1] === x[1] && a[i + 1]?.[1] === x[1]));
}
// Same rule as valueAt() in the app: before the first entry, the first one counts.
function validOn(items, f, date) {
  const a = Object.values(items).filter(x => x.id[0] === "t" && !x.deleted && x[f] != null).sort((x, y) => x.date < y.date ? -1 : 1);
  return (a.findLast(x => x.date <= date) || a[0])?.[f];
}
const equal = (f, a, b) => a != null && Math.abs(a - b) < (f === "pace" ? .5 / 60 : .5);
// Garmin's thresholds always win, also over the ones typed in.
function addThresholds(items, seen, today) {
  let n = 0;
  for (const f in seen) {
    const a = seen[f]; if (!a.length) continue;
    for (const [date, v] of [...a.filter(x => x[0] < today), [today, a.at(-1)[1]]]) {
      if (equal(f, validOn(items, f, date), v)) continue;
      const id = "t-" + date, old = items[id]; items[id] = { ...(old && !old.deleted ? old : {}), id, date, [f]: v, updated: Math.max((old?.updated || 0) + 1, Date.parse(date)) }; n++;
    }
  }
  return n;
}
function observeActivity(seen, s, more, fitFtp) {
  if (s.sport !== "Run" && s.sport !== "Ride") return;
  const w = more?.functionalThresholdPower || fitFtp; if (w) observe(seen, s.sport === "Ride" ? "ftp" : "runFtp", s.date, Math.round(w));
  // Metres per second, or ten times that unit, as in Garmin's activity list.
  let v = s.sport === "Run" ? more?.lactateThresholdSpeed : null; if (v > 0) { if (v < 1) v *= 10; observe(seen, "pace", s.date, round(Math.round(1e3 / v) / 60, 3)); }
}
function observeZones(seen, zones, today) {
  const a = Array.isArray(zones) ? zones : [], z = f => (a.find(x => x.sport === "RUNNING" && x[f]) || a.find(x => x.sport === "DEFAULT" && x[f]) || a.find(x => x[f]))?.[f];
  observe(seen, "lthr", today, z("lactateThresholdHeartRateUsed")); observe(seen, "maxhr", today, z("maxHeartRateUsed"));
}

/* ---------- timing ---------- */
// Slots begin a little before the main runs at 7:52, 13:52 and 19:52. Returns the minute of the day.
const SLOTS = [7 * 60 + 45, 13 * 60 + 45, 19 * 60 + 45];
function local(ms, zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(ms).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
function slotOf(ms, zone) {
  const { day, min } = local(ms, zone), i = SLOTS.findLastIndex(x => x <= min);
  return i < 0 ? addDays(day, -1) + "/2" : day + "/" + i;
}
// Only a failed run is worth a second try in the same slot.
const slotUsed = (last, now, zone) => !!last && last.status !== "error" && slotOf(last.at, zone) === slotOf(now, zone);

/* ---------- network ---------- */
class Stop extends Error { constructor(status, message, until) { super(message); this.status = status; this.until = until; } }
const sleepMs = ms => new Promise(z => setTimeout(z, ms));
async function request(url, opt) {
  try { return await fetch(url, { ...opt, signal: AbortSignal.timeout(60000) }); } catch { return null; }
}
async function waitTime(r) {
  let s = Number(r.headers.get("retry-after")); if (!(s > 0)) try { s = Number(JSON.parse(await r.text()).retryInSeconds); } catch {}
  return s > 0 ? Math.min(s, 86400) : null;
}
function garmin(base, pause) {
  let token, waited = false;
  const slow = s => new Stop("limited", "Garmin asked for a break after too many requests. The next run continues.", s ? Date.now() + s * 1000 : undefined);
  return {
    async signIn(key) { // One attempt only. Sign-ins are limited far more than other requests.
      const r = await request(base + "/personalapitoken-service/personal-api/personal-api-key/token", { method: "POST", headers: { Authorization: "ApiKey " + key, Accept: "*/*" } });
      if (!r) throw new Stop("error", "Garmin can't be reached.");
      if (r.status === 429) throw slow(await waitTime(r));
      if (r.status === 400 || r.status === 401 || r.status === 403) throw new Stop("key", "Garmin rejected the key. It may have expired. Create a new one and save it as the secret GARMIN_PERSONAL_API_KEY.");
      if (!r.ok) throw new Stop("error", "Garmin's sign-in answered with error " + r.status + ".");
      token = (await r.text()).trim().replace(/^"|"$/g, ""); if (!/^[\w.~+/=-]+$/.test(token)) throw new Stop("error", "Garmin's sign-in answered in an unknown format.");
    },
    // Returns {data} or {status}. Status 0: no usable answer.
    async get(path, binary) {
      for (;;) {
        await sleepMs(pause);
        const r = await request(base + path, { headers: { Authorization: "Bearer " + token, Accept: "*/*" } });
        if (!r) return { status: 0 };
        if (r.status === 429) { const s = await waitTime(r); if (waited || !s || s > 60) throw slow(s); waited = true; await sleepMs(s * 1000); continue; }
        if (r.status === 401) throw new Stop("error", "Garmin no longer accepts this sign-in.");
        if (r.status === 204) return { data: null };
        if (!r.ok) return { status: r.status };
        try { return { data: binary ? await r.arrayBuffer() : await r.json() }; } catch { return { status: 0 }; }
      }
    }
  };
}
function github(base, repo, token) {
  const call = async (path, opt) => { const r = await request(base + "/repos/" + repo + path, { ...opt, headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" } }); if (!r) throw new Stop("error", "GitHub can't be reached."); return r; };
  const bad = r => new Stop("error", "GitHub answered with error " + r.status + ".");
  async function load(file) {
    const r = await call("/contents/" + file); if (r.status === 404) return {}; if (!r.ok) throw bad(r);
    const j = await r.json(); let c = j.content;
    if (!c && j.size > 0) { const b = await call("/git/blobs/" + j.sha); if (!b.ok) throw bad(b); c = (await b.json()).content; }
    let data; try { data = JSON.parse(Buffer.from(c || "", "base64").toString("utf8")); } catch {}
    if (!data || typeof data !== "object") throw new Stop("error", file + " can't be read. Nothing was overwritten.");
    return { sha: j.sha, data };
  }
  return {
    async checkPrivate() { const r = await call(""); if (!r.ok) throw bad(r); if ((await r.json()).private !== true) throw new Stop("error", "This repository is public. Garmin data may only be saved in a private one."); },
    load,
    async items(file) { const { data } = await load(file); if (data && (!data.items || typeof data.items !== "object")) throw new Stop("error", file + " can't be read. Nothing was overwritten."); return data?.items || {}; },
    // change() gets the newest content each time, so nothing a device saved in between is lost.
    async save(file, change) {
      for (let i = 0; i < 6; i++) {
        const { sha, data } = await load(file), next = change(data ? structuredClone(data) : null); if (!next || JSON.stringify(next) === JSON.stringify(data)) return;
        const w = await call("/contents/" + file, { method: "PUT", body: JSON.stringify({ message: "Garmin sync", content: Buffer.from(JSON.stringify(next)).toString("base64"), ...(sha ? { sha } : {}) }) });
        if (w.ok) return; if (w.status !== 409 && w.status !== 422) throw bad(w);
        await sleepMs(300 + Math.random() * 700);
      }
      throw new Stop("error", "Other devices were saving at the same time.");
    }
  };
}
const LOG = "training-log.json", VITALS = "training-vitals.json", STATE = "garmin-sync.json";
const saveItems = (hub, file, change) => hub.save(file, data => {
  if (data && (!data.items || typeof data.items !== "object")) throw new Stop("error", file + " can't be read. Nothing was overwritten.");
  const next = data || { version: 1, items: {} }; return change(next.items) ? next : null;
});

/* ---------- one run ---------- */
async function fetchVitals(api, state, today, from) {
  const all = [], start = state.vitals ? [addDays(today, -REREAD), state.vitals].sort()[0] : from; let complete = true;
  const ask = async path => { const r = await api.get(path); if (r.data !== undefined) return r.data; if (r.status === 0 || r.status >= 500) complete = false; return null; };
  try {
    for (let a = start; a <= today; a = addDays(a, CHUNK)) {
      const b = [addDays(a, CHUNK - 1), today].sort()[0];
      const set = {}; all.push(set);
      set.daily = await ask(`/usersummary-service/v2/dailysummaries?startDate=${a}&endDate=${b}`);
      set.hrv = await ask(`/hrv-service/hrv/daily/${a}/${b}`);
      set.sleep = await ask(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`);
      set.weight = await ask(`/weight-service/weight/range/${a}/${b}`);
      set.vo2 = await ask(`/metrics-service/metrics/maxmet/daily/${a}/${b}`);
    }
  } catch (stop) { if (!(stop instanceof Stop)) throw stop; return { all, complete: false, stop }; }
  return { all, complete };
}
async function listActivities(api, from) {
  const all = new Map();
  for (let start = 0; start < 5000;) {
    const r = await api.get(`/activitylist-service/activities/search/activities?start=${start}&limit=100&startDate=${from}&excludeChildren=false`);
    if (r.data === undefined) throw new Stop("error", "Garmin's activity list answered with error " + r.status + ".");
    const page = Array.isArray(r.data) ? r.data : []; if (!page.length) break;
    for (const a of page) if (a?.activityId) all.set(a.activityId, a); start += page.length;
  }
  // A triathlon comes as a parent and its parts. The parts count, the parent only if there are none.
  const list = [...all.values()], parents = new Set(list.map(a => a.parentId).filter(Boolean));
  return list.filter(a => !parents.has(a.activityId)).sort((a, b) => String(b.startTimeLocal).localeCompare(String(a.startTimeLocal)));
}
async function run(env = process.env, now = Date.now()) {
  const zone = env.TZ || "Europe/Berlin", say = m => console.log(m), key = (env.GARMIN_PERSONAL_API_KEY || "").trim();
  const hub = github(env.GITHUB_API_URL || "https://api.github.com", env.GITHUB_REPOSITORY, env.GITHUB_TOKEN);
  await hub.checkPrivate();
  const state = { version: 1, handled: {}, seen: {}, tries: {}, ...(await hub.load(STATE)).data }, last = state.last;
  if (env.GITHUB_EVENT_NAME === "schedule" && slotUsed(last, now, zone)) { say("This time slot is already done. Garmin was not contacted."); return "skipped"; }
  if (last?.until > now) { say("Garmin asked for a break until " + new Date(last.until).toISOString() + ". Garmin was not contacted."); return "skipped"; }

  const today = local(now, zone).day, sessions = [], sets = [], runs = []; state.from ||= addDays(today, -HISTORY);
  let status = "ok", message, until, added = 0, days = 0, left = state.left || 0, vitalsDone = false;
  const items = await hub.items(LOG), work = await hub.items(VITALS); noteHandled(items, state.handled);
  const api = garmin(env.GARMIN_API_URL || "https://personal.connectapi.garmin.com", env.PAUSE_MS ? +env.PAUSE_MS : 1000);
  try {
    if (!key) throw new Stop("key", "The secret GARMIN_PERSONAL_API_KEY is missing in this repository.");
    await api.signIn(key);
    const zones = await api.get("/biometric-service/heartRateZones/v2?generateDefaults=false"); if (zones.data) observeZones(state.seen, zones.data, today);
    addThresholds(work, state.seen, today);
    const v = await fetchVitals(api, state, today, state.from); sets.push(...v.all); vitalsDone = v.complete; if (v.stop) throw v.stop;

    // Once the history is complete, looking back 100 days finds late uploads as well.
    const list = await listActivities(api, state.complete ? [addDays(today, -HISTORY - 10), state.from].sort()[1] : state.from);
    for (const a of list) { const fast = splits(a); if (fast) runs.push([a.activityId, fast]); }
    const missing = list.filter(a => !isDone(a.activityId, items, state.handled) && toSession(a));
    left = missing.length; let failed = 0;
    for (const a of missing.slice(0, BATCH)) {
      const id = a.activityId, more = await api.get("/activity-service/activity/" + id), part = !!a.parentId;
      const file = part ? { data: null } : await api.get("/download-service/files/activity/" + id, true);
      if ([more, file].some(r => r.data === undefined && (r.status === 0 || r.status >= 500)) && (state.tries[id] = (state.tries[id] || 0) + 1) < 3) { failed++; continue; }
      const sum = more.data?.summaryDTO; observeActivity(state.seen, toSession(a), sum); addThresholds(work, state.seen, today);
      let read = null; if (file.data) try { read = await FIT.read(file.data, d => ({ ftp: validOn(work, "ftp", d), runFtp: validOn(work, "runFtp", d), lthr: validOn(work, "lthr", d) })); } catch {} // No usable file: the totals are enough.
      const s = toSession(a, sum, read); if (read?.ftp && !sum?.functionalThresholdPower) observeActivity(state.seen, s, null, read.ftp);
      sessions.push(s); left--; delete state.tries[id];
    }
    state.complete = left === 0 || !!state.complete;
    if (failed) say(failed + " activities could not be read completely. The next run tries again.");
    if (!vitalsDone) say("Some vitals could not be read. The next run tries again.");
  } catch (e) {
    if (!(e instanceof Stop)) throw e; ({ status, message, until } = e);
  }
  // Also after a stop: everything read so far is saved.
  const byDay = sets.map(toDays);
  if (sessions.length || runs.length) { let first = true; await saveItems(hub, LOG, items => { const n = addSessions(items, sessions, state.handled); if (first) { added = n; first = false; } return addSplits(items, runs, state.handled) + n; }); }
  await saveItems(hub, VITALS, items => { days = 0; for (const d of byDay) days += addVitals(items, d); return days + addThresholds(items, state.seen, today); });
  if (vitalsDone) state.vitals = today;
  state.last = { at: now, status, added, ...(message ? { message } : {}), ...(until ? { until } : {}) }; if (status === "ok") state.ok = now; state.left = left;
  await hub.save(STATE, () => state);
  say(`Activities added: ${added}. Still to come: ${left}. Days with new vitals: ${days}.`);
  if (message) say(`::${status === "limited" ? "warning" : "error"}::${message}`);
  return status;
}

module.exports = { run, kindOf, toSession, addSessions, isDone, noteHandled, toDays, addVitals, observe, addThresholds, validOn, observeActivity, observeZones, slotOf, slotUsed };
if (require.main === module) run().then(s => { if (s === "key" || s === "error") process.exitCode = 1; }).catch(e => { console.log("::error::" + (e instanceof Stop ? e.message : "Unexpected problem: " + (e.stack || "").split("\n").filter(l => /^\s+at /.test(l))[0]?.trim() + " (" + e.name + ")")); process.exitCode = 1; });
