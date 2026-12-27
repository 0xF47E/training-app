// Simulated Garmin and GitHub servers. Field names follow Garmin's published API description.
"use strict";
const assert = require("node:assert/strict"), http = require("node:http");
const S = require("../garmin/sync.js"), { zip } = require("./fit-builder.js");
const NOW = Date.parse("2026-12-20T06:53:00Z"); // 7:53 in Berlin

function act(id, date, typeKey, o = {}) {
  return { activityId: id, activityName: "x", startTimeLocal: date + " 10:00:00", startTimeGMT: date + " 09:00:00", beginTimestamp: Date.parse(date + "T09:00:00Z"), activityType: { typeId: 1, typeKey, parentTypeId: 17 }, duration: 3600, ...o };
}
async function world(t, w = {}) {
  Object.assign(w, { acts: [], details: {}, files: {}, daily: {}, sleep: {}, hrv: {}, weight: {}, vo2: [], zones: [], hub: {}, asked: [], signIns: 0, private: true, puts: 0, fail: {}, ...w });
  const body = q => new Promise(z => { let s = ""; q.on("data", d => s += d); q.on("end", () => z(s)); });
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, "http://x"), p = u.pathname, json = (x, c = 200, h = {}) => { r.writeHead(c, h); r.end(JSON.stringify(x)); };
    if (p.startsWith("/hub")) {
      assert.equal(q.headers.authorization, "Bearer hubtoken");
      const f = p.split("/contents/")[1], b = p.split("/git/blobs/")[1];
      if (b) return json({ content: Object.values(w.hub).find(x => x.sha === b).text });
      if (!f) return json({ private: w.private });
      if (q.method === "PUT") { const j = JSON.parse(await body(q)); if (w.race?.(f)) return json({}, 409); if (w.hub[f]?.sha !== j.sha) return json({}, 409); w.hub[f] = { sha: "s" + ++w.puts, text: j.content }; return json({}); }
      const x = w.hub[f]; return x ? json({ sha: x.sha, size: x.text.length, content: w.big ? "" : x.text }) : json({}, 404);
    }
    w.asked.push(q.url);
    if (p.endsWith("/personal-api-key/token")) { w.signIns++; assert.equal(q.method, "POST"); if (q.headers.authorization !== "ApiKey good") return json({}, 401); if (w.tokenLimit) return json({ count: 6, limit: 5, retryInSeconds: 7200 }, 429); return r.end("abc.def"); }
    assert.equal(q.headers.authorization, "Bearer abc.def");
    for (const k in w.fail) if (q.url.includes(k)) { const f = w.fail[k], c = typeof f === "function" ? f() : f; if (c) return json(c === 429 ? { retryInSeconds: w.retry } : {}, c); }
    const part = p.split("/"), range = (a, b, o, make) => Object.entries(o).filter(([d]) => d >= a && d <= b).map(([d, x]) => make(d, x)), days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5 + 1;
    if (p.endsWith("/search/activities")) { assert.equal(u.searchParams.get("excludeChildren"), "false"); const s = +u.searchParams.get("start"); return json(w.acts.filter(a => a.startTimeLocal.slice(0, 10) >= u.searchParams.get("startDate")).slice(s, s + (w.page || 100))); }
    if (p.startsWith("/activity-service/activity/")) return json({ activityId: +part.at(-1), summaryDTO: w.details[part.at(-1)] || {} });
    if (p.startsWith("/download-service/")) { const f = w.files[part.at(-1)]; if (!f) return json({}, 404); return r.end(zip("1.fit", f)); }
    if (p.endsWith("/heartRateZones/v2")) return json(w.zones);
    const [a, b] = u.searchParams.has("startDate") ? [u.searchParams.get("startDate"), u.searchParams.get("endDate")] : part.slice(-2); assert(days(a, b) <= 31, "range too long: " + q.url);
    if (p.endsWith("/dailysummaries")) return json({ data: range(a, b, w.daily, (d, x) => ({ calendarDate: d, ...x })) });
    if (p.startsWith("/hrv-service")) { const l = range(a, b, w.hrv, (d, x) => ({ calendarDate: d, lastNightAvg: x })); if (!l.length) { r.writeHead(204); return r.end(); } return json({ hrvSummaries: l }); }
    if (p.startsWith("/sleep-service")) return json(range(a, b, w.sleep, (d, x) => ({ calendarDate: d, ...x })));
    if (p.startsWith("/weight-service")) return json({ dailyWeightSummaries: range(a, b, w.weight, (d, x) => ({ summaryDate: d, latestWeight: { weight: x } })) });
    if (p.startsWith("/metrics-service")) return json(w.vo2.filter(x => x.generic.calendarDate >= a && x.generic.calendarDate <= b));
    json({}, 404);
  });
  await new Promise(z => srv.listen(0, z)); t.after(() => { srv.close(); srv.closeAllConnections(); });
  const base = "http://localhost:" + srv.address().port; w.log = [];
  w.run = async (o = {}, now = NOW) => { const log = console.log; console.log = m => w.log.push(m); try { return await S.run({ TZ: "Europe/Berlin", GITHUB_REPOSITORY: "a/b", GITHUB_TOKEN: "hubtoken", GITHUB_API_URL: base + "/hub", GARMIN_API_URL: base, GARMIN_PERSONAL_API_KEY: "good", GITHUB_EVENT_NAME: "workflow_dispatch", PAUSE_MS: "0", ...o }, now); } finally { console.log = log; } };
  w.get = f => w.hub[f] ? JSON.parse(Buffer.from(w.hub[f].text, "base64")) : null; w.set = (f, x) => w.hub[f] = { sha: "m" + ++w.puts, text: Buffer.from(JSON.stringify(x)).toString("base64") };
  w.items = f => w.get(f === "v" ? "training-vitals.json" : "training-log.json")?.items || {}; w.state = () => w.get("garmin-sync.json");
  return w;
}

module.exports = { world, act, NOW };
