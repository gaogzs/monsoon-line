/* ============================================================
   任务 15 · 休战线（战役终章）

   休战倒计时 14 分钟（任务内计时器，不用引擎 timeLimit：归零是胜利，不是失败）。
   守住第 7 号控制平台与管理局的船（航标 / 准绳 / 标杆，都放在 team 0，这样越线者才会去打它们）。
     安静     0–3 min   伴飞与巡逻，SEXTANT 报"一切正常"；潮线（中立）巡逻
     第一批   南       4 砂岩直扑管理局船只
     第二批   东       6 片岩 + 磁石；两座高原中继（在强硬派手里，敌对）同时放开火力
     第三批   西       干井（只飞在对面，不开火）+ 4 玄武岩（2 带火山灰）
     冬港     倒计时 60 s 出现，自行关发动机滑向海面（不计击毁），说最后一句
   失败（剧情）：控制平台或管理局船只被毁；玩家先对干井 / 冬港开火。
   结尾：休战不是和平。下游频道里有一个陌生的声音。
   ============================================================ */
(function () {
  var COUNT = 840;                         // 14 min
  var PLAT = { x: 0, z: 12000 };

  /* 队友闲聊：同一关两句之间至少隔 20 s；说话人不在了就不说 */
  function bantOK(w) { return w.time - (w.flags.bantAt === undefined ? -99 : w.flags.bantAt) >= 20; }
  function bantSay(w, word, tx, gap) {
    var l = w.sq[word] && w.sq[word].lead;
    if (!l || !l.alive) return;
    w.flags.bantAt = w.time;
    w.radio.raw({ who: l.label, cls: 'ally', tx: tx, gap: gap === undefined ? 1.6 : gap });
  }

  function say(w, who, cls, key, gap) {
    w.radio.raw({ who: who, cls: cls, tx: T('missions.m15.r.' + key), gap: gap === undefined ? 1.0 : gap });
  }
  function liveCount(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }
  function clock(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
  function alongTo(w, from, x, z) {
    var dir = compassDir(w, from), ar = w.arenaDef;
    return (x - ar.cx) * (-dir.z) + (z - ar.cz) * dir.x;
  }
  function patrol(a, p1, p2, alt) {
    a.route = { loiter: true, wp: M3.V(p1.x, 0, p1.z), exit: M3.V(p2.x, 0, p2.z), alt: alt, arrive: 2500 };
  }
  function assets(w) { return [w.plat].concat(w.auth); }

  Registry.mission({
    order: 150,
    id: 'm15',
    no: 'OPERATION 15',
    name: T('missions.m15.name'),
    en: 'HOLD THE LINE',
    loc: T('missions.m15.loc'),
    geo: { lat: 11.9, lon: 133.9 },
    date: '2078.04.30 / 0600L',
    altStart: 4000,
    speedStart: 320,
    axis: 180,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [
      { edge: '-z', hold: 6, swap: true, reset: 'inward' },
      { ref: 'bw', r: 2600, hold: 6, swap: true },
      { ref: 'sh', r: 2600, hold: 6, swap: true }
    ],
    time: { hour: 6.0 },

    prose: T('missions.m15.prose'),
    objectives: T.all('missions.m15.objectives'),
    threats: T.all('missions.m15.threats'),
    intel: T('missions.m15.intel'),
    map: [
      { x: 0, z: -26000, type: 'start', dir: 0, label: T('missions.m15.map.start') },
      { x: 0, z: 12000, type: 'base', label: T('missions.m15.map.plat') },
      { x: -16000, z: -18000, type: 'base', label: T('missions.m15.map.bw') },
      { x: 16000, z: -18000, type: 'base', label: T('missions.m15.map.sh') },
      { x: 20000, z: 24000, type: 'relay', label: T('missions.m15.map.relay') },
      { x: -20000, z: 6000, type: 'relay', label: T('missions.m15.map.relay') }
    ],

    spawn: function (w) {
      var p = w.player, i;
      spawnCellField(w, { xs: [-20000, 20000], zs: [0, 30000] });
      p.pos = M3.V(0, 4000, -26000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 320;
      spawnWingman(w, 2, -200, 18, -300);
      spawnWingman(w, 3, 200, 18, -300);

      w.sx = spawnAewc(w, {
        ac: 'pelican', team: 0, label: CALLSIGN.awacs,
        x: 8000, y: 9000, z: -33000, a: M3.V(14000, 0, -33000), b: M3.V(-6000, 0, -31000)
      });
      /* 友军：航母侧三队 + 基地侧全员（基地侧单机，不带僚机） */
      w.sq = {
        ALTAIR: spawnAlliedSquad(w, { word: 'ALTAIR', x: -5000, y: 4200, z: -23000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        VEGA: spawnAlliedSquad(w, { word: 'VEGA', x: 5000, y: 4600, z: -22000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        DENEB: spawnAlliedSquad(w, { word: 'DENEB', x: 0, y: 3800, z: -19500, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        CAPELLA: spawnAlliedSquad(w, { word: 'CAPELLA', x: -10000, y: 5200, z: -21000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.64, drones: 0 }),
        RIGEL: spawnAlliedSquad(w, { word: 'RIGEL', x: 10000, y: 2800, z: -21000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.64, drones: 0 }),
        ARCTURUS: spawnAlliedSquad(w, { word: 'ARCTURUS', x: -14000, y: 5000, z: -19000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.64, drones: 0 }),
        ANTARES: spawnAlliedSquad(w, { word: 'ANTARES', x: 14000, y: 4400, z: -19000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.64, drones: 0 })
      };
      spawnPlatform(w, { platform: 'breakwater', team: 0, x: -16000, z: -18000, ref: 'bw' });
      spawnPlatform(w, { platform: 'shoal', team: 0, x: 16000, z: -18000, ref: 'sh' });

      /* 第 7 号控制平台与管理局的三块人：team 0（友方资产），越线者才会去打 */
      w.plat = spawnTarget(w, {
        ttype: 'ground', model: 'station', label: T('missions.m15.plat'), team: 0,
        x: PLAT.x, y: 0, z: PLAT.z, hp: 3600, radius: 60, ground: true, value: 0
      });
      w.auth = [
        spawnPlatform(w, { platform: 'beacon', team: 0, x: PLAT.x - 4500, z: PLAT.z - 3000, hp: 900 }),
        spawnShip(w, { model: 'skori', team: 0, x: PLAT.x + 6500, z: PLAT.z - 1500, hp: 700 }),
        spawnShip(w, { model: 'diklo', team: 0, x: PLAT.x - 1500, z: PLAT.z + 6500, hp: 700 })
      ];
      for (i = 0; i < w.auth.length; i++) w.auth[i].friendlyAsset = true;
      w.plat.friendlyAsset = true;

      /* 潮线：分水群岛国的中立巡逻（没有空军，只有这一架） */
      var tl = spawnEnemy(w, {
        ac: 'tideline', team: 2, x: 8000, y: 1500, z: 8000, fwd: M3.V(0, 0, 1), speed: 220,
        special: null, skill: 0.4, callsign: T('missions.m15.callsign.tideline')
      });
      patrol(tl, { x: 12000, z: 2000 }, { x: -12000, z: 22000 }, 1500);

      /* 两座高原中继在强硬派手里（敌对）：开场压住火力，第二批到时放开 */
      w.relays = [];
      var rl = [{ x: 20000, z: 24000 }, { x: -20000, z: 6000 }];
      for (i = 0; i < rl.length; i++) {
        var r = spawnTarget(w, {
          ttype: 'air', model: 'relay', label: T('missions.m15.relay'),
          x: rl[i].x, y: 4000, z: rl[i].z, hp: 260, radius: 30, drift: 9, value: 250, big: true
        });
        r.vital = true;
        r.fireCd = 1e9;
        w.relays.push(r);
      }

      w.objective = T('missions.m15.hud.quiet');
      w.objectiveSub = '';
      w.dangerAltitude = 1500;
      Phase.set(w, 'quiet');

      Wave.plan(w, [
        {
          key: 'A',
          when: function (ww) { return ww.time >= 180; },
          spec: function (ww) {
            return { from: 'S', n: 4, ac: 'sandstone', special: 'vgt', loadout: 'strike', skill: 0.6, alt: 2200, out: 3000,
              along: alongTo(ww, 'S', PLAT.x, PLAT.z), spacing: 1000, squad: 40, behavior: 'pursue' };
          },
          onRelease: function (ww, units) {
            for (var u = 0; u < units.length; u++) units[u].striker = true;
            Phase.set(ww, 'one');
            ww.objective = T('missions.m15.hud.one');
            say(ww, CALLSIGN.awacs, 'cmd', 'waveA', 1.0);
          }
        },
        {
          key: 'B',
          when: function (ww) { return (ww.waves.A && Wave.alive(ww, 'A') <= 1) || ww.time >= 360; },
          spec: function (ww) {
            var us = [];
            for (var k = 0; k < 6; k++) us.push({ ac: 'schist', special: 'vsr', loadout: 'strikeShip', skill: 0.6, y: 2600, speed: 310 });
            us.push({
              ac: 'lodestone', special: 'vsc', skill: 0.5, y: 7500, speed: 300, callsign: downstreamCallsign(68),
              route: jammerRoute({ wp: M3.V(8000, 0, 22000), hold: M3.V(14000, 0, 26000), alt: 7500, msg: T('missions.m15.r.jam') })
            });
            return { from: 'E', units: us, out: 3000, spacing: 1100, squad: 44, along: alongTo(ww, 'E', PLAT.x, PLAT.z + 3000) };
          },
          onRelease: function (ww) {
            Phase.set(ww, 'two');
            ww.objective = T('missions.m15.hud.two');
            for (var k = 0; k < ww.relays.length; k++) ww.relays[k].fireCd = 0;
            say(ww, CALLSIGN.awacs, 'cmd', 'waveB', 1.0);
          }
        },
        {
          key: 'C',
          when: function (ww) { return (ww.waves.B && Wave.alive(ww, 'B') <= 2) || ww.time >= 540; },
          spec: function (ww) {
            var us = [];
            for (var k = 0; k < 4; k++) us.push({ ac: 'basalt', special: 'dl4', loadout: k < 2 ? 'lance' : 'cap', skill: 0.66, y: 7000, speed: 320 });
            return { from: 'W', units: us, out: 3000, spacing: 1100, squad: 48, along: alongTo(ww, 'W', PLAT.x, PLAT.z) };
          },
          onRelease: function (ww) {
            Phase.set(ww, 'three');
            ww.objective = T('missions.m15.hud.three');
            /* 干井：同一批从西侧进场，但不开火，只飞在平台对面 */
            var edge = edgePoint(ww, compassDir(ww, 'W'), 3000, alongTo(ww, 'W', PLAT.x, PLAT.z) - 2500);
            var dw = spawnEnemy(ww, {
              ac: 'basalt', x: edge.x, y: 6500, z: edge.z, fwd: M3.norm(M3.V(PLAT.x - edge.x, 0, PLAT.z - edge.z)), speed: 300,
              special: 'dl4', loadout: 'lead', skill: 0.85, callsign: T('missions.m15.callsign.drywell')
            });
            dw.label = T('missions.m15.callsign.drywell');
            dw.isAce = true; dw.bigTarget = true;
            dw.behavior = 'recon';
            patrol(dw, { x: PLAT.x + 11000, z: PLAT.z + 6000 }, { x: PLAT.x + 11000, z: PLAT.z - 6000 }, 6500);
            ww.dry = dw;
            say(ww, CALLSIGN.awacs, 'cmd', 'waveC', 1.0);
          }
        }
      ]);
    },

    tick: function (w, dt) {
      var p = w.player, sx = CALLSIGN.awacs, i;
      Wave.tick(w);
      w.truceLeft = Math.max(0, COUNT - w.time);
      Mission.radarTick(w, { emitters: [{ model: 'relay', range: 60000 }] });

      Phase.once(w, 'open', w.time > 4, function () { say(w, sx, 'cmd', 'open', 1.2); say(w, sx, 'cmd', 'open2', 1.0); });
      Phase.once(w, 'allOk', w.time > 90, function () { say(w, sx, 'cmd', 'allOk', 1.0); });
      var marks = [[600, 'c10'], [300, 'c5'], [120, 'c2']];
      for (i = 0; i < marks.length; i++) Phase.once(w, 'm' + marks[i][1], w.truceLeft <= marks[i][0], function (k) { return function () { say(w, sx, 'cmd', k, 1.0); }; }(marks[i][1]));

      /* 干井：飞在对面，话说得很慢；你打他，就是你先开火 */
      if (w.dry && w.dry.alive) {
        if (!w.flags.dry1 && M3.dist(w.dry.pos, p.pos) < 22000) { w.flags.dry1 = true; say(w, 'DRYWELL', 'enemy', 'dry1', 1.6); }
        if (!w.flags.dry2 && w.truceLeft < 300) { w.flags.dry2 = true; say(w, 'DRYWELL', 'enemy', 'dry2', 1.6); }
        /* 他的对手 Wave C 的玄武岩会一起进来；他自己不管 */
      }
      /* 冬港：倒计时 60 s 出现，关掉发动机，滑向海面 */
      if (!w.flags.wpIn && w.truceLeft <= 60) {
        w.flags.wpIn = true;
        var wp = spawnWinterport(w, { x: p.pos.x + 4500, y: 3200, z: p.pos.z + 6500, skill: 0.9 });
        wp.fwd = M3.norm(M3.V(0, -0.05, 1));
        wp.speed = 230;
        wp.ai = null;                       // 摘掉 AI：只剩物理，不再受控
        wp.throttle = 0; wp.ab = false;
        wp.winterGlide = true;
        w.wpPort = wp;
        say(w, CALLSIGN.ace, 'enemy', 'wp1', 1.8);
        say(w, CALLSIGN.ace, 'enemy', 'wp2', 1.8);
        say(w, CALLSIGN.ace, 'enemy', 'wp3', 1.2);
      }
      var wpa = w.wpPort;
      if (wpa && wpa.alive) {
        wpa.throttle = 0; wpa.ab = false;
        wpa.hp = wpa.maxHp;                  // 不计击毁：无敌，直到入海
        if (wpa.ctrl) { wpa.ctrl.pitch = -0.12; wpa.ctrl.roll = 0; wpa.ctrl.yaw = 0; }
        if (wpa.pos.y < 60) { wpa.alive = false; wpa.escaped = true; w.flags.wpGone = true; }
      }

      /* 管理局资产血量播报 */
      for (i = 0; i < assets(w).length; i++) {
        var as = assets(w)[i];
        if (as.alive && as.hp < as.maxHp * 0.6 && !as._warn) { as._warn = true; say(w, sx, 'cmd', 'assetHit', 1.0); }
      }

      /* ---- 队友闲聊（小队长机）---- */
      Phase.once(w, 'bantAltairRoll', w.time > 20 && bantOK(w), function () { bantSay(w, 'ALTAIR', T('missions.m15.r.bantAltairRoll')); });
      Phase.once(w, 'bantAntares', w.time > 120 && w.time < 175 && bantOK(w), function () { bantSay(w, 'ANTARES', T('missions.m15.r.bantAntares')); });
      Phase.once(w, 'bantCapella', w.truceLeft <= 200 && w.truceLeft > 70 && bantOK(w), function () { bantSay(w, 'CAPELLA', T('missions.m15.r.bantCapella')); });

      var pend = Wave.pending(w), foes = Wave.alive(w);
      w.objectiveSub = T('missions.m15.hud.sub1') + clock(w.truceLeft) + T('missions.m15.hud.sub2') + Math.round(w.plat.hp / w.plat.maxHp * 100) + '%' +
        T('missions.m15.hud.sub3') + liveCount(w.auth) + '/3' + T('missions.m15.hud.sub4') + foes + (pend ? '+' : '');
    },

    /* 探针每 0.5 s 调一次：守线关要玩家留在平台附近，不然直飞出战区 */
    probeAssist: function (w) {
      if (!w.player.alive) return;
      w.player.pos = M3.V(PLAT.x - 3000, 3500, PLAT.z - 8000);
      w.player.fwd = M3.V(0, 0, 1);
      w.player.speed = Math.max(w.player.speed, 250);
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) { a.route = null; a.ai.retreating = true; }
      }
    },

    win: function (w) {
      if (w.truceLeft > 0 || !Wave.cleared(w)) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: w.sq.ALTAIR.lead.label, cls: 'ally', tx: T('missions.m15.cheer.i0'), gap: 1.4 },
          { who: T('missions.m15.cheer.who'), cls: 'enemy', tx: T('missions.m15.cheer.stranger'), gap: 1.6 }
        ];
      }
      return Mission.win(w, 'm15.truce');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      var a = assets(w);
      for (var i = 0; i < a.length; i++) if (!a[i].alive) return Mission.fail(w, 'm15.assetLost');
      if (w.dry && w.dry.alive && w.dry.hp < w.dry.maxHp * 0.95) return Mission.fail(w, 'm15.firstShot');
      return false;
    }
  });
})();
