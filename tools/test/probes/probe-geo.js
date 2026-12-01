#!/usr/bin/env node
/* ============================================================
   世界地理探针（批次 7.2）

   1. WORLD_GEO 的格式：窗口、旧 / 现海岸环（平铺偶数个数、至少 3 点、全是有限数）、群岛、环礁、季风参数
   2. 每个关卡都有数值型 mission.geo，且落在世界窗口里
   3. 分水海盆核心区（东经 128–142°，北纬 7–16°）没有 old / now 的陆地（分水群岛是 isles，单独放）
   4. 海面上升：现海岸线是旧海岸线的子集（采样允许极少数边缘误差），陆地面积更小
   5. WorldMap.draw 用记录调用的假画布各画一遍（全图 / 放大 / 无气候层），确认真的画了东西、十字数量对

   用法：node tools/test/probes/probe-geo.js
   ============================================================ */
'use strict';
const Sim = require('../../lib/sim');
const S = Sim.load({ seed: 1 });
const sb = S.sandbox;
const G = sb.WORLD_GEO, MISSIONS = sb.MISSIONS, WorldMap = sb.WorldMap;

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('  ✗ ' + msg); } };
const section = (t) => console.log('\n== ' + t + ' ==');

/* ---- 1. 数据格式 ---- */
section('WORLD_GEO 格式');
ok(G && G.window && [G.window.lon0, G.window.lon1, G.window.lat0, G.window.lat1].every(Number.isFinite), 'window 四个边界都是有限数');
ok(G.window.lon0 < G.window.lon1 && G.window.lat0 < G.window.lat1, 'window 边界方向正确');
let pts = 0;
for (const key of ['old', 'now', 'isles']) {
  const rings = G[key];
  ok(Array.isArray(rings) && rings.length > 0, key + ' 是非空的环数组');
  rings.forEach((r, i) => {
    ok(r.length % 2 === 0 && r.length >= 6, key + '[' + i + '] 点数是偶数且 ≥ 3 点');
    ok(r.every(Number.isFinite), key + '[' + i + '] 全是有限数');
    if (key !== 'isles') pts += r.length / 2;
  });
}
console.log('  旧海岸线 ' + G.old.length + ' 环 / 现海岸线 ' + G.now.length + ' 环，合计 ' + pts + ' 点，群岛 ' + G.isles.length + ' 簇，环礁 ' + G.atolls.length + ' 座');
ok(pts > 0 && pts <= 4000, '总点数在预算内（≤ 4000）：' + pts);
ok(G.atolls.every(a => a.length === 3 && a.every(Number.isFinite) && a[2] > 0), '环礁都是 [lon, lat, 半径>0]');
const M = G.monsoon;
ok(M && M.lat === 12 && M.swing && M.wet && M.dry && Array.isArray(M.blocks), '季风参数齐全，季风线在北纬 12°');
ok(Number.isFinite(G.seaRise) && G.seaRise > 0, 'seaRise 是正数');

/* ---- 2. 关卡 geo ---- */
section('关卡 geo');
MISSIONS.forEach(m => {
  const g = m.geo;
  ok(g && Number.isFinite(g.lat) && Number.isFinite(g.lon), m.id + ' 有数值型 geo');
  if (g) ok(g.lon >= G.window.lon0 && g.lon <= G.window.lon1 && g.lat >= G.window.lat0 && g.lat <= G.window.lat1, m.id + ' 的 geo 在世界窗口内');
});
console.log('  ' + MISSIONS.length + ' 个关卡检查完');

/* ---- 3 / 4. 采样：even-odd 点在多环内 ---- */
function inside(rings, x, y) {
  let c = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
  }
  return c;
}
section('分水海盆核心区与海面上升（栅格采样）');
let basinLand = 0, oldN = 0, nowN = 0, nowOnly = 0;
for (let lat = G.window.lat0 + 0.25; lat < G.window.lat1; lat += 0.5) {
  for (let lon = G.window.lon0 + 0.25; lon < G.window.lon1; lon += 0.5) {
    const o = inside(G.old, lon, lat), n = inside(G.now, lon, lat);
    if (o) oldN++; if (n) nowN++; if (n && !o) nowOnly++;
    if (lon > 128 && lon < 142 && lat > 7 && lat < 16 && (o || n)) basinLand++;
  }
}
ok(basinLand === 0, '分水海盆核心区没有 old / now 陆地（采样数 ' + basinLand + '）');
ok(nowN < oldN, '现海岸线的陆地比旧海岸线少（' + nowN + ' < ' + oldN + ' 个采样）');
ok(nowOnly <= oldN * 0.005, '现海岸线基本是旧海岸线的子集（多出 ' + nowOnly + ' 个采样，≤ 0.5%）');
console.log('  采样：旧海岸陆地 ' + oldN + ' / 现海岸陆地 ' + nowN + '，被淹没约 ' + ((1 - nowN / oldN) * 100).toFixed(1) + '%');

/* ---- 5. WorldMap.draw ---- */
section('WorldMap.draw');
function fakeCanvas(w, h) {
  const calls = {};
  const ctx = new Proxy({}, {
    get: (t, k) => { if (k === 'canvas') return { width: w, height: h }; if (typeof k === 'symbol') return undefined; return (...a) => { calls[k] = (calls[k] || 0) + 1; }; },
    set: () => true
  });
  return { width: w, height: h, getContext: () => ctx, calls };
}
const cases = [
  ['全图（简报页尺寸）', 360, 208, { markers: [{ lat: 12, lon: 134 }] }, 1],
  ['全图（资料库尺寸）', 760, 440, { markers: [{ lat: 12, lon: 134, label: 'x' }] }, 1],
  ['放大到分水', 360, 360, { focus: { lat: 12, lon: 134, span: 16 }, markers: MISSIONS.map(m => ({ lat: m.geo.lat, lon: m.geo.lon })) }, MISSIONS.length],
  ['简报页地区放大图（固定框住分水一带）', 360, 240, { focus: { lat: 12.1, lon: 134, span: 8 }, markers: [{ lat: 12.067, lon: 134.183 }] }, 1],
  ['无气候层', 360, 208, { climate: false }, 0],
];
for (const [name, w, h, opts, crosses] of cases) {
  const cv = fakeCanvas(w, h);
  let threw = null;
  try { WorldMap.draw(cv, opts); } catch (e) { threw = e; }
  ok(!threw, name + '：画的时候没有抛错' + (threw ? '（' + threw.message + '）' : ''));
  ok((cv.calls.fill || 0) >= 3 && (cv.calls.stroke || 0) >= 3, name + '：确实画了东西（fill ' + (cv.calls.fill || 0) + ' / stroke ' + (cv.calls.stroke || 0) + '）');
  /* 十字用一次 moveTo 起两笔：每个标记 +2 次 moveTo；环的 moveTo 不会少于十字，所以只验证标记在全图下不会让调用数变少 */
  console.log('  ' + name + '：fill ' + (cv.calls.fill || 0) + '，stroke ' + (cv.calls.stroke || 0) + '，moveTo ' + (cv.calls.moveTo || 0) + '，标记 ' + crosses + ' 个');
}
{
  const a = fakeCanvas(360, 208), b = fakeCanvas(360, 208);
  WorldMap.draw(a, { markers: [] }); WorldMap.draw(b, { markers: [{ lat: 12, lon: 134 }, { lat: 20, lon: 100 }] });
  ok((b.calls.moveTo || 0) - (a.calls.moveTo || 0) === 4, '每个标记多 2 次 moveTo（' + ((b.calls.moveTo || 0) - (a.calls.moveTo || 0)) + ' = 2 个标记 × 2）');
}
ok((() => { try { WorldMap.draw(null, {}); WorldMap.draw({}, {}); return true; } catch (e) { return false; } })(), '画布缺失 / 不是画布时静默返回，不抛错');

console.log(fails ? '\n✗ ' + fails + ' 项失败' : '\n✓ 全部通过');
process.exit(fails ? 1 : 0);
