#!/usr/bin/env node
/**
 * 生成 js/data/geo/world.js —— 架空世界的海岸线（世界地图的数据）
 *
 *   node tools/build/gen-geo.js                 重新生成并写回 js/data/geo/world.js
 *   node tools/build/gen-geo.js --check         只检查：与现场重新生成的结果不一致就退出码 1
 *   node tools/build/gen-geo.js --svg           另外写一份评审用草图 docs/world/geography-draft.svg
 *   node tools/build/gen-geo.js --seed N --rise X --eps E --nm M
 *                                               换随机种子 / 海面上升量 / 折线简化容差（度）/ 噪声幅度
 *                                               （默认值就是入库那一版；换了参数之后再 --check 会不一致，
 *                                                这是预期的：要么改回默认，要么重新生成并提交）
 *
 * 做法（设定与取舍见 docs/world/GEOGRAPHY.md）
 *   1. 骨架：手工定 17 个"板块点"（大陆板块）和 5 条"岛弧"折线，决定世界的大陆在哪、多大、朝哪；
 *   2. 高程场：每个板块是一个旋转椭圆的"丘"，全图取各丘最大值；再叠加坐标扭曲和五层分形噪声，
 *      板块周围的噪声会在海里抬出岛群，岛弧上则断成一串岛；
 *   3. 等高线：在 0.5° 栅格上用行进方块提取。高程 0 = 旧海岸线（海面上升前），高程 SEA_RISE = 现海岸线；
 *      两者之间是已淹没区，坡度平缓的低地自然淹得宽；
 *   4. 折线简化（Douglas–Peucker）后，平铺成 [lon, lat, lon, lat, …] 写进 world.js。
 *
 * 同一组参数永远生成同一份文件（噪声是自带的整数哈希，不碰 Math.random）。
 * 分水群岛、环礁是手写的小多边形；分水海盆核心区在高程场里被强制压成海。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = require('../lib/root').ROOT;

const args = process.argv.slice(2);
const flag = (n) => args.includes('--' + n);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? +args[i + 1] : d; };
const CHECK = flag('check'), SVG = flag('svg');
const SEED = opt('seed', 11), SEA_RISE = opt('rise', 0.055), EPS = opt('eps', 0.3), NM = opt('nm', 1.9);

const OUT_DATA = path.join(ROOT, 'js', 'data', 'geo', 'world.js');
const OUT_SVG = path.join(ROOT, 'docs', 'world', 'geography-draft.svg');

/* 世界窗口：等距圆柱，西经 75° – 东经 184°，南纬 65° – 北纬 85° */
const LON0 = -75, LON1 = 184, LATMIN = -65, LATMAX = 85;

/* ---------- 骨架：板块 [id, 经, 纬, 半宽°, 半高°, 旋转, 强度] ---------- */
const PLATES = [
  ['u1', 24, 40, 36, 13, -0.08, 1.00], ['u2', -12, 30, 13, 9, 0.50, 0.90], ['u3', 66, 42, 22, 10, 0.10, 0.95], ['u4', 100, 46, 20, 9, -0.20, 0.90],
  ['u5', 50, 58, 25, 6, 0.00, 0.80], ['br', 58, 16, 13, 9, 0.15, 0.85],                                     // 上游；br = 跨线的中央陆桥（白沙边境）
  ['d1', 46, -1, 40, 8.5, 0.04, 1.00], ['d2', 110, 5.5, 19, 4.5, -0.12, 0.95], ['d3', 0, 2, 13, 6, 0.25, 0.85],   // 下游；d2 = 东角，伸向分水海盆南缘
  ['s1', 62, -33, 38, 12, 0.05, 1.00], ['s2', 12, -32, 11, 8, -0.30, 0.85], ['s3', 106, -31, 15, 7, 0.20, 0.90],  // 南回
  ['p1', 28, 78, 58, 5.5, 0.03, 1.00], ['p2', -34, 73, 38, 5, -0.10, 0.95], ['p3', 128, 77, 40, 5.5, 0.05, 0.95], // 极北冰原
  ['p4', 12, 64, 26, 3.5, 0.10, 0.80], ['p5', 112, 63, 16, 3, 0.00, 0.80],                                          // 极北陆地
];
/* 岛弧：[折线, 宽度°, 强度] */
const ARCS = [
  [[[104,17],[111,25],[123,34],[134,40],[146,38],[152,28],[150,19]], 3.0, 0.50],   // 上游群岛弧
  [[[22,-13],[44,-16],[66,-14],[88,-16],[100,-20]], 2.4, 0.45],                     // 赤道海峡里的岛链
  [[[-34,24],[-28,34],[-20,44]], 2.5, 0.45],
  [[[68,54],[88,52],[108,49]], 2.2, 0.40],
  [[[132,60],[148,66],[160,70]], 2.2, 0.40],
];
/* 环外共同体的环礁 [lon, lat, 半径°]；分水群岛三小簇（手写多边形） */
const ATOLLS = [[163,6,1.1],[166,8.5,0.8],[169,10.5,1.2],[172,9,0.9],[175,7,1.1],[178,5,0.8],[166,-3,1.0],[170,-5,0.9],[174,-2,1.1],[178,-4,0.8]];
const FS = [[[132.8,12.6],[133.2,12.9],[133.5,12.5]], [[133.8,12.9],[134.2,13.2],[134.5,12.8],[134.1,12.5]], [[134.7,12.4],[135.0,12.8],[135.2,12.3]]];
/* 分水群岛的三小簇只有 3–4 个顶点，放大后棱角太生硬：做三层确定性的中点位移（哈希取随机数，不碰 Math.random） */
function roughen(poly, lv, amp) {
  let cur = poly;
  for (let l = 0; l < lv; l++) {
    const next = [];
    for (let i = 0; i < cur.length; i++) {
      const p = cur[i], q = cur[(i + 1) % cur.length];
      next.push(p);
      const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1e-9;
      const r = h2(Math.round((p[0] + q[0]) * 1000), Math.round((p[1] + q[1]) * 1000), SEED + 404 + l);
      const off = (r - 0.5) * 2 * amp * len;
      next.push([(p[0] + q[0]) / 2 - dy / len * off, (p[1] + q[1]) / 2 + dx / len * off]);
    }
    cur = next; amp *= 0.65;
  }
  return cur;
}
const ISLES = FS.map(f => roughen(f, 3, 0.3));
/* 分水海盆核心区：除分水群岛外不许有陆地 [lon0, lon1, lat0, lat1] */
const EXCL = [128, 142, 7, 16];
/* 气候叠加层（只画现象，不标成因） */
const WET_WIDTH = 3.6, DRY = { lon0: -8, lon1: 130, lat0: -4 }, BLOCK = [[44, 5, 18, 3.6], [84, 3, 10, 3.2]];

/* ---------- 噪声（整数哈希 + 平滑插值，值噪声） ---------- */
function h2(ix, iy, sd) { let h = (ix * 374761393 + iy * 668265263 + sd * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
const sm = (t) => t * t * (3 - 2 * t);
function vn(x, y, sd, wl) {
  const X = x / wl, Y = y / wl, ix = Math.floor(X), iy = Math.floor(Y), fx = sm(X - ix), fy = sm(Y - iy);
  const a = h2(ix, iy, sd), b = h2(ix + 1, iy, sd), c = h2(ix, iy + 1, sd), d = h2(ix + 1, iy + 1, sd);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const OCT = [[30, 1], [13, 0.85], [5.5, 0.7], [2.4, 0.55], [1.2, 0.32]];     // [波长°, 权重]：大陆形状 → 半岛海湾 → 岛群 → 海岸细节
function fbm(x, y) { let s = 0, w = 0; OCT.forEach((o, k) => { s += o[1] * vn(x, y, SEED * 13 + k, o[0]); w += o[1]; }); return s / w; }

/* ---------- 高程场（x = 经度，y = 纬度） ---------- */
function elev(x, y) {
  const xw = x + (vn(x, y, SEED + 101, 18) - 0.5) * 26, yw = y + (vn(x + 31, y + 17, SEED + 202, 18) - 0.5) * 17;   // 坐标扭曲
  let e = -9;
  for (const p of PLATES) {
    const dx = xw - p[1], dy = yw - p[2], c = Math.cos(p[5]), s = Math.sin(p[5]);
    e = Math.max(e, p[6] - Math.hypot((dx * c + dy * s) / p[3], (-dx * s + dy * c) / p[4]));
  }
  for (const a of ARCS) {
    let dm = 1e9;
    for (let i = 0; i + 1 < a[0].length; i++) {
      const A = a[0][i], B = a[0][i + 1], vx = B[0] - A[0], vy = B[1] - A[1];
      const t = Math.max(0, Math.min(1, (((xw - A[0])) * vx + (yw - A[1]) * vy) / (vx * vx + vy * vy)));
      dm = Math.min(dm, Math.hypot(xw - A[0] - vx * t, yw - A[1] - vy * t));
    }
    e = Math.max(e, a[2] - dm / a[1] + (vn(x, y, SEED + 303, 3.4) - 0.5) * 2.6);
  }
  e += (fbm(x, y) - 0.5) * NM;
  e -= 3 * Math.exp(-(Math.pow((x - 135) / 9, 4) + Math.pow((y - 11.5) / 5.5, 4)));
  return e;
}

/* ---------- 栅格化（四周封成海，轮廓都是闭合环） ---------- */
const STEP = 0.5, GX0 = LON0 - 5, GX1 = LON1 + 4, GY0 = -66, GY1 = 88;
const NX = Math.round((GX1 - GX0) / STEP) + 1, NY = Math.round((GY1 - GY0) / STEP) + 1;
const E = new Float32Array(NX * NY);
for (let j = 0; j < NY; j++) {
  const lat = GY0 + j * STEP;
  for (let i = 0; i < NX; i++) {
    const x = GX0 + i * STEP;
    let e = elev(x, lat);
    if (x > EXCL[0] && x < EXCL[1] && lat > EXCL[2] && lat < EXCL[3]) e = Math.min(e, -0.2);
    if (j === 0 || j === NY - 1 || i === 0 || i === NX - 1) e = -1;
    E[j * NX + i] = e;
  }
}

/* ---------- 行进方块：提取 e = th 的等高线（返回闭合环） ---------- */
function contour(th) {
  const V = (i, j) => E[j * NX + i] - th, adj = new Map(), pos = new Map();
  const link = (a, b) => { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); };
  const hp = (i, j) => { const k = 'h' + i + ',' + j; if (!pos.has(k)) { const a = V(i, j), b = V(i + 1, j); pos.set(k, [GX0 + (i + a / (a - b)) * STEP, GY0 + j * STEP]); } return k; };
  const vp = (i, j) => { const k = 'v' + i + ',' + j; if (!pos.has(k)) { const a = V(i, j), b = V(i, j + 1); pos.set(k, [GX0 + i * STEP, GY0 + (j + a / (a - b)) * STEP]); } return k; };
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const a = V(i, j), b = V(i + 1, j), c = V(i + 1, j + 1), d = V(i, j + 1);
    const m = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
    if (m === 0 || m === 15) continue;
    const T = () => hp(i, j), B = () => hp(i, j + 1), L = () => vp(i, j), R = () => vp(i + 1, j), cen = (a + b + c + d) / 4 > 0;
    switch (m) {
      case 1: case 14: link(L(), T()); break; case 2: case 13: link(T(), R()); break; case 3: case 12: link(L(), R()); break;
      case 4: case 11: link(R(), B()); break; case 6: case 9: link(T(), B()); break; case 7: case 8: link(L(), B()); break;
      case 5: if (cen) { link(T(), R()); link(L(), B()); } else { link(L(), T()); link(R(), B()); } break;
      case 10: if (cen) { link(L(), T()); link(R(), B()); } else { link(T(), R()); link(L(), B()); } break;
    }
  }
  const seen = new Set(), loops = [];
  for (const k of adj.keys()) {
    if (seen.has(k)) continue;
    let start = k, prev = null, guard = 0;                       // 先走到链的一端再开始记，保证闭合环从同一点起算
    while (guard++ < 1e6) { const n = adj.get(start); const nx = n.length < 2 ? null : (n[0] !== prev ? n[0] : n[1]); if (!nx || nx === k) break; prev = start; start = nx; }
    const loop = []; let cur = start; prev = null;
    while (cur && !seen.has(cur)) { seen.add(cur); loop.push(pos.get(cur)); const n = adj.get(cur); const nx = n[0] !== prev && !seen.has(n[0]) ? n[0] : (n[1] && !seen.has(n[1]) ? n[1] : null); prev = cur; cur = nx; }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}
function dp(pts, eps) {                                           // Douglas–Peucker，闭合环：先在最远点处断开
  if (pts.length < 8) return pts;
  let fi = 0, fd = 0; pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > fd) { fd = d; fi = i; } });
  const run = (q) => { if (q.length < 3) return q; const a = q[0], b = q[q.length - 1]; let mi = 0, md = 0;
    for (let i = 1; i < q.length - 1; i++) { const vx = b[0] - a[0], vy = b[1] - a[1], l = Math.hypot(vx, vy) || 1e-9; const d = Math.abs((q[i][0] - a[0]) * vy - (q[i][1] - a[1]) * vx) / l; if (d > md) { md = d; mi = i; } }
    if (md > eps) return run(q.slice(0, mi + 1)).slice(0, -1).concat(run(q.slice(mi))); return [a, b]; };
  return run(pts.slice(0, fi + 1)).slice(0, -1).concat(run(pts.slice(fi).concat([pts[0]])).slice(0, -1));
}
const OLDL = contour(0).map(l => dp(l, EPS)).filter(l => l.length >= 3);
const NOWL = contour(SEA_RISE).map(l => dp(l, EPS)).filter(l => l.length >= 3);
const inWin = (l) => l.some(p => p[0] >= LON0 - 1 && p[0] <= LON1 + 1);          // 只留和世界窗口相交的环
const cnt = (ls) => ls.filter(inWin).reduce((n, l) => n + l.length, 0);

/* ---------- world.js ---------- */
function worldJs() {
  const r2 = (v) => Math.round(v * 100) / 100;
  const flat = (l) => '[' + l.reduce((a, p) => a.concat([r2(p[0]), r2(p[1])]), []).join(',') + ']';
  const rings = (ls) => '[\n    ' + ls.filter(inWin).map(flat).join(',\n    ') + '\n  ]';
  return `/* ============================================================
   架空世界的海岸线（资料库世界地图与简报页缩略图 / 地区放大图用）

   **生成物，不要手改**：\`node tools/build/gen-geo.js\`（参数与做法见该脚本头注释，种子 ${SEED}）。
   纯常量，不走 Registry（不是"一个单位一个文件"的数据）。读取只放在函数体内
   （数据层约定，见 docs/systems/data.md），\`js/ui/worldmap.js\` 的 \`WorldMap.draw\` 是唯一读者。

   来历与设定见 docs/world/GEOGRAPHY.md。轮廓由"板块骨架 + 高程场"生成，
   这里存的是提取出的两条等高线：

     old  旧海岸线（高程 0，海面上升前）
     now  现海岸线（高程 seaRise，海面已上升）
     两者之间是已淹没区；要改上升幅度，用 --rise 重新生成这两组环。

   环格式：[lon, lat, lon, lat, …] 平铺；多个环合起来用 even-odd 填充（湖与岛的洞自然成立）。
   ============================================================ */
var WORLD_GEO = {
  window: { lon0: ${LON0}, lon1: ${LON1}, lat0: ${LATMIN}, lat1: ${LATMAX} },
  seaRise: ${SEA_RISE},
  old: ${rings(OLDL)},
  now: ${rings(NOWL)},
  /* 分水群岛：手写的三小簇（只在放大图里看得清） */
  isles: [${ISLES.map(f => flat(f)).join(', ')}],
  /* 环外共同体的环礁：[lon, lat, 半径°]；旧轮廓比现轮廓大一圈 */
  atolls: ${JSON.stringify(ATOLLS)},
  /* 气候叠加层：季风线、线北多雨带、线南降水负偏移区、阻塞高压（只画现象，不标成因） */
  monsoon: {
    lat: 12,
    swing: { lon: 134, span: 14, amp: 0.8 },            // 分水一带摆动最大
    wet: { width: ${WET_WIDTH} },                                 // 线以北 400 km
    dry: { lon0: ${DRY.lon0}, lon1: ${DRY.lon1}, lat0: ${DRY.lat0} },              // 线以南到 lat0
    blocks: ${JSON.stringify(BLOCK)}                     // [lon, lat, 半宽°, 半高°]
  }
};
`;
}

/* ---------- 评审用草图 docs/world/geography-draft.svg（--svg） ---------- */
function svgDoc() {
  const S = 3, W = 1100, HMAP = (LATMAX - LATMIN) * S;
  const parts = []; const A = (s) => parts.push(s);
  const IY = HMAP + 50, IS = 36, IH = (20 - 6) * IS, TOTAL_H = IY + IH + 30;
  A(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${TOTAL_H}" width="${W}" height="${TOTAL_H}" font-family="'PingFang SC','Microsoft YaHei',sans-serif">`);
  A(`<title>季风线 · 架空世界地理草图</title>`);
  A(`<defs>
<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#0d151d"/><line x1="0" y1="0" x2="0" y2="6" stroke="#ffb03a" stroke-width="2.2"/></pattern>
<pattern id="dry" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#ff4d4d" stroke-width="1.2" opacity="0.55"/></pattern>
</defs>`);
  A(`<rect width="100%" height="100%" fill="#060b10"/>`);
  const WET_BAND = [[-130, 12], [270, 12], [270, 12 + WET_WIDTH], [-130, 12 + WET_WIDTH]], DRY_BAND = [[DRY.lon0, 12], [DRY.lon1, 12], [DRY.lon1, DRY.lat0], [DRY.lon0, DRY.lat0]];
  function drawMap(ox, oy, sc, lonA, lonB, latA, latB, opt) {
    const X = (lon) => ox + (lon - lonA) * sc, Y = (lat) => oy + (latB - lat) * sc;
    const P = (poly) => poly.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ');
    const PATH = (loops) => loops.filter(l => l.some(p => p[0] > lonA - 20 && p[0] < lonB + 20)).map(l => 'M' + P(l).replace(/ /g, 'L') + 'Z').join('');
    const w = (lonB - lonA) * sc, h = (latB - latA) * sc;
    A(`<clipPath id="${opt.id}"><rect x="${ox}" y="${oy}" width="${w}" height="${h}"/></clipPath><g clip-path="url(#${opt.id})">`);
    A(`<rect x="${ox}" y="${oy}" width="${w}" height="${h}" fill="#060b10"/>`);
    for (let lo = Math.ceil(lonA / opt.grid) * opt.grid; lo <= lonB; lo += opt.grid) A(`<line x1="${X(lo)}" y1="${oy}" x2="${X(lo)}" y2="${oy + h}" stroke="#1e2c38" stroke-width="0.6"/>`);
    for (let la = Math.ceil(latA / opt.grid) * opt.grid; la <= latB; la += opt.grid) A(`<line x1="${ox}" y1="${Y(la).toFixed(1)}" x2="${ox + w}" y2="${Y(la).toFixed(1)}" stroke="${la === 0 ? '#2d4252' : '#1e2c38'}" stroke-width="${la === 0 ? 1 : 0.6}"/>`);
    A(`<path d="${PATH(OLDL)}" fill="url(#hatch)" fill-rule="evenodd" stroke="#6b7d8c" stroke-width="0.7" stroke-dasharray="3 2"/>`);
    A(`<path d="${PATH(NOWL)}" fill="#0d151d" fill-rule="evenodd" stroke="#45d6ff" stroke-width="0.9" stroke-opacity="0.85"/>`);
    ISLES.forEach(f => A(`<polygon points="${P(f)}" fill="#0d151d" stroke="#45d6ff" stroke-width="0.9"/>`));
    ATOLLS.forEach(a => { const r = a[2] * sc;
      A(`<ellipse cx="${X(a[0]).toFixed(1)}" cy="${Y(a[1]).toFixed(1)}" rx="${(r * 1.2).toFixed(1)}" ry="${(r * 0.9).toFixed(1)}" fill="none" stroke="#6b7d8c" stroke-width="0.8" stroke-dasharray="2 2"/>`);
      A(`<ellipse cx="${X(a[0]).toFixed(1)}" cy="${Y(a[1]).toFixed(1)}" rx="${(r * 0.7).toFixed(1)}" ry="${(r * 0.52).toFixed(1)}" fill="#0d151d" stroke="#45d6ff" stroke-width="0.9"/>`); });
    A(`<polygon points="${P(WET_BAND)}" fill="#45d6ff" opacity="0.08"/>`);
    A(`<polygon points="${P(DRY_BAND)}" fill="url(#dry)" opacity="0.55"/>`);
    BLOCK.forEach(b => A(`<ellipse cx="${X(b[0]).toFixed(1)}" cy="${Y(b[1]).toFixed(1)}" rx="${b[2] * sc}" ry="${(b[3] * sc).toFixed(1)}" fill="none" stroke="#ff4d4d" stroke-width="1" stroke-dasharray="3 3"/>`));
    const mono = []; for (let lo = lonA; lo <= lonB; lo += 2) mono.push([lo, 12 + 0.8 * Math.exp(-Math.pow((lo - 134) / 14, 2)) * Math.sin(lo / 3)]);
    A(`<polyline points="${P(mono)}" fill="none" stroke="#ffb03a" stroke-width="1.4" stroke-dasharray="7 4"/>`);
    A(`</g>`);
    A(`<rect x="${ox}" y="${oy}" width="${w}" height="${h}" fill="none" stroke="#2d4252"/>`);
    return { X, Y, w, h };
  }
  const main = drawMap(0, 0, S, LON0, LON1, LATMIN, LATMAX, { id: 'cm', grid: 30 });
  const lab = (x, y, t, c, sz, anc) => A(`<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" fill="${c || '#b9c8d4'}" font-size="${sz || 11}" text-anchor="${anc || 'middle'}" stroke="#060b10" stroke-width="3" paint-order="stroke">${t}</text>`);
  lab(main.X(30), main.Y(30), '上游公约', '#45d6ff', 13);
  lab(main.X(46), main.Y(-5), '下游同盟', '#ff8b8b', 13);
  lab(main.X(62), main.Y(-38), '南回契约', '#4fe08a', 13);
  lab(main.X(30), main.Y(82), '高纬联合', '#b9c8d4', 13);
  lab(main.X(166), main.Y(-9), '环外共同体', '#ffb03a', 11);
  lab(main.X(LON0 + 1), main.Y(12) + 14, '季风线 北纬 12°', '#ffb03a', 11, 'start');
  lab(main.X(134), main.Y(2), '分水群岛 12°N 134°E', '#ffffff', 11);
  A(`<line x1="${main.X(134)}" y1="${main.Y(10)}" x2="${main.X(134)}" y2="${main.Y(3.5)}" stroke="#ffffff" stroke-width="0.8"/>`);
  A(`<circle cx="${main.X(134)}" cy="${main.Y(12.5)}" r="5" fill="none" stroke="#ffffff" stroke-width="1.2"/>`);
  lab(main.X(44), main.Y(5) + 4, 'δ 阻塞高压区', '#ff4d4d', 10);
  lab(main.X(60), main.Y(14), '线以北 400 km：+31%', '#45d6ff', 10);
  lab(20, IY - 12, '分水海盆放大 · 东经 126–142° 北纬 6–20° · 十字 = 各关卡位置', '#b9c8d4', 12, 'start');
  const ins = drawMap(0, IY, IS, 126, 142, 6, 20, { id: 'ci', grid: 2 });
  const MIS = { m1: [12.067, 134.183], m2: [11.8, 133.867], m3: [12, 134], m4: [12.5, 132.667], m5: [11.333, 133.167], m6: [12, 134], m7: [11.917, 132.333],
    m8: [13.083, 134.5], m9: [12.667, 135.167], m10: [11.633, 133.433], m11: [12.333, 134.667], m12: [11.083, 134.75], sk1: [12, 134] };
  Object.keys(MIS).forEach(id => { const x = ins.X(MIS[id][1]), y = ins.Y(MIS[id][0]);
    A(`<path d="M${(x - 5).toFixed(1)},${y.toFixed(1)} h10 M${x.toFixed(1)},${(y - 5).toFixed(1)} v10" stroke="#4fe08a" stroke-width="1.4"/>`);
    if (!['m6', 'sk1'].includes(id)) A(`<text x="${(x + 7).toFixed(1)}" y="${(y - 4).toFixed(1)}" fill="#4fe08a" font-size="10">${id}</text>`); });
  const lx = ins.w + 40, ly = IY + 10;
  const leg = [['#45d6ff', '青色实线 现海岸线'], ['#6b7d8c', '灰色虚线 旧海岸线'], ['#ffb03a', '橙色斜线 已淹没区'], ['#ffb03a', '橙色虚线 季风线 北纬 12°'],
    ['#45d6ff', '青色淡带 线以北 400 km 多雨带 +31%'], ['#ff4d4d', '红色斜纹 线以南降水负偏移区 −44%'], ['#ff4d4d', '红色虚圈 持续性阻塞高压'], ['#4fe08a', '绿色十字 关卡位置']];
  leg.forEach((l, i) => { A(`<rect x="${lx}" y="${ly + i * 26 - 9}" width="14" height="10" fill="${l[0]}" opacity="0.8"/>`); A(`<text x="${lx + 22}" y="${ly + i * 26}" fill="#b9c8d4" font-size="12">${l[1]}</text>`); });
  A(`</svg>`);
  return parts.join('\n') + '\n';
}

/* ---------- 写出 / 检查 ---------- */
const data = worldJs();
const rel = (p) => path.relative(ROOT, p);
if (CHECK) {
  const cur = fs.existsSync(OUT_DATA) ? fs.readFileSync(OUT_DATA, 'utf8') : null;
  if (cur !== data) { console.error(rel(OUT_DATA) + ' 与重新生成的结果不一致 —— 跑一下 node tools/build/gen-geo.js'); process.exit(1); }
  console.log(rel(OUT_DATA) + ' 是最新的（种子 ' + SEED + '，旧 ' + cnt(OLDL) + ' 点 / 现 ' + cnt(NOWL) + ' 点）');
} else {
  fs.mkdirSync(path.dirname(OUT_DATA), { recursive: true });
  fs.writeFileSync(OUT_DATA, data);
  console.log(rel(OUT_DATA) + ' 已更新（种子 ' + SEED + '，旧海岸线 ' + cnt(OLDL) + ' 点 / 现海岸线 ' + cnt(NOWL) + ' 点，' + (data.length / 1024).toFixed(0) + ' KB）');
  if (SVG) { fs.writeFileSync(OUT_SVG, svgDoc()); console.log(rel(OUT_SVG) + ' 已更新'); }
}
