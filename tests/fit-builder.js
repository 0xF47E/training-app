// Writes small FIT files with known content for the tests.
const zlib = require("node:zlib"), FIT = require("../fit.js");
const T0 = Date.UTC(2026, 5, 1, 12) / 1000 - 631065600;
function build({ sport, sub = 0, n, rec, pause, every = 1, offset = 0, timer = n, big, dev, rpe, sets = [] }) {
  const parts = [], w = (size, x) => { const b = Buffer.alloc(size); if (x == null) return b.fill(0xff); size === 1 ? b.writeUInt8(x) : size === 2 ? (big ? b.writeUInt16BE(x) : b.writeUInt16LE(x)) : (big ? b.writeUInt32BE(x) : b.writeUInt32LE(x)); return b; };
  const base = { 1: 0x02, 2: 0x84, 4: 0x86 };
  const def = (id, num, f, d) => parts.push(Buffer.concat([Buffer.from([0x40 | id | (d ? 0x20 : 0), 0, big ? 1 : 0]), w(2, num), Buffer.from([f.length, ...f.flatMap(([a, s, b]) => [a, s, b ?? base[s]])]), Buffer.from(d ? [1, 0, 2, 0] : [])]));
  const put = (id, vals, d) => parts.push(Buffer.concat([Buffer.from([id]), ...vals.map(([s, x]) => w(s, x)), Buffer.alloc(d ? 2 : 0)]));
  def(0, 0, [[0, 1]]); put(0, [[1, 4]]);
  def(1, 21, [[253, 4], [0, 1], [1, 1]]); def(2, 20, [[253, 4], [3, 1], [7, 2], [5, 4], [78, 4]], dev);
  let t = T0, last = {};
  for (let i = 0; i < n; i++, t++) {
    if (pause && i === pause[0]) { put(1, [[4, t], [1, 0], [1, 4]]); t += pause[1] - pause[0]; put(1, [[4, t], [1, 0], [1, 0]]); }
    if (i % every) continue; last = rec(i);
    put(2, [[4, t], [1, last.hr], [2, last.p], [4, last.d == null ? null : Math.round(last.d * 100)], [4, last.alt == null ? null : Math.round((last.alt + 500) * 5)]], dev);
  }
  // Category is a list of two, as on real watches.
  if (sets.length) { def(5, 225, [[254, 2], [0, 4], [3, 2], [4, 2], [5, 1], [7, 4, 0x84]]); for (const x of sets) put(5, [[2, 0], [4, (x.dur ?? 30) * 1000], [2, x.reps], [2, x.kg == null ? null : x.kg * 16], [1, x.rest ? 0 : 1], [2, x.cat], [2, null]]); }
  def(3, 18, [[253, 4], [2, 4], [5, 1], [6, 1], [7, 4], [8, 4], [9, 4], [193, 1]]); put(3, [[4, t], [4, T0], [1, sport], [1, sub], [4, (t - T0) * 1000], [4, timer * 1000], [4, last.d == null ? null : Math.round(last.d * 100)], [1, rpe]]);
  def(4, 34, [[253, 4], [5, 4]]); put(4, [[4, t], [4, t + offset]]);
  const body = Buffer.concat(parts), head = Buffer.alloc(14); head[0] = 14; head[1] = 0x20; head.writeUInt32LE(body.length, 4); head.write(".FIT", 8); head.writeUInt16LE(FIT.crc(head.subarray(0, 12)), 12);
  const all = Buffer.concat([head, body]), c = Buffer.alloc(2); c.writeUInt16LE(FIT.crc(all)); return Buffer.concat([all, c]);
}
function zip(name, data) {
  const z = zlib.deflateRawSync(data), nm = Buffer.from(name), l = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50); l.writeUInt16LE(8, 8); l.writeUInt16LE(nm.length, 26);
  c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28);
  e.writeUInt32LE(0x06054b50); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + nm.length, 12); e.writeUInt32LE(30 + nm.length + z.length, 16);
  return Buffer.concat([l, nm, z, c, nm, e]);
}
module.exports = { build, zip };
