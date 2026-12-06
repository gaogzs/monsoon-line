/* ============================================================
   任务 09 · 石堆（分水海峡东口，0.2–5 km）

   闸口（下游重炮平台）与芦苇压着上游的防波堤；石堆（旧钻井平台改的炮台）是分水群岛国的中立炮台：
   team 2，只在有人（玩家或友军）靠近时自卫开火（这里用"近了就临时转 team 1、远了转回 team 2"实现），不得击毁。
   阶段：suppress 压制闸口 → cairn 绕开石堆 → reinforce 援军 A（东，片岩对舰 ×4 + 玄武岩 ×2，含 1 架 lance；邓氏鱼编队开场就部署在战区东端）→ strike 援军 B（北，6 砂岩炸浅滩站）。
   整备：防波堤。失败：石堆被击毁；浅滩站 / 防波堤被击毁。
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
  function hostileAir(w) {
    var n = 0;
    for (var i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive) n++;
    return n;
  }
  function retreatShip(t) {
    t.route = { wp: [{ x: -68000, z: t.pos.z }], speed: 16, loop: false, despawn: true };
    t.wpIdx = 0;
    t.retreating = true;
  }
  function slowLaunchers(t, ammo, cdLo, cdHi) {
    if (!t.turrets) return;
    for (var i = 0; i < t.turrets.length; i++) {
      var tu = t.turrets[i];
      if (tu.gun.kind !== 'launcher' || tu.gun.cued) continue;
      tu.ammo = ammo;
      tu.cd = M3.rnd(cdLo, cdHi);
    }
  }

  Registry.mission({
    order: 90,
    id: 'm09',
    no: 'OPERATION 09',
    name: T('missions.m09.name'),
    en: 'CAIRN',
    loc: T('missions.m09.loc'),
    geo: { lat: 12.4, lon: 135.1 },
    date: '2078.04.13 / 1420L',
    altStart: 3000,
    speedStart: 320,
    axis: 135,                 // 世界 +z 的真方位（°）
    arena: { cx: -12000, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ ref: 'breakwater', r: 2800, hold: 8, swap: true, reset: 'keep' }],
    time: { hour: 14.33 },

    prose: T('missions.m09.prose'),
    objectives: T.all('missions.m09.objectives'),
    threats: T.all('missions.m09.threats'),
    intel: T('missions.m09.intel'),
    map: [
      { x: -8000, z: -14000, type: 'start', dir: 320, label: T('missions.m09.map.start') },
      { x: -43000, z: 20500, type: 'base', label: T('missions.m09.map.breakwater') },
      { x: -30000, z: 5000, type: 'base', label: T('missions.m09.map.shoal') },
      { x: -52000, z: 30000, type: 'enemy', label: T('missions.m09.map.sluice') },
      { x: -58000, z: 38000, type: 'sam', label: T('missions.m09.map.reed') },
      { x: -44000, z: 36000, type: 'sam', label: T('missions.m09.map.reed') },
      { x: -56000, z: 14000, type: 'site', label: T('missions.m09.map.cairn') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [0, 30000] });
      p.pos = M3.V(-8000, 3000, -14000);
      p.fwd = M3.norm(M3.V(-0.74, 0, 0.67));
      p.speed = 320;
      spawnWingman(w, 2, -200, 14, -300);
      spawnWingman(w, 3, 200, 14, -300);

      var S = w.m09 = { reeds: [], reinf: [], allies: [], cairn: null, sluice: null, breakwater: null, shoal: null, dunk: null, shipsOut: false, hot: false };

      S.breakwater = spawnPlatform(w, { platform: 'breakwater', team: 0, x: -43000, z: 20500, yaw: 0, ref: 'breakwater', hp: 3600 });
      S.shoal = spawnPlatform(w, { platform: 'shoal', team: 0, x: -30000, z: 5000, yaw: 0, hp: 3000 });
      w.baseTarget = S.breakwater; w.baseHpFull = S.breakwater.maxHp;
      /* 石堆：中立；自卫由 tick 里的"临时转阵营"实现 */
      S.cairn = spawnPlatform(w, { platform: 'cairn', team: 2, x: -56000, z: 14000, yaw: 0 });
      S.sluice = spawnPlatform(w, { platform: 'sluice', team: 1, x: -52000, z: 30000, yaw: 0 });
      slowLaunchers(S.sluice, 1, 40, 170);       // 反舰弹慢慢放，别开场就把防波堤打没
      S.reeds.push(spawnPlatform(w, { platform: 'reed', team: 1, x: -58000, z: 38000 }));
      S.reeds.push(spawnPlatform(w, { platform: 'reed', team: 1, x: -44000, z: 36000 }));

      /* 邓氏鱼编队：开场就在战区东端，慢慢往闸口靠；反舰弹减量并错开 */
      S.dunk = spawnShip(w, { model: 'dunkleosteus', callsign: NAVAL_NAMED.dunkCmd, x: -58000, z: 24000, ssmK: 0.25, ssmStagger: 90, weapon: 'dl9', fireCd: 6,
        route: { wp: [{ x: -58000, z: 24000 }, { x: -55500, z: 24500 }], speed: 4, loop: false } });
      S.reinf.push(S.dunk);
      for (i = 0; i < 2; i++) {
        S.reinf.push(spawnShip(w, { model: 'ammonite', x: -60500, z: 28000 + i * 3500, ssmK: 0.5, ssmStagger: 80, weapon: 'dl9', fireCd: 6,
          route: { wp: [{ x: -60500, z: 28000 + i * 3500 }, { x: -58000, z: 28000 + i * 3500 }], speed: 4, loop: false } }));
      }

      var sqs = [['ARCTURUS', -9500, -13000], ['ANTARES', -6500, -13500], ['DENEB', -8000, -16500]];
      for (i = 0; i < sqs.length; i++) {
        var sq = spawnAlliedSquad(w, { word: sqs[i][0], x: sqs[i][1], y: 2800, z: sqs[i][2], fwd: M3.norm(M3.V(-0.74, 0, 0.67)), speed: 320, skill: 0.68 });
        S.allies.push(sq.lead);
      }
      spawnAewc(w, { ac: 'pelican', team: 0, label: CALLSIGN.awacs, x: -5000, y: 9000, z: -20000, a: M3.V(-5000, 0, -20000), b: M3.V(2000, 0, -26000) });

      Wave.plan(w, [
        {
          key: 'A',
          when: function (ww) { var sl2 = ww.m09.sluice; return sl2.hp < sl2.maxHp * 0.65 || !sl2.alive || ww.time > 240; },
          spec: {
            from: 'E', out: 5000, alt: 3000, speed: 320, spacing: 800, skill: 0.64, callsigns: [squadCallsign(50, 1), squadCallsign(50, 2), squadCallsign(51, 1), squadCallsign(51, 2)],
            units: [
              { ac: 'schist', special: 'vsr', loadout: 'strikeLead', skill: 0.68 },
              { ac: 'schist', special: 'vsr', loadout: 'strikeShip' },
              { ac: 'basalt', special: 'dl4', loadout: 'lance', y: 7000, skill: 0.7 },
              { ac: 'basalt', special: 'dl4', loadout: 'cap', y: 7000 }
            ]
          },
          onRelease: function (ww) {
            ww.waveAT = ww.time; Phase.set(ww, 'reinforce');
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m09.r.waveA'), 1.0);
          }
        },
        {
          key: 'B',
          when: function (ww) { return !!ww.waves.A && (Wave.alive(ww, 'A') <= 2 || ww.time - ww.waveAT > 180) || ww.time > 540; },
          spec: { from: 'N', out: 5000, alt: 2400, speed: 300, n: 6, ac: 'sandstone', special: 'vgt', loadout: 'strike', skill: 0.62, squad: 52, spacing: 700 },
          onRelease: function (ww) {
            Phase.set(ww, 'strike');
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m09.r.waveB'), 1.0);
          }
        }
      ]);
      Phase.set(w, 'suppress');
      w.waveAT = 1e9;
      w.objective = T('missions.m09.hud.suppress');
      w.objectiveSub = T('missions.m09.hud.suppressSub', { n: 100, m: 2 });
      say(w, CALLSIGN.awacs, 'cmd', T('missions.m09.r.start1'), 1.0);
      say(w, 'ARCTURUS-1', 'ally', T('missions.m09.r.startAlly'), 0.8);
    },

    tick: function (w, dt) {
      var S = w.m09, i, p = w.player;
      if (!S) return;
      Mission.radarTick(w, { emitters: [{ model: 'reed', range: 30000 }, { model: 'sluice', range: 45000 }], lowAlt: 80, fullAlt: 1500 });
      Wave.tick(w);

      /* 石堆自卫：玩家或友军进入 4.8 km → 临时变敌方并开火；离开 6.5 km（且没人近）→ 回到中立 */
      var C = S.cairn, nearN = false, nearF = false, a;
      if (C.alive) {
        if (p.alive) { var dp = hz(p.pos, C.pos); if (dp < 4800) nearN = true; if (dp < 6500) nearF = true; }
        for (i = 0; i < w.actors.length; i++) {
          a = w.actors[i];
          if (!a.alive || a.team !== 0) continue;
          var da = hz(a.pos, C.pos);
          if (da < 4800) nearN = true;
          if (da < 6500) nearF = true;
        }
        if (nearN) S.hot = true; else if (!nearF) S.hot = false;
        C.team = S.hot ? 1 : 2;
        if (S.hot) w.detected = true;
        if (S.hot && !w.flags.cairnFire) { w.flags.cairnFire = true; say(w, CALLSIGN.awacs, 'cmd', T('missions.m09.r.cairnFire'), 1.0); }
        if (!w.flags.cairnNear && p.alive && hz(p.pos, C.pos) < 11000) { w.flags.cairnNear = true; say(w, CALLSIGN.awacs, 'cmd', T('missions.m09.r.cairnNear'), 1.0); }
        if (!w.flags.cairnHit && C.hp < C.maxHp * 0.9) { w.flags.cairnHit = true; say(w, CALLSIGN.awacs, 'cmd', T('missions.m09.r.cairnHit'), 1.0); }
      }

      var sl = S.sluice;
      /* 邓氏鱼受重创就撤，护卫跟着撤 */
      if (S.dunk && S.dunk.alive && !S.shipsOut && S.dunk.hp < S.dunk.maxHp * 0.35) {
        S.shipsOut = true;
        for (i = 0; i < S.reinf.length; i++) if (S.reinf[i].alive) retreatShip(S.reinf[i]);
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m09.r.dunkOut'), 1.0);
      }
      if (Phase.is(w, 'suppress') && (sl.hp < sl.maxHp * 0.8 || w.time > 150)) Phase.set(w, 'cairn');

      var key = Phase.is(w, 'suppress') ? 'suppress' : Phase.is(w, 'cairn') ? 'cairn' : Phase.is(w, 'reinforce') ? 'reinforce' : 'strike';
      w.objective = T('missions.m09.hud.' + key);
      w.objectiveSub = T('missions.m09.hud.' + key + 'Sub', { n: Math.max(0, Math.round(sl.hp / sl.maxHp * 100)), m: live(S.reeds) });

      /* 队友闲聊（allies：ARCTURUS / ANTARES / DENEB 的小队长机） */
      var AR = S.allies[0], AN = S.allies[1], DN = S.allies[2], pOK = p.alive;
      bant(w, 'bantAntaresStart', AN, pOK && Phase.is(w, 'suppress') && Phase.since(w) > 18, function () { return T('missions.m09.r.bantAntaresStart'); });
      bant(w, 'bantDenebHands', DN, pOK && Phase.is(w, 'suppress') && Phase.since(w) > 60, function () { return T('missions.m09.r.bantDenebHands'); });
      bant(w, 'bantArcCairn', AR, !!w.flags.cairnNear, function () { return T('missions.m09.r.bantArcCairn'); }, 12);
      bant(w, 'bantAntaresFire', AN, !!w.flags.cairnFire, function () { return T('missions.m09.r.bantAntaresFire'); }, 6);
      bant(w, 'bantDenebEast', DN, pOK && Phase.is(w, 'reinforce') && Phase.since(w) > 15, function () { return T('missions.m09.r.bantDenebEast'); });
      bant(w, 'bantArcStrike', AR, pOK && Phase.is(w, 'strike') && Phase.since(w) > 20, function () { return T('missions.m09.r.bantArcStrike'); });

      if (!w.flags.baseHit && (S.breakwater.hp < S.breakwater.maxHp * 0.7 || S.shoal.hp < S.shoal.maxHp * 0.7)) {
        w.flags.baseHit = true;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m09.r.baseHit'), 1.0);
      }
      if (!sl.alive && !w.flags.sluiceDown) {
        w.flags.sluiceDown = true;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m09.r.sluiceDown'), 1.0);
      }
    },

    outro: function (w) {
      var S = w.m09, i;
      for (i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
      if (S) for (i = 0; i < S.reinf.length; i++) if (S.reinf[i].alive) retreatShip(S.reinf[i]);
      if (S) { S.cairn.team = 2; S.hot = false; }
    },

    probeAssist: function (w) {
      var p = w.player, ar = w.arenaDef, dx = p.pos.x - ar.cx, dz = p.pos.z - ar.cz;
      if (Math.max(Math.abs(dx), Math.abs(dz)) > ar.half * 0.55) {
        var l = Math.sqrt(dx * dx + dz * dz) || 1;
        p.fwd = M3.norm(M3.V(-dx / l, 0, -dz / l));
      }
    },

    win: function (w) {
      var S = w.m09;
      if (!S || !Wave.cleared(w)) return false;
      if (S.sluice.alive || !S.cairn.alive) return false;
      for (var i = 0; i < S.reinf.length; i++) if (S.reinf[i].alive) return false;
      if (hostileAir(w) > 0) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: 'ARCTURUS-1', cls: 'ally', tx: T('missions.m09.cheer.i0'), gap: 1.0 },
          { who: 'ANTARES-1', cls: 'ally', tx: T('missions.m09.cheer.i1'), gap: 1.0 },
          { who: 'DENEB-1', cls: 'ally', tx: T('missions.m09.cheer.i2'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm09.clear');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      var S = w.m09;
      if (!S) return false;
      if (!S.cairn.alive) return Mission.fail(w, 'm09.cairnLost');
      if (!S.shoal.alive || !S.breakwater.alive) return Mission.fail(w, 'm09.baseLost');
      return false;
    }
  });
})();
