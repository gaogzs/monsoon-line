/* ============================================================
   任务 14 · 指挥所（第三幕）

   摘掉下游指挥链：指挥中枢浮台（cmdpost）、补给库（depot）、邓氏鱼旗舰、石英预警机。
   阶段：外围（防空浮台、石英）→ 援军 A（西）保中枢 → 指挥中枢（中枢摧毁后下游各自为战）→
         援军 B（东）最后一搏 → 三者全毁 + 波次全灭即胜。
   整备：座头鲸「晴空号」（后沿）。失败（剧情）：友军旗舰抹香鲸沉没。
   ============================================================ */
(function () {
  /* 队友闲聊：同一关两句之间至少隔 20 s；说话人不在了就不说 */
  function bantOK(w) { return w.time - (w.flags.bantAt === undefined ? -99 : w.flags.bantAt) >= 20; }
  function bantSay(w, word, tx, gap) {
    var l = w.sq[word] && w.sq[word].lead;
    if (!l || !l.alive) return;
    w.flags.bantAt = w.time;
    w.radio.raw({ who: l.label, cls: 'ally', tx: tx, gap: gap === undefined ? 1.6 : gap });
  }

  function say(w, who, cls, key, gap) {
    w.radio.raw({ who: who, cls: cls, tx: T('missions.m14.r.' + key), gap: gap === undefined ? 1.0 : gap });
  }
  function liveCount(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }
  function alongTo(w, from, x, z) {
    var dir = compassDir(w, from), ar = w.arenaDef;
    return (x - ar.cx) * (-dir.z) + (z - ar.cz) * dir.x;
  }
  function brg(w, from, to) {
    var deg = ((Math.atan2(to.x - from.x, to.z - from.z) * 180 / Math.PI + w.axis) % 360 + 360) % 360;
    return ('00' + deg.toFixed(0)).slice(-3);
  }

  Registry.mission({
    order: 140,
    id: 'm14',
    no: 'OPERATION 14',
    name: T('missions.m14.name'),
    en: 'COMMAND POST',
    loc: T('missions.m14.loc'),
    geo: { lat: 11.3, lon: 133.6 },
    date: '2078.04.27 / 0720L',
    altStart: 4000,
    speedStart: 320,
    axis: 190,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ ref: 'carrier', r: 2500, hold: 4, swap: true, reset: 'runway' }],
    time: { hour: 7.33 },

    prose: T('missions.m14.prose'),
    objectives: T.all('missions.m14.objectives'),
    threats: T.all('missions.m14.threats'),
    intel: T('missions.m14.intel'),
    map: [
      { x: 0, z: -26000, type: 'start', dir: 0, label: T('missions.m14.map.start') },
      { x: 6000, z: -31000, type: 'base', label: T('missions.m14.map.carrier') },
      { x: 0, z: 34000, type: 'enemy', label: T('missions.m14.map.cmd') },
      { x: -13000, z: 28000, type: 'enemy', label: T('missions.m14.map.depot') },
      { x: 12000, z: 40000, type: 'enemy', label: T('missions.m14.map.flag') },
      { x: -8000, z: 22000, type: 'sam', label: T('missions.m14.map.sam') },
      { x: 9000, z: 24000, type: 'sam', label: T('missions.m14.map.sam') },
      { x: 2000, z: 46000, type: 'site', label: T('missions.m14.map.quartz') }
    ],

    spawn: function (w) {
      var p = w.player, i, q, t;
      spawnCellField(w, { xs: [-20000, 20000], zs: [0, 30000] });
      p.pos = M3.V(0, 4000, -26000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 320;
      spawnWingman(w, 2, -200, 18, -300);
      spawnWingman(w, 3, 200, 18, -300);

      w.sx = spawnAewc(w, {
        ac: 'pelican', team: 0, label: CALLSIGN.awacs,
        x: 10000, y: 9000, z: -33000, a: M3.V(16000, 0, -33000), b: M3.V(-4000, 0, -31000)
      });
      w.sq = {
        ALTAIR: spawnAlliedSquad(w, { word: 'ALTAIR', x: -5000, y: 4200, z: -23000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        VEGA: spawnAlliedSquad(w, { word: 'VEGA', x: 5000, y: 4600, z: -22000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        DENEB: spawnAlliedSquad(w, { word: 'DENEB', x: 0, y: 3800, z: -19500, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        CAPELLA: spawnAlliedSquad(w, { word: 'CAPELLA', x: -9000, y: 5200, z: -21000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.64, drones: 0 }),
        ARCTURUS: spawnAlliedSquad(w, { word: 'ARCTURUS', x: 9000, y: 5000, z: -21000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.64, drones: 0 })
      };

      /* 友军：晴空号（整备点）与旗舰抹香鲸 */
      spawnShip(w, {
        model: 'humpback', team: 0, callsign: NAVAL_NAMED.humpback,
        x: 6000, z: -31000, hp: 2600, weapon: 'ss6', fireCd: 8, ref: 'carrier'
      });
      w.flagship = spawnShip(w, {
        model: 'spermwhale', team: 0, callsign: NAVAL_NAMED.spermwhale,
        x: -2000, z: -14000, hp: 1500, weapon: 'ss6', fireCd: 3
      });
      w.myShips = [w.flagship];
      w.myShips.push(spawnShip(w, { model: 'orca', team: 0, x: -7000, z: -13000, hp: 900, weapon: 'ss6', fireCd: 5 }));

      /* 下游指挥链 */
      w.cmd = spawnTarget(w, {
        ttype: 'ground', model: 'cmdpost', label: T('missions.m14.cmd'),
        x: 0, y: 0, z: 34000, hp: 2200, radius: 46, ground: true, value: 600
      });
      w.depot = spawnTarget(w, {
        ttype: 'ground', model: 'depot', label: T('missions.m14.depot'),
        x: -13000, y: 0, z: 28000, hp: 1400, radius: 40, ground: true, value: 400
      });
      w.dunk = spawnShip(w, {
        model: 'dunkleosteus', callsign: NAVAL_NAMED.dunkCmd, team: 1, x: 12000, z: 40000, hp: 1050,
        weapon: 'dl9', fireCd: 5, ssmK: 0.6, ssmStagger: 25, route: { wp: [{ x: 12000, z: 37000 }], speed: 5 }
      });
      w.dunk.orders = { surface: { target: w.flagship, mode: 'prefer', weight: 2 } };
      w.foeShips = [w.dunk];
      var fs = [
        { model: 'ammonite', x: -6000, z: 36000, hp: 420 }, { model: 'ammonite', x: 6000, z: 31000, hp: 420 },
        { model: 'ammonite', x: 17000, z: 33000, hp: 420 },
        { model: 'trilobite', x: -3000, z: 28000, hp: 120 }, { model: 'trilobite', x: 3000, z: 38000, hp: 120 },
        { model: 'trilobite', x: 9000, z: 28000, hp: 120 }, { model: 'trilobite', x: -9000, z: 38000, hp: 120 }
      ];
      for (i = 0; i < fs.length; i++) {
        q = fs[i];
        t = spawnShip(w, {
          model: q.model, team: 1, x: q.x, z: q.z, hp: q.hp, weapon: q.model === 'ammonite' ? 'dl9' : null, fireCd: 6,
          ssmK: 0.5, ssmStagger: 30, route: { wp: [{ x: q.x, z: q.z - 2500 }], speed: 8 }
        });
        t.orders = { surface: { target: w.flagship, mode: 'prefer', weight: 1 } };
        w.foeShips.push(t);
      }
      w.sams = [];
      var sm = [{ x: -8000, z: 22000 }, { x: 9000, z: 24000 }];
      for (i = 0; i < sm.length; i++) {
        w.sams.push(spawnTarget(w, {
          ttype: 'ground', model: 'sam', label: T('missions.m14.sam'),
          x: sm[i].x, y: 0, z: sm[i].z, hp: 90, radius: 5, ground: true, fireCd: M3.rnd(3, 8), weapon: 'dl9', value: 150
        }));
      }
      w.quartz = spawnAewc(w, {
        ac: 'quartz', team: 1, label: T('missions.m14.callsign.quartz'),
        x: 2000, y: 10000, z: 46000, a: M3.V(9000, 0, 46000), b: M3.V(-5000, 0, 48000)
      });

      /* 下游空中：砂岩 ×4（2 对舰 2 护航）、片岩 ×4、巨砾 ×2（待命，6 min 后去炸友军旗舰） */
      for (i = 0; i < 4; i++) {
        var strike = i >= 2;
        var e = spawnEnemy(w, {
          ac: 'sandstone', x: -9000 + i * 6000, y: strike ? 3200 : 5500, z: 30000 + (i % 2) * 3000, fwd: M3.V(0, 0, -1),
          special: strike ? 'vgt' : 'vbn', loadout: strike ? 'strike' : 'escort', skill: 0.58, callsign: squadCallsign(40 + i, 1)
        });
        if (strike) e.striker = true;
      }
      for (i = 0; i < 4; i++) {
        spawnEnemy(w, {
          ac: 'schist', x: -10000 + i * 6500, y: 6500 + (i % 2) * 800, z: 33000 + (i % 2) * 2500, fwd: M3.V(0, 0, -1),
          special: 'dl6', loadout: i === 0 ? 'capLead' : 'cap', skill: 0.6, callsign: squadCallsign(46 + (i >> 1), (i % 2) + 1)
        });
      }
      for (i = 0; i < 2; i++) {
        var b = spawnEnemy(w, {
          ac: 'boulder', x: -4000 + i * 8000, y: 6000, z: 42000, fwd: M3.V(0, 0, -1), speed: 250,
          special: 'vsr', loadout: { B: 'vsr' }, skill: 0.3, callsign: squadCallsign(49, i + 1)
        });
        b.route = Route.plan([
          { do: 'loiter', a: M3.V(-6000 + i * 8000, 0, 40000), b: M3.V(-1000 + i * 8000, 0, 43000), alt: 5500,
            until: function (a, ww) { return ww.time > 360; } },
          { do: 'strike', weapon: 'vsr', pick: 'nearest', rangeK: 0.8, alt: 3600, shots: 1, timeout: 200 },
          { do: 'egress', wp: M3.V(-40000, 0, 62000), alt: 6000 }
        ]);
        b.bigTarget = true;
      }

      /* 援军 A（西）：4 玄武岩（1 带火山灰）+ 1 磁石，来保中枢。援军 B（东）：2 巨砾，邓氏鱼压上 */
      Wave.plan(w, [
        {
          key: 'A',
          when: function (ww) { return liveCount(ww.sams) === 0 || !ww.quartz.alive || ww.time > 200; },
          spec: function (ww) {
            var us = [];
            for (var k = 0; k < 4; k++) us.push({ ac: 'basalt', special: 'dl4', loadout: k === 0 ? 'lance' : 'cap', skill: k === 0 ? 0.7 : 0.62, y: 7500 });
            us.push({
              ac: 'lodestone', special: 'vsc', skill: 0.5, y: 8000, speed: 300, callsign: downstreamCallsign(66),
              route: jammerRoute({ wp: M3.V(-3000, 0, 30000), hold: M3.V(4000, 0, 33000), alt: 8000, msg: T('missions.m14.r.jam') })
            });
            return { from: 'W', units: us, out: 3000, spacing: 1100, squad: 52, along: alongTo(ww, 'W', 0, 30000) };
          },
          onRelease: function (ww) { say(ww, CALLSIGN.awacs, 'cmd', 'waveA', 1.0); }
        },
        {
          key: 'B',
          when: function (ww) { return !ww.cmd.alive || ww.cmd.hp < ww.cmd.maxHp * 0.3 || ww.time > 540; },
          spec: function (ww) {
            return { from: 'E', n: 2, ac: 'boulder', special: 'vsr', loadout: { B: 'vsr' }, skill: 0.3, alt: 4500, speed: 250, out: 3000,
              along: alongTo(ww, 'E', 0, 14000), spacing: 1500, squad: 56 };
          },
          onRelease: function (ww, units) {
            for (var u = 0; u < units.length; u++) {
              units[u].bigTarget = true;
              units[u].route = Route.plan([
                { do: 'strike', weapon: 'vsr', pick: 'nearest', rangeK: 0.8, alt: 3600, shots: 1, timeout: 240 },
                { do: 'egress', wp: M3.V(-62000, 0, 40000), alt: 6000 }
              ]);
            }
            say(ww, CALLSIGN.awacs, 'cmd', 'waveB', 1.0);
          }
        }
      ]);

      w.objective = T('missions.m14.hud.outer');
      w.objectiveSub = '';
      w.dangerAltitude = 1500;
      Phase.set(w, 'outer');
    },

    tick: function (w, dt) {
      var p = w.player, sx = CALLSIGN.awacs, i;
      Wave.tick(w);
      Mission.radarTick(w, { emitters: [{ model: 'sam', range: 35000 }, { ac: 'quartz', range: 90000 }] });

      Phase.once(w, 'open', w.time > 4, function () { say(w, sx, 'cmd', 'open', 1.2); say(w, sx, 'cmd', 'open2', 1.0); });
      if (!w.flags.quartzDown && !w.quartz.alive) { w.flags.quartzDown = true; say(w, sx, 'cmd', 'quartzDown', 1.0); }
      var sl = liveCount(w.sams);
      if (sl < (w.flags.samN === undefined ? 2 : w.flags.samN)) { w.flags.samN = sl; say(w, sx, 'cmd', sl ? 'sam1' : 'sam0', 1.0); }
      Phase.once(w, 'toCmd', Phase.is(w, 'outer') && ((sl === 0 && !w.quartz.alive) || w.time > 240), function () {
        Phase.set(w, 'cmd');
        w.objective = T('missions.m14.hud.cmd');
        w.radio.raw({ who: sx, cls: 'cmd', tx: T('missions.m14.r.cmdAt') + brg(w, p.pos, w.cmd.pos) + T('missions.m14.r.cmdAt2'), gap: 1.0 });
      });
      /* 指挥中枢摧毁：下游各自为战 —— 所有下游舰艇不再按编队站位，一起扑向友军旗舰 */
      if (!w.cmd.alive && !w.flags.cmdDown) {
        w.flags.cmdDown = true;
        Phase.set(w, 'last');
        w.objective = T('missions.m14.hud.last');
        say(w, sx, 'cmd', 'cmdDown', 1.2);
        for (i = 0; i < w.foeShips.length; i++) {
          var s = w.foeShips[i];
          if (!s.alive) continue;
          s.route = { wp: [{ x: w.flagship.pos.x, z: w.flagship.pos.z + 9000 }], speed: s === w.dunk ? 14 : 18 };
          s.wpIdx = 0; s.arrived = false;
        }
        for (i = 0; i < w.actors.length; i++) {
          var a = w.actors[i];
          if (a.team === 1 && a.alive && a.ai && !a.route) { a.ai.skill = Math.min(0.85, (a.ai.skill || 0.6) + 0.1); }
        }
      }
      if (!w.depot.alive && !w.flags.depotDown) { w.flags.depotDown = true; say(w, sx, 'cmd', 'depotDown', 1.0); }
      if (!w.dunk.alive && !w.flags.dunkDown) { w.flags.dunkDown = true; say(w, sx, 'cmd', 'dunkDown', 1.0); }
      var fh = w.flagship.alive ? w.flagship.hp / w.flagship.maxHp : 0;
      if (w.flagship.alive && fh < 0.5 && !w.flags.fh50) { w.flags.fh50 = true; w.radio.raw({ who: shipName(w.flagship), cls: 'ally', tx: T('missions.m14.r.fh50'), gap: 0.9 }); }
      if (w.flagship.alive && fh < 0.25 && !w.flags.fh25) { w.flags.fh25 = true; w.radio.raw({ who: shipName(w.flagship), cls: 'ally', tx: T('missions.m14.r.fh25'), gap: 0.9 }); }

      /* ---- 队友闲聊（小队长机）---- */
      Phase.once(w, 'bantAltairRoll', w.time > 14 && bantOK(w), function () { bantSay(w, 'ALTAIR', T('missions.m14.r.bantAltairRoll')); });
      Phase.once(w, 'bantCapellaHome', w.time > 45 && bantOK(w), function () { bantSay(w, 'CAPELLA', T('missions.m14.r.bantCapellaHome')); });
      Phase.once(w, 'bantArcturusJam', w.waves.A && Wave.alive(w, 'A') <= 3 && bantOK(w), function () { bantSay(w, 'ARCTURUS', T('missions.m14.r.bantArcturusJam')); });
      Phase.once(w, 'bantVegaCmd', Phase.is(w, 'cmd') && Phase.since(w) > 15 && bantOK(w), function () { bantSay(w, 'VEGA', T('missions.m14.r.bantVegaCmd')); });
      Phase.once(w, 'bantDenebLast', w.flags.cmdDown && Phase.since(w) > 12 && bantOK(w), function () { bantSay(w, 'DENEB', T('missions.m14.r.bantDenebLast')); });
      Phase.once(w, 'bantCapellaFlag', w.flags.fh50 && Phase.since(w) > 5 && bantOK(w), function () { bantSay(w, 'CAPELLA', T('missions.m14.r.bantCapellaFlag')); });

      w.objectiveSub = T('missions.m14.hud.sub1') + (w.cmd.alive ? Math.round(w.cmd.hp / w.cmd.maxHp * 100) + '%' : T('missions.m14.hud.done')) +
        T('missions.m14.hud.sub2') + (w.depot.alive ? Math.round(w.depot.hp / w.depot.maxHp * 100) + '%' : T('missions.m14.hud.done')) +
        T('missions.m14.hud.sub3') + (w.dunk.alive ? Math.round(w.dunk.hp / w.dunk.maxHp * 100) + '%' : T('missions.m14.hud.done')) +
        T('missions.m14.hud.sub4') + Math.round(fh * 100) + '%';
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) { a.ai.retreating = true; }
      }
    },

    win: function (w) {
      if (w.cmd.alive || w.depot.alive || w.dunk.alive || !Wave.cleared(w)) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: w.sq.ALTAIR.lead.label, cls: 'ally', tx: T('missions.m14.cheer.i0'), gap: 1.0 },
          { who: w.sq.VEGA.lead.label, cls: 'ally', tx: T('missions.m14.cheer.i1'), gap: 1.0 },
          { who: w.sq.CAPELLA.lead.label, cls: 'ally', tx: T('missions.m14.cheer.i2'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm14.cut');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      if (!w.flagship.alive) return Mission.fail(w, 'm14.flagshipLost');
      return false;
    }
  });
})();
