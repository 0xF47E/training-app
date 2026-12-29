const test = require("node:test"), assert = require("node:assert/strict"), M = require("../metrics.js");
const near = (a, b, e = .01) => assert.ok(typeof a === "number" && Math.abs(a - b) <= e, `${a} is not ${b}`);
const T = { ftp: 250, runFtp: 300, pace: 4.5, swim: 1.75, lthr: 170, maxhr: 190 }, B = { kg: 80, rhr: 50 };
const S = (sport, o) => ({ type: "cardio", sport, ...o });

test("estimated 1RM", () => {
  near(M.e1rm(100, 5), (116.667 + 112.5) / 2);
  assert.equal(M.e1rm(100, 1), 100); assert.equal(M.e1rm(100, 11), null); assert.equal(M.e1rm(null, 5), null);
  assert.equal(M.best1rm([{ reps: 5 }]), null); assert.equal(M.best1rm(undefined), null);
  assert.equal(M.volume({ exercises: [{ sets: [{ kg: 100, reps: 5 }, { kg: 50, reps: 10 }] }] }), 1000);
});
test("one hour at threshold scores 100, whatever the source", () => {
  near(M.analyse(S("Ride", { min: 60, np: 250 }), T, B).tss, 100);
  near(M.analyse(S("Run", { min: 60, np: 300 }), T, B).tss, 100);
  near(M.analyse(S("Run", { min: 60, km: 60 / 4.5 }), T, B).tss, 100);
  near(M.analyse(S("Swim", { min: 60, km: 60 / 17.5 }), T, B).tss, 100);
  near(M.analyse(S("Row", { min: 60, hr: 170 }), T, B).tss, 100);
  near(M.analyse({ type: "strength", min: 60, effort: 10 }, T, B).tss, 100);
});
test("order of sources", () => {
  const s = S("Ride", { min: 60, np: 200, ap: 180, hr: 150, effort: 5, tss: 77 });
  const src = () => M.analyse(s, T, B).src;
  assert.equal(src(), "typed in"); delete s.tss; assert.equal(src(), "power"); near(M.analyse(s, T, B).tss, 64);
  delete s.np; assert.equal(src(), "average power"); delete s.ap; assert.equal(src(), "heart rate"); delete s.hr; assert.equal(src(), "effort");
  delete s.effort; assert.equal(src(), undefined);
  assert.equal(M.analyse(S("Run", { min: 60, np: 250 }), { ftp: 250 }, {}).tss, undefined, "bike FTP must not score a run");
});
test("power numbers", () => {
  const o = M.analyse(S("Ride", { min: 60, np: 220, ap: 200, hr: 140 }), T, B);
  near(o.vi, 1.1); near(o.if, .88); near(o.kj, 720); near(o.ef, 220 / 140); near(o.wkg, 2.75);
  near(M.normalized(Array(3600).fill(200)), 200);
  assert.ok(M.normalized(Array.from({ length: 3600 }, (_, i) => i % 600 < 300 ? 100 : 300)) > 230);
  assert.equal(M.normalized([1, 2]), null);
  near(M.bestMean([...Array(100).fill(100), ...Array(60).fill(300), ...Array(100).fill(100)], 60), 300);
});
test("slopes", () => {
  assert.equal(M.gradeRatio(10, 0, 0), 1); assert.equal(M.gradeRatio(10), null);
  near(M.runCost(.1), 5.968, .001);
  assert.ok(M.gradeRatio(10, 500, 0) > 1.2); assert.ok(M.gradeRatio(10, 0, 500) < 1);
  assert.equal(M.gradeRatio(10, 300), M.gradeRatio(10, 300, 300));
  near(M.analyse(S("Run", { min: 50, km: 10, up: 0, down: 0 }), T, B).ngp, 5);
  near(M.analyse(S("Run", { min: 50, km: 10, fit: { gap: 1.25 } }), T, B).ngp, 4);
});
test("hike and ruck", () => {
  const o = M.analyse(S("Walk or hike", { min: 120, km: 10, up: 400, down: 400, pack: 20 }), T, B);
  near(o.grade, 8); near(o.climbRate, 200); near(o.flatKm, 14); near(o.carried, 200); near(o.packShare, 25); near(o.liftKj, 392.4);
  const bare = M.analyse(S("Walk or hike", { min: 120, km: 10 }), T, B);
  assert.ok(o.kcal > bare.kcal && bare.kcal > 500 && bare.kcal < 800, String(bare.kcal)); assert.equal(bare.grade, undefined);
  assert.equal(M.analyse(S("Walk or hike", { min: 60, km: 10 }), T, B).kcal, undefined, "too fast for the equation");
});
test("fitness, fatigue and form", () => {
  const p = M.pmc(Array(500).fill(80)); near(p.at(-1).ctl, 80); near(p.at(-1).atl, 80); near(p.at(-1).tsb, 0);
  const q = M.pmc([42, 0]); near(q[0].ctl, 1); near(q[0].atl, 6); assert.equal(q[0].tsb, 0); near(q[1].tsb, -5);
});
test("monotony, prediction, normal range", () => {
  const m = M.monotony([300, 0, 300, 0, 300, 0, 0]); near(m.load, 900); near(m.monotony, 128.571 / 160.357, .001); near(m.strain, 900 * m.monotony);
  assert.equal(M.monotony([5, 5, 5, 5, 5, 5, 5]), null); assert.equal(M.monotony([0, 0, 0, 0, 0, 0, 0]), null);
  near(M.riegel(20, 5, 10), 41.7, .01); assert.equal(M.riegel(3, 1, 10), null);
  const n = M.normal(Array.from({ length: 60 }, (_, i) => i % 2 ? 48 : 52)); near(n[59].lo, 50 - 1.0085, .001); assert.equal(n[5].lo, null); assert.equal(n[1].avg, null);
  near(M.normal(Array(60).fill(60), true)[59].hi, 60);
});
test("missing values never produce a number", () => {
  for (const s of [{}, { type: "cardio" }, S("Run", {}), S("Ride", { np: 200 }), S("Swim", { km: 1 }), S("Walk or hike", { up: 5 }), S("Walk or hike", { km: 5 }), { type: "strength" }, { type: "class", min: 5 }])
    for (const [t, b] of [[{}, {}], [T, {}], [{}, B], [T, B]]) for (const [k, v] of Object.entries(M.analyse(s, t, b))) assert.ok(v == null || typeof v !== "number" || isFinite(v), k + " " + v);
});

const close = (a, b, d) => assert(Math.abs(a - b) <= d, `${a} is not ${b}`), fill = (n, f) => Array.from({ length: n }, (_, i) => f(i));
test("readiness", () => {
  const hrv = fill(67, i => 60 + i % 5), rhr = fill(67, i => 48 + i % 3), sleep = fill(67, () => 7.5), end = (a, n, v) => [...a.slice(0, a.length - n), ...Array(n).fill(v)];
  const go = o => M.readiness({ hrv, rhr, sleep, ...o });
  assert.equal(go({}).hint, "go"); assert.equal(go({ hrv: end(hrv, 7, 50) }).hint, "easy"); assert.equal(go({ hrv: end(hrv, 7, 80) }).hint, "go"); // high HRV is no warning
  assert.equal(go({ rhr: end(rhr, 7, 56) }).hint, "watch"); assert.equal(go({ sleep: end(sleep, 1, 6) }).hint, "watch"); assert.equal(go({ sleep: end(sleep, 1, 6.5) }).hint, "go");
  assert.deepEqual(go({ rhr: end(rhr, 7, 56), sleep: end(sleep, 1, 5) }).warns, ["rhr", "sleep"]); assert.equal(go({ rhr: end(rhr, 7, 56), sleep: end(sleep, 1, 5) }).hint, "easy");
  assert.equal(go({ hrv: end(hrv, 1, null), sleep: end(sleep, 1, null) }).hint, "wait"); assert.equal(go({ hrv: end(hrv, 1, null) }).hint, "go"); assert(!go({ sleep: end(sleep, 1, null) }).rows.sleep);
  assert.equal(M.readiness({ rhr }).hint, "go"); assert.equal(M.readiness({ rhr: end(rhr, 1, null) }).hint, "wait");
  assert.deepEqual([M.readiness({ hrv: end(Array(67).fill(null), 13, 60) }).hint, M.readiness({ hrv: end(Array(67).fill(null), 13, 60) }).most], ["new", 13]); assert.equal(M.readiness({}).most, 0);
});
test("forecast", () => {
  close(fill(14, i => M.taperShare(i + 1)).reduce((a, b) => a + b, 0) / 14, .5, .002); assert.equal(M.taperShare(15), 1); assert(M.taperShare(1) < M.taperShare(14));
  const loads = fill(60, i => i % 2 ? 100 : 0), a = M.forecast(loads, 350, 30), b = M.forecast(loads, 350, 30, false);
  let c = 0, f = 0; for (const x of [...loads, ...Array(29).fill(50)]) { c += (x - c) / 42; f += (x - f) / 7; }
  close(b.curve.at(-1).ctl, c, 1e-9); close(b.curve.at(-1).tsb, c - f, 1e-9); assert.equal(b.curve.length, 31); assert.equal(a.plan.length, 29); close(b.curve[0].ctl, M.pmc(loads).at(-1).ctl, 1e-9);
  assert(a.curve.at(-1).tsb > b.curve.at(-1).tsb + 5 && a.curve.at(-1).ctl < b.curve.at(-1).ctl); close(a.plan.slice(-14).reduce((x, y) => x + y, 0), 350, 2);
  const one = M.forecast(loads, 350, 1); assert.equal(one.plan.length, 0); assert.equal(one.curve.length, 2); assert.equal(M.forecast(loads, 350, 0), null); assert.equal(M.forecast([], 350, 9), null);
});
test("records", () => {
  const lift = (id, date, name, kg, reps, o) => ({ id, date, type: "strength", exercises: [{ name, sets: [{ kg, reps }], ...o }] }), run = (id, date, fast, o) => ({ id, date, type: "cardio", sport: "Run", fast, ...o });
  const all = [lift("c", "2026-12-03", "squat ", 110, 5), lift("a", "2026-12-01", "Squat", 100, 5), lift("b", "2026-12-02", "Squat", 100, 5), lift("d", "2026-12-04", "Unknown exercise", 200, 5), lift("e", "2026-12-04", "Pull-up", undefined, 9), lift("f", "2026-12-04", "Plank", 20, 9, { unit: "sec" }),
    run("r1", "2026-12-01", { 1000: 240, 5000: 1300 }), run("r2", "2026-12-05", { 1000: 230, 5000: 1300, 10000: 60 }, { fit: { best: { 60: 400 } } }), run("r3", "2026-12-06", {}), { ...run("x", "2026-12-06", { 1000: 200 }), sport: "Ride", fit: { best: { 60: 500 } } },
    { id: "h", date: "2026-12-01", type: "cardio", sport: "Walk or hike", km: 4, pack: 40, up: 100 }, { id: "i", date: "2026-12-02", type: "cardio", sport: "Walk or hike", km: 12, pack: 20 }];
  const r = Object.fromEntries(M.records(all).map(x => [x.group + "|" + x.key, x]));
  assert.deepEqual(Object.keys(r).sort(), ["bikePower|60", "hike|km", "hike|pack", "hike|up", "lift|squat", "runPower|60", "run|1000", "run|5000"]);
  assert.equal(r["lift|squat"].id, "c"); assert.equal(r["lift|squat"].prevDate, "2026-12-01"); assert.equal(r["run|1000"].v, 230); assert.equal(r["run|1000"].prev, 240); assert.equal(r["run|5000"].id, "r1"); assert.equal(r["run|5000"].prev, undefined); assert.equal(r["hike|pack"].v, 20); assert.equal(r["bikePower|60"].v, 500);
  assert.equal(M.records(all.filter(s => s.id !== "c")).find(x => x.key === "squat").id, "a"); assert.deepEqual(M.records([]), []);
});
