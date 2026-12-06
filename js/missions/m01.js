/* ============================================================
   任务 01 · 第一滴雨 FIRST RAIN
   战争第一天。下游测绘编队贴着群岛边缘飞，旁边是不属于任何一方的群岛国船机。
   阶段：hail（识别）→ firstshot（第一枪，不是玩家开的）→ counter（援军 A 从南、B 从东）→ egress（测绘机南撤）

   交战规则用"阵营"来落实：识别完成之前，下游编队是 team 2（中立：玩家锁不到、友军 AI 也不打）；
   护航向群岛国巡逻艇开火的那一刻，编队整体翻成 team 1，规则解除。
   ============================================================ */
(function () {
  'use strict';
  var SEXT = CALLSIGN.awacs;

  function say(w, who, tx, cls, gap) {
    w.radio.raw({ who: who, cls: cls || 'cmd', tx: tx, gap: gap === undefined ? 1.0 : gap });
  }
  function hdist(a, b) { var dx = a.x - b.x, dz = a.z - b.z; return Math.sqrt(dx * dx + dz * dz); }
  function alive(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }
  function dead(list) { var n = 0; for (var i = 0; i < list.length; i++) if (!list[i].alive && !list[i].escaped) n++; return n; }
  function team1Alive(w) {
    for (var i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive) return true;
    return false;
  }

  /* 测绘编队在 P ↔ Q 之间慢速来回；每架有自己的横向偏移，看上去是一队 */
  var P = { x: -9000, z: 20000 }, Q = { x: 9000, z: 13000 };
  function surveyRoute(ox, oz, alt) {
    return Route.plan([{ do: 'loiter', a: M3.V(P.x + ox, 0, P.z + oz), b: M3.V(Q.x + ox, 0, Q.z + oz), alt: alt }]);
  }

  /* 第一枪：护航机飞向巡逻艇、各放一发反舰弹；编队翻成敌方 */
  function firstShot(w) {
    var S = w.m01, i;
    S.boat.team = 0;
    S.boat.friendlyAsset = true;
    S.survey.concat(S.escorts).forEach(function (a) { if (a.alive) a.team = 1; });
    S.escorts.forEach(function (a) {
      if (!a.alive) return;
      a.route = Route.plan([
        { do: 'strike', weapon: 'vsr', alt: 3200, shots: 1, timeout: 90, rangeK: 0.85,
          pick: function (t) { return t === S.boat ? 0 : null; } },
        { do: 'call', fn: function (ac) { ac.route = null; } },
        { do: 'loiter', a: M3.V(0, 0, 20000), b: M3.V(4000, 0, 18000), alt: 5500 }
      ]);
    });
    Phase.set(w, 'firstshot');
    S.shotAt = w.time;
    var lead = S.escorts[0];
    if (lead && lead.alive) say(w, lead.label, T('missions.m01.r.escortFire'), 'enemy', 0.8);
    say(w, SEXT, T('missions.m01.r.first1'), 'cmd', 0.9);
    say(w, SEXT, T('missions.m01.r.first2'), 'cmd', 1.0);
    for (i = 0; i < S.allies.length; i++) {
      if (S.allies[i].lead.alive) { say(w, S.allies[i].lead.label, T(i ? 'missions.m01.r.allyGo2' : 'missions.m01.r.allyGo1'), 'ally', 0.8); }
    }
  }

  function startEgress(w) {
    var S = w.m01;
    S.survey.forEach(function (a) {
      if (!a.alive) return;
      var o = (a.pos.x > 0 ? 8000 : -8000);
      a.route = Route.plan([{ do: 'egress', wp: M3.V(a.pos.x * 0.5 + o, 0, 78000), alt: a.pos.y, arrive: 2500 }]);
    });
    Phase.set(w, 'egress');
    say(w, SEXT, T('missions.m01.r.egress'), 'cmd', 1.0);
  }

  Registry.mission({
    order: 10,
    id: 'm01',
    no: 'OPERATION 01',
    name: T('missions.m01.name'),
    en: 'FIRST RAIN',
    loc: T('missions.m01.loc'),
    geo: { lat: 12.08, lon: 134.2 },
    date: '2078.03.14 / 0610L',
    altStart: 4000,
    speedStart: 320,
    axis: 200,                 // 世界 +z 的真方位（°）：下游来向在南偏西
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
    time: { hour: 6.17 },

    prose: T('missions.m01.prose'),
    objectives: T.all('missions.m01.objectives'),
    threats: T.all('missions.m01.threats'),
    intel: T('missions.m01.intel'),
    map: [
      { x: 0, z: -26000, type: 'start', label: T('missions.m01.map.start') },
      { x: 0, z: 17000, type: 'enemy', label: T('missions.m01.map.survey') },
      { x: -15000, z: 10000, type: 'site', label: T('missions.m01.map.boat') },
      { x: 0, z: -34000, type: 'base', label: T('missions.m01.map.rear') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [0, 30000] });
      p.pos = M3.V(0, 4000, -26000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 320;
      spawnWingman(w, 2, -200, 18, -300);
      spawnWingman(w, 3, 200, 18, -300);

      var S = w.m01 = { survey: [], escorts: [], neutrals: [], allies: [], hailT: 0, identified: false, shotAt: 0, warnedNeutral: false, warnedEarly: false };

      /* 预警机 SEXTANT：贴着战区后沿（z 下界 -36000） */
      spawnAewc(w, { ac: 'pelican', team: 0, label: SEXT, x: 0, y: 6000, z: -33500,
        a: M3.V(8000, 0, -33500), b: M3.V(-8000, 0, -32000) });

      /* 友军：航母侧两个小队。识别阶段下游是中立方，友军 AI 无目标，不会抢先开火 */
      S.allies.push(spawnAlliedSquad(w, { word: 'ALTAIR', x: -5500, y: 4200, z: -27500, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }));
      S.allies.push(spawnAlliedSquad(w, { word: 'VEGA', x: 5500, y: 4600, z: -28500, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }));

      /* 下游测绘编队（team 2，识别完成前一律中立）：石英居中，四架空挂砂岩沿线展开 */
      var q = spawnEnemy(w, { ac: 'quartz', team: 2, x: 0, y: 7200, z: 16500, fwd: M3.norm(M3.V(1, 0, -0.4)), speed: 220,
        special: null, skill: 0.4, behavior: 'recon', callsign: downstreamCallsign(5) });
      q.bigTarget = true;
      q.route = surveyRoute(0, 0, 7200);
      S.survey.push(q);
      var sx = [-4800, -1600, 1600, 4800];
      for (i = 0; i < 4; i++) {
        var s = spawnEnemy(w, { ac: 'sandstone', team: 2, x: sx[i], y: 6400 + (i % 2) * 500, z: 17500 - Math.abs(sx[i]) * 0.25,
          fwd: M3.norm(M3.V(1, 0, -0.4)), speed: 250, special: null, skill: 0.4, behavior: 'recon',
          callsign: squadCallsign(0, i + 1) });
        s.route = surveyRoute(sx[i], 1500 * (i % 2), 6400 + (i % 2) * 500);
        S.survey.push(s);
      }
      /* 两架片岩护航：识别阶段在编队边上绕圈，一言不发 */
      for (i = 0; i < 2; i++) {
        var e = spawnEnemy(w, { ac: 'schist', team: 2, x: -9000 + i * 18000, y: 7600, z: 22500, fwd: M3.V(0, 0, -1), speed: 300,
          special: 'vsr', loadout: i ? 'strikeShip' : 'strikeLead', skill: i ? 0.58 : 0.66, escort: true,
          callsign: squadCallsign(1, i + 1) });
        e.route = Route.plan([{ do: 'loiter', a: M3.V(-12000 + i * 10000, 0, 23000), b: M3.V(2000 + i * 10000, 0, 24500), alt: 7600 }]);
        S.escorts.push(e);
      }

      /* 群岛国：一艘屿级巡逻艇（血量加厚，扛得住两发反舰弹）、一架潮线、一架浪花。全部中立 */
      S.boat = spawnShip(w, { model: 'daplu', team: 2, x: -14000, z: 9000, hp: 1000, weapon: null,
        route: { wp: [{ x: -14000, z: 9000 }, { x: -19000, z: 15000 }], speed: 6, loop: true } });
      S.boat.friendlyAsset = true;
      S.neutrals.push(spawnEnemy(w, { ac: 'tideline', team: 2, x: -8000, y: 4200, z: 12000, fwd: M3.V(1, 0, 0), speed: 240,
        special: 'otr', loadout: 'patrol', skill: 0.3, behavior: 'recon' }));
      S.neutrals[0].route = Route.plan([{ do: 'loiter', a: M3.V(-18000, 0, 6000), b: M3.V(-6000, 0, 14000), alt: 4200 }]);
      S.neutrals.push(spawnEnemy(w, { ac: 'spray', team: 2, x: 2000, y: 3600, z: 11000, fwd: M3.V(1, 0, 0), speed: 200,
        special: null, skill: 0.3, behavior: 'recon' }));
      S.neutrals[1].route = Route.plan([{ do: 'loiter', a: M3.V(-3000, 0, 9500), b: M3.V(7000, 0, 17000), alt: 3600 }]);

      /* 援军：A 从南、B 从东，都从边界外朝内飞入 */
      Wave.plan(w, [
        { key: 'A', spec: { from: 'S', n: 4, ac: 'schist', loadout: 'cap', skill: 0.58, squad: 3, alt: 5200, speed: 330, spacing: 800 },
          when: function (w2) { return Phase.is(w2, 'firstshot') && (dead(w2.m01.survey.slice(1)) >= 3 || w2.time - w2.m01.shotAt > 260); },
          onRelease: function (w2) {
            Phase.set(w2, 'counter'); w2.m01.waveAt = w2.time;
            say(w2, SEXT, T('missions.m01.r.waveA1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m01.r.waveA2'), 'cmd', 1.0);
          } },
        { key: 'B', spec: { from: 'E', alt: 6500, speed: 340, spacing: 900, skill: 0.62, units: [
            { ac: 'lodestone', special: 'vsc', skill: 0.5, callsign: downstreamCallsign(6), speed: 300,
              route: jammerRoute({ wp: M3.V(-8000, 0, 15000), hold: M3.V(-14000, 0, 9000), alt: 9000, msg: T('missions.m01.r.jamMsg') }) },
            { ac: 'basalt', special: 'dl4', loadout: 'cap', callsign: squadCallsign(4, 1) },
            { ac: 'basalt', special: 'dl4', loadout: 'cap', callsign: squadCallsign(4, 2) }] },
          when: function (w2) { return Phase.is(w2, 'counter') && (Wave.alive(w2, 'A') <= 1 || w2.time - w2.m01.waveAt > 150); },
          onRelease: function (w2) {
            say(w2, SEXT, T('missions.m01.r.waveB1'), 'cmd', 0.9);
            startEgress(w2);
          } }
      ]);

      Phase.set(w, 'hail');
      w.objective = T('missions.m01.obj.hail');
      w.objectiveSub = T('missions.m01.obj.hailSub', { d: 40 });
    },

    tick: function (w, dt) {
      var S = w.m01, p = w.player, i;
      Wave.tick(w);

      /* ---------- 识别 ---------- */
      if (Phase.is(w, 'hail')) {
        var dmin = 1e9;
        for (i = 0; i < S.survey.length; i++) if (S.survey[i].alive) dmin = Math.min(dmin, M3.dist(S.survey[i].pos, p.pos));
        w.objectiveSub = T('missions.m01.obj.hailSub', { d: Math.max(0, Math.round((dmin - 9000) / 1000)) });
        Phase.once(w, 'm01Brief', w.time > 3, function () {
          say(w, SEXT, T('missions.m01.r.brief1'), 'cmd', 0.9);
          say(w, SEXT, T('missions.m01.r.brief2'), 'cmd', 1.0);
        });
        Phase.once(w, 'm01Near', dmin < 22000, function () { say(w, SEXT, T('missions.m01.r.near'), 'cmd', 1.0); });
        if (!S.identified) {
          S.hailT = dmin < 9000 ? S.hailT + dt : Math.max(0, S.hailT - dt * 0.5);
          if (S.hailT >= 6) {
            S.identified = true; S.identAt = w.time;
            w.objective = T('missions.m01.obj.hold');
            w.objectiveSub = T('missions.m01.obj.holdSub');
            say(w, SEXT, T('missions.m01.r.ident1'), 'cmd', 0.9);
            say(w, SEXT, T('missions.m01.r.ident2'), 'cmd', 1.0);
          }
        } else {
          w.objective = T('missions.m01.obj.hold');
          w.objectiveSub = T('missions.m01.obj.holdSub');
          if (w.time - S.identAt > 11) firstShot(w);
        }
        /* 玩家磨蹭：4 分钟还没识别完，护航照样动手（他们本来就要动手） */
        if (w.time > 240 && Phase.is(w, 'hail')) firstShot(w);
        /* 抢先开火的提醒：中立体掉血 */
        if (!S.warnedEarly) {
          var hit = false;
          for (i = 0; i < S.survey.length; i++) if (S.survey[i].alive && S.survey[i].hp < S.survey[i].maxHp - 1) hit = true;
          if (hit) { S.warnedEarly = true; say(w, SEXT, T('missions.m01.r.early'), 'cmd', 1.0); }
        }
      } else {
        /* ---------- 战斗阶段的 HUD 与台词 ---------- */
        var left = alive(S.survey.slice(1)), boatPct = Math.max(0, Math.round(S.boat.hp / S.boat.maxHp * 100));
        w.objective = Phase.is(w, 'egress') ? T('missions.m01.obj.egress') : T('missions.m01.obj.fight');
        w.objectiveSub = T('missions.m01.obj.fightSub', { n: left, pct: boatPct, e: Wave.alive(w) + alive(S.escorts) });
        var k = dead(S.survey.slice(1));
        Phase.once(w, 'm01K1', k >= 1, function () { say(w, S.allies[0].lead.label, T('missions.m01.r.kill1'), 'ally', 0.8); });
        Phase.once(w, 'm01K3', k >= 3, function () { say(w, S.allies[1].lead.label, T('missions.m01.r.kill3'), 'ally', 0.8); });
        Phase.once(w, 'm01BoatHit', S.boat.alive && S.boat.hp < S.boat.maxHp - 5, function () { say(w, SEXT, T('missions.m01.r.boatHit'), 'cmd', 0.9); });
        Phase.once(w, 'm01BoatLow', S.boat.alive && S.boat.hp < S.boat.maxHp * 0.4, function () { say(w, SEXT, T('missions.m01.r.boatLow'), 'cmd', 0.9); });
      }

      /* ---------- 队长的闲话（一次性，错开触发） ---------- */
      Phase.once(w, 'm01BantAltairCheckIn', Phase.is(w, 'hail') && w.time > 22 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m01.r.bantAltairCheckIn'), 'ally', 0.8);
      });
      Phase.once(w, 'm01BantVegaHold', Phase.is(w, 'hail') && S.identified && w.time - S.identAt > 6 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m01.r.bantVegaHold'), 'ally', 0.8);
      });
      Phase.once(w, 'm01BantAltairNotUs', !Phase.is(w, 'hail') && w.time - S.shotAt > 25 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m01.r.bantAltairNotUs'), 'ally', 0.8);
      });
      Phase.once(w, 'm01BantVegaLow', Phase.is(w, 'counter') && Phase.since(w) > 20 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m01.r.bantVegaLow'), 'ally', 0.8);
      });

      /* 打了中立的群岛国飞机：提醒一次 */
      if (!S.warnedNeutral) {
        for (i = 0; i < S.neutrals.length; i++) {
          if (!S.neutrals[i].alive && S.neutrals[i].killedBy === p) {
            S.warnedNeutral = true;
            say(w, SEXT, T('missions.m01.r.neutral'), 'cmd', 1.0);
          }
        }
      }
    },

    /* 成功收尾：残余敌机撤退 */
    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      var S = w.m01;
      if (!Phase.is(w, 'egress') || !Wave.cleared(w) || team1Alive(w)) return false;
      if (!S.boat.alive) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: S.allies[0].lead.label, cls: 'ally', tx: T('missions.m01.cheer.i0'), gap: 1.0 },
          { who: S.allies[1].lead.label, cls: 'ally', tx: T('missions.m01.cheer.i1'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm01.clear');
    },
    lose: function (w) {
      if (!w.player.alive) return true;
      if (!w.m01.boat.alive) return Mission.fail(w, 'm01.boatSunk');
      return false;
    },

    /* 探针替玩家做事：识别阶段把玩家送到编队近旁 */
    probeAssist: function (w) {
      var S = w.m01;
      if (Phase.is(w, 'hail') && S.survey[0] && S.survey[0].alive) {
        w.player.pos = M3.V(S.survey[0].pos.x, S.survey[0].pos.y, S.survey[0].pos.z - 5000);
        w.player.fwd = M3.V(0, 0, 1);
      } else if (w.player.pos.z > 40000) {
        w.player.fwd = M3.V(0, 0, -1);        // 观察模式里玩家不会自己转弯：别让他飞出战区
      }
    }
  });
})();
