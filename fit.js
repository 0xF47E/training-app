// Reads a FIT activity file, or the ZIP that Garmin Connect exports, on the device itself.
"use strict";
const FIT = (() => {
  const math = typeof M !== "undefined" ? M : require("./metrics.js");
  const EPOCH = 631065600; // FIT counts seconds from 1989-12-31 UTC
  const fail = m => { throw Error(m); };
  const DAMAGED = "This file is damaged or incomplete. Export it again.";

  async function inflate(bytes, format) {
    if (typeof DecompressionStream === "undefined") fail("This browser can't open compressed files. Unzip it first and pick the .fit file.");
    try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format))).arrayBuffer()); } catch { fail(DAMAGED); }
  }
  async function unpack(u) {
    if (u[0] === 0x1f && u[1] === 0x8b) return inflate(u, "gzip");
    if (!(u[0] === 0x50 && u[1] === 0x4b)) return u;
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) fail(DAMAGED);
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n--;) {
      if (v.getUint32(p, true) !== 0x02014b50) fail(DAMAGED);
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), len = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      if (/\.fit$/i.test(new TextDecoder().decode(u.subarray(p + 46, p + 46 + len)))) {
        const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = u.subarray(from, from + size);
        return method === 8 ? inflate(data, "deflate-raw") : data;
      }
      p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    fail("There is no FIT file in this ZIP.");
  }

  const CRC = [0, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
  function crc(u) { let c = 0; for (const b of u) { let t = CRC[c & 15]; c = (c >> 4) & 0xfff ^ t ^ CRC[b & 15]; t = CRC[c & 15]; c = (c >> 4) & 0xfff ^ t ^ CRC[b >> 4]; } return c; }

  // Only the integer types the fields below use, with the value that means "no data".
  const TYPES = { 0x00: [1, "getUint8", 0xff], 0x02: [1, "getUint8", 0xff], 0x84: [2, "getUint16", 0xffff], 0x86: [4, "getUint32", 0xffffffff] };
  // message number: {field number: [name, scale, offset]}
  const FIELDS = {
    0: { 0: ["type"] },
    18: { 2: ["start"], 5: ["sport"], 6: ["sub"], 7: ["elapsed", 1000], 8: ["timer", 1000], 9: ["dist", 100], 16: ["hr"], 20: ["ap"], 22: ["up"], 23: ["down"], 34: ["np"], 45: ["ftp"], 193: ["rpe", 10] },
    20: { 253: ["t"], 2: ["alt0", 5, 500], 3: ["hr"], 5: ["d", 100], 6: ["v0", 1000], 7: ["p"], 73: ["v", 1000], 78: ["alt", 5, 500] },
    21: { 253: ["t"], 0: ["event"], 1: ["kind"] },
    34: { 253: ["t"], 5: ["local"] },
    225: { 0: ["dur", 1000], 3: ["reps"], 4: ["kg", 16], 5: ["active"], 7: ["cat"] }
  };
  function messages(u) {
    if (u.length < 14 || new TextDecoder().decode(u.subarray(8, 12)) !== ".FIT") fail("This is not a FIT file. In Garmin Connect, use Export file on the activity.");
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength), end = u[0] + v.getUint32(4, true);
    if (u.length < end + 2 || crc(u.subarray(0, end)) !== v.getUint16(end, true)) fail(DAMAGED);
    const defs = {}, out = []; let p = u[0], last = 0;
    while (p < end) {
      const head = u[p++], packed = head & 0x80, id = packed ? head >> 5 & 3 : head & 15;
      if (!packed && head & 0x40) {
        const little = !u[p + 1], num = v.getUint16(p + 2, little), fields = []; let n = u[p + 4], size = 0; p += 5;
        for (; n--; p += 3) { fields.push([u[p], u[p + 1], u[p + 2], size]); size += u[p + 1]; }
        if (head & 0x20) for (n = u[p++]; n--; p += 3) size += u[p + 1];
        defs[id] = { num, little, fields, size }; continue;
      }
      const d = defs[id]; if (!d || p + d.size > end) fail(DAMAGED);
      const m = { num: d.num }, want = FIELDS[d.num] || {};
      for (const [f, size, type, at] of d.fields) {
        const w = want[f], T = TYPES[type];
        if (!T || size % T[0] || !(w || f === 253)) continue;
        // Some fields are lists. The first value is the one that counts.
        const x = v[T[1]](p + at, d.little); if (x === T[2]) continue;
        if (f === 253) last = x;
        if (w) m[w[0]] = x / (w[1] || 1) - (w[2] || 0);
      }
      if (packed) { last += ((head & 31) - (last & 31) + 32) & 31; if (want[253]) m.t = last; }
      p += d.size; if (FIELDS[d.num]) out.push(m);
    }
    return out;
  }

  // One entry per second of moving time. Short gaps repeat the last value, pauses are cut out.
  function seconds(msgs, from, to) {
    const out = []; let prev = null, paused = false;
    for (const m of msgs) {
      if (m.num === 21 && m.event === 0) { if (m.kind === 0) paused = false; else if ([1, 4, 8, 9].includes(m.kind)) { paused = true; prev = null; } continue; }
      if (m.num !== 20 || m.t == null || m.t < from || m.t > to) continue;
      const r = { t: m.t, hr: m.hr || null, p: m.p ?? null, d: m.d ?? null, alt: m.alt ?? m.alt0 ?? null, v: m.v ?? m.v0 ?? null };
      if (prev) { const gap = r.t - prev.t; if (gap <= 0) continue; if (r.v == null && r.d != null && prev.d != null && gap <= 30) r.v = (r.d - prev.d) / gap; if (gap <= 30) for (let i = 1; i < gap; i++) out.push({ ...prev, t: prev.t + i }); }
      out.push(r); prev = paused ? null : r;
    }
    return out;
  }
  // Effort-equivalent speed on the flat, slope taken over stretches of about 100 m.
  function flatSpeed(sec) {
    if (sec.filter(r => r.alt != null && r.d != null && r.v != null).length < sec.length * .9) return null;
    const out = sec.map(r => r.v || 0); let a = 0;
    for (let i = 1; i < sec.length; i++) {
      const A = sec[a], B = sec[i], dd = B.d - A.d;
      if (A.d == null || A.alt == null) { a = i; continue; }
      if (dd < 100 && i < sec.length - 1 || B.alt == null || B.d == null) continue;
      if (dd >= 30) { const f = math.slopeFactor((B.alt - A.alt) / dd); for (let j = a; j < i + (i === sec.length - 1); j++) out[j] *= f; }
      a = i;
    }
    return out;
  }
  // Upper limits as a share of the threshold: Coggan for power, Friel for heart rate.
  const POWER = [.55, .75, .9, 1.05, 1.2, 1.5], HEART = [.85, .9, .95, 1];
  function zones(vals, threshold, limits) {
    if (!threshold || !vals.length) return null;
    const z = Array(limits.length + 1).fill(0);
    for (const x of vals) { const i = limits.findIndex(l => x / threshold < l); z[i < 0 ? limits.length : i]++; }
    return z;
  }

  const CARDIO = { 1: "Run", 2: "Ride", 5: "Swim", 11: "Walk or hike", 15: "Row", 16: "Walk or hike", 17: "Walk or hike", 21: "Ride" };
  const OTHER = [3, 12, 13, 14, 18, 19, 30, 33, 35, 37, 41, 42, 88];
  const CLASSES = { 6: "Basketball", 7: "Football", 8: "Tennis", 9: "American football", 25: "Golf", 31: "Climbing", 47: "Boxing", 62: "HIIT", 64: "Racket sport", 70: "Team sport", 72: "Rugby", 73: "Hockey", 75: "Volleyball", 80: "Martial arts", 83: "Dance" };
  function kind(sport, sub, dist) {
    if (CARDIO[sport]) return { type: "cardio", sport: CARDIO[sport] };
    if (sub === 14) return { type: "cardio", sport: "Row" };
    if (sub === 20) return { type: "strength" };
    if (sub === 43) return { type: "class", name: "Yoga" };
    if (sub === 44) return { type: "class", name: "Pilates" };
    if (sport === 86 || sub === 19) return { type: "mobility" };
    if (CLASSES[sport]) return { type: "class", name: CLASSES[sport] };
    return OTHER.includes(sport) || sport === 4 || dist > 0 ? { type: "cardio", sport: "Other" } : { type: "class", name: "Training" };
  }

  // Garmin's exercise categories. Names that the app already uses are spelled the same way.
  const EXERCISES = "Bench press,Calf raise,Cardio,Carry,Chop,Core,Crunch,Curl,Deadlift,Flye,Hip raise,Hip stability,Hip swing,Hyperextension,Lateral raise,Leg curl,Leg raise,Lunge,Olympic lift,Plank,Plyo,Pull-up,Push-up,Row,Shoulder press,Shoulder stability,Shrug,Sit-up,Squat,Total body,Triceps extension,Warm-up,Run,Bike,Cardio,Move,Pose,Banded exercises,Battle rope,Elliptical,Floor climb,Indoor bike,Indoor row,Ladder,Sandbag,Sled,Sledge hammer,Stair stepper,,Suspension,Tire,,Run,Bike".split(",");
  function strength(msgs) {
    const by = new Map();
    for (const m of msgs) {
      if (m.num !== 225 || m.active !== 1) continue;
      const hold = m.cat === 19, reps = hold ? Math.round(m.dur || 0) : m.reps; if (!reps) continue;
      const cat = m.cat ?? 65534; if (!by.has(cat)) by.set(cat, { name: EXERCISES[cat] || "Unknown exercise", ...(hold ? { unit: "sec" } : {}), sets: [] });
      by.get(cat).sets.push({ ...(m.kg ? { kg: Math.round(m.kg * 4) / 4 } : {}), reps });
    }
    return [...by.values()];
  }

  // thresholds: day -> {ftp, runFtp, lthr}. Returns the fields of a session, plus notes for the person.
  async function read(buffer, thresholds = () => ({})) {
    let msgs; const raw = await unpack(new Uint8Array(buffer));
    try { msgs = messages(raw); } catch (e) { if (e instanceof RangeError) fail(DAMAGED); throw e; }
    const type = msgs.find(m => m.num === 0)?.type; if (type != null && type !== 4) fail("This FIT file is not a recorded activity.");
    const all = msgs.filter(m => m.num === 18 && m.start != null); if (!all.length) fail("This FIT file holds no activity.");
    const s = all.reduce((a, b) => (b.timer || 0) > (a.timer || 0) ? b : a), notes = [];
    if (all.length > 1) notes.push("The file holds several sports. Only the longest one was used.");
    const act = msgs.find(m => m.num === 34 && m.local != null && m.t != null);
    const at = new Date((s.start + EPOCH) * 1000), shift = act ? act.local - act.t : -at.getTimezoneOffset() * 60;
    const date = new Date((s.start + EPOCH + shift) * 1000).toISOString().slice(0, 10);
    const k = kind(s.sport, s.sub, s.dist), run = k.sport === "Run", ride = k.sport === "Ride", o = { ...k, date }, fit = {}, th = thresholds(date) || {};
    const r1 = x => Math.round(x * 10) / 10, r3 = x => Math.round(x * 1000) / 1000;
    if (s.timer) o.min = Math.round(s.timer / 60 * 100) / 100;
    if (s.dist && k.type === "cardio") o.km = r3(s.dist / 1000);
    if (s.hr) o.hr = s.hr;
    if (k.type === "cardio") { if (s.up != null) o.up = s.up; if (s.down != null) o.down = s.down; }

    const sec = seconds(msgs, s.start, s.start + (s.elapsed || s.timer || 0) + 1), hr = sec.filter(r => r.hr).map(r => r.hr);
    if (hr.length >= 60) { o.hr ??= Math.round(math.mean(hr)); const z = zones(hr, th.lthr, HEART); if (z) fit.hrz = z; }
    let work = null;
    if (run || ride) {
      const pw = sec.filter(r => r.p != null).map(r => r.p);
      if (pw.length >= 60 && pw.length > sec.length / 2 && pw.some(Boolean)) {
        o.ap = Math.round(math.mean(pw)); o.np = Math.round(math.normalized(pw));
        const z = zones(pw, ride ? th.ftp : th.runFtp, POWER); if (z) fit.pwz = z;
        fit.best = {}; for (const n of [5, 60, 300, 1200]) { const b = math.bestMean(pw, n); if (b) fit.best[n] = Math.round(b); }
        work = r => r.p || 0;
      } else { if (s.ap) o.ap = s.ap; if (s.np) o.np = s.np; }
    }
    if (run && s.dist && s.timer) {
      const flat = flatSpeed(sec), ngs = flat && math.normalized(flat);
      if (ngs) { fit.gap = r3(ngs / (s.dist / s.timer)); sec.forEach((r, i) => r.flat = flat[i]); work = r => r.flat; }
    }
    // Aerobic decoupling: how far output per heartbeat drops from the first half to the second.
    const both = work ? sec.filter(r => r.hr) : [];
    if (both.length >= 1200) {
      const half = both.length >> 1, ef = a => math.mean(a.map(work)) / math.mean(a.map(r => r.hr)), a = ef(both.slice(0, half));
      if (a > 0) fit.dec = r1((1 - ef(both.slice(half)) / a) * 100);
    }
    if (Object.keys(fit).length) o.fit = fit;
    if (s.rpe >= 1 && s.rpe <= 10) o.effort = Math.round(s.rpe);
    if (k.type === "strength" || k.type === "mobility") { const x = strength(msgs); if (x.length) o.exercises = x; }
    return { session: o, notes, ftp: s.ftp };
  }
  return { read, crc };
})();
if (typeof module !== "undefined") module.exports = FIT;
