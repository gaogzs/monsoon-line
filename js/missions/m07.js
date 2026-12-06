/* ============================================================
   任务 07 · 雾里（铁砧海域西侧，云底 900 m + 低雾，战斗高度 100–600 m）

   下游补给船队（海蝎 ×3 + 菊石 ×2 护航）借着低云往被扶植的港口运油，目的地是一座补给库浮台。
   阶段：search 找船（SEXTANT 的回波有延迟）→ convoy 攻击船队 → depot 补给库。
   援军 A（西）：6 架砂岩护送船队；援军 B（南）：2 架磁石 + 3 架片岩，目标是浅滩站。
   整备：友方浅滩站（ref shoal）；浅滩站被击毁 = 剧情失败。
   低空突防：Mission.radarTick——贴海面时防空浮台与菊石的雷达都看不远；爬上云底就被看见。
   ============================================================ */
(function () {
  'use strict';

  function live(list) {
    var n = 0;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].alive) n++;
    return n;
  }
  function say(w, who, cls, tx, gap) {
    w.radio.raw({ who: who, cls: cls, tx: tx, gap: gap === undefined ? 1.0 : gap });
  }
  /* 队友闲聊：一次性、说话人活着才开口、条件成立后再等 delay 秒、两句之间至少隔 22 s */
  function bant(w, flag, ally, cond, getTx, delay) {
    if (w.flags[flag] || !ally || !ally.alive || !cond) return;
    w.bantSeen = w.bantSeen || {};
    if (w.bantSeen[flag] === undefined) w.bantSeen[flag] = w.time;
    if (w.time - w.bantSeen[flag] < (delay || 0) || w.time - (w.bantT === undefined ? -99 : w.bantT) < 22) return;
    Phase.once(w, flag, true, function () {
      w.bantT = w.time;
      say(w, ally.label, 'ally', getTx(), 1.0);
    });
  }
  function hz(a, b) { var dx = a.x - b.x, dz = a.z - b.z; return Math.sqrt(dx * dx + dz * dz); }

  /* 真方位（度，0–359）：从 p 看向 q，按本关 axis 换算 */
  function trueBearing(w, p, q) {
    var dx = q.x - p.x, dz = q.z - p.z, th = (w.axis || 0) * Math.PI / 180;
    var E = dx * Math.cos(th) + dz * Math.sin(th), N = -dx * Math.sin(th) + dz * Math.cos(th);
    var b = Math.atan2(E, N) * 180 / Math.PI;
    return Math.round((b + 360) % 360);
  }
  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }

  function scorpionsSunk(S) { return S.ships.length - live(S.ships); }
  function hostileAir(w) {
    var n = 0;
    for (var i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive) n++;
    return n;
  }

  /* SEXTANT 的"延迟回波"：报的是 25 s 以前船队首舰的位置 */
  function report(w, S, key) {
    var lead = S.ships[0].alive ? S.ships[0] : null, i;
    for (i = 0; i < S.ships.length && !lead; i++) if (S.ships[i].alive) lead = S.ships[i];
    if (!lead) return;
    var old = S.snap || { x: lead.pos.x, z: lead.pos.z };
    var rng = Math.round(hz(w.player.pos, old) / 1000);
    say(w, CALLSIGN.awacs, 'cmd', T(key, { brg: pad3(trueBearing(w, w.player.pos, old)), rng: rng }), 1.0);
  }

  Registry.mission({
    order: 70,
    id: 'm07',
    no: 'OPERATION 07',
    name: T('missions.m07.name'),
    en: 'IN THE FOG',
    loc: T('missions.m07.loc'),
    geo: { lat: 11.9, lon: 132.4 },
    date: '2078.04.06 / 1810L',
    altStart: 450,
    speedStart: 300,
    axis: 165,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ ref: 'shoal', r: 2800, hold: 8, swap: true, reset: 'keep' }],
    time: { hour: 18.17 },

    prose: T('missions.m07.prose'),
    objectives: T.all('missions.m07.objectives'),
    threats: T.all('missions.m07.threats'),
    intel: T('missions.m07.intel'),
    map: [
      { x: 0, z: -28000, type: 'start', label: T('missions.m07.map.start') },
      { x: 4000, z: -24000, type: 'base', label: T('missions.m07.map.station') },
      { x: 22000, z: 14000, type: 'enemy', label: T('missions.m07.map.convoy') },
      { x: -6000, z: 34000, type: 'site', label: T('missions.m07.map.depot') },
      { x: -12000, z: 30000, type: 'sam', label: T('missions.m07.map.sam') },
      { x: 0, z: 38000, type: 'sam', label: T('missions.m07.map.sam') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [0, 30000] });
      p.pos = M3.V(0, 450, -28000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 300;
      spawnWingman(w, 2, -200, 14, -300);
      spawnWingman(w, 3, 200, 14, -300);

      var S = w.m07 = { ships: [], escorts: [], sams: [], allies: [], patrol: [], snap: null, snapT: 0, depot: null, shoal: null, nextRep: 12, repN: 0 };

      /* 友方浅滩站：整备点，也是援军的目标 */
      S.shoal = spawnPlatform(w, { platform: 'shoal', team: 0, x: 4000, z: -24000, yaw: 0, ref: 'shoal', hp: 1400 });
      w.baseTarget = S.shoal;
      w.baseHpFull = S.shoal.maxHp;

      /* 友军：旗鱼 VEGA（低空也能飞）+ 鲣鸟 RIGEL（近距支援，这一关正合适） */
      var sq = spawnAlliedSquad(w, { word: 'VEGA', x: -4500, y: 500, z: -27000, fwd: M3.V(0, 0, 1), speed: 300, skill: 0.7 });
      S.allies.push(sq.lead);
      sq = spawnAlliedSquad(w, { word: 'RIGEL', x: 4500, y: 480, z: -27500, fwd: M3.V(0, 0, 1), speed: 300, skill: 0.65 });
      S.allies.push(sq.lead);
      spawnAewc(w, { ac: 'pelican', team: 0, label: CALLSIGN.awacs, x: -14000, y: 7000, z: -26000, a: M3.V(-14000, 0, -26000), b: M3.V(-20000, 0, -18000) });

      /* 船队：三艘海蝎（运油）+ 两艘菊石护航，从西侧（世界 +x）往补给库走 */
      var sx = 22000, sz = 14000, ex = -6000, ez = 34000;
      var off = [[0, 0], [1800, -1500], [-1500, 1900]];
      for (i = 0; i < 3; i++) {
        S.ships.push(spawnShip(w, {
          model: 'seascorpion', x: sx + off[i][0], z: sz + off[i][1],
          route: { wp: [{ x: sx + off[i][0], z: sz + off[i][1] }, { x: ex + off[i][0], z: ez + off[i][1] }], speed: 9, loop: false }
        }));
      }
      for (i = 0; i < 2; i++) {
        var ox = i ? 3600 : -3000, oz = i ? 3600 : -2600;
        S.escorts.push(spawnShip(w, {
          model: 'ammonite', x: sx + ox, z: sz + oz, weapon: 'dl9', fireCd: 5,
          route: { wp: [{ x: sx + ox, z: sz + oz }, { x: ex + ox, z: ez + oz }], speed: 9.5, loop: false }
        }));
      }
      /* 补给库与两座防空浮台 */
      S.depot = spawnTarget(w, { ttype: 'ground', model: 'depot', label: T('missions.m07.depot.label'), x: ex, y: 0, z: ez, hp: 900, radius: 40, ground: true, big: true, value: 600 });
      var samPos = [[-12000, 30000], [0, 38000]];
      for (i = 0; i < 2; i++) {
        S.sams.push(spawnTarget(w, {
          ttype: 'ground', model: 'sam', label: T('missions.m07.sam.label'), x: samPos[i][0], y: 0, z: samPos[i][1],
          hp: 120, radius: 6, ground: true, weapon: 'dl9', fireCd: M3.rnd(3, 8), value: 150
        }));
      }
      /* 低空巡逻的两架砂岩 */
      for (i = 0; i < 2; i++) {
        S.patrol.push(spawnEnemy(w, {
          ac: 'sandstone', x: 6000 + i * 4000, y: 380, z: 20000 + i * 3000, fwd: M3.V(0, 0, -1), speed: 280,
          special: 'vgt', loadout: { A: 'vgt', B: 'otr' }, skill: 0.55, callsign: squadCallsign(6, i + 1)
        }));
      }

      /* 援军：A 从西（6 架砂岩护送船队），B 从南（2 磁石 + 3 片岩，目标浅滩站） */
      var aUnits = [], k;
      for (k = 0; k < 6; k++) aUnits.push(k < 4 ? { loadout: 'strike', special: 'vgt' } : { loadout: 'escort', special: 'vbn' });
      var bUnits = [
        { ac: 'lodestone', special: 'vsc', skill: 0.5, callsign: downstreamCallsign(20), route: 'jam0' },
        { ac: 'lodestone', special: 'vsc', skill: 0.5, callsign: downstreamCallsign(21), route: 'jam1' },
        { ac: 'schist', loadout: 'strikeShip', special: 'vsr', skill: 0.62, callsign: squadCallsign(9, 1) },
        { ac: 'schist', loadout: 'strikeShip', special: 'vsr', skill: 0.62, callsign: squadCallsign(9, 2) },
        { ac: 'schist', loadout: 'strikeLead', special: 'vsr', skill: 0.66, callsign: squadCallsign(9, 3) }
      ];
      bUnits[0].route = jammerRoute({ wp: M3.V(-4000, 0, -2000), hold: M3.V(6000, 0, 6000), alt: 650, msg: T('missions.m07.r.jam') });
      bUnits[1].route = jammerRoute({ wp: M3.V(8000, 0, 2000), hold: M3.V(-2000, 0, 10000), alt: 600, msg: null });
      Wave.plan(w, [
        {
          key: 'A',
          when: function (ww) { return scorpionsSunk(ww.m07) >= 1 || ww.time > 330; },
          spec: { from: 'W', out: 4500, alt: 500, speed: 290, units: aUnits, ac: 'sandstone', skill: 0.58, callsigns: [squadCallsign(7, 1), squadCallsign(7, 2), squadCallsign(7, 3), squadCallsign(8, 1), squadCallsign(8, 2), squadCallsign(8, 3)], spacing: 700 },
          onRelease: function (ww) {
            ww.waveAT = ww.time;
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m07.r.waveA'), 1.0);
            say(ww, squadCallsign(7, 1), 'enemy', T('missions.m07.r.waveAEnemy'), 1.0);
          }
        },
        {
          key: 'B',
          when: function (ww) { return !!ww.waves.A && (Wave.alive(ww, 'A') <= 2 || ww.time - ww.waveAT > 200); },
          spec: { from: 'S', out: 4500, alt: 450, speed: 300, units: bUnits, ac: 'schist', spacing: 900 },
          onRelease: function (ww) {
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m07.r.waveB'), 1.0);
          }
        }
      ]);

      Phase.set(w, 'search');
      w.waveAT = 1e9;
      w.objective = T('missions.m07.hud.search');
      w.objectiveSub = T('missions.m07.hud.searchSub');
      w.dangerAltitude = 700;
      say(w, CALLSIGN.awacs, 'cmd', T('missions.m07.r.start1'), 1.0);
      say(w, 'VEGA-1', 'ally', T('missions.m07.r.startAlly'), 0.8);
    },

    tick: function (w, dt) {
      var S = w.m07, i;
      if (!S) return;
      var sunk = scorpionsSunk(S), p = w.player;

      Mission.radarTick(w, { emitters: [{ model: 'sam', range: 32000 }, { model: 'ammonite', range: 26000 }], lowAlt: 60, fullAlt: 1400 });
      Wave.tick(w);

      /* 延迟回波：每帧不存，每 5 s 记一次，报告时用 25 s 前的那一份 */
      S.snapT -= dt;
      if (S.snapT <= 0) {
        S.snapT = 5;
        var lead = null;
        for (i = 0; i < S.ships.length; i++) if (S.ships[i].alive) { lead = S.ships[i]; break; }
        if (lead) {
          S.hist = S.hist || [];
          S.hist.push({ x: lead.pos.x, z: lead.pos.z });
          if (S.hist.length > 6) S.hist.shift();
          S.snap = S.hist[0];
        }
      }

      if (Phase.is(w, 'search')) {
        S.nextRep -= dt;
        if (S.nextRep <= 0 && S.repN < 4) {
          S.nextRep = 55; S.repN++;
          report(w, S, S.repN === 1 ? 'missions.m07.r.rep1' : 'missions.m07.r.rep2');
        }
        var near = false;
        for (i = 0; i < S.ships.length; i++) if (S.ships[i].alive && M3.dist(S.ships[i].pos, p.pos) < 9000) near = true;
        if (near || sunk > 0 || Phase.since(w) > 260) {
          Phase.set(w, 'convoy');
          say(w, CALLSIGN.awacs, 'cmd', T('missions.m07.r.contact'), 1.0);
        }
      } else if (Phase.is(w, 'convoy')) {
        w.objective = T('missions.m07.hud.convoy');
        w.objectiveSub = T('missions.m07.hud.convoySub', { n: live(S.ships), m: live(S.escorts) });
        if (sunk >= 2 || (sunk >= 1 && live(S.ships) === 0)) {
          Phase.set(w, 'depot');
          say(w, CALLSIGN.awacs, 'cmd', T('missions.m07.r.depot'), 1.0);
        }
      } else {
        w.objective = T('missions.m07.hud.depot');
        w.objectiveSub = T('missions.m07.hud.depotSub', { n: S.depot.alive ? 1 : 0, m: hostileAir(w) });
        if (!S.depot.alive && !w.flags.depotDown) {
          w.flags.depotDown = true;
          say(w, CALLSIGN.awacs, 'cmd', T('missions.m07.r.depotDown'), 1.0);
        }
      }
      if (Phase.is(w, 'search')) w.objectiveSub = T('missions.m07.hud.searchSub');

      /* 队友闲聊（VEGA = allies[0]，RIGEL = allies[1]） */
      var V = S.allies[0], R = S.allies[1], pOK = p.alive;
      bant(w, 'bantRigelSearch', R, pOK && Phase.is(w, 'search') && Phase.since(w) > 30, function () { return T('missions.m07.r.bantRigelSearch'); });
      bant(w, 'bantVegaCloud', V, pOK && Phase.is(w, 'search') && Phase.since(w) > 85, function () { return T('missions.m07.r.bantVegaCloud'); });
      bant(w, 'bantRigelEscort', R, pOK && Phase.is(w, 'convoy') && Phase.since(w) > 15, function () { return T('missions.m07.r.bantRigelEscort'); });
      bant(w, 'bantRigelWaveA', R, !!w.waves.A && w.time - w.waveAT > 12, function () { return T('missions.m07.r.bantRigelWaveA'); });
      bant(w, 'bantRigelStation', R, !!w.flags.stationHit, function () { return T('missions.m07.r.bantRigelStation'); }, 10);
      bant(w, 'bantVegaDepot', V, pOK && Phase.is(w, 'depot') && Phase.since(w) > 20, function () { return T('missions.m07.r.bantVegaDepot'); });

      if (sunk >= 1 && !w.flags.firstSunk) {
        w.flags.firstSunk = true;
        say(w, 'VEGA-1', 'ally', T('missions.m07.r.sunk1'), 1.0);
      }
      if (S.shoal.alive && S.shoal.hp < S.shoal.maxHp * 0.7 && !w.flags.stationHit) {
        w.flags.stationHit = true;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m07.r.stationHit'), 1.0);
      }
      if (w.detected && !w.flags.spotted && p.alive) {
        w.flags.spotted = true;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m07.r.spotted'), 1.0);
      }
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      var S = w.m07;
      if (!S || !Wave.cleared(w)) return false;
      if (S.depot.alive || scorpionsSunk(S) < 2) return false;
      if (hostileAir(w) > 0) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: 'VEGA-1', cls: 'ally', tx: T('missions.m07.cheer.i0'), gap: 1.0 },
          { who: 'RIGEL-1', cls: 'ally', tx: T('missions.m07.cheer.i1'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm07.clear');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      var S = w.m07;
      if (S && !S.shoal.alive) return Mission.fail(w, 'm07.stationLost');
      return false;
    }
  });
})();
