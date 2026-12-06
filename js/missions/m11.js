/* ============================================================
   任务 11 · 舷对舷（第三幕 · 交易与休战）

   下游的武库舰房角石（312 个垂发井，三段）是为"一次齐射"造的。
   上游算过：在它齐射之前找到它，它就是三百个可爆点。

   节奏（12 min 内部倒计时，不用引擎的 timeLimit —— 要自己写"齐射"的失败原因）
     找船   石英在 12 km 外为他们看海面；打瞎它，武库舰就只能靠自己的雷达
     压制   援军 A 从西侧边界外来的三叶虫冲友军舰队；垂发段一段一段点，
            房角石一旦被打疼就提前开火
     保船   援军 B 从东南边界外来的玄武岩 + 磁石，去保武库舰
   整备：座头鲸「晴空号」（战区后沿）。
   ============================================================ */
(function () {
  var COUNT = 720;                     // 倒计时（秒）
  var FLAG_MARKS = [0.75, 0.5, 0.25];

  /* 队友闲聊：同一关两句之间至少隔 20 s；说话人不在了就不说 */
  function bantOK(w) { return w.time - (w.flags.bantAt === undefined ? -99 : w.flags.bantAt) >= 20; }
  function bantSay(w, word, tx, gap) {
    var l = w.sq[word] && w.sq[word].lead;
    if (!l || !l.alive) return;
    w.flags.bantAt = w.time;
    w.radio.raw({ who: l.label, cls: 'ally', tx: tx, gap: gap === undefined ? 1.6 : gap });
  }

  function say(w, who, cls, key, gap) {
    w.radio.raw({ who: who, cls: cls, tx: T('missions.m11.r.' + key), gap: gap === undefined ? 1.0 : gap });
  }
  function liveOf(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }
  function clock(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
  function brg(w, from, to) {
    var deg = ((Math.atan2(to.x - from.x, to.z - from.z) * 180 / Math.PI + w.axis) % 360 + 360) % 360;
    return ('00' + deg.toFixed(0)).slice(-3);
  }
  function nearestFriendDist(w, p) {
    var d = Infinity;
    for (var i = 0; i < w.myFleet.length; i++) if (w.myFleet[i].alive) d = Math.min(d, M3.dist(w.myFleet[i].pos, p));
    return d;
  }
  /* 沿边界方向的偏移量：让从 from 方向边界外刷出的单位对着 (x, z) 这一点 */
  function alongTo(w, from, x, z) {
    var dir = compassDir(w, from), ar = w.arenaDef;
    return (x - ar.cx) * (-dir.z) + (z - ar.cz) * dir.x;
  }
  function muzzleBlast(w, t) {
    for (var i = 0; i < 22; i++) {
      var d = M3.norm(M3.V(M3.rnd(-1, 1), M3.rnd(0.2, 1), M3.rnd(-1, 1)));
      Ent.spawnParticle(w.particles, M3.add(t.pos, M3.V(M3.rnd(-40, 40), 12, M3.rnd(-60, 60))), M3.mul(d, M3.rnd(20, 70)),
        M3.rnd(1.2, 2.6), M3.rnd(6, 14), (i % 3) ? '#ffb24a' : '#fff2cc', { grow: true, drag: 0.9, grav: 0.1 });
    }
  }

  Registry.mission({
    order: 110,
    id: 'm11',
    no: 'OPERATION 11',
    name: T('missions.m11.name'),
    en: 'BROADSIDE',
    loc: T('missions.m11.loc'),
    geo: { lat: 12.35, lon: 134.65 },
    date: '2078.04.19 / 1650L',
    altStart: 4000,
    speedStart: 320,
    axis: 170,                 // 世界 +z 的真方位（°）；世界 +x 约等于罗盘西
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ ref: 'carrier', r: 2500, hold: 4, swap: true, reset: 'runway' }],
    time: { hour: 16.83 },

    prose: T('missions.m11.prose'),
    objectives: T.all('missions.m11.objectives'),
    threats: T.all('missions.m11.threats'),
    intel: T('missions.m11.intel'),
    map: [
      { x: 0, z: -26000, type: 'start', dir: 0, label: T('missions.m11.map.start') },
      { x: 6000, z: -31000, type: 'base', label: T('missions.m11.map.carrier') },
      { x: 0, z: -8000, type: 'base', label: T('missions.m11.map.fleet') },
      { x: -6000, z: 36000, type: 'enemy', label: T('missions.m11.map.arsenal') },
      { x: -12000, z: 38000, type: 'enemy', label: T('missions.m11.map.flag') },
      { x: -7000, z: 32000, type: 'site', label: T('missions.m11.map.quartz') },
    ],

    spawn: function (w) {
      var p = w.player, i, q, t;
      spawnCellField(w, { xs: [-20000, 20000], zs: [0, 30000] });
      p.pos = M3.V(0, 4000, -26000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 320;
      spawnWingman(w, 2, -200, 18, -300);
      spawnWingman(w, 3, 200, 18, -300);

      /* ---- 预警机与友军小队（航母侧三队）---- */
      w.sx = spawnAewc(w, {
        ac: 'pelican', team: 0, label: CALLSIGN.awacs,
        x: 6000, y: 9000, z: -33000,
        a: M3.V(14000, 0, -33000), b: M3.V(-4000, 0, -31000)
      });
      w.sq = {
        ALTAIR: spawnAlliedSquad(w, { word: 'ALTAIR', x: -5000, y: 4200, z: -23000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        VEGA: spawnAlliedSquad(w, { word: 'VEGA', x: 5000, y: 4600, z: -23000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        DENEB: spawnAlliedSquad(w, { word: 'DENEB', x: 0, y: 3800, z: -20000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 })
      };

      /* ---- 友军舰队：晴空号在后沿（整备点）；旗舰抹香鲸居中，虎鲸在前翼，海豚在后翼 ---- */
      w.carrier = spawnShip(w, {
        model: 'humpback', team: 0, callsign: NAVAL_NAMED.humpback,
        x: 6000, z: -31000, hp: 2600, weapon: 'ss6', fireCd: 8, ref: 'carrier'
      });
      var mine = [
        { model: 'spermwhale', cs: NAVAL_NAMED.spermwhale, x: 0, z: -8000, hp: 1500, cd: 3, flag: true },
        { model: 'orca', x: -4500, z: -5500, hp: 900, cd: 5 },
        { model: 'dolphin', x: 4500, z: -5500, hp: 520, cd: 8 }
      ];
      w.myFleet = [];
      for (i = 0; i < mine.length; i++) {
        q = mine[i];
        t = spawnShip(w, {
          model: q.model, callsign: q.cs, team: 0, x: q.x, z: q.z, hp: q.hp, weapon: 'ss6', fireCd: q.cd,
          route: { wp: [{ x: q.x, z: q.z + 11000 }], speed: 13 }
        });
        if (q.flag) w.flagship = t;
        w.myFleet.push(t);
      }

      /* ---- 下游舰队：武库舰在最后，邓氏鱼在左后，菊石、三叶虫在前遮护 ---- */
      var foe = [
        { model: 'cameroceras', cs: NAVAL_NAMED.cameroceras2, x: -6000, z: 36000, hp: 900, sam: 'dl9', k: 0.15, arsenal: true, wp: [{ x: -6000, z: 30000 }], sp: 6 },
        { model: 'dunkleosteus', cs: NAVAL_NAMED.dunkCmd, x: -13000, z: 38000, hp: 1050, sam: 'dl9', k: 0.4, wp: [{ x: -13000, z: 31000 }], sp: 6 },
        { model: 'ammonite', x: 1000, z: 30000, hp: 420, sam: 'dl9', k: 1, wp: [{ x: 1000, z: 17000 }], sp: 11 },
        { model: 'ammonite', x: -6000, z: 28500, hp: 420, sam: 'dl9', k: 1, wp: [{ x: -6000, z: 15500 }], sp: 11 },
        { model: 'ammonite', x: -13000, z: 30000, hp: 420, sam: 'dl9', k: 1, wp: [{ x: -13000, z: 17000 }], sp: 11 },
        { model: 'trilobite', x: 5500, z: 25000, hp: 120, k: 1, wp: [{ x: 5500, z: 13000 }], sp: 14 },
        { model: 'trilobite', x: -2000, z: 24000, hp: 120, k: 1, wp: [{ x: -2000, z: 12000 }], sp: 14 },
        { model: 'trilobite', x: -9500, z: 24000, hp: 120, k: 1, wp: [{ x: -9500, z: 12000 }], sp: 14 },
        { model: 'trilobite', x: -17000, z: 26000, hp: 120, k: 1, wp: [{ x: -17000, z: 14000 }], sp: 14 }
      ];
      w.fleet = [];
      for (i = 0; i < foe.length; i++) {
        q = foe[i];
        t = spawnShip(w, {
          model: q.model, callsign: q.cs, team: 1, x: q.x, z: q.z, hp: q.hp, weapon: q.sam || null, fireCd: 6,
          ssmK: q.k, ssmStagger: 30, route: { wp: q.wp, speed: q.sp }
        });
        if (q.arsenal) w.arsenal = t;
        t.orders = { surface: { target: w.flagship, mode: 'prefer', weight: 2 } };
        w.fleet.push(t);
      }
      /* 垂发三段（前 / 中 / 后）：按舰体血量一段一段打哑，见 tick */
      w.segs = [];
      for (i = 0; i < w.arsenal.turrets.length; i++) {
        var tu = w.arsenal.turrets[i];
        if (tu.gun.kind === 'launcher' && !tu.gun.cued) w.segs.push(tu);
      }
      w.segDone = 0;

      /* ---- 下游空中：砂岩 ×4（2 护航 + 2 攻击）、石英、待命的两架巨砾 ---- */
      for (i = 0; i < 4; i++) {
        var striker = i >= 2;
        var e = spawnEnemy(w, {
          ac: 'sandstone', x: -14000 + i * 5000, y: striker ? 3200 : 5500, z: 27000 + (i % 2) * 2500,
          fwd: M3.V(0, 0, -1), special: striker ? 'vgt' : 'vbn', loadout: striker ? 'strike' : 'escort',
          skill: 0.58, callsign: squadCallsign(40 + i, 1)
        });
        if (striker) e.striker = true;
      }
      w.quartz = spawnAewc(w, {
        ac: 'quartz', team: 1, label: T('missions.m11.callsign.quartz'),
        x: -7000, y: 10000, z: 31000, a: M3.V(1000, 0, 31000), b: M3.V(-15000, 0, 33000)
      });
      w.boulders = [];
      for (i = 0; i < 2; i++) {
        var b = spawnEnemy(w, {
          ac: 'boulder', x: -11000 + i * 8000, y: 5000, z: 33000,
          fwd: M3.V(0, 0, -1), speed: 250, special: 'vsr', loadout: { B: 'vsr' },
          skill: 0.3, callsign: squadCallsign(46, i + 1)
        });
        b.route = Route.plan([
          { do: 'loiter', a: M3.V(-14000 + i * 8000, 0, 30000), b: M3.V(-6000 + i * 8000, 0, 33000), alt: 4500, time: 240 },
          { do: 'strike', weapon: 'vsr', pick: 'nearest', rangeK: 0.8, alt: 3600, shots: 1, timeout: 160 },
          { do: 'egress', wp: M3.V(-40000, 0, 60000), alt: 6000 }
        ]);
        b.bigTarget = true;
        w.boulders.push(b);
      }

      /* ---- 援军 B（东南）：4 玄武岩（1 带火山灰）+ 2 磁石。触发：武库舰被打到 70% 以下，或 7 min 兜底 ---- */
      var bUnits = [];
      for (i = 0; i < 4; i++) {
        bUnits.push({ ac: 'basalt', special: 'dl4', loadout: i === 0 ? 'lance' : 'cap', skill: i === 0 ? 0.7 : 0.62, y: 7500 });
      }
      for (i = 0; i < 2; i++) {
        bUnits.push({
          ac: 'lodestone', special: 'vsc', skill: 0.5, y: 8000, speed: 300,
          route: jammerRoute({ wp: M3.V(-16000 + i * 14000, 0, 28000), hold: M3.V(-20000 + i * 14000, 0, 33000), alt: 8000, msg: T('missions.m11.r.jam') })
        });
      }
      Wave.plan(w, [{
        key: 'A',
        when: function (ww) {
          var down = 0;
          for (var k = 0; k < ww.fleet.length; k++) {
            if (ww.fleet[k] === ww.arsenal || ww.fleet[k].model === 'dunkleosteus') continue;
            if (!ww.fleet[k].alive) down++;
          }
          return down >= 3 || ww.time > 240;
        },
        spec: function (ww) {
          var fx = ww.flagship.alive ? ww.flagship.pos.x : 0, fz = ww.flagship.alive ? ww.flagship.pos.z : 0;
          return { from: 'W', n: 4, ac: 'schist', special: 'vsr', loadout: 'strikeShip', skill: 0.6, alt: 2600, out: 3000,
            along: alongTo(ww, 'W', fx, fz + 2000), spacing: 1000, squad: 50 };
        },
        onRelease: function (ww, units) {
          for (var u = 0; u < units.length; u++) units[u].striker = true;
          say(ww, CALLSIGN.awacs, 'cmd', 'waveA', 1.0);
        }
      }, {
        key: 'B',
        when: function (ww) { return !ww.arsenal.alive || ww.arsenal.hp < ww.arsenal.maxHp * 0.7 || ww.time > 420; },
        spec: { from: 'SE', units: bUnits, squad: 52, out: 3000, spacing: 1100 },
        onRelease: function (ww) { say(ww, CALLSIGN.awacs, 'cmd', 'waveB', 1.0); }
      }]);

      w.salvoLeft = COUNT;
      w.objective = T('missions.m11.hud.find');
      w.objectiveSub = '';
      w.dangerAltitude = 1500;
      Phase.set(w, 'find');
    },

    tick: function (w, dt) {
      var i, ars = w.arsenal, p = w.player, fl = w.flagship, sx = CALLSIGN.awacs;
      Wave.tick(w);
      w.salvoLeft = Math.max(0, COUNT - w.time);

      /* 开场与接触 */
      Phase.once(w, 'open', w.time > 4, function () { say(w, sx, 'cmd', 'open', 1.2); say(w, sx, 'cmd', 'open2', 1.0); });
      if (ars.alive && !w.flags.sighted && M3.dist(p.pos, ars.pos) < 26000) {
        w.flags.sighted = true;
        w.radio.raw({ who: sx, cls: 'cmd', tx: T('missions.m11.r.sighted') + brg(w, p.pos, ars.pos) + T('missions.m11.r.sighted2'), gap: 1.2 });
      }
      if (!w.flags.quartzDown && !w.quartz.alive) { w.flags.quartzDown = true; say(w, sx, 'cmd', 'quartzDown', 1.0); }
      Phase.once(w, 'phaseSuppress', Phase.is(w, 'find') && (!w.quartz.alive || M3.dist(p.pos, ars.pos) < 22000 || w.time > 240), function () {
        Phase.set(w, 'suppress');
        w.objective = T('missions.m11.hud.sink');
      });

      var shipsLeft = 0;
      for (i = 0; i < w.fleet.length; i++) if (w.fleet[i].alive) shipsLeft++;

      /* ---- 武库舰：弹库、垂发段、提前齐射 ---- */
      if (ars.alive) {
        var frac = ars.hp / ars.maxHp, dMin = nearestFriendDist(w, ars.pos);
        var damaged = frac < 0.97;
        if (!w.flags.armed) {
          ars.salvoUntil = w.time + 4;                    // 没开火许可之前整舰压住垂发
          if (damaged || (w.quartz.alive && dMin < 18000) || dMin < 9000) {
            w.flags.armed = true;
            ars.salvoUntil = 0;
            if (fl.alive) { ars.route = { wp: [{ x: fl.pos.x, z: fl.pos.z + 12000 }], speed: 12 }; ars.wpIdx = 0; ars.arrived = false; }
            say(w, sx, 'cmd', damaged ? 'armedHit' : 'armed', 1.0);
          }
        }
        while (w.segDone < w.segs.length && frac < (w.segDone === 0 ? 0.67 : (w.segDone === 1 ? 0.34 : 0.1))) {
          w.segs[w.segDone].ammo = 0;
          muzzleBlast(w, ars);
          say(w, sx, 'cmd', 'seg' + w.segDone, 0.9);
          w.segDone++;
        }
      }

      /* ---- 友军旗舰与舰队 ---- */
      var ff = fl.alive ? Math.max(0, fl.hp) / fl.maxHp : 0;
      while (fl.alive && (w.flags.flagMark || 0) < FLAG_MARKS.length && ff < FLAG_MARKS[w.flags.flagMark || 0]) {
        var pct = Math.round(FLAG_MARKS[w.flags.flagMark || 0] * 100);
        w.flags.flagMark = (w.flags.flagMark || 0) + 1;
        w.radio.raw({ who: shipName(fl), cls: 'ally', tx: pct > 50 ? T('missions.m11.r.flag75') : (pct > 25 ? T('missions.m11.r.flag50') : T('missions.m11.r.flag25')), gap: 0.8 });
      }
      for (i = 0; i < w.myFleet.length; i++) {
        var ms = w.myFleet[i];
        if (!ms.alive && !ms._lost && ms !== fl) {
          ms._lost = true;
          w.radio.raw({ who: sx, cls: 'cmd', tx: shipName(ms) + T('missions.m11.r.shipLost'), gap: 0.9 });
        }
      }
      if (!w.flags.contact) {
        for (i = 0; i < w.fleet.length; i++) {
          if (w.fleet[i].alive && nearestFriendDist(w, w.fleet[i].pos) < 16000) { w.flags.contact = true; say(w, sx, 'cmd', 'contact', 1.0); break; }
        }
      }
      /* 倒计时节点 */
      var marks = [[420, 'c7'], [240, 'c4'], [120, 'c2'], [45, 'c45']];
      for (i = 0; i < marks.length; i++) {
        if (w.salvoLeft <= marks[i][0] && ars.alive && !w.flags['m' + marks[i][1]]) {
          w.flags['m' + marks[i][1]] = true;
          say(w, sx, 'cmd', marks[i][1], 1.0);
        }
      }
      /* 武库舰沉没 */
      if (!ars.alive && !w.flags.arsDown) { w.flags.arsDown = true; say(w, sx, 'cmd', 'arsDown', 1.0); }

      /* ---- 队友闲聊（小队长机）---- */
      Phase.once(w, 'bantAltairRoll', w.time > 14 && bantOK(w), function () { bantSay(w, 'ALTAIR', T('missions.m11.r.bantAltairRoll')); });
      Phase.once(w, 'bantDenebWing', w.time > 40 && bantOK(w), function () { bantSay(w, 'DENEB', T('missions.m11.r.bantDenebWing')); });
      Phase.once(w, 'bantVegaSteady', Phase.is(w, 'suppress') && Phase.since(w) > 12 && bantOK(w), function () { bantSay(w, 'VEGA', T('missions.m11.r.bantVegaSteady')); });
      Phase.once(w, 'bantAltairFlag', (w.flags.flagMark || 0) >= 1 && bantOK(w), function () { bantSay(w, 'ALTAIR', T('missions.m11.r.bantAltairFlag')); });
      Phase.once(w, 'bantDenebSeg', w.segDone >= 1 && bantOK(w), function () { bantSay(w, 'DENEB', T('missions.m11.r.bantDenebSeg')); });
      Phase.once(w, 'bantVegaWaveB', w.waves.B && Wave.alive(w, 'B') <= 3 && bantOK(w), function () { bantSay(w, 'VEGA', T('missions.m11.r.bantVegaWaveB')); });

      w.objectiveSub = T('missions.m11.hud.sub1') + clock(w.salvoLeft) + T('missions.m11.hud.sub2') +
        (ars.alive ? Math.round(ars.hp / ars.maxHp * 100) + '%' : T('missions.m11.hud.sunk')) +
        T('missions.m11.hud.sub3') + shipsLeft + T('missions.m11.hud.sub4') + Math.round(ff * 100) + '%';
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      if (w.arsenal.alive || !Wave.cleared(w)) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: w.sq.ALTAIR.lead.label, cls: 'ally', tx: T('missions.m11.cheer.i0'), gap: 1.0 },
          { who: w.sq.VEGA.lead.label, cls: 'ally', tx: T('missions.m11.cheer.i1'), gap: 1.0 },
          { who: w.sq.DENEB.lead.label, cls: 'ally', tx: T('missions.m11.cheer.i2'), gap: 1.0 },
          { who: CALLSIGN.awacs, cls: 'cmd', tx: T('missions.m11.cheer.sx'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm11.sunk');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      if (!w.flagship.alive) return Mission.fail(w, 'm11.flagshipLost');
      if (w.arsenal.alive && w.salvoLeft <= 0) return Mission.fail(w, 'm11.salvo');
      return false;
    }
  });
})();
