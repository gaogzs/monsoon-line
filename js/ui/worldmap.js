/* ============================================================
   世界地图（矢量绘制风）：资料库的世界地图条目、简报页的缩略图共用

   画的东西（数据全在 js/data/geo/world.js 的 WORLD_GEO，只读）
     · 经纬网（赤道略亮）
     · 气候叠加层：线北多雨带、线南降水负偏移区、阻塞高压（虚线椭圆）。只画现象，不标成因
     · 旧海岸线（虚线，海面上升前）与现海岸线（实线）；两者之间的一圈是已淹没区
     · 分水群岛、环外共同体的环礁
     · 北纬 12° 的季风线（在分水一带摆动最大）
     · 标记：十字 + 可选文字

   WorldMap.draw(canvas, opts)
     opts.markers   [{ lat, lon, label? }]  用绿色十字标出，label 在十字右上
     opts.zones     [{ lat, lon, rx, ry, label?, below? }]  高亮一片区域（势力范围示意）：半透明绿色椭圆 + 虚线边，
                    rx / ry 是经度 / 纬度方向的半宽（度）；label 画在椭圆上方（below:true 画在下方），超出画布边缘时自动内缩
     opts.focus     { lat, lon, span }       放大到以 (lat, lon) 为中心、横向 span 度；缺省 = 整张世界图
     opts.climate   false 时不画气候叠加层（缺省画）

   整张世界图按画布大小等比放进去（等距圆柱），多出来的地方留空。
   不依赖游戏状态，也不碰别的命名空间：独立 IIFE 全局，和 Arena / Resupply 同一种写法。
   数据只在函数体内读取（数据层约定：ui 可能先于数据加载）。
   ============================================================ */
var WorldMap = (function () {
  'use strict';

  var BG = '#060b10', GRID = 'rgba(30,44,56,0.9)', EQUATOR = 'rgba(45,66,82,0.95)';
  var LAND = '#0d151d', COAST = '#45d6ff', OLD = '#6b7d8c', FLOOD = 'rgba(255,176,58,0.38)';
  var AMBER = '#ffb03a', WET = 'rgba(69,214,255,0.10)', DRY = 'rgba(255,77,77,0.14)', BLOCK = '#ff4d4d';
  var MARK = '#4fe08a', LABEL = 'rgba(143,163,178,0.85)';

  function dash(ctx, a) { if (ctx.setLineDash) ctx.setLineDash(a); }

  /* 把一组平铺环 [lon,lat,lon,lat,…] 连成一条路径（多环合起来 even-odd 填充） */
  function ringsPath(ctx, rings, X, Y) {
    ctx.beginPath();
    for (var i = 0; i < rings.length; i++) {
      var r = rings[i];
      ctx.moveTo(X(r[0]), Y(r[1]));
      for (var j = 2; j < r.length; j += 2) ctx.lineTo(X(r[j]), Y(r[j + 1]));
      ctx.closePath();
    }
  }

  /* 经纬网间隔：按画面横向跨度选 */
  function gridStep(lonSpan) { return lonSpan > 120 ? 30 : lonSpan > 50 ? 10 : lonSpan > 20 ? 5 : 2; }

  function draw(canvas, opts) {
    var G = (typeof WORLD_GEO !== 'undefined') ? WORLD_GEO : null;
    if (!canvas || !canvas.getContext || !G) return;
    opts = opts || {};
    var ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    var win = G.window, f = opts.focus, lonC, latC, k;
    if (f) {
      lonC = f.lon; latC = f.lat; k = W / (f.span || 20);
    } else {
      lonC = (win.lon0 + win.lon1) / 2; latC = (win.lat0 + win.lat1) / 2;
      k = Math.min(W / (win.lon1 - win.lon0), H / (win.lat1 - win.lat0));
    }
    function X(lon) { return W / 2 + (lon - lonC) * k; }
    function Y(lat) { return H / 2 - (lat - latC) * k; }
    var vLon0 = lonC - W / 2 / k, vLon1 = lonC + W / 2 / k, vLat0 = latC - H / 2 / k, vLat1 = latC + H / 2 / k;
    var i, j;

    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);

    /* ---- 经纬网（只画世界范围内） ---- */
    var st = gridStep(vLon1 - vLon0), lo, la;
    ctx.lineWidth = 1;
    for (lo = Math.ceil(Math.max(vLon0, win.lon0) / st) * st; lo <= Math.min(vLon1, win.lon1); lo += st) {
      ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(X(lo), Math.max(0, Y(win.lat1))); ctx.lineTo(X(lo), Math.min(H, Y(win.lat0))); ctx.stroke();
    }
    for (la = Math.ceil(Math.max(vLat0, win.lat0) / st) * st; la <= Math.min(vLat1, win.lat1); la += st) {
      ctx.strokeStyle = la === 0 ? EQUATOR : GRID; ctx.beginPath(); ctx.moveTo(Math.max(0, X(win.lon0)), Y(la)); ctx.lineTo(Math.min(W, X(win.lon1)), Y(la)); ctx.stroke();
    }

    /* ---- 气候叠加层 ---- */
    var M = G.monsoon;
    if (opts.climate !== false && M) {
      ctx.fillStyle = WET;
      ctx.fillRect(X(win.lon0), Y(M.lat + M.wet.width), X(win.lon1) - X(win.lon0), Y(M.lat) - Y(M.lat + M.wet.width));
      ctx.fillStyle = DRY;
      ctx.fillRect(X(M.dry.lon0), Y(M.lat), X(M.dry.lon1) - X(M.dry.lon0), Y(M.dry.lat0) - Y(M.lat));
      ctx.strokeStyle = BLOCK; ctx.lineWidth = 1; dash(ctx, [3, 3]);
      for (i = 0; i < M.blocks.length; i++) {
        var b = M.blocks[i];
        ctx.beginPath(); ctx.ellipse(X(b[0]), Y(b[1]), b[2] * k, b[3] * k, 0, 0, Math.PI * 2); ctx.stroke();
      }
      dash(ctx, []);
    }

    /* ---- 旧海岸线：虚线 + 淡橙填充（露在现海岸外面的那一圈 = 已淹没区） ---- */
    ringsPath(ctx, G.old, X, Y);
    ctx.fillStyle = FLOOD; ctx.fill('evenodd');
    ctx.strokeStyle = OLD; ctx.lineWidth = 0.8; dash(ctx, [3, 2]); ctx.stroke(); dash(ctx, []);

    /* ---- 现海岸线 ---- */
    ringsPath(ctx, G.now, X, Y);
    ctx.fillStyle = LAND; ctx.fill('evenodd');
    ctx.strokeStyle = COAST; ctx.lineWidth = 1; ctx.stroke();

    /* ---- 分水群岛、环礁 ---- */
    ringsPath(ctx, G.isles, X, Y);
    ctx.fillStyle = LAND; ctx.fill(); ctx.stroke();
    for (i = 0; i < G.atolls.length; i++) {
      var a = G.atolls[i], r = a[2] * k;
      ctx.strokeStyle = OLD; ctx.lineWidth = 0.8; dash(ctx, [2, 2]);
      ctx.beginPath(); ctx.ellipse(X(a[0]), Y(a[1]), r * 1.2, r * 0.9, 0, 0, Math.PI * 2); ctx.stroke(); dash(ctx, []);
      ctx.fillStyle = LAND; ctx.strokeStyle = COAST;
      ctx.beginPath(); ctx.ellipse(X(a[0]), Y(a[1]), r * 0.7, r * 0.52, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    /* ---- 季风线：北纬 12°，在分水一带摆动最大 ---- */
    if (M) {
      var s = M.swing;
      ctx.strokeStyle = AMBER; ctx.lineWidth = 1.4; dash(ctx, [7, 4]);
      ctx.beginPath();
      for (lo = Math.max(vLon0, win.lon0); lo <= Math.min(vLon1, win.lon1) + 1; lo += 1) {
        var lat = M.lat + s.amp * Math.exp(-Math.pow((lo - s.lon) / s.span, 2)) * Math.sin(lo / 3);
        if (lo === Math.max(vLon0, win.lon0)) ctx.moveTo(X(lo), Y(lat)); else ctx.lineTo(X(lo), Y(lat));
      }
      ctx.stroke(); dash(ctx, []);
      ctx.fillStyle = AMBER; ctx.font = '10px Consolas,monospace'; ctx.textAlign = 'left';
      ctx.fillText(T('ui.worldmap.WorldMap.draw.monsoon'), Math.max(4, X(win.lon0) + 4), Y(M.lat) + 13);
    }

    /* ---- 区域高亮（势力页）：半透明椭圆 + 虚线边 + 文字，画在标记下面 ---- */
    var zn = opts.zones || [];
    ctx.font = '11px Consolas,monospace';
    for (j = 0; j < zn.length; j++) {
      var zx = X(zn[j].lon), zy = Y(zn[j].lat), zrx = zn[j].rx * k, zry = zn[j].ry * k;
      ctx.fillStyle = 'rgba(79,224,138,0.16)'; ctx.strokeStyle = MARK; ctx.lineWidth = 1.1; dash(ctx, [4, 3]);
      ctx.beginPath(); ctx.ellipse(zx, zy, zrx, zry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); dash(ctx, []);
      if (zn[j].label) {
        var tw = ctx.measureText(zn[j].label).width, tx = Math.min(Math.max(4, zx - tw / 2), W - tw - 4);
        var ty = zn[j].below ? zy + zry + 13 : zy - zry - 5;
        ctx.fillStyle = MARK; ctx.textAlign = 'left'; ctx.fillText(zn[j].label, tx, Math.min(Math.max(12, ty), H - 4));
      }
    }

    /* ---- 标记：十字 + 文字 ---- */
    var mk = opts.markers || [];
    ctx.lineWidth = 1.4; ctx.font = '10px Consolas,monospace'; ctx.textAlign = 'left';
    for (j = 0; j < mk.length; j++) {
      var x = X(mk[j].lon), y = Y(mk[j].lat);
      ctx.strokeStyle = MARK;
      ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6); ctx.stroke();
      if (mk[j].label) { ctx.fillStyle = MARK; ctx.fillText(mk[j].label, x + 8, y - 6); }
    }
    ctx.fillStyle = LABEL;
  }

  return { draw: draw };
})();
