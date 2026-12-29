// Runs garmin/sync.js against the simulated servers in garmin-server.js.
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const S = require("../garmin/sync.js"), { build } = require("./fit-builder.js"), { world, act, NOW } = require("./garmin-server.js");
const TODAY = "2026-12-20";
const day = n => new Date(Date.parse(TODAY) - n * 864e5).toISOString().slice(0, 10);

test("types of activities", () => {
  const k = (t, d = 0) => { const x = S.kindOf(t, d); return x && (x.sport || x.name || x.type); };
  for (const [t, x] of Object.entries({ running: "Run", trail_running: "Run", virtual_run: "Run", ultra_run: "Run", road_biking: "Ride", virtual_ride: "Ride", e_bike_fitness: "Ride", gravel_cycling: "Ride", lap_swimming: "Swim", open_water_swimming: "Swim", hiking: "Walk or hike", rucking: "Walk or hike", casual_walking: "Walk or hike", rowing_v2: "Row", indoor_rowing: "Row", indoor_cardio: "Other", elliptical: "Other", strength_training: "strength", mobility: "mobility", yoga: "Yoga", soccer: "Football", hiit: "HIIT", tennis_v2: "Tennis", multi_sport: "Other", swimrun: "Other", other: "Training" })) assert.equal(k(t), x, t);
  for (const t of ["breathwork", "meditation", "transition_v2", "swimToBikeTransition_v2", "motorcycling"]) assert.equal(k(t), null, t);
  assert.equal(k("other", 5000), "Other"); assert.equal(k("horseback_riding"), "Horseback riding");
});

test("activities with file, details, pack, effort and sets", async t => {
  const w = await world(t);
  w.acts = [act(1, day(1), "road_biking", { distance: 30000, averageHR: 141.4, avgPower: 180, normPower: 199, elevationGain: 210.4, elevationLoss: 0 }), act(2, day(2), "strength_training", { averageHR: 101, summarizedExerciseSets: [{ category: "SQUAT", subCategory: "BARBELL_BACK_SQUAT" }, { category: "BENCH_PRESS", subCategory: "A" }, { category: "BENCH_PRESS", subCategory: "B" }] }), act(3, day(3), "rucking", { distance: 10000, duration: 7200, elevationGain: 300 }), act(4, day(4), "yoga", { averageHR: 80 }), act(5, day(4), "breathwork"), act(6, day(5), "running", { distance: 10000, averageHR: 150 })];
  w.details = { 1: { directWorkoutRpe: 70, functionalThresholdPower: 250 }, 3: { beginPackWeight: 15000 }, 6: { lactateThresholdSpeed: 0.3704, functionalThresholdPower: 310 } };
  w.files = { 1: build({ sport: 2, n: 3600, rec: i => ({ p: i % 600 < 300 ? 160 : 260, hr: 140, d: i * 8, alt: 100 }) }), 2: build({ sport: 10, sub: 20, n: 3600, sets: [{ cat: 28, reps: 5, kg: 100 }, { cat: 0, reps: 8, kg: 60 }], rec: () => ({ hr: 100 }) }), 4: Buffer.from("broken") };
  w.zones = [{ sport: "DEFAULT", maxHeartRateUsed: 188 }, { sport: "RUNNING", maxHeartRateUsed: 190, lactateThresholdHeartRateUsed: 170 }];
  assert.equal(await w.run(), "ok"); const i = w.items(); assert.equal(Object.keys(i).length, 5);
  const r = i["garmin-1"]; assert.equal(r.type, "cardio"); assert.equal(r.sport, "Ride"); assert.equal(r.km, 30); assert.equal(r.min, 60); assert.equal(r.effort, 7); assert.equal(r.up, 210); assert.equal(r.down, 0); assert.equal(r.ap, 210); assert(r.np > 210); assert(r.fit.pwz && r.fit.hrz && r.fit.best); assert.equal(r.updated, Date.parse(day(1) + "T09:00:00Z"));
  assert.deepEqual(i["garmin-2"].exercises, [{ name: "Barbell back squat", sets: [{ kg: 100, reps: 5 }] }, { name: "Bench press", sets: [{ kg: 60, reps: 8 }] }]);
  assert.equal(i["garmin-3"].pack, 15); assert.equal(i["garmin-4"].name, "Yoga"); assert.equal(i["garmin-4"].hr, 80); assert.equal(i["garmin-6"].hr, 150);
  assert.deepEqual(["ftp", "runFtp", "pace", "lthr", "maxhr"].map(f => S.validOn(w.items("v"), f, TODAY)), [250, 310, 4.5, 170, 190]);
  assert.deepEqual([w.state().last.status, w.state().last.added, w.state().left, w.state().complete], ["ok", 5, 0, true]);
  assert(!w.log.some(m => /250|good|abc\.def|hubtoken|188/.test(m)), w.log.join("|"));
  const puts = w.puts, files = w.asked.filter(x => x.includes("download")).length; await w.run(); assert.equal(w.puts, puts + 1, "only the report changes"); assert.equal(w.asked.filter(x => x.includes("download")).length, files);
});

test("edited, deleted and hand-logged sessions", async t => {
  const w = await world(t); w.acts = [act(1, day(1), "running", { distance: 10000, averageHR: 150 }), act(2, day(2), "running", { distance: 5000 }), act(3, day(3), "strength_training", { averageHR: 99 }), act(4, day(4), "running", { distance: 8000, averageHR: 160 })];
  const mine = { id: "h1", type: "strength", date: day(3), min: 62, effort: 9, notes: "good", created: 5, updated: 500, exercises: [{ name: "Squat", sets: [{ kg: 100, reps: 5 }] }] }, other = { id: "h2", type: "cardio", sport: "Run", date: day(4), min: 20, created: 5, updated: 500 };
  w.set("training-log.json", { version: 1, items: { settings: { id: "settings", goal: 4, updated: 9 }, h1: mine, h2: other } });
  await w.run(); let i = w.items(); assert.equal(Object.keys(i).length, 6); assert.deepEqual(i.h1, { ...mine, garmin: 3, updated: 501, hr: 99 }); assert.deepEqual(i.h2, other); assert(i["garmin-4"]);
  i["garmin-1"] = { ...i["garmin-1"], km: 9.5, updated: NOW }; i["garmin-2"] = { id: "garmin-2", deleted: true, updated: NOW }; i.h1 = { id: "h1", deleted: true, updated: NOW }; w.set("training-log.json", { version: 1, items: i });
  await w.run(); assert.deepEqual(w.items(), i, "nothing comes back");
  // An offline device overwrote the completed session: filled again, not doubled.
  i.h1 = { ...mine, updated: NOW + 5 }; w.set("training-log.json", { version: 1, items: i }); await w.run(); assert.equal(w.items().h1.hr, 99); assert(!w.items()["garmin-3"]);
});

test("vitals: late sleep, own values, deletions", async t => {
  const w = await world(t); w.daily = { [TODAY]: { heartRate: { restingValue: 48 }, stress: { avgLevel: 20 }, bodyBattery: { maxValue: 80 } }, [day(1)]: { heartRate: { restingValue: 50 } }, [day(80)]: { heartRate: { restingValue: 55 } }, [day(2)]: { heartRate: { restingValue: 0 }, stress: { avgLevel: -1 } } };
  w.hrv = { [TODAY]: 62 }; w.weight = { [TODAY]: 80500, [day(1)]: 81.2 }; w.vo2 = [{ generic: { calendarDate: day(3), vo2MaxPreciseValue: 52.34 }, cycling: null }];
  w.set("training-vitals.json", { version: 1, items: { ["v-" + day(1)]: { id: "v-" + day(1), date: day(1), kg: 79, updated: 700 } } });
  await w.run(); let v = w.items("v"), T = "v-" + TODAY;
  assert.deepEqual(v[T], { id: T, date: TODAY, rhr: 48, stress: 20, battery: 80, hrv: 62, kg: 80.5, g: { rhr: 48, stress: 20, battery: 80, hrv: 62, kg: 80.5 }, updated: Date.parse(TODAY) });
  assert.equal(v["v-" + day(1)].kg, 79); assert.equal(v["v-" + day(1)].rhr, 50); assert(v["v-" + day(80)]); assert.equal(v["v-" + day(3)].vo2, 52.3); assert(!v["v-" + day(2)]);
  w.sleep = { [TODAY]: { sleepTimeSeconds: 27000, deepSleepSeconds: 5400, lightSleepSeconds: 14400, remSleepSeconds: 7200, awakeSleepSeconds: 600, sleepScores: { overall: { value: 83 } } } }; w.daily[TODAY] = { heartRate: { restingValue: 47 }, stress: { avgLevel: 30 } };
  v[T] = { ...v[T], rhr: 52, updated: NOW }; delete v[T].hrv; v["v-" + day(1)] = { id: "v-" + day(1), deleted: true, updated: NOW }; w.set("training-vitals.json", { version: 1, items: v }); w.asked = [];
  await w.run(); v = w.items("v"); assert.equal(v[T].rhr, 52); assert(!("hrv" in v[T])); assert.equal(v[T].stress, 30); assert.deepEqual([v[T].sleep, v[T].score, v[T].deep, v[T].light, v[T].rem, v[T].awake], [7.5, 83, 1.5, 4, 2, .17]); assert.equal(v[T].updated, NOW + 1); assert(v["v-" + day(1)].deleted);
  assert.equal(w.asked.filter(x => x.includes("dailysummaries")).length, 1); assert(w.asked.some(x => x.includes("startDate=" + day(7))));
  // After three weeks without a run, the gap is read as well.
  w.asked = []; await w.run({}, NOW + 21 * 864e5); assert(w.asked.some(x => x.includes("dailysummaries?startDate=" + TODAY)));
});

test("Garmin's thresholds win, each from its own day", async t => {
  const w = await world(t), ride = (id, n, ftp) => { w.acts.push(act(id, day(n), "cycling", { distance: 1000 })); w.details[id] = { functionalThresholdPower: ftp }; };
  ride(1, 1, 260); ride(2, 10, 250); ride(3, 12, 250); ride(4, 20, 240);
  w.set("training-vitals.json", { version: 1, items: { ["t-" + day(15)]: { id: "t-" + day(15), date: day(15), ftp: 300, swim: 1.75, updated: 700 } } });
  await w.run(); const at = (f, n) => S.validOn(w.items("v"), f, day(n)); assert.deepEqual([1, 10, 12, 20].map(n => at("ftp", n)), [260, 250, 250, 240]); assert.equal(at("swim", 0), 1.75);
  const v = w.items("v"); v["t-" + TODAY] = { id: "t-" + TODAY, date: TODAY, ftp: 280, swim: 1.6, updated: NOW }; w.set("training-vitals.json", { version: 1, items: v }); await w.run(); assert.equal(at("ftp", 0), 260); assert.equal(at("swim", 0), 1.6); assert.equal(at("ftp", 10), 250);
  const n = w.puts; await w.run(); assert.equal(w.puts, n);
});

test("history in batches and several pages", async t => {
  const w = await world(t, { page: 20 }); for (let i = 0; i < 95; i++) w.acts.push(act(1000 + i, day(i % 88), "running", { distance: 5000 + i, duration: 1800 }));
  await w.run(); assert.equal(Object.keys(w.items()).length, 40); assert.equal(w.state().left, 55); assert(w.items()["garmin-1000"]); await w.run(); await w.run(); assert.equal(Object.keys(w.items()).length, 95); assert(w.state().complete);
});

test("multisport: parts count, not the parent", async t => {
  const w = await world(t); w.acts = [act(1, day(1), "multi_sport", { distance: 50000, parent: true }), act(2, day(1), "open_water_swimming", { distance: 1500, parentId: 1 }), act(3, day(1), "transition_v2", { parentId: 1 }), act(4, day(1), "running", { distance: 10000, parentId: 1 })];
  await w.run(); assert.deepEqual(Object.keys(w.items()).sort(), ["garmin-2", "garmin-4"]);
});

test("too many requests", async t => {
  let w = await world(t, { tokenLimit: true }); assert.equal(await w.run(), "limited"); assert.equal(w.signIns, 1); assert(w.state().last.until > Date.now() + 7e6); assert.equal(await w.run({}, Date.now()), "skipped"); assert.equal(w.signIns, 1);
  let n = 0; w = await world(t, { retry: 0.01, fail: { "/hrv-service": () => n++ < 1 ? 429 : 0 } }); w.hrv = { [TODAY]: 60 }; assert.equal(await w.run(), "ok"); assert.equal(w.items("v")["v-" + TODAY].hrv, 60);
  n = 0; w = await world(t, { retry: 900, fail: { "/download-service": () => ++n > 2 ? 429 : 0 } }); w.daily = { [TODAY]: { heartRate: { restingValue: 48 } } }; w.acts = [1, 2, 3, 4].map(i => act(i, day(i), "running", { distance: 5000 }));
  assert.equal(await w.run(), "limited"); assert.equal(Object.keys(w.items()).length, 2); assert.equal(w.items("v")["v-" + TODAY].rhr, 48); assert.equal(w.state().left, 2);
});

test("key and server problems", async t => {
  const w = await world(t); assert.equal(await w.run({ GARMIN_PERSONAL_API_KEY: "old" }), "key"); assert.match(w.state().last.message, /rejected the key/); assert.equal(await w.run({ GARMIN_PERSONAL_API_KEY: "" }), "key"); assert.match(w.state().last.message, /missing/);
  w.fail = { "/search/activities": 503, "/sleep-service": 500 }; w.daily = { [TODAY]: { heartRate: { restingValue: 48 } } }; assert.equal(await w.run(), "error"); assert(w.items("v")["v-" + TODAY]); assert(!w.state().vitals);
  w.fail = { "/download-service": 500 }; w.acts = [act(1, day(1), "running", { distance: 5000 })]; await w.run(); await w.run(); assert(!w.items()["garmin-1"]); assert(w.state().vitals); await w.run(); assert(w.items()["garmin-1"], "totals after three tries");
  w.private = false; await assert.rejects(w.run(), /public/);
  const x = await world(t); x.hub["training-log.json"] = { sha: "1", text: Buffer.from("oops").toString("base64") }; await assert.rejects(x.run(), /can't be read/); assert.equal(x.hub["training-log.json"].sha, "1"); assert.equal(x.signIns, 0);
});

test("a device saves at the same moment, large files", async t => {
  const w = await world(t, { big: true }); w.acts = [act(1, day(1), "running", { distance: 5000 })]; let once = true;
  w.race = f => { if (f !== "training-log.json" || !once) return false; once = false; w.set(f, { version: 1, items: { new1: { id: "new1", type: "class", name: "Yoga", date: TODAY, updated: NOW } } }); return true; };
  await w.run(); assert.deepEqual(Object.keys(w.items()).sort(), ["garmin-1", "new1"]); assert.equal(w.state().last.added, 1);
});

test("three times a day", async t => {
  const w = await world(t), cron = { GITHUB_EVENT_NAME: "schedule" }, at = s => Date.parse(s), go = async s => w.run(cron, at(s));
  assert.equal(await go("2026-12-20T06:52:00Z"), "ok"); assert.equal(await go("2026-12-20T07:22:00Z"), "skipped"); assert.equal(await go("2026-12-20T09:30:00Z"), "skipped"); assert.equal(await go("2026-12-20T12:52:00Z"), "ok"); assert.equal(await go("2026-12-20T18:52:00Z"), "ok"); assert.equal(await go("2026-12-20T23:30:00Z"), "skipped"); assert.equal(w.signIns, 3);
  w.fail = { "/search/activities": 503 }; assert.equal(await go("2026-12-21T06:52:00Z"), "error"); w.fail = {}; assert.equal(await go("2026-12-21T07:22:00Z"), "ok");
  assert.equal(await go("2027-07-01T05:52:00Z"), "ok"); assert.equal(await go("2027-07-01T06:22:00Z"), "skipped"); // summer time
});

test("fastest times: with new runs, and once for earlier ones", async t => {
  const w = await world(t), run = (id, n, o) => act(id, day(n), "running", { distance: 10000, ...o }); w.acts = [run(1, 1), run(2, 2), run(3, 3), act(9, day(4), "cycling", { distance: 9000, fastestSplit_5000: 500 })];
  w.set("training-log.json", { version: 1, items: { h1: { id: "h1", type: "cardio", sport: "Run", date: day(3), min: 60, created: 5, updated: 500 } } });
  await w.run(); let i = w.items(); assert.equal(i["garmin-1"].fast, undefined); const asked = w.asked.length; await w.run(); const usual = w.asked.length - asked;
  i["garmin-1"] = { ...i["garmin-1"], km: 9.5, updated: NOW }; i["garmin-2"] = { id: "garmin-2", deleted: true, updated: NOW }; w.set("training-log.json", { version: 1, items: i });
  for (const a of w.acts) Object.assign(a, { fastestSplit_1000: 250.04, fastestSplit_5000: 1400, fastestSplit_21098: null }); w.acts.push(run(4, 0, { fastestSplit_1000: 245 })); w.asked = []; await w.run();
  const n = w.items(), fast = { 1000: 250, 5000: 1400 }; assert.deepEqual(n["garmin-1"], { ...i["garmin-1"], fast, updated: NOW + 1 }); assert.deepEqual(n["garmin-2"], i["garmin-2"]); assert.deepEqual(n.h1.fast, fast); assert.equal(n["garmin-9"].fast, undefined); assert.deepEqual(n["garmin-4"].fast, { 1000: 245 });
  assert.equal(w.asked.length, usual + 2, "only the new run is fetched"); assert.equal(w.state().last.added, 1);
  n["garmin-1"] = { ...n["garmin-1"], fast: {} }; w.set("training-log.json", { version: 1, items: n }); await w.run(); assert.deepEqual(w.items(), n, "removed times stay removed");
});
