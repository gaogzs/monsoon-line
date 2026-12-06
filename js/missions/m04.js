/* ============================================================
   任务 04 · 过路的船 PASSING SHIPS
   下游水面编队封锁航道；三条中立船（南十字 / 冰芯 / 环礁）恰好在场，一艘都不能沉。
   阶段：identify（分清敌我中立）→ engage（击沉菊石、压制三叶虫）→ convoy（援军 A 从西：片岩机群袭击中立船）→ finish（援军 B 从南：砂岩带反舰弹）
   中立船在识别 / 接敌阶段是 team 2（谁都不主动打）；援军 A 放出的那一刻翻成 team 0，下游的反舰弹才会打它们（"诬陷上游"）。
   中立船沿一段短航路驶出封锁线（onArrive 标记 left），到达即算平安离开。
   ============================================================ */
(function () {
  'use strict';
  var SEXT = CALLSIGN.awacs;

  function say(w, who, tx, cls, gap) {
    w.radio.raw({ who: who, cls: cls || 'cmd', tx: tx, gap: gap === undefined ? 1.0 : gap });
  }
  function aliveN(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }
  function team1Air(w) {
    for (var i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive) return true;
    return false;
  }
  function leftN(S) { var n = 0; S.neutrals.forEach(function (t) { if (t.left) n++; }); return n; }
  function patrol(x, z, dx, dz, speed) { return { wp: [{ x: x, z: z }, { x: x + dx, z: z + dz }], speed: speed, loop: true }; }

  /* 对舰攻击航线：飞向最近的中立船、放一发 BOX-14，然后交给 AI */
  function strikeRoute(w, k) {
    return Route.plan([
      { do: 'strike', weapon: 'vsr', alt: 3000, shots: 1, timeout: 90, rangeK: 0.85,
        pick: function (t) { return t === w.m04.neutrals[k] ? 0 : null; } },
      { do: 'call', fn: function (ac) { ac.route = null; if (ac.ammoPool) ac.ammoPool.vsr = 0; if (ac.special === 'vsr') ac.spAmmo = 0; } },
      { do: 'loiter', a: M3.V(40000, 0, 6000), b: M3.V(46000, 0, 14000), alt: 3000 }
    ]);
  }
  function releaseSandstone(w) {
    var S = w.m04;
    if (S.sandOut) return;
    S.sandOut = true;
    S.sand.forEach(function (a) { if (a.alive) a.route = null; });
  }

  Registry.mission({
    order: 40,
    id: 'm04',
    no: 'OPERATION 04',
    name: T('missions.m04.name'),
    en: 'PASSING SHIPS',
    loc: T('missions.m04.loc'),
    geo: { lat: 12.5, lon: 132.7 },
    date: '2078.03.25 / 1500L',
    altStart: 3000,
    speedStart: 320,
    axis: 180,                 // 世界 +z = 正南；西 = +x，南 = +z（援军来向按此换算）
    arena: { cx: 10000, cz: 10000, half: 48000, warn: 6000 },
    resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
    time: { hour: 15.0 },

    prose: T('missions.m04.prose'),
    objectives: T.all('missions.m04.objectives'),
    threats: T.all('missions.m04.threats'),
    intel: T('missions.m04.intel'),
    map: [
      { x: 10000, z: -30000, type: 'start', label: T('missions.m04.map.start') },
      { x: 30000, z: 14000, type: 'enemy', label: T('missions.m04.map.blockade') },
      { x: 46000, z: 20000, type: 'enemy', label: T('missions.m04.map.blockade') },
      { x: 48000, z: 6000, type: 'site', label: T('missions.m04.map.neutral') },
      { x: 30000, z: -10000, type: 'base', label: T('missions.m04.map.fleet') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [0, 30000] });
      p.pos = M3.V(10000, 3000, -30000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 320;
      spawnWingman(w, 2, -200, 20, -300);
      spawnWingman(w, 3, 200, 20, -300);

      var S = w.m04 = { enemies: [], neutrals: [], sand: [], allies: [], sandOut: false, identT: 0, identAt: -1, warned: false };

      spawnAewc(w, { ac: 'pelican', team: 0, label: SEXT, x: 10000, y: 5500, z: -35500,
        a: M3.V(19000, 0, -35500), b: M3.V(1000, 0, -34500) });
      S.allies.push(spawnAlliedSquad(w, { word: 'VEGA', x: 4000, y: 3200, z: -31000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }));
      S.allies.push(spawnAlliedSquad(w, { word: 'DENEB', x: 16000, y: 3000, z: -31500, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }));

      /* 友军护航舰：虎鲸与海豚，从后方缓缓压上来 */
      spawnShip(w, { model: 'orca', team: 0, x: 26000, z: -14000, weapon: 'ss6', fireCd: 5,
        route: { wp: [{ x: 26000, z: -14000 }, { x: 34000, z: -2000 }], speed: 8, loop: false } });
      spawnShip(w, { model: 'dolphin', team: 0, x: 32000, z: -12000, weapon: 'ss6', fireCd: 8,
        route: { wp: [{ x: 32000, z: -12000 }, { x: 40000, z: 0 }], speed: 8, loop: false } });

      /* 封锁编队：菊石 ×3、三叶虫 ×3 */
      var am = [{ x: 30000, z: 14000 }, { x: 42000, z: 20000 }, { x: 20000, z: 22000 }];
      for (i = 0; i < 3; i++) {
        S.enemies.push(spawnShip(w, { model: 'ammonite', team: 1, x: am[i].x, z: am[i].z, weapon: 'dl9', ssmK: 0.5, ssmStagger: 20,
          route: patrol(am[i].x, am[i].z, 6000, 2500, 5) }));
      }
      var tr = [{ x: 36000, z: 10000 }, { x: 46000, z: 12000 }, { x: 30000, z: 27000 }];
      for (i = 0; i < 3; i++) {
        S.enemies.push(spawnShip(w, { model: 'trilobite', team: 1, x: tr[i].x, z: tr[i].z, ssmK: 0.5, ssmStagger: 20,
          route: patrol(tr[i].x, tr[i].z, -5000, 3000, 9) }));
      }

      /* 三条中立船：沿一段短航路驶出封锁线，到点即离开 */
      function neutral(model, x, z, tx, tz, spd, hp) {
        var t = spawnShip(w, { model: model, team: 2, x: x, z: z, hp: hp, weapon: null,
          route: { wp: [{ x: tx, z: tz }], speed: spd, loop: false, despawn: true, onArrive: function (s) { s.left = true; } } });
        t.friendlyAsset = true;
        S.neutrals.push(t);
        return t;
      }
      S.cross = neutral('cross', 50000, 4000, 46000, 10000, 9.8, 1100);
      neutral('icecore', 47000, 2000, 44000, 6000, 7.0, 900);
      neutral('atoll', 53000, 9000, 50500, 12000, 6.0, 1100);

      /* 砂岩 ×4（BOX-14 反舰弹）：识别阶段在编队上空盘旋 */
      for (i = 0; i < 4; i++) {
        var s = spawnEnemy(w, { ac: 'sandstone', x: 24000 + i * 5000, y: 3500, z: 30000, fwd: M3.V(1, 0, 0), speed: 300,
          special: 'vsr', loadout: { A: 'vsr', B: 'vbn' }, skill: 0.55, callsign: squadCallsign(0, i + 1) });
        s.route = Route.plan([{ do: 'loiter', a: M3.V(20000 + i * 3000, 0, 32000), b: M3.V(40000, 0, 30000), alt: 3500 }]);
        S.sand.push(s);
      }

      Wave.plan(w, [
        { key: 'A', spec: function (w2) {
            var us = [];
            for (var k = 0; k < 5; k++) us.push(k < 3
              ? { ac: 'schist', special: 'vsr', loadout: 'strikeShip', skill: 0.58, callsign: squadCallsign(1, k + 1), route: strikeRoute(w2, k) }
              : { ac: 'schist', special: 'dl6', loadout: 'cap', skill: 0.58, callsign: squadCallsign(1, k + 1) });
            return { from: 'W', alt: 3200, speed: 360, spacing: 1100, units: us };
          },
          when: function (w2) { return Phase.is(w2, 'engage') && (w2.m04.enemies[0].alive === false || w2.m04.enemies[1].alive === false || w2.m04.enemies[2].alive === false || Phase.since(w2) > 130); },
          onRelease: function (w2) {
            w2.m04.neutrals.forEach(function (t) { if (t.alive) t.team = 0; });
            /* 封锁编队的反舰弹也会把翻成 team 0 的中立船当目标：冷却拉到 70–110 s、每舰只留一发，给玩家反应时间 */
            w2.m04.enemies.forEach(function (sh) {
              var one = true;
              (sh.turrets || []).forEach(function (tu) {
                if (tu.gun.kind !== 'launcher' || tu.gun.cued) return;
                tu.cd = M3.rnd(70, 110); if (tu.ammo > 1) tu.ammo = one ? 1 : 0; else if (!one) tu.ammo = 0; one = false;
              });
            });
            Phase.set(w2, 'convoy');
            say(w2, SEXT, T('missions.m04.r.waveA1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m04.r.waveA2'), 'cmd', 1.0);
            say(w2, w2.m04.allies[0].lead.label, T('missions.m04.r.allyA'), 'ally', 0.8);
          } },
        { key: 'B', spec: { from: 'S', alt: 3000, speed: 340, spacing: 1100, skill: 0.58, units: [0, 1, 2, 3].map(function (k) {
            return { ac: 'sandstone', special: 'vsr', loadout: { A: 'vsr', B: 'vbn' }, callsign: squadCallsign(2, k + 1) };
          }) },
          when: function (w2) { return Phase.is(w2, 'convoy') && (Wave.alive(w2, 'A') <= 1 || Phase.since(w2) > 150); },
          onRelease: function (w2) {
            Phase.set(w2, 'finish');
            say(w2, SEXT, T('missions.m04.r.waveB1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m04.r.waveB2'), 'cmd', 1.0);
          } }
      ]);

      Phase.set(w, 'identify');
      w.objective = T('missions.m04.obj.identify');
      w.objectiveSub = '';
    },

    tick: function (w, dt) {
      var S = w.m04, p = w.player, i;
      Wave.tick(w);

      var capital = 0, sunk = 0;
      S.enemies.forEach(function (t) { if (t.alive) capital++; });
      var boats = Wave.alive(w, 'A');
      w.objectiveSub = T('missions.m04.obj.sub', { e: capital, a: boats, n: leftN(S), t: S.neutrals.length });
      if (Phase.is(w, 'identify')) w.objective = T('missions.m04.obj.identify');
      else if (Phase.is(w, 'engage')) w.objective = T('missions.m04.obj.engage');
      else w.objective = T('missions.m04.obj.convoy');

      Phase.once(w, 'm04Brief', w.time > 3, function () {
        say(w, SEXT, T('missions.m04.r.brief1'), 'cmd', 0.9);
        say(w, SEXT, T('missions.m04.r.brief2'), 'cmd', 1.0);
      });
      /* 识别：靠近封锁编队 */
      var dmin = 1e9;
      S.enemies.forEach(function (t) { if (t.alive) dmin = Math.min(dmin, M3.dist(t.pos, p.pos)); });
      if (Phase.is(w, 'identify')) {
        S.identT = dmin < 16000 ? S.identT + dt : Math.max(0, S.identT - dt * 0.5);
        if (S.identT > 5 || w.time > 150) {
          Phase.set(w, 'engage');
          releaseSandstone(w);
          say(w, SEXT, T('missions.m04.r.ident1'), 'cmd', 0.9);
          say(w, SEXT, T('missions.m04.r.ident2'), 'cmd', 1.0);
          var tl = S.enemies[3];
          if (tl && tl.alive) say(w, tl.label, T('missions.m04.r.stop'), 'enemy', 0.9);
        }
      }
      Phase.once(w, 'm04Eng', Phase.is(w, 'engage') && Phase.since(w) > 25, function () { say(w, SEXT, T('missions.m04.r.volley'), 'cmd', 1.0); });
      var k = 0;
      for (i = 0; i < 3; i++) if (!S.enemies[i].alive) k++;
      Phase.once(w, 'm04K1', k >= 1, function () { say(w, S.allies[1].lead.label, T('missions.m04.r.kill1'), 'ally', 0.8); });
      Phase.once(w, 'm04K3', k >= 3, function () { say(w, SEXT, T('missions.m04.r.kill3'), 'cmd', 1.0); });
      /* 队长的闲话（一次性，错开触发） */
      Phase.once(w, 'm04BantDenebHulls', Phase.is(w, 'identify') && w.time > 20 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m04.r.bantDenebHulls'), 'ally', 0.8);
      });
      Phase.once(w, 'm04BantVegaSalvo', Phase.is(w, 'engage') && Phase.since(w) > 40 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m04.r.bantVegaSalvo'), 'ally', 0.8);
      });
      Phase.once(w, 'm04BantDenebSplit', Phase.is(w, 'convoy') && Phase.since(w) > 20 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m04.r.bantDenebSplit'), 'ally', 0.8);
      });
      Phase.once(w, 'm04BantDenebSkin', Phase.is(w, 'finish') && Phase.since(w) > 20 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m04.r.bantDenebSkin'), 'ally', 0.8);
        if (S.allies[0].lead.alive) say(w, S.allies[0].lead.label, T('missions.m04.r.bantVegaReply'), 'ally', 2.5);
      });

      /* 中立船离开 */
      Phase.once(w, 'm04Left1', leftN(S) >= 1, function () { say(w, SEXT, T('missions.m04.r.left1'), 'cmd', 1.0); });
      Phase.once(w, 'm04Left3', leftN(S) >= 3, function () { say(w, SEXT, T('missions.m04.r.left3'), 'cmd', 1.0); });
      /* 中立船挨打 */
      if (!S.warned) {
        for (i = 0; i < S.neutrals.length; i++) {
          var n = S.neutrals[i];
          if (n.alive && n.hp < n.maxHp - 5) { S.warned = true; say(w, SEXT, T('missions.m04.r.hit'), 'cmd', 0.9); break; }
        }
      }
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      var S = w.m04, i;
      if (!Wave.cleared(w) || team1Air(w)) return false;
      for (i = 0; i < S.enemies.length; i++) if (S.enemies[i].alive) return false;
      if (leftN(S) < S.neutrals.length) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: S.allies[0].lead.label, cls: 'ally', tx: T('missions.m04.cheer.i0'), gap: 1.0 },
          { who: S.allies[1].lead.label, cls: 'ally', tx: T('missions.m04.cheer.i1'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm04.clear');
    },
    lose: function (w) {
      var S = w.m04;
      if (!w.player.alive) return true;
      for (var i = 0; i < S.neutrals.length; i++) if (!S.neutrals[i].alive && !S.neutrals[i].left) return Mission.fail(w, 'm04.shipSunk');
      return false;
    },

    /* 探针：让中立船直接"抵达"（真实航行要十几分钟） */
    probeAssist: function (w) {
      var S = w.m04;
      if (Wave.pending(w) > 1) return;
      S.neutrals.forEach(function (t) { if (t.alive) { t.left = true; t.alive = false; } });
    }
  });
})();
