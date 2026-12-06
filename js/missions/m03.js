/* ============================================================
   任务 03 · 线 THE LINE
   18–21 km 平流层。下游磁石干扰机在撕调节单元的 TACNET 数据链：没有人开火，但「相位锁定」在掉。
   阶段：source（找源头）→ engage（接敌，干井带队）→ reinforce（援军 A 从东，火山灰先手）→ jam（援军 B 从西，第三台磁石）
   相位锁定读数 w.m03.lock：每台活着的磁石持续拉低它；跌到下限判负；磁石全灭后缓慢回升。
   ============================================================ */
(function () {
  'use strict';
  var SEXT = CALLSIGN.awacs;
  var LOCK0 = 98, LOCK_MIN = 82, LOCK_REC = 97;
  var RATE_A = 0.014, RATE_B = 0.022, RATE_BACK = 0.05;      // 每台磁石每秒拉低多少 / 无磁石时每秒回升多少

  function say(w, who, tx, cls, gap) {
    w.radio.raw({ who: who, cls: cls || 'cmd', tx: tx, gap: gap === undefined ? 1.0 : gap });
  }
  function aliveN(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }
  /* 相对玩家的真方位与水平距离（按本关 axis 换算） */
  function bearingTo(w, pos) {
    var th = w.axis * Math.PI / 180, dx = pos.x - w.player.pos.x, dz = pos.z - w.player.pos.z;
    var E = dx * Math.cos(th) + dz * Math.sin(th), N = -dx * Math.sin(th) + dz * Math.cos(th);
    return { b: Math.round(((Math.atan2(E, N) * 180 / Math.PI) + 360) % 360), d: Math.round(Math.sqrt(dx * dx + dz * dz) / 1000) };
  }
  function nearestJammer(w) {
    var S = w.m03, best = null, bd = 1e18;
    S.jammers.forEach(function (j) { if (!j.alive) return; var d = M3.dist2(j.pos, w.player.pos); if (d < bd) { bd = d; best = j; } });
    return best;
  }

  Registry.mission({
    order: 30,
    id: 'm03',
    no: 'OPERATION 03',
    name: T('missions.m03.name'),
    en: 'THE LINE',
    loc: T('missions.m03.loc'),
    geo: { lat: 12.0, lon: 134.0 },
    date: '2078.03.21 / 1130L',
    altStart: 18500,
    speedStart: 380,
    axis: 175,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
    time: { hour: 11.5 },

    prose: T('missions.m03.prose'),
    objectives: T.all('missions.m03.objectives'),
    threats: T.all('missions.m03.threats'),
    intel: T('missions.m03.intel'),
    map: [
      { x: 0, z: -26000, type: 'start', label: T('missions.m03.map.start') },
      { x: -12000, z: 24000, type: 'enemy', label: T('missions.m03.map.jam1') },
      { x: 10000, z: 28000, type: 'enemy', label: T('missions.m03.map.jam2') },
      { x: 0, z: 0, type: 'site', label: T('missions.m03.map.datum') },
      { x: 0, z: -34000, type: 'base', label: T('missions.m03.map.rear') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      var groups = spawnCellField(w, { xs: [0], zs: [0, 30000] });
      p.pos = M3.V(0, 18500, -26000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 380;
      p.throttle = 0.95;
      spawnWingman(w, 2, -190, 30, -300);
      spawnWingman(w, 3, 190, 30, -300);
      w.wings[2].pos.y = 18500; w.wings[3].pos.y = 18500;

      var S = w.m03 = { lock: LOCK0, jammers: [], escorts: [], allies: [], mark: 0, killed: 0, dwSaid: false, dwGone: false };

      /* 预警机贴着后沿（高空关里它在 12 km） */
      spawnAewc(w, { ac: 'pelican', team: 0, label: SEXT, x: 0, y: 11000, z: -33500,
        a: M3.V(9000, 0, -33500), b: M3.V(-9000, 0, -32000) });

      /* 友军：只派升限够得到的三个呼号（旗鱼 / 海燕 / 贼鸥） */
      S.allies.push(spawnAlliedSquad(w, { word: 'VEGA', x: -6000, y: 18400, z: -28000, fwd: M3.V(0, 0, 1), speed: 380, skill: 0.64 }));
      S.allies.push(spawnAlliedSquad(w, { word: 'CAPELLA', x: 6000, y: 18600, z: -28500, fwd: M3.V(0, 0, 1), speed: 380, skill: 0.62 }));
      S.allies.push(spawnAlliedSquad(w, { word: 'ARCTURUS', x: 0, y: 18900, z: -31000, fwd: M3.V(0, 0, 1), speed: 380, skill: 0.62, drones: 1 }));
      S.allies.forEach(function (sq) { sq.lead.pos.y = Math.min(sq.lead.pos.y, 18800); });

      /* 水准号勤务机（管理局，中立；用 team 0 才会被下游战斗机当成目标 —— 它是要保护的人）：沿两个编组巡视 */
      var g0 = groups[0];
      var wps = [M3.V(g0.x - 4000, g0.y - 1500, g0.z - 6000), M3.V(g0.x + 4000, g0.y - 1500, g0.z + 5000)];
      S.datum = spawnEnemy(w, { ac: 'datum', team: 0, special: null, x: wps[0].x, y: wps[0].y, z: wps[0].z, fwd: M3.V(0, 0, 1),
        speed: 240, skill: 0.3, behavior: 'recon', callsign: T('missions.m03.cs.datum') });
      S.datum.maxHp = 520; S.datum.hp = 520;
      S.datum.route = { wps: wps, wpIdx: 0, wp: wps[0], alt: wps[0].y, arrive: 1500 };
      S.datum.bigTarget = true;

      /* 两架磁石：在主战场下方（磁石升限 16 km，贴着 15.5 km 飞），走航线盘旋、玩家靠近就开机 */
      var jam = [
        { wp: M3.V(-12000, 0, 24000), hold: M3.V(-20000, 0, 30000), cs: downstreamCallsign(4) },
        { wp: M3.V(10000, 0, 28000), hold: M3.V(18000, 0, 22000), cs: downstreamCallsign(5) }
      ];
      for (i = 0; i < 2; i++) {
        var j = spawnEnemy(w, { ac: 'lodestone', x: jam[i].wp.x, y: 15400, z: jam[i].wp.z + 6000, fwd: M3.V(0, 0, -1), speed: 300,
          special: 'vsc', skill: 0.5, callsign: jam[i].cs });
        j.route = jammerRoute({ wp: jam[i].wp, hold: jam[i].hold, alt: 15400, msg: i ? T('missions.m03.r.jamMsg2') : T('missions.m03.r.jamMsg1') });
        j.bigTarget = true;
        S.jammers.push(j);
      }

      /* 四架玄武岩护航，18–20 km；其中一架是干井 */
      var es = [
        { x: -9000, z: 27000, y: 19200 }, { x: -15000, z: 29000, y: 18600 },
        { x: 8000, z: 30000, y: 19800 }, { x: 14000, z: 26000, y: 18800 }
      ];
      for (i = 0; i < 4; i++) {
        var dw = (i === 2);
        var e = spawnEnemy(w, { ac: 'basalt', x: es[i].x, y: es[i].y, z: es[i].z, fwd: M3.V(0, 0, -1), speed: 440,
          special: 'dl4', loadout: dw ? 'lead' : 'cap', skill: dw ? 0.75 : 0.6, rank: dw ? 'elite' : undefined,
          callsign: dw ? T('missions.m03.cs.drywell') : squadCallsign(0, i + (i > 2 ? 0 : 1)) });
        if (dw) { S.drywell = e; e.bigTarget = true; } else S.escorts.push(e);
      }

      /* 援军：A 从东、B 从西，高空 */
      Wave.plan(w, [
        { key: 'A', spec: { from: 'E', alt: 20000, speed: 480, spacing: 1400, skill: 0.62, units: [
            { ac: 'basalt', special: 'dl4', loadout: 'lance', callsign: squadCallsign(1, 1), skill: 0.66 },
            { ac: 'basalt', special: 'dl4', loadout: 'lance', callsign: squadCallsign(1, 2), skill: 0.66 },
            { ac: 'basalt', special: 'dl4', loadout: 'cap', callsign: squadCallsign(1, 3) },
            { ac: 'basalt', special: 'dl4', loadout: 'cap', callsign: squadCallsign(1, 4) }] },
          when: function (w2) { return aliveN(w2.m03.escorts) <= 1 || w2.time > 400; },
          onRelease: function (w2) {
            Phase.set(w2, 'reinforce');
            say(w2, SEXT, T('missions.m03.r.waveA1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m03.r.waveA2'), 'cmd', 1.0);
          } },
        { key: 'B', spec: { from: 'W', alt: 17500, speed: 400, spacing: 1200, units: [
            { ac: 'lodestone', special: 'vsc', skill: 0.5, callsign: downstreamCallsign(8), speed: 330, y: 15400,
              route: jammerRoute({ wp: M3.V(2000, 0, 6000), hold: M3.V(-9000, 0, 14000), alt: 15400, msg: T('missions.m03.r.jamMsg3') }) },
            { ac: 'basalt', special: 'dl4', loadout: 'cap', callsign: squadCallsign(2, 1), skill: 0.6 },
            { ac: 'basalt', special: 'dl4', loadout: 'cap', callsign: squadCallsign(2, 2), skill: 0.6 }] },
          when: function (w2) { return Phase.is(w2, 'reinforce') && (Wave.alive(w2, 'A') <= 1 || Phase.since(w2) > 150); },
          onRelease: function (w2, units) {
            Phase.set(w2, 'jam');
            w2.m03.jammers.push(units[0]); units[0].bigTarget = true;
            say(w2, SEXT, T('missions.m03.r.waveB1'), 'cmd', 0.9);
            say(w2, SEXT, T('missions.m03.r.waveB2'), 'cmd', 1.0);
          } }
      ]);

      Phase.set(w, 'source');
      w.objective = T('missions.m03.obj.source');
      w.objectiveSub = '';
    },

    tick: function (w, dt) {
      var S = w.m03, p = w.player, i;
      Wave.tick(w);

      /* ---- 相位锁定 ---- */
      var drain = 0;
      S.jammers.forEach(function (j, idx) { if (j.alive) drain += (j.wave === 'B' ? RATE_B : RATE_A); });
      if (drain > 0) S.lock = Math.max(0, S.lock - drain * dt);
      else S.lock = Math.min(LOCK_REC, S.lock + RATE_BACK * dt);
      var nj = aliveN(S.jammers);
      w.objectiveSub = T('missions.m03.obj.sub', { l: S.lock.toFixed(1), j: nj, m: LOCK_MIN });
      if (Phase.is(w, 'source')) w.objective = T('missions.m03.obj.source');
      else if (Phase.is(w, 'engage')) w.objective = T('missions.m03.obj.engage');
      else w.objective = T('missions.m03.obj.kill');

      /* ---- 阶段：找到源头 → 接敌 ---- */
      var nj1 = nearestJammer(w);
      if (Phase.is(w, 'source') && nj1 && (M3.dist(nj1.pos, p.pos) < 30000 || w.time > 200)) Phase.set(w, 'engage');
      Phase.once(w, 'm03Brief', w.time > 3, function () {
        var b = bearingTo(w, S.jammers[0].pos);
        say(w, SEXT, T('missions.m03.r.brief1'), 'cmd', 0.9);
        say(w, SEXT, T('missions.m03.r.brief2', { b: b.b, d: b.d }), 'cmd', 1.0);
      });
      Phase.once(w, 'm03Sector', w.time > 60 && nj1 && Phase.is(w, 'source'), function () {
        var b = bearingTo(w, nj1.pos);
        say(w, SEXT, T('missions.m03.r.sector', { b: b.b, d: b.d }), 'cmd', 1.0);
      });
      Phase.once(w, 'm03Datum', w.time > 40, function () { say(w, SEXT, T('missions.m03.r.datum'), 'cmd', 1.0); });
      /* 相位里程碑 */
      Phase.once(w, 'm03L94', S.lock < 94, function () { say(w, SEXT, T('missions.m03.r.l94'), 'cmd', 1.0); });
      Phase.once(w, 'm03L90', S.lock < 90, function () { say(w, SEXT, T('missions.m03.r.l90'), 'cmd', 1.0); });
      Phase.once(w, 'm03L86', S.lock < 86, function () { say(w, SEXT, T('missions.m03.r.l86'), 'cmd', 0.9); });
      /* 磁石被击落 */
      var jd = S.jammers.length - nj;
      Phase.once(w, 'm03J1', jd >= 1, function () { say(w, S.allies[0].lead.label, T('missions.m03.r.jam1'), 'ally', 0.8); });
      Phase.once(w, 'm03J2', jd >= 2, function () { say(w, SEXT, T('missions.m03.r.jam2'), 'cmd', 1.0); });
      Phase.once(w, 'm03J3', jd >= 3 && S.jammers.length >= 3, function () { say(w, SEXT, T('missions.m03.r.jam3'), 'cmd', 1.0); });

      /* ---- 干井：说话慢、不会被打下来，伤到四成就往南退 ---- */
      var dw = S.drywell;
      if (dw && dw.alive) {
        if (!S.dwSaid && M3.dist(dw.pos, p.pos) < 13000) {
          S.dwSaid = true;
          say(w, dw.label, T('missions.m03.r.dw1'), 'enemy', 1.4);
          say(w, dw.label, T('missions.m03.r.dw2'), 'enemy', 1.0);
        }
        if (!S.dwGone && dw.hp < dw.maxHp * 0.45) {
          S.dwGone = true;
          dw.invulnerable = true;
          if (dw.ai) dw.ai.retreating = true;
          say(w, dw.label, T('missions.m03.r.dw3'), 'enemy', 1.2);
          say(w, SEXT, T('missions.m03.r.dwGone'), 'cmd', 1.0);
        }
      }

      /* 队长的闲话（一次性，错开触发） */
      Phase.once(w, 'm03BantArcturusNoise', w.time > 75 && S.allies[2].lead.alive, function () {
        say(w, S.allies[2].lead.label, T('missions.m03.r.bantArcturusNoise'), 'ally', 0.8);
      });
      Phase.once(w, 'm03BantVegaCold', w.time > 130 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m03.r.bantVegaCold'), 'ally', 0.8);
      });
      Phase.once(w, 'm03BantCapellaLine', S.lock < 91 && S.allies[1].lead.alive, function () {
        say(w, S.allies[1].lead.label, T('missions.m03.r.bantCapellaLine'), 'ally', 0.8);
      });
      if (S.dwSaid && !S.dwSaidAt) S.dwSaidAt = w.time;
      Phase.once(w, 'm03BantArcturusSlow', S.dwSaid && w.time - S.dwSaidAt > 14 && S.allies[2].lead.alive, function () {
        say(w, S.allies[2].lead.label, T('missions.m03.r.bantArcturusSlow'), 'ally', 0.8);
      });
      Phase.once(w, 'm03BantVegaAbove', Phase.is(w, 'reinforce') && Phase.since(w) > 18 && S.allies[0].lead.alive, function () {
        say(w, S.allies[0].lead.label, T('missions.m03.r.bantVegaAbove'), 'ally', 0.8);
      });

      /* 水准号受损提醒 */
      if (S.datum.alive && S.mark < 1 && S.datum.hp < S.datum.maxHp * 0.6) { S.mark = 1; say(w, SEXT, T('missions.m03.r.datumHit'), 'cmd', 0.9); }
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      var S = w.m03;
      if (S.jammers.length < 3 || aliveN(S.jammers) > 0 || !Wave.cleared(w)) return false;
      for (var i = 0; i < S.escorts.length; i++) if (S.escorts[i].alive) return false;
      if (!S.datum.alive) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: S.allies[0].lead.label, cls: 'ally', tx: T('missions.m03.cheer.i0'), gap: 1.0 },
          { who: S.allies[1].lead.label, cls: 'ally', tx: T('missions.m03.cheer.i1'), gap: 1.0 },
          { who: S.allies[2].lead.label, cls: 'ally', tx: T('missions.m03.cheer.i2'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm03.clear');
    },
    lose: function (w) {
      var S = w.m03;
      if (!w.player.alive) return true;
      if (!S.datum.alive) return Mission.fail(w, 'm03.datumLost');
      if (S.lock <= LOCK_MIN) return Mission.fail(w, 'm03.phaseLost');
      return false;
    }
  });
})();
