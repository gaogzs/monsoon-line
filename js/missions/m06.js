/* ============================================================
   任务 06 · 第二梯队（高空，17–20 km）

   下游把压箱底的那批人放进来了：干井带着一队玄武岩在 17 km 等你爬上去，
   石英与磁石在 10–14 km 给他们当眼睛和耳朵。
   阶段：engage 接敌 → bait 假撤退（把玩家引向东侧）→ ambush 东面援军俯冲 → finish 北面援军补刀。
   援军 A（东）：6 架玄武岩，其中 2 架带 lance 火山灰；援军 B（北，玩家背后）：4 架片岩。
   干井不会被击落：血量掉到 60% 以下他就开始整齐地撤离（invulnerable + egress），这是战役设定。
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'm06';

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

  /* 战区里"东"与"南"的世界方向（axis 180：东 = 世界 −x，南 = 世界 +z） */
  function baitPoints(w) {
    var E = compassDir(w, 'E'), S = compassDir(w, 'S'), ar = w.arenaDef;
    return [
      { x: ar.cx + E.x * 27000 - S.x * 6000, z: ar.cz + E.z * 27000 - S.z * 6000 },
      { x: ar.cx + E.x * 27000 + S.x * 12000, z: ar.cz + E.z * 27000 + S.z * 12000 }
    ];
  }

  function startBait(w, S) {
    Phase.set(w, 'bait');
    var pts = baitPoints(w), i, a;
    S.bait = pts[0];
    for (i = 0; i < S.A.length; i++) {
      a = S.A[i];
      if (!a.alive || (a === S.dw && S.out)) continue;
      a.route = Route.plan([{ do: 'loiter', a: M3.V(pts[0].x, 0, pts[0].z), b: M3.V(pts[1].x, 0, pts[1].z), alt: 18200 }]);
    }
    if (S.dw.alive && !S.out) {
      say(w, S.dw.label, 'enemy', T('missions.m06.r.dwBait'), 1.2);
    }
    say(w, CALLSIGN.awacs, 'cmd', T('missions.m06.r.bait'), 1.0);
  }

  function startAmbush(w, S) {
    Phase.set(w, 'ambush');
    w.flags.ambush = true;
    for (var i = 0; i < S.A.length; i++) {
      var a = S.A[i];
      if (a.alive && a.route && !(S.out && a === S.dw)) a.route = null;     // 诱饵转身
    }
  }

  function dwWithdraw(w, S) {
    var dw = S.dw;
    S.out = true;
    dw.invulnerable = true;
    var exit = edgePoint(w, compassDir(w, 'S'), 4000, 0);
    dw.route = Route.plan([{ do: 'egress', wp: M3.V(exit.x, 0, exit.z), alt: 17500 }]);
    say(w, dw.label, 'enemy', T('missions.m06.r.dwOut'), 1.2);
    say(w, CALLSIGN.awacs, 'cmd', T('missions.m06.r.dwOutCmd'), 1.0);
  }

  function hostileAlive(w, S) {
    var n = 0;
    for (var i = 0; i < w.actors.length; i++) {
      var a = w.actors[i];
      if (a.team !== 1 || !a.alive) continue;
      if (a === S.dw && S.out) continue;
      n++;
    }
    return n;
  }

  Registry.mission({
    order: 60,
    id: 'm06',
    no: 'OPERATION 06',
    name: T('missions.m06.name'),
    en: 'SECOND ECHELON',
    loc: T('missions.m06.loc'),
    geo: { lat: 12.0, lon: 134.0 },
    date: '2078.04.02 / 0650L',
    altStart: 17000,
    speedStart: 330,
    axis: 180,                 // 世界 +z 的真方位（°）：敌方主来向在南
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
    time: { hour: 6.83 },

    prose: T('missions.m06.prose'),
    objectives: T.all('missions.m06.objectives'),
    threats: T.all('missions.m06.threats'),
    intel: T('missions.m06.intel'),
    map: [
      { x: 0, z: -28000, type: 'start', label: T('missions.m06.map.start') },
      { x: 0, z: 18000, type: 'enemy', label: T('missions.m06.map.main') },
      { x: -8000, z: 30000, type: 'enemy', label: T('missions.m06.map.aew') },
      { x: -27000, z: 14000, type: 'site', label: T('missions.m06.map.east') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [0, 30000] });
      p.pos = M3.V(0, 17000, -28000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 330;
      spawnWingman(w, 2, -200, 18, -300);
      spawnWingman(w, 3, 200, 18, -300);

      var S = w.m06 = { A: [], jam: [], aew: [], allies: [], leads: [], dw: null, out: false, bait: null };

      /* 友军：三个小队（旗舰 / 海燕 / 贼鸥），都能飞到 18 km 以上 */
      var words = ['VEGA', 'CAPELLA', 'ARCTURUS'], wx = [-5200, 5200, 0];
      for (i = 0; i < 3; i++) {
        var sq = spawnAlliedSquad(w, { word: words[i], x: wx[i], y: 17000 + i * 150, z: -26000 - (i === 2 ? 2500 : 0), fwd: M3.V(0, 0, 1), speed: 330, skill: 0.7 });
        S.allies.push(sq.lead);
        S.leads.push(sq.lead);
        for (var di = 0; di < sq.drones.length; di++) S.allies.push(sq.drones[di]);
      }
      /* 己方预警机 SEXTANT：在战区西侧（世界 +x），离东侧伏击点最远 */
      spawnAewc(w, { ac: 'pelican', team: 0, label: CALLSIGN.awacs, x: 24000, y: 10500, z: -22000, a: M3.V(24000, 0, -22000), b: M3.V(31000, 0, -30000) });

      /* 干井编队：干井（长机，玄武岩）+ 三架玄武岩。不抢高度，在 17 km 等 */
      S.dw = spawnEnemy(w, {
        ac: 'basalt', x: 0, y: 17600, z: 18000, fwd: M3.V(0, 0, -1), speed: 320,
        special: 'dl4', loadout: 'lead', skill: 0.75, callsign: T('missions.m06.drywell.callsign'), temperament: 'steady'
      });
      S.dw.bigTarget = true;
      S.A.push(S.dw);
      var px = [-4200, 4600, -8200], py = [17100, 17900, 17300], pz = [17000, 19500, 21000];
      for (i = 0; i < 3; i++) {
        S.A.push(spawnEnemy(w, {
          ac: 'basalt', x: px[i], y: py[i], z: pz[i], fwd: M3.V(0, 0, -1), speed: 320,
          special: 'dl4', loadout: 'cap', skill: 0.62 + i * 0.03, callsign: squadCallsign(2, i + 1)
        }));
      }
      /* 石英预警机 ×2（12 km 以下，升限 11 km）与磁石干扰机 ×2 */
      for (i = 0; i < 2; i++) {
        var sx = i ? -9000 : 9000;
        S.aew.push(spawnAewc(w, {
          ac: 'quartz', team: 1, label: downstreamCallsign(10 + i),
          x: sx, y: 10400, z: 31000 + i * 2500,
          a: M3.V(sx, 0, 31000 + i * 2500), b: M3.V(-sx * 0.6, 0, 34000)
        }));
        var jm = spawnEnemy(w, {
          ac: 'lodestone', x: sx, y: 14200, z: 25000, fwd: M3.V(0, 0, -1), speed: 330,
          special: 'vsc', pods: ['vzu'], skill: 0.5, callsign: downstreamCallsign(12 + i)
        });
        jm.route = jammerRoute({
          wp: M3.V(sx * 0.5, 0, 9000), hold: M3.V(sx * 1.2, 0, 14000), alt: 14200,
          msg: i ? null : T('missions.m06.r.jam')
        });
        S.jam.push(jm);
      }

      /* 援军：A 东侧俯冲（含 2 架 lance），B 北侧（玩家背后）补刀 */
      var aSpec = { ac: 'basalt', special: 'dl4', loadout: 'cap', skill: 0.66 }, aUnits = [], k;
      for (k = 0; k < 6; k++) {
        aUnits.push(k < 2 ? { loadout: 'lance', skill: 0.7, callsign: squadCallsign(3, k + 1) }
          : { callsign: squadCallsign(4, k - 1) });
      }
      Wave.plan(w, [
        {
          key: 'A', when: function (ww) { return !!ww.flags.ambush; },
          spec: Object.assign({ from: 'E', out: 4500, alt: 18400, speed: 400, units: aUnits, spacing: 900 }, aSpec),
          onRelease: function (ww) {
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m06.r.waveA'), 1.0);
            ww.waveAT = ww.time;
            say(ww, squadCallsign(3, 1), 'enemy', T('missions.m06.r.waveAEnemy'), 1.0);
          }
        },
        {
          key: 'B',
          when: function (ww) {
            return !!ww.waves.A && (Wave.alive(ww, 'A') <= 2 || ww.time - ww.waveAT > 210);
          },
          spec: { from: 'N', out: 4500, alt: 13500, speed: 330, n: 4, ac: 'schist', special: 'dl6', loadout: 'cap', skill: 0.6, squad: 5, spacing: 800 },
          onRelease: function (ww) {
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m06.r.waveB'), 1.0);
          }
        }
      ]);
      Phase.set(w, 'engage');
      w.waveAT = 1e9;
      w.objective = T('missions.m06.hud.engage');
      w.objectiveSub = T('missions.m06.hud.engageSub', { n: live(S.A) });
      say(w, CALLSIGN.awacs, 'cmd', T('missions.m06.r.start1'), 1.0);
      say(w, words[0] + '-1', 'ally', T('missions.m06.r.startAlly'), 0.8);
    },

    tick: function (w, dt) {
      var S = w.m06, i, a;
      if (!S) return;
      Wave.tick(w);

      /* 干井：血量低于 60% 整齐撤离，不会被击落 */
      if (S.dw.alive && !S.out && S.dw.hp < S.dw.maxHp * 0.6) dwWithdraw(w, S);

      var inA = live(S.A) - (S.out && S.dw.alive ? 1 : 0);
      if (Phase.is(w, 'engage')) {
        if (!w.flags.contact && w.player.alive) {
          for (i = 0; i < S.A.length; i++) {
            a = S.A[i];
            if (a.alive && M3.dist(a.pos, w.player.pos) < 26000) { w.flags.contact = true; say(w, S.dw.label, 'enemy', T('missions.m06.r.dwContact'), 1.2); break; }
          }
        }
        if (inA <= 2 || Phase.since(w) > 240) startBait(w, S);
        w.objectiveSub = T('missions.m06.hud.engageSub', { n: hostileAlive(w, S) });
      } else if (Phase.is(w, 'bait')) {
        var near = false;
        if (S.bait && w.player.alive) near = hz(w.player.pos, S.bait) < 22000;
        if (inA <= 0 || near || Phase.since(w) > 150) startAmbush(w, S);
        w.objective = T('missions.m06.hud.bait');
        w.objectiveSub = T('missions.m06.hud.baitSub', { n: hostileAlive(w, S) });
      } else if (Phase.is(w, 'ambush')) {
        w.objective = T('missions.m06.hud.ambush');
        w.objectiveSub = T('missions.m06.hud.ambushSub', { n: hostileAlive(w, S) });
        if (w.waves.B) Phase.set(w, 'finish');
      } else {
        w.objective = T('missions.m06.hud.finish');
        w.objectiveSub = T('missions.m06.hud.finishSub', { n: hostileAlive(w, S) });
      }

      /* 队友闲聊（VEGA / CAPELLA / ARCTURUS 的小队长机） */
      var V = S.leads[0], C = S.leads[1], R = S.leads[2], pOK = w.player.alive;
      if (S.out && !S.outT) S.outT = w.time;
      bant(w, 'bantVegaAltitude', V, pOK && Phase.is(w, 'engage') && Phase.since(w) > 25, function () { return T('missions.m06.r.bantVegaAltitude'); });
      bant(w, 'bantArcFirstKill', R, live(S.A) < S.A.length && !S.out, function () { return T('missions.m06.r.bantArcFirstKill'); });
      bant(w, 'bantCapellaHome', C, pOK && Phase.is(w, 'engage') && Phase.since(w) > 75, function () { return T('missions.m06.r.bantCapellaHome'); });
      bant(w, 'bantArcQuiet', R, Phase.is(w, 'bait') && Phase.since(w) > 12, function () { return T('missions.m06.r.bantArcQuiet'); });
      bant(w, 'bantCapellaAmbush', C, !!w.flags.ambush && w.time - w.waveAT > 30, function () { return T('missions.m06.r.bantCapellaAmbush'); });
      bant(w, 'bantVegaDwOut', V, !!S.outT && w.time - S.outT > 15, function () { return T('missions.m06.r.bantVegaDwOut'); });

      /* 友军损失播报（一次） */
      var lost = S.allies.length - live(S.allies);
      if (lost >= 2 && !w.flags.lossWarn) {
        w.flags.lossWarn = true;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m06.r.lossWarn'), 1.0);
      }
      if (!w.flags.lowE && w.player.alive && w.player.pos.y > 17500 && w.player.speed < 190) {
        w.flags.lowE = true;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m06.r.energy'), 1.0);
      }
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      var S = w.m06;
      if (!S || Wave.pending(w) > 0 || !Wave.cleared(w)) return false;
      if (hostileAlive(w, S) > 0) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: 'VEGA-1', cls: 'ally', tx: T('missions.m06.cheer.i0'), gap: 1.0 },
          { who: 'CAPELLA-1', cls: 'ally', tx: T('missions.m06.cheer.i1'), gap: 1.0 },
          { who: 'ARCTURUS-1', cls: 'ally', tx: T('missions.m06.cheer.i2'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm06.clear');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      var S = w.m06;
      if (S && S.allies.length - live(S.allies) >= 4) return Mission.fail(w, 'm06.escortLost');
      return false;
    }
  });
})();
