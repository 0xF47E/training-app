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
