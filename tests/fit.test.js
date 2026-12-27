const test = require("node:test"), assert = require("node:assert/strict"), zlib = require("node:zlib"), FIT = require("../fit.js"), { build, zip } = require("./fit-builder.js");
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const buf = b => new Uint8Array(b).buffer, read = (o, th) => FIT.read(buf(build(o)), th);

test("steady ride", async () => {
  const { session: s } = await read({ sport: 2, n: 3600, rec: i => ({ p: 200, hr: 140, d: i * 8, alt: 100 }) }, () => ({ ftp: 250, lthr: 165 }));
  assert.equal(s.type, "cardio"); assert.equal(s.sport, "Ride"); assert.equal(s.min, 60); near(s.km, 28.8, .01);
  assert.equal(s.ap, 200); assert.equal(s.np, 200); assert.equal(s.hr, 140); assert.equal(s.date, "2026-06-01");
  assert.deepEqual(s.fit.best, { 5: 200, 60: 200, 300: 200, 1200: 200 }); near(s.fit.dec, 0, .05);
  assert.equal(s.fit.pwz.reduce((a, b) => a + b), 3600); assert.equal(s.fit.pwz[2], 3600); assert.equal(s.fit.hrz[0], 3600);
});
test("local date comes from the watch", async () => {
  assert.equal((await read({ sport: 2, n: 100, offset: 14 * 3600, rec: () => ({ p: 1 }) })).session.date, "2026-06-02");
});
test("uphill run: graded pace is faster, drift shows", async () => {
  const { session: s } = await read({ sport: 1, n: 3000, rec: i => ({ hr: i < 1500 ? 140 : 154, d: i * 3, alt: 100 + i * .3, p: 280 }) });
  near(s.fit.gap, 5.968 / 3.6, .02); near(s.fit.dec, 9.1, .3); assert.equal(s.np, 280);
});
test("flat run has the same graded pace", async () => {
  const { session: s } = await read({ sport: 1, n: 1500, rec: i => ({ d: i * 3, alt: 50 }) }); near(s.fit.gap, 1, .005); assert.equal(s.ap, undefined); assert.equal(s.fit.dec, undefined);
});
test("pause does not count as riding", async () => {
  const { session: s } = await read({ sport: 2, n: 1200, pause: [600, 900], rec: () => ({ p: 200, hr: 130 }) }); assert.equal(s.ap, 200); assert.equal(s.min, 20);
});
test("smart recording fills short gaps", async () => {
  const { session: s } = await read({ sport: 2, n: 1300, every: 5, rec: i => ({ p: i % 100 < 50 ? 100 : 300 }) }); near(s.ap, 200, 5); near(s.fit.best[1200], 200, 5);
});
test("strength, class, no records, big-endian, developer fields", async () => {
  assert.equal((await read({ sport: 10, sub: 20, n: 1800, rec: () => ({ hr: 110 }) })).session.type, "strength");
  assert.equal((await read({ sport: 7, n: 60, rec: () => ({}) })).session.name, "Football");
  assert.equal((await read({ sport: 17, n: 0, timer: 600, rec: () => ({}) })).session.min, 10);
  assert.equal((await read({ sport: 2, n: 600, big: true, dev: true, rec: () => ({ p: 222 }) })).session.ap, 222);
});
test("strength sets and effort", async () => {
  const r = await read({ sport: 10, sub: 20, n: 600, rpe: 80, rec: () => ({ hr: 110 }), sets: [{ cat: 28, reps: 5, kg: 100 }, { rest: true }, { cat: 0, reps: 8, kg: 62.5 }, { cat: 28, reps: 4, kg: 102.5 }, { cat: 19, dur: 60 }, { cat: 21, reps: 9 }, { cat: 65534, reps: 3 }, { cat: 7 }] });
  assert.equal(r.session.effort, 8);
  assert.deepEqual(r.session.exercises, [{ name: "Squat", sets: [{ kg: 100, reps: 5 }, { kg: 102.5, reps: 4 }] }, { name: "Bench press", sets: [{ kg: 62.5, reps: 8 }] }, { name: "Plank", unit: "sec", sets: [{ reps: 60 }] }, { name: "Pull-up", sets: [{ reps: 9 }] }, { name: "Unknown exercise", sets: [{ reps: 3 }] }]);
  assert.equal((await read({ sport: 2, n: 100, sets: [{ cat: 28, reps: 5 }], rec: () => ({ p: 1 }) })).session.exercises, undefined);
});
test("ZIP and gzip", async () => {
  const b = build({ sport: 2, n: 600, rec: () => ({ p: 210 }) });
  assert.equal((await FIT.read(buf(zip("123_ACTIVITY.fit", b)))).session.ap, 210); assert.equal((await FIT.read(buf(zlib.gzipSync(b)))).session.ap, 210);
  await assert.rejects(FIT.read(buf(zip("x.txt", b))), /no FIT file/);
});
test("bad files give a clear message", async () => {
  const b = build({ sport: 2, n: 600, rec: () => ({ p: 210 }) });
  await assert.rejects(FIT.read(buf(b.subarray(0, 900))), /damaged/); const c = Buffer.from(b); c[500] ^= 1; await assert.rejects(FIT.read(buf(c)), /damaged/);
  await assert.rejects(FIT.read(buf(Buffer.from("hello, this is no fit file at all"))), /not a FIT/); await assert.rejects(FIT.read(new ArrayBuffer(0)), /not a FIT/);
  await assert.rejects(FIT.read(buf(zip("a.fit", b).subarray(0, 300))), /damaged/);
});
