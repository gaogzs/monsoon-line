/* ============================================================
   任务 08 · 燧石（分水海盆北缘，1–10 km）

   燧石联队第一次大规模扑向上游航母编队：轰炸机、攻击机，从三个方向去炸你身后的东西。
   保护对象：座头鲸「晴空号」、抹香鲸「信风号」、虎鲸、海豚、蓝鲸——任何一艘沉没即败。
   阶段：east 东面来袭 → north 援军 A（北，超低空绕防空圈）→ bombers 援军 B（东南，巨砾 + 玄武岩，目标是座头鲸）
         → 援军 C（时间兜底）：打到 10 分钟仍有巨砾存活，一队自杀式冲击撞舰。
   整备：座头鲸（runway）。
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
  function hostileAir(w) {
    var n = 0;
    for (var i = 0; i < w.actors.length; i++) if (w.actors[i].team === 1 && w.actors[i].alive) n++;
    return n;
  }
  function bombersAlive(w) {
    var n = 0;
    for (var i = 0; i < w.actors.length; i++) {
      var a = w.actors[i];
      if (a.team === 1 && a.alive && a.type === 'boulder') n++;
    }
    return n;
  }
  function fleetAlive(S) {
    var n = 0;
    for (var i = 0; i < S.fleet.length; i++) if (S.fleet[i].alive) n++;
    return n;
  }

  /* 巨砾：strike 航线（只用 BOX-14，目标优先座头鲸），放完弹往外撤；撤出战区即视为离场 */
  function bomberRoute(w, exitDir) {
    var ex = edgePoint(w, exitDir, 6000, 0);
    return Route.plan([
      { do: 'strike', weapon: 'vsr', pick: function (t) { return t.model === 'humpback' ? 0 : (t.team === 0 ? 1 : null); }, rangeK: 0.8, alt: 4600, shots: 1, timeout: 170 },
      { do: 'egress', wp: M3.V(ex.x, 0, ex.z), alt: 6000 }
    ]);
  }

  Registry.mission({
    order: 80,
    id: 'm08',
    no: 'OPERATION 08',
    name: T('missions.m08.name'),
    en: 'FLINT',
    loc: T('missions.m08.loc'),
    geo: { lat: 13.05, lon: 134.5 },
    date: '2078.04.10 / 0930L',
    altStart: 3500,
    speedStart: 330,
    axis: 195,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ ref: 'carrier', r: 1500, hold: 4, swap: true, reset: 'runway' }],
    time: { hour: 9.5 },

    prose: T('missions.m08.prose'),
    objectives: T.all('missions.m08.objectives'),
    threats: T.all('missions.m08.threats'),
    intel: T('missions.m08.intel'),
    map: [
      { x: 0, z: -4000, type: 'base', label: T('missions.m08.map.fleet') },
      { x: 0, z: -30000, type: 'start', label: T('missions.m08.map.start') },
      { x: -38000, z: 3000, type: 'enemy', label: T('missions.m08.map.east') },
      { x: 9000, z: -40000, type: 'site', label: T('missions.m08.map.north') },
      { x: -50000, z: 40000, type: 'site', label: T('missions.m08.map.southeast') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [0], zs: [0, 30000] });
      var E = compassDir(w, 'E');
      p.pos = M3.V(0, 3500, -30000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 330;
      spawnWingman(w, 2, -200, 18, -300);
      spawnWingman(w, 3, 200, 18, -300);

      var S = w.m08 = { fleet: [], carrier: null, open: [], allies: [] };

      /* 上游舰队（全部 team 0）：座头鲸在后沿，抹香鲸 / 虎鲸在前，蓝鲸与海豚在后 */
      S.carrier = spawnShip(w, { model: 'humpback', team: 0, callsign: NAVAL_NAMED.humpback, x: 0, z: -4000, hp: 2600, weapon: 'ss6', fireCd: 8, ref: 'carrier' });
      w.baseTarget = S.carrier; w.baseHpFull = S.carrier.maxHp;
      S.fleet.push(S.carrier);
      S.fleet.push(spawnShip(w, { model: 'spermwhale', team: 0, callsign: NAVAL_NAMED.spermwhale, x: -7500, z: 3000, hp: 1500, weapon: 'ss6', fireCd: 3 }));
      S.fleet.push(spawnShip(w, { model: 'orca', team: 0, x: 7500, z: 2000, hp: 900, weapon: 'ss6', fireCd: 5 }));
      S.fleet.push(spawnShip(w, { model: 'dolphin', team: 0, x: -6000, z: -9500, hp: 520 }));
      S.fleet.push(spawnShip(w, { model: 'bluewhale', team: 0, callsign: NAVAL_NAMED.bluewhale, x: 6500, z: -9000, hp: 1200, weapon: null }));
      S.bluewhale = S.fleet[4];
      w.guarded = S.fleet;

      /* 航母侧三个小队 + 基地侧海燕：围着舰队 */
      var squads = [['ALTAIR', -3500, -1500], ['VEGA', 3800, -2000], ['DENEB', -1500, -8000], ['CAPELLA', 6500, -5000]];
      for (i = 0; i < squads.length; i++) {
        var sq = spawnAlliedSquad(w, { word: squads[i][0], x: squads[i][1], y: 3000 + i * 150, z: squads[i][2], fwd: M3.V(0, 0, 1), speed: 320, skill: 0.7 });
        S.allies.push(sq.lead);
      }
      spawnAewc(w, { ac: 'pelican', team: 0, label: CALLSIGN.awacs, x: 6000, y: 9000, z: -20000, a: M3.V(6000, 0, -20000), b: M3.V(14000, 0, -26000) });

      /* 开场：东面来袭（战区东部，朝舰队飞）：2 巨砾 + 4 砂岩 + 2 片岩（BOX-14）+ 1 磁石 */
      var ar = w.arenaDef, inward = M3.V(-E.x, 0, -E.z), tan = M3.V(-inward.z, 0, inward.x), ox = ar.cx + E.x * 40000, oz = ar.cz + E.z * 40000;
      function at(off, back) { return { x: ox + tan.x * off - inward.x * back, z: oz + tan.z * off - inward.z * back }; }
      var q;
      for (i = 0; i < 2; i++) {
        q = at((i ? 1 : -1) * 2200, 4000);
        var bm = spawnEnemy(w, { ac: 'boulder', x: q.x, y: 5200, z: q.z, fwd: inward, speed: 250, special: 'vsr', loadout: { B: 'vsr' }, skill: 0.3, callsign: squadCallsign(40, i + 1) });
        bm.bigTarget = true;
        bm.route = bomberRoute(w, compassDir(w, 'E'));
        S.open.push(bm);
      }
      for (i = 0; i < 4; i++) {
        q = at(-4500 + i * 3000, 0);
        S.open.push(spawnEnemy(w, { ac: 'sandstone', x: q.x, y: 2800 + (i % 2) * 400, z: q.z, fwd: inward, speed: 300, special: 'vgt', loadout: 'strike', skill: 0.6, callsign: squadCallsign(41, i + 1) }));
      }
      for (i = 0; i < 2; i++) {
        q = at((i ? 1 : -1) * 6500, 3500);
        S.open.push(spawnEnemy(w, { ac: 'schist', x: q.x, y: 4200, z: q.z, fwd: inward, speed: 320, special: 'vsr', loadout: i ? 'strikeLead' : 'strikeShip', skill: 0.64, callsign: squadCallsign(42, i + 1) }));
      }
      q = at(0, 9000);
      var jm = spawnEnemy(w, { ac: 'lodestone', x: q.x, y: 6500, z: q.z, fwd: inward, speed: 300, special: 'vsc', skill: 0.5, callsign: downstreamCallsign(43) });
      jm.route = jammerRoute({ wp: M3.V(-13000, 0, -2000), hold: M3.V(-17000, 0, 4000), alt: 6500, msg: T('missions.m08.r.jam') });
      S.open.push(jm);

      /* 援军：A 北（6 架砂岩超低空）、B 东南（3 巨砾 + 4 玄武岩）、C 东（时间兜底的撞舰编队） */
      var aUnits = [];
      for (i = 0; i < 6; i++) aUnits.push({ callsign: squadCallsign(44 + (i < 3 ? 0 : 1), (i % 3) + 1) });
      var bUnits = [], seDir = compassDir(w, 'SE'), nextK;
      for (i = 0; i < 3; i++) bUnits.push({ ac: 'boulder', special: 'vsr', loadout: { B: 'vsr' }, skill: 0.3, speed: 250, y: 5300, callsign: squadCallsign(46, i + 1), route: bomberRoute(w, seDir), bigTarget: true });
      for (i = 0; i < 4; i++) bUnits.push({ ac: 'basalt', special: 'dl4', loadout: i === 0 ? 'lance' : 'cap', skill: i === 0 ? 0.72 : 0.64, speed: 360, y: 8200, callsign: squadCallsign(47, i + 1) });
      Wave.plan(w, [
        {
          key: 'A',
          when: function (ww) { return live(ww.m08.open) <= 4 || ww.time > 210; },
          spec: { from: 'N', out: 5000, alt: 120, speed: 280, units: aUnits, ac: 'sandstone', special: 'vgt', loadout: 'strike', skill: 0.62, spacing: 650 },
          onRelease: function (ww) {
            ww.waveAT = ww.time; Phase.set(ww, 'north');
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m08.r.waveA'), 1.0);
            say(ww, NAVAL_NAMED.spermwhale, 'cmd', T('missions.m08.r.waveAShip'), 1.0);
          }
        },
        {
          key: 'B',
          when: function (ww) { return !!ww.waves.A && (Wave.alive(ww, 'A') <= 2 || ww.time - ww.waveAT > 150 || ww.time > 420); },
          spec: { from: 'SE', out: 6000, alt: 6000, speed: 300, units: bUnits, spacing: 1100 },
          onRelease: function (ww) {
            ww.waveBT = ww.time; Phase.set(ww, 'bombers');
            for (var k = 0; k < ww.waves.B.length; k++) if (ww.waves.B[k].type === 'boulder') ww.waves.B[k].bigTarget = true;
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m08.r.waveB'), 1.0);
            say(ww, NAVAL_NAMED.humpback, 'cmd', T('missions.m08.r.waveBShip'), 1.0);
          }
        },
        {
          key: 'C',
          when: function (ww) { return ww.time > 600 && !!ww.waves.B && bombersAlive(ww) > 0; },
          spec: function (ww) {
            return { from: 'E', out: 5000, alt: 1500, speed: 330, units: [
              { ac: 'schist', special: 'vsr', loadout: 'strikeLead', skill: 0.7, callsign: squadCallsign(48, 1) },
              { ac: 'sandstone', special: 'vgt', loadout: 'strike', skill: 0.6, callsign: squadCallsign(48, 2) },
              { ac: 'sandstone', special: 'vgt', loadout: 'strike', skill: 0.6, callsign: squadCallsign(48, 3) }
            ], spacing: 800 };
          },
          onRelease: function (ww) {
            Phase.set(ww, 'last');
            var units = ww.waves.C, tgt = ww.m08.carrier, k;
            for (k = 0; k < units.length; k++) {
              (function (a) {
                a.route = Route.plan([
                  { do: 'goto', wp: tgt.pos, alt: 300, arrive: 160 },
                  { do: 'call', fn: function (self, world) { Ent.damage(tgt, 260, world, self, { weapon: null, kind: 'script' }); Ent.damage(self, 1e6, world, null, { weapon: null, kind: 'script' }); } },
                  { do: 'egress', wp: M3.V(0, 0, 90000), alt: 300 }
                ]);
              })(units[k]);
            }
            say(ww, CALLSIGN.awacs, 'cmd', T('missions.m08.r.waveC'), 1.0);
            say(ww, squadCallsign(48, 1), 'enemy', T('missions.m08.r.waveCEnemy'), 1.0);
          }
        }
      ]);
      Phase.set(w, 'east');
      w.waveAT = 1e9;
      w.objective = T('missions.m08.hud.east');
      w.objectiveSub = T('missions.m08.hud.eastSub', { n: bombersAlive(w), m: fleetAlive(S) });
      say(w, NAVAL_NAMED.humpback, 'cmd', T('missions.m08.r.start1'), 1.0);
      say(w, CALLSIGN.awacs, 'cmd', T('missions.m08.r.start2'), 1.0);
      say(w, 'ALTAIR-1', 'ally', T('missions.m08.r.startAlly'), 0.8);
    },

    tick: function (w, dt) {
      var S = w.m08, i;
      if (!S) return;
      Wave.tick(w);

      /* C 只在"10 分钟后仍有巨砾"时才放；轰炸机都没了就直接划掉这一波，别让它挡住 win */
      if (w.waves.B && bombersAlive(w) === 0) {
        for (i = 0; i < w.wavePlan.length; i++) if (w.wavePlan[i].key === 'C' && !w.wavePlan[i].done) w.wavePlan[i].done = true;
      }

      var bn = bombersAlive(w), fl = fleetAlive(S);
      var key = Phase.is(w, 'east') ? 'east' : Phase.is(w, 'north') ? 'north' : Phase.is(w, 'bombers') ? 'bombers' : 'last';
      w.objective = T('missions.m08.hud.' + key);
      w.objectiveSub = T('missions.m08.hud.' + key + 'Sub', { n: bn, m: fl });

      if (!w.flags.fleetHit) {
        for (i = 0; i < S.fleet.length; i++) if (S.fleet[i].alive && S.fleet[i].hp < S.fleet[i].maxHp * 0.85) {
          w.flags.fleetHit = true;
          say(w, NAVAL_NAMED.spermwhale, 'cmd', T('missions.m08.r.fleetHit'), 1.0);
          break;
        }
      }
      if (!w.flags.carrierHit && S.carrier.alive && S.carrier.hp < S.carrier.maxHp * 0.6) {
        w.flags.carrierHit = true;
        say(w, NAVAL_NAMED.humpback, 'cmd', T('missions.m08.r.carrierHit'), 1.0);
      }
      /* 队友闲聊（allies：ALTAIR / VEGA / DENEB / CAPELLA 的小队长机） */
      var AL = S.allies[0], VG = S.allies[1], DN = S.allies[2], CP = S.allies[3], pOK = w.player.alive;
      bant(w, 'bantDenebEast', DN, pOK && Phase.is(w, 'east') && Phase.since(w) > 20, function () { return T('missions.m08.r.bantDenebEast'); });
      bant(w, 'bantVegaSnow', VG, pOK && Phase.is(w, 'east') && Phase.since(w) > 55, function () { return T('missions.m08.r.bantVegaSnow'); });
      bant(w, 'bantCapellaNorth', CP, Phase.is(w, 'north') && Phase.since(w) > 15, function () { return T('missions.m08.r.bantCapellaNorth'); });
      bant(w, 'bantAltairBombers', AL, Phase.is(w, 'bombers') && Phase.since(w) > 25, function () { return T('missions.m08.r.bantAltairBombers'); });
      bant(w, 'bantDenebCarrier', DN, !!w.flags.carrierHit, function () { return T('missions.m08.r.bantDenebCarrier'); }, 8);
      bant(w, 'bantVegaLate', VG, pOK && !!w.waves.B && w.time - w.waveBT > 90, function () { return T('missions.m08.r.bantVegaLate'); });

      if (!w.flags.lastBomber && w.waves.B && bn === 1) {
        w.flags.lastBomber = true;
        say(w, CALLSIGN.awacs, 'cmd', T('missions.m08.r.lastBomber'), 1.0);
      }
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      var S = w.m08;
      if (!S || !Wave.cleared(w)) return false;
      if (hostileAir(w) > 0) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: 'ALTAIR-1', cls: 'ally', tx: T('missions.m08.cheer.i0'), gap: 1.0 },
          { who: 'VEGA-1', cls: 'ally', tx: T('missions.m08.cheer.i1'), gap: 1.0 },
          { who: 'DENEB-1', cls: 'ally', tx: T('missions.m08.cheer.i2'), gap: 1.0 },
          { who: 'CAPELLA-1', cls: 'ally', tx: T('missions.m08.cheer.i3'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm08.clear');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      var S = w.m08;
      if (!S) return false;
      if (!S.carrier.alive) return Mission.fail(w, 'm08.carrierLost');
      if (!S.bluewhale.alive) return Mission.fail(w, 'm08.supplyLost');
      for (var i = 0; i < S.fleet.length; i++) {
        if (!S.fleet[i].alive) return Mission.fail(w, 'm08.shipLost', { name: shipName(S.fleet[i]) });
      }
      return false;
    }
  });
})();
