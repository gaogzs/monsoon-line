/* ============================================================
   任务 05 · 静默的航标 SILENT BEACONS
   第 7 号控制平台北侧，日落前。管理局的布缆船「准绳」与测量船「标杆」要重测锚位；下游想切电缆。
   阶段：clear（清外围，雷达浮台先瞎）→ survey（两船驶向点位、重测开始，玩家 6 km 内掩护）
        → assault（援军 A 从北：砂岩带反舰弹冲管理局船）→ jam（援军 B 从东：磁石 + 片岩）
   重测读数 w.m05.pct：两条船都到点、且玩家在任一条船 6 km 内，才会增长。
   管理局的船在本关用 team 0（受保护，下游的反舰弹才会把它们当目标），friendlyAsset 保留误伤扣分。
   ============================================================ */
(function () {
  'use strict';
  var SEXT = CALLSIGN.awacs;
  var SA = { x: -4000, z: 14000 }, SB = { x: 4500, z: 15000 };       // 两个重测点位
  var RATE = 100 / 260, COVER_R = 6000;

  function say(w, who, tx, cls, gap) {
    w.radio.raw({ who: who, cls: cls || 'cmd', tx: tx, gap: gap === undefined ? 1.0 : gap });
  }
  function countT(w, model) {
    var n = 0;
    for (var i = 0; i < w.targets.length; i++) { var t = w.targets[i]; if (t.alive && t.team === 1 && t.model === model) n++; }
    return n;
  }
  function team1Air(w) {
    for (var i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive) return true;
    return false;
  }
  function aliveN(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }

  function strikeRoute(w) {
    return Route.plan([
      { do: 'goto', wp: M3.V(0, 0, -8000), alt: 3000, arrive: 4000 },
      { do: 'strike', weapon: 'vsr', alt: 3000, shots: 1, timeout: 80, rangeK: 0.85,
        pick: function (t) { return (t === w.m05.skori || t === w.m05.diklo) ? M3.dist2(t.pos, M3.V(0, 0, -8000)) : null; } },
      { do: 'call', fn: function (ac) { ac.route = null; } },
      { do: 'loiter', a: M3.V(-4000, 0, 4000), b: M3.V(5000, 0, 8000), alt: 3000 }
    ]);
  }
  function startSurvey(w) {
    var S = w.m05;
    Phase.set(w, 'survey');
    S.skori.route = { wp: [{ x: SA.x, z: SA.z }], speed: 7.7, loop: false, onArrive: function () { S.arrA = true; } };
    S.diklo.route = { wp: [{ x: SB.x, z: SB.z }], speed: 8.2, loop: false, onArrive: function () { S.arrB = true; } };
    S.tri.forEach(function (t, i) {
      if (t.alive) t.route = { wp: [{ x: (i ? 9000 : -9000), z: 27000 }], speed: 18, loop: false };
    });
    say(w, SEXT, T('missions.m05.r.survey1'), 'cmd', 0.9);
    say(w, SEXT, T('missions.m05.r.survey2'), 'cmd', 1.0);
  }

  Registry.mission({
    order: 50,
    id: 'm05',
    no: 'OPERATION 05',
    name: T('missions.m05.name'),
    en: 'SILENT BEACONS',
    loc: T('missions.m05.loc'),
    geo: { lat: 12.2, lon: 133.9 },
    date: '2078.03.29 / 1720L',
    altStart: 2500,
    speedStart: 320,
    axis: 210,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
    time: { hour: 17.33 },

    prose: T('missions.m05.prose'),
    objectives: T.all('missions.m05.objectives'),
    threats: T.all('missions.m05.threats'),
    intel: T('missions.m05.intel'),
    map: [
      { x: 0, z: -30000, type: 'start', label: T('missions.m05.map.start') },
      { x: SA.x, z: SA.z, type: 'base', label: T('missions.m05.map.pointA') },
      { x: SB.x, z: SB.z, type: 'base', label: T('missions.m05.map.pointB') },
      { x: -11000, z: 20000, type: 'site', label: T('missions.m05.map.reed') },
      { x: 11000, z: 21000, type: 'site', label: T('missions.m05.map.reed') },
      { x: 0, z: 26000, type: 'sam', label: 'SAM' },
      { x: -2000, z: 31000, type: 'relay', label: T('missions.m05.map.radar') },
      { x: 0, z: 34000, type: 'enemy', label: T('missions.m05.map.lurk') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [0, 30000] });
      p.pos = M3.V(0, 2500, -30000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 320;
      spawnWingman(w, 2, -200, 15, -300);
      spawnWingman(w, 3, 200, 15, -300);

      var S = w.m05 = { pct: 0, arrA: false, arrB: false, allies: [], tri: [], mark: 0, covered: false, warned: false, spotted: false };

      spawnAewc(w, { ac: 'pelican', team: 0, label: SEXT, x: 0, y: 4500, z: -35500,
        a: M3.V(9000, 0, -35500), b: M3.V(-9000, 0, -34500) });
      S.allies.push(spawnAlliedSquad(w, { word: 'ALTAIR', x: -5000, y: 2600, z: -31000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }));
      S.allies.push(spawnAlliedSquad(w, { word: 'RIGEL', x: 5000, y: 2400, z: -31500, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.6, drones: 1 }));

      /* 管理局的两条船：先在起点抛锚，重测开始后驶向点位。血量加厚（它们是要保护的人） */
      S.skori = spawnShip(w, { model: 'skori', team: 0, x: SA.x - 500, z: SA.z - 2200, hp: 800, weapon: null });
      S.diklo = spawnShip(w, { model: 'diklo', team: 0, x: SB.x, z: SB.z - 2200, hp: 700, weapon: null });
      S.skori.friendlyAsset = true; S.diklo.friendlyAsset = true;
      spawnPlatform(w, { platform: 'beacon', x: SA.x, z: SA.z + 600, yaw: 0 });
      spawnPlatform(w, { platform: 'beacon', x: SB.x, z: SB.z + 600, yaw: 0 });

      /* 下游：两座芦苇、一座防空浮台、一座雷达浮台 */
      spawnPlatform(w, { platform: 'reed', team: 1, x: -11000, z: 20000, yaw: 0.4 });
      spawnPlatform(w, { platform: 'reed', team: 1, x: 11000, z: 21000, yaw: -0.4 });
      spawnTarget(w, { ttype: 'ground', model: 'sam', label: T('missions.m05.t.sam'), x: 0, y: 0, z: 26000,
        hp: 120, radius: 6, ground: true, fireCd: M3.rnd(3, 7), weapon: 'dl9', value: 180 });
      spawnTarget(w, { ttype: 'ground', model: 'radar', label: T('missions.m05.t.radar'), x: -2000, y: 0, z: 31000,
        hp: 240, radius: 10, ground: true, value: 200 });
      /* 两艘三叶虫潜伏在南缘：重测开始后压上来 */
      var lx = [-14000, 14000];
      for (i = 0; i < 2; i++) {
        S.tri.push(spawnShip(w, { model: 'trilobite', team: 1, x: lx[i], z: 36000, ssmK: 0.5, ssmStagger: 25 }));
      }

      Wave.plan(w, [
        { key: 'A', spec: function (w2) {
            var us = [];
            for (var k = 0; k < 4; k++) us.push({ ac: 'sandstone', special: 'vsr', loadout: { A: 'vsr', B: 'vbn' }, skill: 0.55, speed: 360,
              callsign: squadCallsign(0, k + 1), route: k < 2 ? strikeRoute(w2) : null });
            return { from: 'N', alt: 3000, spacing: 900, units: us };
          },
          when: function (w2) { return Phase.is(w2, 'survey') && (w2.m05.pct >= 25 || Phase.since(w2) > 160); },
          onRelease: function (w2) {
            Phase.set(w2, 'assault');
            say(w2, SEXT, T('missions.m05.r.waveA1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m05.r.waveA2'), 'cmd', 1.0);
            say(w2, w2.m05.allies[0].lead.label, T('missions.m05.r.allyA'), 'ally', 0.8);
          } },
        { key: 'B', spec: { from: 'E', alt: 2600, speed: 330, spacing: 1100, units: [
            { ac: 'lodestone', special: 'vsc', skill: 0.5, callsign: downstreamCallsign(6), speed: 300,
              route: jammerRoute({ wp: M3.V(-9000, 0, 9000), hold: M3.V(-3000, 0, 5000), alt: 2500, msg: T('missions.m05.r.jamMsg1') }) },
            { ac: 'lodestone', special: 'vsc', skill: 0.5, callsign: downstreamCallsign(7), speed: 300,
              route: jammerRoute({ wp: M3.V(-6000, 0, 18000), hold: M3.V(-11000, 0, 22000), alt: 2800, msg: T('missions.m05.r.jamMsg2') }) },
            { ac: 'schist', special: 'dl6', loadout: 'cap', callsign: squadCallsign(1, 1), skill: 0.6 },
            { ac: 'schist', special: 'dl6', loadout: 'cap', callsign: squadCallsign(1, 2), skill: 0.58 }] },
          when: function (w2) { return Phase.is(w2, 'assault') && (Wave.alive(w2, 'A') <= 1 || w2.m05.pct >= 55 || Phase.since(w2) > 120); },
          onRelease: function (w2) {
            Phase.set(w2, 'jam');
            say(w2, SEXT, T('missions.m05.r.waveB1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m05.r.waveB2'), 'cmd', 1.0);
          } }
      ]);

      Phase.set(w, 'clear');
      w.objective = T('missions.m05.obj.clear');
      w.objectiveSub = '';
    },

    tick: function (w, dt) {
      var S = w.m05, p = w.player;
      Wave.tick(w);
      Mission.radarTick(w, { emitters: [
        { model: 'radar', range: 60000 }, { model: 'sam', range: 28000 }, { model: 'reed', range: 25000 }
      ] });

      var reeds = countT(w, 'reed'), sams = countT(w, 'sam'), radars = countT(w, 'radar');
      var sites = reeds + sams + radars;

      /* 重测进度：两条船都到点，且玩家在任一条船 6 km 内 */
      S.covered = false;
      if (S.arrA && S.arrB && S.skori.alive && S.diklo.alive && p.alive) {
        var dd = Math.min(M3.dist(p.pos, S.skori.pos), M3.dist(p.pos, S.diklo.pos));
        if (dd < COVER_R) { S.covered = true; S.pct = Math.min(100, S.pct + RATE * dt); }
      }

      if (Phase.is(w, 'clear')) {
        w.objective = T('missions.m05.obj.clear');
        w.objectiveSub = T('missions.m05.obj.clearSub', { r: reeds, s: sams, d: radars });
        if ((reeds === 0 && sams === 0) || w.time > 260) startSurvey(w);
      } else {
        w.objective = Phase.is(w, 'survey') ? T('missions.m05.obj.survey') : T('missions.m05.obj.hold');
        var a = S.arrA && S.arrB ? (S.covered ? T('missions.m05.obj.working') : T('missions.m05.obj.cover')) : T('missions.m05.obj.sailing');
        w.objectiveSub = T('missions.m05.obj.sub', { p: Math.floor(S.pct), st: a, h1: Math.round(S.skori.hp / S.skori.maxHp * 100), h2: Math.round(S.diklo.hp / S.diklo.maxHp * 100), n: sites });
      }

      Phase.once(w, 'm05Brief', w.time > 3, function () {
        say(w, SEXT, T('missions.m05.r.brief1'), 'cmd', 0.9);
        say(w, SEXT, T('missions.m05.r.brief2'), 'cmd', 1.0);
      });
      /* 队长的闲话（一次性，错开触发） */
      Phase.once(w, 'm05BantAltairCheckIn', Phase.is(w, 'clear') && w.time > 20 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m05.r.bantAltairCheckIn'), 'ally', 0.8);
      });
      Phase.once(w, 'm05BantRigelShips', Phase.is(w, 'survey') && Phase.since(w) > 20 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m05.r.bantRigelShips'), 'ally', 0.8);
      });
      Phase.once(w, 'm05BantAltairNorth', Phase.is(w, 'assault') && Phase.since(w) > 30 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m05.r.bantAltairNorth'), 'ally', 0.8);
      });
      Phase.once(w, 'm05BantRigelJam', Phase.is(w, 'jam') && Phase.since(w) > 20 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m05.r.bantRigelJam'), 'ally', 0.8);
      });
      if (w.detected && !S.spotted && w.time > 5) { S.spotted = true; say(w, SEXT, T('missions.m05.r.spotted'), 'cmd', 1.0); }
      Phase.once(w, 'm05Radar', radars === 0, function () { say(w, SEXT, T('missions.m05.r.radarDown'), 'cmd', 1.0); });
      Phase.once(w, 'm05Arr', S.arrA && S.arrB, function () { say(w, SEXT, T('missions.m05.r.arrived'), 'cmd', 1.0); });
      Phase.once(w, 'm05P50', S.pct >= 50, function () { say(w, SEXT, T('missions.m05.r.p50'), 'cmd', 1.0); });
      Phase.once(w, 'm05P90', S.pct >= 90, function () { say(w, SEXT, T('missions.m05.r.p90'), 'cmd', 1.0); });
      if (S.arrA && S.arrB && !S.covered && Phase.since(w) > 20 && S.pct < 100 && !S.warned && Ent.agl(p) >= 0) {
        if (M3.dist(p.pos, S.skori.pos) > COVER_R + 4000) { S.warned = true; say(w, SEXT, T('missions.m05.r.far'), 'cmd', 1.0); }
      }
      if (S.mark < 1 && (S.skori.hp < S.skori.maxHp - 5 || S.diklo.hp < S.diklo.maxHp - 5)) { S.mark = 1; say(w, SEXT, T('missions.m05.r.shipHit'), 'cmd', 0.9); }
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      var S = w.m05;
      if (S.pct < 100 || !Wave.cleared(w) || team1Air(w)) return false;
      if (countT(w, 'reed') || countT(w, 'sam') || countT(w, 'radar') || aliveN(S.tri)) return false;
      if (!S.skori.alive || !S.diklo.alive) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: S.allies[0].lead.label, cls: 'ally', tx: T('missions.m05.cheer.i0'), gap: 1.0 },
          { who: S.allies[1].lead.label, cls: 'ally', tx: T('missions.m05.cheer.i1'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm05.clear');
    },
    lose: function (w) {
      var S = w.m05;
      if (!w.player.alive) return true;
      if (!S.skori.alive) return Mission.fail(w, 'm05.shipSunk');
      if (!S.diklo.alive) return Mission.fail(w, 'm05.shipSunk');
      return false;
    },

    /* 探针：把玩家送到准绳号旁边，让重测能推进 */
    probeAssist: function (w) {
      var S = w.m05;
      if (Phase.is(w, 'clear') || !S.skori.alive) return;
      if (M3.dist(w.player.pos, S.skori.pos) > 3000) {
        w.player.pos = M3.V(S.skori.pos.x, 1500, S.skori.pos.z - 2000);
        w.player.fwd = M3.V(0, 0, 1);
      }
    }
  });
})();
