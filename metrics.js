// Training formulas. No page access, so tests/ can run this file in Node.
// Every function returns null when an input is missing: never a made-up number.
"use strict";
const M = (() => {
  const ok = (...a) => a.every(x => typeof x === "number" && isFinite(x) && x > 0);
  const mean = a => a.reduce((t, x) => t + x, 0) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((t, x) => t + (x - m) ** 2, 0) / (a.length - 1)); };

  /* ---------- strength ---------- */
  // Mean of Epley and Brzycki. Both drift apart from reality above 10 reps.
  function e1rm(kg, reps) {
    if (!ok(kg, reps) || reps > 10) return null;
    return reps <= 1 ? kg : (kg * (1 + reps / 30) + kg * 36 / (37 - reps)) / 2;
  }
  const best1rm = sets => Math.max(0, ...(sets || []).map(s => e1rm(s.kg, s.reps) || 0)) || null;
  const volume = s => (s.exercises || []).reduce((t, x) => t + (x.unit === "sec" ? 0 : (x.sets || []).reduce((u, q) => u + (q.kg || 0) * (q.reps || 0), 0)), 0);

  /* ---------- running on slopes ---------- */
  // Minetti et al. 2002: energy cost of running in J/kg/m, slope i as a fraction, measured from -0.45 to 0.45.
  const runCost = i => { i = Math.max(-.45, Math.min(.45, i)); return 155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6; };
  const slopeFactor = i => runCost(i) / runCost(0);
  // How much longer the route would be on the flat, from totals only. Without a descent, the route is taken as a loop.
  function gradeRatio(km, up, down) {
    if (!ok(km) || (up == null && down == null)) return null;
    up = up || 0; down = down ?? up;
    const climb = up + down; if (!climb) return 1;
    const g = climb / (km * 1000), share = up / climb;
    return share * slopeFactor(g) + (1 - share) * slopeFactor(-g);
  }

  /* ---------- heart rate ---------- */
  // Banister's training impulse for one hour, as a function of heart rate reserve.
  function hrScore(min, hr, rest, max, threshold) {
    if (!ok(min, hr, rest, max, threshold) || max <= rest || threshold <= rest || threshold >= max || hr <= rest) return null;
    const trimp = h => { const r = Math.min(1, (h - rest) / (max - rest)); return r * .64 * Math.exp(1.92 * r); };
    return min / 60 * 100 * trimp(hr) / trimp(threshold);
  }

  /* ---------- one session ---------- */
  // s: session, t: thresholds valid that day {ftp, runFtp, pace, swim, lthr, maxhr}, b: body {kg, rhr}
  function analyse(s, t = {}, b = {}) {
    const o = {}, run = s.type === "cardio" && s.sport === "Run", ride = s.type === "cardio" && s.sport === "Ride",
      swim = s.type === "cardio" && s.sport === "Swim", walk = s.type === "cardio" && s.sport === "Walk or hike";
    const h = s.min / 60;
    if (run && ok(s.km, s.min)) {
      const exact = s.fit?.gap, r = exact || gradeRatio(s.km, s.up, s.down);
      if (r) { o.ngp = s.min / (s.km * r); o.ngpExact = !!exact; }
    }
    if (run || ride) {
      const ftp = ride ? t.ftp : t.runFtp, np = s.np || s.ap;
      if (ok(np)) {
        if (ok(s.np)) o.np = s.np;
        if (ok(ftp)) o.if = np / ftp;
        if (ok(b.kg)) o.wkg = np / b.kg;
      }
      if (ok(s.ap, s.min)) o.kj = s.ap * s.min * 60 / 1000;
      if (ok(s.np, s.ap)) o.vi = s.np / s.ap;
    }
    // Efficiency factor: W per beat on the bike, graded metres per minute per beat when running.
    if (ok(s.hr)) {
      if (ride && ok(s.np || s.ap)) o.ef = (s.np || s.ap) / s.hr;
      if (run && ok(s.km, s.min)) o.ef = 1000 / (o.ngp || s.min / s.km) / s.hr;
    }
    if (walk && ok(s.km)) {
      if (s.up != null || s.down != null) o.grade = ((s.up || 0) + (s.down ?? s.up ?? 0)) / (s.km * 10);
      if (ok(s.up, s.min)) o.climbRate = s.up / h;
      if (ok(s.up)) o.flatKm = s.km + s.up / 100;
      if (ok(s.pack)) { o.carried = s.pack * s.km; if (ok(b.kg)) o.packShare = s.pack / b.kg * 100; }
      if (ok(b.kg)) {
        const v = s.km * 1000 / (s.min * 60), L = (s.pack || 0) / b.kg;
        // LCDA backpacking equation (Looney et al. 2022), W per kg body weight, level ground, up to 2 m/s. 1.22 is one MET at rest.
        if (ok(s.min) && v <= 2) o.kcal = (1.22 + (.19 + 1.78 * v ** .58 + .27 * v ** 4) * (1 + 1.96 * L ** 1.36)) * b.kg * s.min * 60 / 4184;
        if (ok(s.up)) o.liftKj = (b.kg + (s.pack || 0)) * 9.81 * s.up / 1000;
      }
    }
    if (s.type === "strength") o.volume = volume(s) || null;

    // Stress score: 100 is one hour at threshold. The first source with enough data wins.
    const set = (v, src, est) => { if (o.tss == null && v != null && isFinite(v)) { o.tss = v; o.src = src; o.est = !!est; } };
    if (s.tss != null) set(s.tss, "typed in");
    if (ok(s.min)) {
      if (o.if) set(h * o.if ** 2 * 100, s.np ? "power" : "average power", !s.np);
      if (run && ok(s.km, t.pace)) set(h * (t.pace / (o.ngp || s.min / s.km)) ** 2 * 100, "pace", !o.ngpExact);
      if (swim && ok(s.km, t.swim)) set(h * (t.swim / (s.min / (s.km * 10))) ** 3 * 100, "pace");
      set(hrScore(s.min, s.hr, b.rhr, t.maxhr, t.lthr), "heart rate", true);
      if (ok(s.effort)) set(h * (s.effort / 10) ** 2 * 100, "effort", true);
    }
    return o;
  }

  /* ---------- load over time ---------- */
  // loads: one number per day. Form is yesterday's fitness minus yesterday's fatigue.
  function pmc(loads) {
    let c = 0, a = 0;
    return loads.map(x => { const tsb = c - a; c += (x - c) / 42; a += (x - a) / 7; return { ctl: c, atl: a, tsb }; });
  }
  // Foster: loads are effort x minutes for 7 days, rest days included as 0.
  function monotony(loads) {
    const sum = loads.reduce((t, x) => t + x, 0); if (!sum) return null;
    const s = sd(loads); if (!(s > 1e-9)) return null;
    const m = mean(loads) / s; return { load: sum, monotony: m, strain: sum * m };
  }
  // Load is cut along an exponential curve over the last 14 days, by half on average (Bosquet et al. 2007).
  const taperShare = left => left > 14 ? 1 : Math.exp(-1.5936 * (14.5 - left) / 14);
  // loads: every day up to today. days: from today to the event. The last point is the morning of the event.
  function forecast(loads, weekly, days, taper = true) {
    if (!(days >= 1) || !(weekly >= 0) || !loads.length) return null;
    const plan = Array.from({ length: days - 1 }, (_, i) => weekly / 7 * (taper ? taperShare(days - 1 - i) : 1));
    const p = pmc([...loads, ...plan, 0]).slice(-days - 1), eve = p[days - 1];
    return { plan, curve: [...p.slice(0, days), { ctl: eve.ctl, atl: eve.atl, tsb: p[days].tsb }] };
  }
  // Riegel 1981, for efforts of 3.5 to 230 minutes.
  const riegel = (min, km, target) => ok(min, km, target) && min >= 3.5 && min <= 230 ? min * (target / km) ** 1.06 : null;

  /* ---------- vitals ---------- */
  // days: values per calendar day, null where nothing was entered. Range: 60 day mean +- half a standard deviation.
  function normal(days, log) {
    const f = log ? Math.log : x => x, g = log ? Math.exp : x => x, vals = days.map(x => x == null ? null : f(x));
    const win = (i, n) => vals.slice(Math.max(0, i - n + 1), i + 1).filter(x => x != null);
    return days.map((_, i) => {
      const w = win(i, 7), l = win(i, 60), out = { avg: w.length >= 3 ? g(mean(w)) : null, lo: null, hi: null };
      if (l.length >= 14) { const m = mean(l), d = sd(l) / 2; out.lo = g(m - d); out.hi = g(m + d); }
      return out;
    });
  }

  // Values per day, the last one is today. HRV and heart rate count as 7 day averages, sleep as last night.
  function readiness({ hrv = [], rhr = [], sleep = [] }) {
    const count = a => a.slice(-60).filter(x => x != null).length, most = Math.max(count(hrv), count(rhr), count(sleep));
    const rows = {}, known = {};
    for (const [k, a] of [["hrv", hrv], ["rhr", rhr]]) if (count(a) >= 14) { known[k] = a; const n = normal(a, k === "hrv").at(-1); if (n.avg != null) rows[k] = { ...n, warn: k === "hrv" ? n.avg < n.lo : n.avg > n.hi }; }
    if (count(sleep) >= 14) {
      known.sleep = sleep; const last = sleep.at(-1), before = sleep.slice(-61, -1).filter(x => x != null);
      if (last != null) { const avg = mean(before); rows.sleep = { last, avg, warn: last < avg - 1 - 1e-9 }; }
    }
    if (!Object.keys(known).length) return { hint: "new", most, rows };
    // HRV and sleep show whether last night has arrived. Resting heart rate changes during the day, so it only counts alone.
    const night = [known.hrv, known.sleep].filter(Boolean), fresh = (night.length ? night : [known.rhr]).some(a => a.at(-1) != null);
    const warns = Object.keys(rows).filter(k => rows[k].warn);
    return { hint: !fresh || !Object.keys(rows).length ? "wait" : rows.hrv?.warn || warns.length > 1 ? "easy" : warns.length ? "watch" : "go", rows, warns, most };
  }

  /* ---------- records ---------- */
  // Faster than any human: an error of the watch.
  const FASTEST = { 1000: 130, 5000: 750, 10000: 1560, 21098: 3400 };
  // Best value per kind with the one before it. Always worked out anew, so corrections and deletions count.
  function records(sessions) {
    const out = new Map(), order = [...sessions].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0));
    const see = (group, key, name, v, s, low) => {
      if (!ok(v)) return; const id = group + "|" + key, r = out.get(id);
      if (r && !(low ? v < r.v : v > r.v)) return;
      out.set(id, { group, key, name, v, date: s.date, id: s.id, ...(r ? { prev: r.v, prevDate: r.date } : {}) });
    };
    for (const s of order) {
      if (s.type === "strength") for (const x of s.exercises || []) { const n = (x.name || "").trim(); if (n && x.unit !== "sec" && !/^unknown/i.test(n)) see("lift", n.toLowerCase(), n, best1rm(x.sets), s); }
      if (s.type !== "cardio") continue;
      if (s.sport === "Run") for (const d in FASTEST) if (s.fast?.[d] >= FASTEST[d]) see("run", d, d, s.fast[d], s, true);
      if (s.sport === "Run" || s.sport === "Ride") for (const n of [5, 60, 300, 1200]) see(s.sport === "Run" ? "runPower" : "bikePower", n, n, s.fit?.best?.[n], s);
      if (s.sport === "Walk or hike") { see("hike", "km", "km", s.km, s); see("hike", "up", "up", s.up, s); if (s.km >= 5) see("hike", "pack", "pack", s.pack, s); }
    }
    return [...out.values()];
  }

  /* ---------- second by second ---------- */
  function rolling(a, n) { let t = 0; const out = []; for (let i = 0; i < a.length; i++) { t += a[i]; if (i >= n) t -= a[i - n]; if (i >= n - 1) out.push(t / n); } return out; }
  // 30 s rolling mean, fourth power, mean, fourth root.
  function normalized(a) { if (a.length < 60) return null; return mean(rolling(a, 30).map(x => x ** 4)) ** .25; }
  const bestMean = (a, n) => a.length < n ? null : rolling(a, n).reduce((m, x) => Math.max(m, x), 0);

  return { mean, sd, e1rm, best1rm, volume, runCost, slopeFactor, gradeRatio, hrScore, analyse, pmc, monotony, riegel, normal, readiness, taperShare, forecast, records, normalized, bestMean };
})();
if (typeof module !== "undefined") module.exports = M;
