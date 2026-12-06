/* ============================================================
   任务 02 · 铁砧之下 UNDER THE ANVIL
   云底 900 m，战斗在云下。三座带武装的高原中继 + 防空 / 雷达浮台；身后是前进基地「防波堤」。
   阶段：breach（低空突破，雷达浮台先瞎）→ relays（拆中继）→ defend（援军 A 从南、攻防波堤）→ finish（援军 B 从西、拆第三座）
   ============================================================ */
(function () {
  'use strict';
  var SEXT = CALLSIGN.awacs;
  var BW = { x: 2000, z: -22000 };                  // 防波堤（我方前进基地）

  function say(w, who, tx, cls, gap) {
    w.radio.raw({ who: who, cls: cls || 'cmd', tx: tx, gap: gap === undefined ? 1.0 : gap });
  }
  function countT(w, model, team) {
    var n = 0;
    for (var i = 0; i < w.targets.length; i++) {
      var t = w.targets[i];
      if (t.alive && t.team === (team === undefined ? 1 : team) && t.model === model) n++;
    }
    return n;
  }
  function team1Air(w) {
    var n = 0;
    for (var i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive) n++;
    return n;
  }
  function releasePatrol(w) {
    var S = w.m02;
    if (S.patrolOut) return;
    S.patrolOut = true;
    S.patrol.forEach(function (a) { if (a.alive) a.route = null; });
    say(w, SEXT, T('missions.m02.r.patrolOut'), 'cmd', 1.0);
  }
  /* 一架砂岩的攻击航线：直飞防波堤、放一发 TUM-7、然后交给 AI */
  function strikeRoute(w) {
    return Route.plan([
      { do: 'goto', wp: M3.V(BW.x, 0, BW.z + 22000), alt: 2600, arrive: 4000 },
      { do: 'strike', weapon: 'vgt', alt: 2600, shots: 1, timeout: 70, rangeK: 0.85,
        pick: function (t) { return t === w.m02.bw ? 0 : null; } },
      { do: 'call', fn: function (ac) { ac.route = null; } },
      { do: 'loiter', a: M3.V(BW.x, 0, BW.z + 9000), b: M3.V(BW.x + 4000, 0, BW.z + 14000), alt: 2600 }
    ]);
  }

  Registry.mission({
    order: 20,
    id: 'm02',
    no: 'OPERATION 02',
    name: T('missions.m02.name'),
    en: 'UNDER THE ANVIL',
    loc: T('missions.m02.loc'),
    geo: { lat: 11.8, lon: 133.6 },
    date: '2078.03.17 / 0540L',
    altStart: 500,
    speedStart: 320,
    axis: 190,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ ref: 'breakwater', r: 3500, hold: 12, swap: true }],
    time: { hour: 5.67 },

    prose: T('missions.m02.prose'),
    objectives: T.all('missions.m02.objectives'),
    threats: T.all('missions.m02.threats'),
    intel: T('missions.m02.intel'),
    map: [
      { x: 0, z: -29000, type: 'start', label: T('missions.m02.map.start') },
      { x: BW.x, z: BW.z, type: 'base', label: T('missions.m02.map.base') },
      { x: -14000, z: 7000, type: 'relay', label: T('missions.m02.map.relay1') },
      { x: -1000, z: 19000, type: 'relay', label: T('missions.m02.map.relay2') },
      { x: 15000, z: 9000, type: 'relay', label: T('missions.m02.map.relay3') },
      { x: -9000, z: 1000, type: 'site', label: T('missions.m02.map.radar') },
      { x: 10000, z: 3000, type: 'site', label: T('missions.m02.map.radar') },
      { x: -5000, z: 12000, type: 'sam', label: 'SAM' },
      { x: 8000, z: 14500, type: 'sam', label: 'SAM' },
      { x: 0, z: 31000, type: 'enemy', label: T('missions.m02.map.patrol') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [-15000, 15000] });
      p.pos = M3.V(0, 500, -29000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 320;
      spawnWingman(w, 2, -180, 10, -300);
      spawnWingman(w, 3, 180, 10, -300);

      var S = w.m02 = { relays: [], patrol: [], patrolOut: false, spotted: false, high: 0, baseMark: 0, allies: [] };

      /* 前进基地：防波堤（我方，整备点） */
      S.bw = spawnPlatform(w, { platform: 'breakwater', team: 0, x: BW.x, z: BW.z, yaw: 0, ref: 'breakwater', hp: 1800 });

      /* 预警机贴后沿 */
      spawnAewc(w, { ac: 'pelican', team: 0, label: SEXT, x: 0, y: 3500, z: -33500,
        a: M3.V(9000, 0, -33500), b: M3.V(-9000, 0, -32500) });

      /* 基地侧两名有人飞行员：从防波堤方向进场，低空 */
      S.allies.push(spawnAlliedSquad(w, { word: 'CAPELLA', x: -3500, y: 520, z: -25000, fwd: M3.V(0, 0, 1), speed: 300, skill: 0.62 }));
      S.allies.push(spawnAlliedSquad(w, { word: 'RIGEL', x: 7500, y: 480, z: -25500, fwd: M3.V(0, 0, 1), speed: 300, skill: 0.6, drones: 1 }));

      /* 三座高原中继（带武装），间隔 14–19 km，飘在云下 450 m */
      var rl = [{ x: -14000, z: 7000 }, { x: -1000, z: 19000 }, { x: 15000, z: 9000 }];
      for (i = 0; i < 3; i++) {
        var r = spawnTarget(w, { ttype: 'air', model: 'relay', label: T('missions.m02.t.relay'), x: rl[i].x, y: 450, z: rl[i].z,
          hp: 380, radius: 30, drift: 8, value: 260, big: true });
        S.relays.push(r);
      }
      /* 两座雷达浮台：先瞎它们，SAM 才好破 */
      var rd = [{ x: -9000, z: 1000 }, { x: 10000, z: 3000 }];
      for (i = 0; i < 2; i++) {
        spawnTarget(w, { ttype: 'ground', model: 'radar', label: T('missions.m02.t.radar'), x: rd[i].x, y: 0, z: rd[i].z,
          hp: 240, radius: 10, ground: true, value: 200 });
      }
      /* 两座防空浮台 */
      var sm = [{ x: -5000, z: 12000 }, { x: 8000, z: 14500 }];
      for (i = 0; i < 2; i++) {
        spawnTarget(w, { ttype: 'ground', model: 'sam', label: T('missions.m02.t.sam'), x: sm[i].x, y: 0, z: sm[i].z,
          hp: 110, radius: 6, ground: true, fireCd: M3.rnd(3, 7), weapon: 'dl9', value: 180 });
      }
      /* 两座芦苇（轻型警戒平台） */
      spawnPlatform(w, { platform: 'reed', team: 1, x: -21000, z: 15000, yaw: 0.6 });
      spawnPlatform(w, { platform: 'reed', team: 1, x: 22000, z: 17000, yaw: -0.5 });

      /* 南边巡逻的砂岩攻击编队：先走航线盘旋，玩家靠近或拆掉第一座中继后放开 */
      for (i = 0; i < 4; i++) {
        var s = spawnEnemy(w, { ac: 'sandstone', x: -9000 + i * 5500, y: 3000, z: 31000 + (i % 2) * 2500, fwd: M3.V(1, 0, 0), speed: 300,
          special: 'vgt', loadout: 'strike', skill: 0.52, callsign: squadCallsign(0, i + 1) });
        s.route = Route.plan([{ do: 'loiter', a: M3.V(-14000 + i * 3000, 0, 31000), b: M3.V(10000 + i * 2000, 0, 34000), alt: 3000 }]);
        S.patrol.push(s);
      }

      /* 援军：A 从南（攻防波堤），B 从西（磁石 + 片岩，压友军锁定） */
      Wave.plan(w, [
        { key: 'A', spec: function (w2) {
            var us = [];
            for (var k = 0; k < 4; k++) us.push({ ac: 'sandstone', special: 'vgt', loadout: 'strike', skill: 0.55, speed: 360,
              callsign: squadCallsign(2, k + 1), route: k < 2 ? strikeRoute(w2) : null });
            return { from: 'S', alt: 3000, spacing: 900, units: us };
          },
          when: function (w2) { return countT(w2, 'relay', 1) <= 1 || (w2.time > 600 && countT(w2, 'relay', 1) <= 2); },
          onRelease: function (w2) {
            Phase.set(w2, 'defend');
            releasePatrol(w2);
            say(w2, SEXT, T('missions.m02.r.waveA1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m02.r.waveA2'), 'cmd', 1.0);
            say(w2, w2.m02.allies[0].lead.label, T('missions.m02.r.allyBase'), 'ally', 0.8);
          } },
        { key: 'B', spec: { from: 'W', alt: 1200, speed: 330, spacing: 1000, units: [
            { ac: 'lodestone', special: 'vsc', skill: 0.5, callsign: downstreamCallsign(6), speed: 300,
              route: jammerRoute({ wp: M3.V(-3000, 0, -16000), hold: M3.V(5000, 0, -22000), alt: 900, msg: T('missions.m02.r.jamMsg') }) },
            { ac: 'schist', special: 'dl6', loadout: 'cap', skill: 0.6, callsign: squadCallsign(3, 1) },
            { ac: 'schist', special: 'dl6', loadout: 'cap', skill: 0.58, callsign: squadCallsign(3, 2) }] },
          when: function (w2) { return Phase.is(w2, 'defend') && (Wave.alive(w2, 'A') <= 1 || w2.m02.bw.hp < w2.m02.bw.maxHp * 0.7 || Phase.since(w2) > 170); },
          onRelease: function (w2) {
            Phase.set(w2, 'finish');
            say(w2, SEXT, T('missions.m02.r.waveB1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m02.r.waveB2'), 'cmd', 1.0);
          } }
      ]);

      Phase.set(w, 'breach');
      w.objective = T('missions.m02.obj.breach');
      w.objectiveSub = '';
    },

    tick: function (w, dt) {
      var S = w.m02, p = w.player, i;
      Wave.tick(w);
      Mission.radarTick(w, { emitters: [
        { model: 'radar', range: 70000 }, { model: 'sam', range: 30000 }, { model: 'relay', range: 42000 }, { model: 'reed', range: 28000 }
      ] });

      var relays = countT(w, 'relay'), radars = countT(w, 'radar'), sams = countT(w, 'sam');
      var bwPct = Math.max(0, Math.round(S.bw.hp / S.bw.maxHp * 100));
      w.objectiveSub = T('missions.m02.obj.sub', { r: relays, d: radars, s: sams, b: bwPct });

      /* 阶段 */
      if (Phase.is(w, 'breach') && (radars === 0 || relays < 3)) {
        Phase.set(w, 'relays');
        w.objective = T('missions.m02.obj.relays');
      }
      if (Phase.is(w, 'defend')) w.objective = T('missions.m02.obj.defend');
      if (Phase.is(w, 'finish')) w.objective = T('missions.m02.obj.finish');

      /* 台词 */
      Phase.once(w, 'm02Brief', w.time > 3, function () {
        say(w, SEXT, T('missions.m02.r.brief1'), 'cmd', 0.9);
        say(w, SEXT, T('missions.m02.r.brief2'), 'cmd', 1.0);
      });
      if (w.detected && !S.spotted && w.time > 5) {
        S.spotted = true;
        say(w, SEXT, T('missions.m02.r.spotted'), 'cmd', 1.0);
      }
      /* 爬高了：云下 900 m，超过 1000 m 对面看得最远 */
      if (p.alive && Ent.agl(p) > 1100) S.high += dt; else S.high = Math.max(0, S.high - dt);
      if (S.high > 6) { S.high = -25; say(w, SEXT, T('missions.m02.r.tooHigh'), 'cmd', 1.0); }
      Phase.once(w, 'm02RadarDown', radars === 0, function () { say(w, SEXT, T('missions.m02.r.radarDown'), 'cmd', 1.0); });
      Phase.once(w, 'm02Relay1', relays <= 2, function () { say(w, SEXT, T('missions.m02.r.relay1'), 'cmd', 1.0); });
      Phase.once(w, 'm02Relay2', relays <= 1, function () { say(w, SEXT, T('missions.m02.r.relay2'), 'cmd', 1.0); });
      /* 敌方巡逻编队：玩家靠近、或拆掉第一座中继后放开 */
      if (!S.patrolOut && S.patrol[0] && (M3.dist(p.pos, S.patrol[0].pos) < 26000 || relays <= 2 || w.time > 420)) releasePatrol(w);

      /* 队长的闲话（一次性，错开触发） */
      Phase.once(w, 'm02BantCapellaCloud', w.time > 30 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m02.r.bantCapellaCloud'), 'ally', 0.8);
      });
      Phase.once(w, 'm02BantRigelNext', Phase.is(w, 'relays') && Phase.since(w) > 18 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m02.r.bantRigelNext'), 'ally', 0.8);
      });
      Phase.once(w, 'm02BantCapellaHome', Phase.is(w, 'defend') && Phase.since(w) > 25 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m02.r.bantCapellaHome'), 'ally', 0.8);
      });
      Phase.once(w, 'm02BantRigelJam', Phase.is(w, 'finish') && Phase.since(w) > 20 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m02.r.bantRigelJam'), 'ally', 0.8);
      });

      /* 防波堤告警 */
      if (S.bw.alive) {
        if (S.baseMark < 1 && S.bw.hp < S.bw.maxHp * 0.7) { S.baseMark = 1; say(w, SEXT, T('missions.m02.r.base70'), 'cmd', 0.9); say(w, S.allies[1].lead.label, T('missions.m02.r.allyHold'), 'ally', 0.8); }
        if (S.baseMark < 2 && S.bw.hp < S.bw.maxHp * 0.4) { S.baseMark = 2; say(w, SEXT, T('missions.m02.r.base40'), 'cmd', 0.9); }
      }
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      if (countT(w, 'relay') || countT(w, 'radar') || countT(w, 'sam')) return false;
      if (!Wave.cleared(w) || team1Air(w) > 0 || !w.m02.bw.alive) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: w.m02.allies[0].lead.label, cls: 'ally', tx: T('missions.m02.cheer.i0'), gap: 1.0 },
          { who: w.m02.allies[1].lead.label, cls: 'ally', tx: T('missions.m02.cheer.i1'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm02.clear');
    },
    lose: function (w) {
      if (!w.player.alive) return true;
      if (!w.m02.bw.alive) return Mission.fail(w, 'm02.baseLost');
      return false;
    }
  });
})();
