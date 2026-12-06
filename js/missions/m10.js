/* ============================================================
   任务 10 · 登陆窗口（分水海峡，0.2–6 km，限时 14 分钟 = timeLimit 840）

   两栖船团（海蝎 ×4）正在横渡海峡，菊石 ×4 + 三叶虫 ×4 护航，砂岩 ×4 在空中掩护，邓氏鱼在东侧外围。
   目标：在窗口关闭前击沉全部海蝎，或至少 3 艘（≥ 3/4）让船团丧失登陆能力。超时即败；友军主力舰沉没即败。
   阶段：contact 接敌 → strike 援军 A（东，砂岩 ×6 + 片岩 ×2 扑友军舰队）→ 援军 B（南，7 架：对舰片岩 + 砂岩 + 片岩护航）
         → sprint 最后冲刺（剩余时间 ≤ 4 分钟，海蝎全速冲滩）。
   整备：座头鲸（runway）。窗口期间不建议整备。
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
  function hostileAir(w) {
    var n = 0;
    for (var i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive) n++;
    return n;
  }
  function clock(sec) {
    sec = Math.max(0, Math.ceil(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  /* 对友军舰船的 strike 航线：放完弹就离场 */
  function fleetStrike(weapon, alt, shots) {
    return Route.plan([
      { do: 'strike', weapon: weapon, pick: function (t) { return (t.team === 0 && t.ship) ? 0 : null; }, rangeK: 0.8, alt: alt, shots: shots, timeout: 220 },
      { do: 'egress', wp: M3.V(-70000, 0, 14000), alt: 3000 }
    ]);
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

  Registry.mission({
    order: 100,
    id: 'm10',
    no: 'OPERATION 10',
    name: T('missions.m10.name'),
    en: 'THE WINDOW',
    loc: T('missions.m10.loc'),
    geo: { lat: 11.63, lon: 133.43 },
    date: '2078.04.16 / 0840L',
    altStart: 4500,
    speedStart: 340,
    timeLimit: 840,
    axis: 185,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ ref: 'carrier', r: 1500, hold: 4, swap: true, reset: 'runway' }],
    time: { hour: 8.67 },

    prose: T('missions.m10.prose'),
    objectives: T.all('missions.m10.objectives'),
    threats: T.all('missions.m10.threats'),
    intel: T('missions.m10.intel'),
    map: [
      { x: 4000, z: -30000, type: 'start', label: T('missions.m10.map.start') },
      { x: 14000, z: -26000, type: 'base', label: T('missions.m10.map.carrier') },
      { x: 28000, z: 16000, type: 'base', label: T('missions.m10.map.fleet') },
      { x: 2000, z: 12000, type: 'enemy', label: T('missions.m10.map.convoy') },
      { x: -36000, z: 16000, type: 'enemy', label: T('missions.m10.map.dunk') },
      { x: 0, z: 58000, type: 'site', label: T('missions.m10.map.beach') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [0, 30000] });
      p.pos = M3.V(4000, 4500, -30000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 340;
      spawnWingman(w, 2, -200, 18, -300);
      spawnWingman(w, 3, 200, 18, -300);

      var S = w.m10 = { scorp: [], escort: [], tri: [], air: [], fleet: [], carrier: null, allies: [], sprint: false, lastWarn: 9999 };

      /* 友军舰队：座头鲸在后沿，其余三艘在战区西侧（世界 +x） */
      S.carrier = spawnShip(w, { model: 'humpback', team: 0, callsign: NAVAL_NAMED.humpback, x: 14000, z: -26000, hp: 2600, weapon: 'ss6', fireCd: 8, ref: 'carrier' });
      w.baseTarget = S.carrier; w.baseHpFull = S.carrier.maxHp;
      S.fleet.push(S.carrier);
      S.fleet.push(spawnShip(w, { model: 'spermwhale', team: 0, callsign: NAVAL_NAMED.spermwhale, x: 28000, z: 8000, hp: 1500, weapon: 'ss6', fireCd: 3 }));
      S.fleet.push(spawnShip(w, { model: 'orca', team: 0, x: 30000, z: 18000, hp: 900, weapon: 'ss6', fireCd: 5 }));
      S.fleet.push(spawnShip(w, { model: 'dolphin', team: 0, x: 27000, z: 28000, hp: 520 }));
      w.guarded = S.fleet;

      var sqs = [['ALTAIR', 1500, -29000], ['VEGA', 6800, -29500], ['DENEB', 4000, -33000]];
      for (i = 0; i < sqs.length; i++) {
        var sq = spawnAlliedSquad(w, { word: sqs[i][0], x: sqs[i][1], y: 4300, z: sqs[i][2], fwd: M3.V(0, 0, 1), speed: 340, skill: 0.7 });
        S.allies.push(sq.lead);
      }
      spawnAewc(w, { ac: 'pelican', team: 0, label: CALLSIGN.awacs, x: 12000, y: 9000, z: -18000, a: M3.V(12000, 0, -18000), b: M3.V(20000, 0, -24000) });

      /* 船团：4 海蝎（慢，18 kn）+ 4 菊石护航 + 4 三叶虫两翼穿插，一路往南（+z）冲滩 */
      var sc = [[-3000, 10000], [1500, 12500], [6000, 10500], [1000, 15500]], es = [[-8000, 8000], [10000, 14000], [-6000, 20000], [9500, 19500]];
      for (i = 0; i < 4; i++) {
        S.scorp.push(spawnShip(w, { model: 'seascorpion', x: sc[i][0], z: sc[i][1], route: { wp: [{ x: sc[i][0], z: sc[i][1] }, { x: sc[i][0], z: 58000 }], speed: 9.3, loop: false } }));
        if (i < 3) S.escort.push(spawnShip(w, { model: 'ammonite', x: es[i][0], z: es[i][1], weapon: 'dl9', fireCd: 5, ssmK: 0.5, ssmStagger: 50, route: { wp: [{ x: es[i][0], z: es[i][1] }, { x: es[i][0], z: 56000 }], speed: 9.5, loop: false } }));
        var sx = i < 2 ? -1 : 1, bx = sx * (9000 + (i % 2) * 3000), bz = 9000 + (i % 2) * 7000;
        if (i < 2) S.tri.push(spawnShip(w, { model: 'trilobite', x: bx, z: bz, ssmK: 0.5, ssmStagger: 40, route: { wp: [{ x: bx, z: bz }, { x: -bx, z: bz + 9000 }], speed: 20, loop: true } }));
      }
      /* 空中护航：砂岩 ×4（低空，一半挂对舰弹） */
      for (i = 0; i < 4; i++) {
        S.air.push(spawnEnemy(w, { ac: 'sandstone', x: -4000 + i * 3500, y: 1400, z: 18000, fwd: M3.V(0, 0, -1), speed: 280, special: i % 2 ? 'vbn' : 'vgt', loadout: i % 2 ? 'escort' : 'strike', skill: 0.58, callsign: squadCallsign(60, i + 1) }));
      }
      /* 东侧外围的邓氏鱼：在战区东缘游弋 */
      S.dunkE = spawnShip(w, { model: 'dunkleosteus', x: -36000, z: 16000, ssmK: 0.3, ssmStagger: 60, weapon: 'dl9', fireCd: 6, route: { wp: [{ x: -36000, z: 16000 }, { x: -36000, z: 26000 }], speed: 8, loop: true } });

      /* 援军 A 从东（-x）：6 砂岩 + 2 片岩，扑友军舰队；B 从南：对舰片岩 ×3 + 砂岩 ×2 + 片岩护航 ×2 */
      var aU = [], k;
      for (k = 0; k < 4; k++) aU.push({ ac: 'sandstone', special: 'vgt', loadout: 'strike', skill: 0.62, callsign: squadCallsign(61 + (k < 2 ? 0 : 1), (k % 2) + 1), route: fleetStrike('vgt', 1500, 2) });
      aU.push({ ac: 'schist', special: 'vsr', loadout: 'strikeShip', skill: 0.66, callsign: squadCallsign(63, 1), route: fleetStrike('vsr', 2500, 1) });
      aU.push({ ac: 'schist', special: 'vsr', loadout: 'strikeLead', skill: 0.68, callsign: squadCallsign(63, 2), route: fleetStrike('vsr', 2500, 1) });
      Wave.plan(w, [
        {
          key: 'A',
          when: function (ww) { return ww.m10.scorp.length - live(ww.m10.scorp) >= 1 || ww.time > 190; },
          spec: { from: 'E', out: 5000, alt: 1800, speed: 300, units: aU, spacing: 700 },
          onRelease: function (ww) {
            ww.waveAT = ww.time; Phase.set(ww, 'strike');
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m10.r.waveA'), 1.0);
            say(ww, NAVAL_NAMED.spermwhale, 'cmd', T('missions.m10.r.waveAShip'), 1.0);
          }
        },
        {
          key: 'B',
          when: function (ww) { return !!ww.waves.A && (Wave.alive(ww, 'A') <= 3 || ww.time - ww.waveAT > 150); },
          spec: { from: 'S', out: 4000, alt: 2500, speed: 320, spacing: 800, skill: 0.64, callsigns: [squadCallsign(64, 1), squadCallsign(64, 2), squadCallsign(64, 3), squadCallsign(65, 1), squadCallsign(65, 2), squadCallsign(65, 3), squadCallsign(65, 4)], units: [
            { ac: 'schist', special: 'vsr', loadout: 'strikeLead', skill: 0.68, route: fleetStrike('vsr', 2500, 1) },
            { ac: 'schist', special: 'vsr', loadout: 'strikeShip', route: fleetStrike('vsr', 2500, 1) },
            { ac: 'schist', special: 'vsr', loadout: 'strikeShip', route: fleetStrike('vsr', 2500, 1) },
            { ac: 'sandstone', special: 'vgt', loadout: 'strike' },
            { ac: 'sandstone', special: 'vgt', loadout: 'strike' },
            { ac: 'schist', special: 'dl6', loadout: 'cap' },
            { ac: 'schist', special: 'dl6', loadout: 'cap' }
          ] },
          onRelease: function (ww) {
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m10.r.waveB'), 1.0);
            say(ww, NAVAL_NAMED.humpback, 'cmd', T('missions.m10.r.waveBShip'), 1.0);
          }
        }
      ]);
      Phase.set(w, 'contact');
      w.waveAT = 1e9;
      w.objective = T('missions.m10.hud.contact');
      w.objectiveSub = T('missions.m10.hud.sub', { n: 0, left: clock(840) });
      say(w, NAVAL_NAMED.humpback, 'cmd', T('missions.m10.r.start1'), 1.0);
      say(w, CALLSIGN.awacs, 'cmd', T('missions.m10.r.start2'), 1.0);
      say(w, 'ALTAIR-1', 'ally', T('missions.m10.r.startAlly'), 0.8);
    },

    tick: function (w, dt) {
      var S = w.m10, i, sunk;
      if (!S) return;
      sunk = S.scorp.length - live(S.scorp);
      Wave.tick(w);

      var left = w.timeLeft;
      /* 达标后，没放出的援军划掉；已放出的敌机叫它们撤 */
      if (sunk >= 3 && !w.flags.enough) {
        w.flags.enough = true;
        for (i = 0; i < w.wavePlan.length; i++) w.wavePlan[i].done = true;
        for (i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive && w.actors[i].ai) w.actors[i].ai.retreating = true;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m10.r.enough'), 1.0);
      }

      /* 最后冲刺：剩余 ≤ 240 s，海蝎全速 */
      if (!S.sprint && left <= 240) {
        S.sprint = true; Phase.set(w, 'sprint');
        for (i = 0; i < S.scorp.length; i++) if (S.scorp[i].alive && S.scorp[i].route) S.scorp[i].route.speed = 15;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m10.r.sprint'), 1.0);
      }

      var key = Phase.is(w, 'contact') ? 'contact' : Phase.is(w, 'strike') ? 'strike' : 'sprint';
      w.objective = T('missions.m10.hud.' + key);
      w.objectiveSub = T('missions.m10.hud.sub', { n: sunk, left: clock(left) });

      /* SEXTANT 报剩余时间 */
      var marks = [600, 420, 300, 180, 90, 60, 30];
      for (i = 0; i < marks.length; i++) {
        if (left <= marks[i] && S.lastWarn > marks[i] && left > 0) {
          S.lastWarn = marks[i];
          if (!w.flags.enough) say(w, CALLSIGN.awacs, 'cmd', T('missions.m10.r.time', { left: clock(marks[i]), n: sunk }), 1.0);
          break;
        }
      }
      if (!w.flags.fleetHit) {
        for (i = 0; i < S.fleet.length; i++) if (S.fleet[i].alive && S.fleet[i].hp < S.fleet[i].maxHp * 0.85) {
          w.flags.fleetHit = true;
          say(w, NAVAL_NAMED.spermwhale, 'cmd', T('missions.m10.r.fleetHit'), 1.0);
          break;
        }
      }
      /* 队友闲聊（allies：ALTAIR / VEGA / DENEB 的小队长机；时限类按剩余时间触发，避开 SEXTANT 的报时点） */
      var AL = S.allies[0], VG = S.allies[1], DN = S.allies[2], pOK = w.player.alive, going = !w.flags.enough && left > 0;
      bant(w, 'bantDenebWindow', DN, pOK && Phase.is(w, 'contact') && Phase.since(w) > 25, function () { return T('missions.m10.r.bantDenebWindow'); });
      bant(w, 'bantAltairNoBase', AL, pOK && going && left <= 700, function () { return T('missions.m10.r.bantAltairNoBase'); });
      bant(w, 'bantVegaFirst', VG, !!w.flags.first, function () { return T('missions.m10.r.bantVegaFirst'); }, 20);
      bant(w, 'bantDenebEast', DN, pOK && Phase.is(w, 'strike') && Phase.since(w) > 20, function () { return T('missions.m10.r.bantDenebEast'); });
      bant(w, 'bantVegaClock', VG, pOK && going && left <= 380, function () { return T('missions.m10.r.bantVegaClock'); });
      bant(w, 'bantAltairLast', AL, pOK && going && left <= 150, function () { return T('missions.m10.r.bantAltairLast'); });

      if (sunk >= 1 && !w.flags.first) { w.flags.first = true; say(w, 'ALTAIR-1', 'ally', T('missions.m10.r.first'), 1.0); }
    },

    outro: function (w) {
      var S = w.m10, i;
      for (i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
      if (S) for (i = 0; i < S.scorp.length; i++) if (S.scorp[i].alive) S.scorp[i].route = null;      // 失去行动能力：原地漂着
    },

    probeAssist: function (w) {
      var p = w.player, ar = w.arenaDef, dx = p.pos.x - ar.cx, dz = p.pos.z - ar.cz;
      if (Math.max(Math.abs(dx), Math.abs(dz)) > ar.half * 0.55) {
        var l = Math.sqrt(dx * dx + dz * dz) || 1;
        p.fwd = M3.norm(M3.V(-dx / l, 0, -dz / l));
      }
    },

    win: function (w) {
      var S = w.m10;
      if (!S) return false;
      if (S.scorp.length - live(S.scorp) < 3) return false;
      if (!Wave.cleared(w)) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: 'ALTAIR-1', cls: 'ally', tx: T('missions.m10.cheer.i0'), gap: 1.0 },
          { who: 'VEGA-1', cls: 'ally', tx: T('missions.m10.cheer.i1'), gap: 1.0 },
          { who: 'DENEB-1', cls: 'ally', tx: T('missions.m10.cheer.i2'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm10.clear');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      var S = w.m10;
      if (!S) return false;
      for (var i = 0; i < S.fleet.length; i++) {
        if (!S.fleet[i].alive) return Mission.fail(w, 'm10.fleetLost', { name: shipName(S.fleet[i]) });
      }
      return false;
    }
  });
})();
