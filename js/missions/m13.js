/* ============================================================
   任务 13 · 报价（第三幕）

   护送一架重型运输机蝠鲼（J-6，不带武器，速度 250 m/s）穿过航道，降落在第 7 号控制平台。
   航道上布着两座高原中继（带武装）、两座芦苇、一座防空浮台；砂岩在低空巡逻；
   冬港的编队只在 12 km 外伴飞、不主动攻击 —— 直到玩家打他们，或蝠鲼被击落。

   蝠鲼按"关口"走：它在航线上的两个盘旋点等着，玩家把航道清到哪一段，它才飞过哪一段
     关口 1  两座高原中继都拆了（或 8 min 兜底）
     关口 2  防空浮台、芦苇都拆了、援军 A 打到 ≤ 1 架（或 10 min 兜底）
   降落：飞到控制平台上空（水平 < 1.2 km）即算降落（航线最后一个 call）；win 要求波次全灭。
   ============================================================ */
(function () {
  var HOLD1 = { x: 0, z: -14000 }, HOLD2 = { x: 0, z: 21000 }, PAD = { x: 3000, z: 46000 };
  var OFFSET = 12000;           // 冬港编队伴飞的横向距离

  /* 队友闲聊：同一关两句之间至少隔 20 s；说话人不在了就不说 */
  function bantOK(w) { return w.time - (w.flags.bantAt === undefined ? -99 : w.flags.bantAt) >= 20; }
  function bantSay(w, word, tx, gap) {
    var l = w.sq[word] && w.sq[word].lead;
    if (!l || !l.alive) return;
    w.flags.bantAt = w.time;
    w.radio.raw({ who: l.label, cls: 'ally', tx: tx, gap: gap === undefined ? 1.6 : gap });
  }

  function say(w, who, cls, key, gap) {
    w.radio.raw({ who: who, cls: cls, tx: T('missions.m13.r.' + key), gap: gap === undefined ? 1.0 : gap });
  }
  function liveCount(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }
  function alongTo(w, from, x, z) {
    var dir = compassDir(w, from), ar = w.arenaDef;
    return (x - ar.cx) * (-dir.z) + (z - ar.cz) * dir.x;
  }
  function relaysLeft(w) { return liveCount(w.relays); }
  function aaLeft(w) { return liveCount(w.aa); }
  function gate1(w) { return relaysLeft(w) === 0 || w.time > 480; }
  function gate2(w) { return w.flags.g1 && aaLeft(w) === 0 && (w.waves.A ? Wave.alive(w, 'A') <= 1 : false) || w.time > 600; }
  /* 巡逻 / 伴飞：旧式盘旋航线（wp ↔ exit 来回飞），解除后单位回到空战 AI */
  function patrol(a, p1, p2, alt) {
    a.route = { loiter: true, wp: M3.V(p1.x, 0, p1.z), exit: M3.V(p2.x, 0, p2.z), alt: alt, arrive: 2500 };
  }
  function unleash(a) {
    if (!a.route) return;
    a.route = null;
    a.behavior = 'pursue';
    if (a.ai) a.ai.cmd = 'pursue';
  }

  Registry.mission({
    order: 130,
    id: 'm13',
    no: 'OPERATION 13',
    name: T('missions.m13.name'),
    en: 'THE OFFER',
    loc: T('missions.m13.loc'),
    geo: { lat: 12.3, lon: 133.3 },
    date: '2078.04.24 / 1000L',
    altStart: 4000,
    speedStart: 320,
    axis: 160,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
    time: { hour: 10.0 },

    prose: T('missions.m13.prose'),
    objectives: T.all('missions.m13.objectives'),
    threats: T.all('missions.m13.threats'),
    intel: T('missions.m13.intel'),
    map: [
      { x: 0, z: -26000, type: 'start', dir: 0, label: T('missions.m13.map.start') },
      { x: 0, z: -33000, type: 'base', label: T('missions.m13.map.manta') },
      { x: -5200, z: 14000, type: 'relay', label: T('missions.m13.map.relay') },
      { x: 5200, z: 18000, type: 'relay', label: T('missions.m13.map.relay') },
      { x: -6500, z: 33000, type: 'sam', label: T('missions.m13.map.reed') },
      { x: 7000, z: 36000, type: 'sam', label: T('missions.m13.map.sam') },
      { x: 3000, z: 46000, type: 'base', label: T('missions.m13.map.pad') }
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
        x: 8000, y: 9000, z: -31500, a: M3.V(14000, 0, -31500), b: M3.V(-6000, 0, -30000)
      });
      w.sq = {
        ALTAIR: spawnAlliedSquad(w, { word: 'ALTAIR', x: -4000, y: 4200, z: -23000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        VEGA: spawnAlliedSquad(w, { word: 'VEGA', x: 5000, y: 4600, z: -22000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        DENEB: spawnAlliedSquad(w, { word: 'DENEB', x: 0, y: 3800, z: -19500, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 })
      };

      /* ---- 蝠鲼：护送目标，走关口式航线 ---- */
      var mt = spawnEnemy(w, {
        ac: 'manta', team: 0, x: 0, y: 650, z: -34000, fwd: M3.V(0, 0, 1), speed: 200,
        special: null, skill: 0.5, callsign: T('missions.m13.callsign.manta')
      });
      mt.label = T('missions.m13.callsign.manta');
      mt.bigTarget = true;
      if (mt.ai) mt.ai.role = 'support';
      mt.route = Route.plan([
        { do: 'goto', wp: M3.V(HOLD1.x, 0, HOLD1.z), alt: 600, arrive: 1500 },
        { do: 'loiter', a: M3.V(HOLD1.x, 0, HOLD1.z), b: M3.V(HOLD1.x - 2500, 0, HOLD1.z + 3000), alt: 600,
          until: function (a, ww) { return ww.flags.g1; } },
        { do: 'goto', wp: M3.V(HOLD2.x, 0, HOLD2.z), alt: 600, arrive: 1500 },
        { do: 'loiter', a: M3.V(HOLD2.x, 0, HOLD2.z), b: M3.V(HOLD2.x - 2500, 0, HOLD2.z + 3000), alt: 600,
          until: function (a, ww) { return ww.flags.g2; } },
        { do: 'goto', wp: M3.V(PAD.x, 0, PAD.z), alt: 560, arrive: 1200 },
        { do: 'call', fn: function (a, ww) { ww.flags.landed = true; } }
      ]);
      w.manta = mt;

      /* ---- 管理局的三块人：控制平台、航标、准绳、标杆（中立，不可击毁） ---- */
      w.pad = spawnTarget(w, {
        ttype: 'ground', model: 'station', label: T('missions.m13.pad'), team: 2,
        x: PAD.x, y: 0, z: PAD.z, hp: 5000, radius: 60, ground: true, value: 0
      });
      spawnPlatform(w, { platform: 'beacon', x: PAD.x - 4500, z: PAD.z - 2500 });
      spawnShip(w, { model: 'skori', team: 2, x: PAD.x + 6000, z: PAD.z - 1000 });
      spawnShip(w, { model: 'diklo', team: 2, x: PAD.x + 1500, z: PAD.z - 6500 });

      /* ---- 航道上的防御：中继两座，防空浮台一座，芦苇两座 ---- */
      w.relays = [];
      var rl = [{ x: -5200, z: 14000 }, { x: 5200, z: 18000 }];
      for (i = 0; i < rl.length; i++) {
        var r = spawnTarget(w, {
          ttype: 'air', model: 'relay', label: T('missions.m13.relay'),
          x: rl[i].x, y: 4000, z: rl[i].z, hp: 260, radius: 30, drift: 9, value: 250, big: true
        });
        r.vital = true;
        w.relays.push(r);
      }
      w.aa = [];
      w.aa.push(spawnTarget(w, {
        ttype: 'ground', model: 'sam', label: T('missions.m13.sam'),
        x: 7000, y: 0, z: 36000, hp: 90, radius: 5, ground: true, fireCd: M3.rnd(3, 8), weapon: 'dl9', value: 150
      }));
      w.aa.push(spawnPlatform(w, { platform: 'reed', team: 1, x: -6500, z: 33000 }));
      w.aa.push(spawnPlatform(w, { platform: 'reed', team: 1, x: 12000, z: 29000 }));

      /* ---- 低空巡逻：砂岩 ×4（BOX-14 / TUM-7），片岩 ×2。碰上人才放开手脚 ---- */
      w.pickets = [];
      for (i = 0; i < 6; i++) {
        var sand = i < 4;
        var e = spawnEnemy(w, {
          ac: sand ? 'sandstone' : 'schist',
          x: -9000 + i * 3800, y: sand ? 700 : 1200, z: 8000 + (i % 2) * 5000, fwd: M3.V(0, 0, -1), speed: 280,
          special: sand ? 'vgt' : 'dl6', loadout: sand ? 'strike' : 'cap', skill: 0.55 + 0.02 * i,
          callsign: squadCallsign(40 + (i < 4 ? 0 : 1), i < 4 ? i + 1 : i - 3)
        });
        if (sand) e.striker = true;
        patrol(e, { x: -12000 + i * 4200, z: 6000 + (i % 2) * 6000 }, { x: -2000 + i * 3800, z: 22000 + (i % 2) * 3000 }, sand ? 600 : 1100);
        w.pickets.push(e);
      }

      /* ---- 冬港 + 2 架片岩：12 km 外伴飞，观望 ---- */
      w.wp = spawnWinterport(w, { x: OFFSET, y: 4200, z: -6000, skill: 0.85 });
      w.watch = [w.wp];
      for (i = 0; i < 2; i++) {
        w.watch.push(spawnEnemy(w, {
          ac: 'schist', x: OFFSET + 1800 + i * 1500, y: 4000 + i * 400, z: -7000 - i * 1500, fwd: M3.V(0, 0, 1), speed: 300,
          special: 'dl6', loadout: 'cap', skill: 0.7, callsign: squadCallsign(44, i + 1)
        }));
      }
      for (i = 0; i < w.watch.length; i++) patrol(w.watch[i], { x: OFFSET, z: -6000 }, { x: OFFSET, z: -2000 }, 4200);

      /* ---- 援军 A（南边界外）：强硬派 4 架砂岩，不听冬港的，直扑蝠鲼。援军 B（东边界外）：6 片岩 + 1 磁石 ---- */
      Wave.plan(w, [
        {
          key: 'A',
          when: function (ww) { return relaysLeft(ww) <= 1 || liveCount(ww.pickets) <= 2 || ww.time > 270; },
          spec: function (ww) {
            return {
              from: 'S', n: 4, ac: 'sandstone', special: 'vgt', loadout: 'strike', skill: 0.62, alt: 2200, out: 3000,
              along: alongTo(ww, 'S', ww.manta.alive ? ww.manta.pos.x : 0, ww.manta.alive ? ww.manta.pos.z : 10000),
              spacing: 1000, squad: 50
            };
          },
          onRelease: function (ww, units) {
            for (var u = 0; u < units.length; u++) units[u].striker = true;
            say(ww, CALLSIGN.awacs, 'cmd', 'waveA', 1.0);
            say(ww, CALLSIGN.ace, 'enemy', 'wpWaveA', 1.0);
          }
        },
        {
          key: 'B',
          when: function (ww) { return !!ww.flags.g2; },
          spec: function (ww) {
            var us = [];
            for (var k = 0; k < 6; k++) us.push({ ac: 'schist', special: 'vsr', loadout: 'strikeShip', skill: 0.6, y: 2600, speed: 310 });
            us.push({
              ac: 'lodestone', special: 'vsc', skill: 0.5, y: 6500, speed: 300, callsign: downstreamCallsign(68),
              route: jammerRoute({ wp: M3.V(2000, 0, 33000), hold: M3.V(-3000, 0, 37000), alt: 7000, msg: T('missions.m13.r.jam') })
            });
            return {
              from: 'E', units: us, out: 3000, spacing: 1100, squad: 52,
              along: alongTo(ww, 'E', 2000, ww.manta.alive ? ww.manta.pos.z + 12000 : 30000)
            };
          },
          onRelease: function (ww) { say(ww, CALLSIGN.awacs, 'cmd', 'waveB', 1.0); }
        }
      ]);

      w.objective = T('missions.m13.hud.lane');
      w.objectiveSub = '';
      w.dangerAltitude = 1500;
      Phase.set(w, 'takeoff');
    },

    tick: function (w, dt) {
      var p = w.player, mt = w.manta, sx = CALLSIGN.awacs, i, a;
      Wave.tick(w);

      /* ---- 雷达：中继 / 防空浮台 / 芦苇按距离与高度看见玩家；蝠鲼又大又慢，航道上任何一座都看得见它 ---- */
      Mission.radarTick(w, { emitters: [{ model: 'relay', range: 60000 }, { model: 'sam', range: 30000 }, { model: 'reed', range: 35000 }] });
      if (mt.alive && !w.detected) {
        var shield = w.relays.concat(w.aa);
        for (i = 0; i < shield.length; i++) if (shield[i].alive && M3.dist(shield[i].pos, mt.pos) < 24000) { w.detected = true; break; }
      }

      /* ---- 关口 ---- */
      if (!w.flags.g1 && gate1(w)) {
        w.flags.g1 = true;
        Phase.set(w, 'approach');
        w.objective = T('missions.m13.hud.approach');
        say(w, sx, 'cmd', 'g1', 1.0);
      }
      if (!w.flags.g2 && gate2(w)) {
        w.flags.g2 = true;
        Phase.set(w, 'final');
        w.objective = T('missions.m13.hud.final');
        say(w, sx, 'cmd', 'g2', 1.0);
      }

      /* ---- 观望编队：伴飞在蝠鲼右侧 12 km，直到有人动手 ---- */
      if (!w.flags.wpFree) {
        var damaged = false;
        for (i = 0; i < w.watch.length; i++) if (w.watch[i].alive && w.watch[i].hp < w.watch[i].maxHp) damaged = true;
        if (damaged || !mt.alive) {
          w.flags.wpFree = true;
          for (i = 0; i < w.watch.length; i++) unleash(w.watch[i]);
          say(w, CALLSIGN.ace, 'enemy', damaged ? 'wpFree' : 'wpFree2', 1.0);
        } else {
          w.watchT = (w.watchT || 0) - dt;
          if (w.watchT <= 0) {
            w.watchT = 2;
            var mx = mt.alive ? mt.pos.x : 0, mz = mt.alive ? mt.pos.z : 0;
            for (i = 0; i < w.watch.length; i++) {
              a = w.watch[i];
              if (!a.alive || !a.route) continue;
              a.route.wp = M3.V(mx + OFFSET, 0, mz + 4500);
              a.route.exit = M3.V(mx + OFFSET, 0, mz - 3500);
            }
          }
        }
      }
      /* 冬港的话：只对 VESPER-1 一个人说 */
      if (!w.flags.wpFree) {
        Phase.once(w, 'wp1', w.time > 40, function () { say(w, CALLSIGN.ace, 'enemy', 'wp1', 1.2); say(w, CALLSIGN.ace, 'enemy', 'wp2', 1.0); });
        Phase.once(w, 'wp3', w.time > 200 && relaysLeft(w) < 2, function () { say(w, CALLSIGN.ace, 'enemy', 'wp3', 1.0); });
        Phase.once(w, 'wp4', !!w.flags.g2, function () { say(w, CALLSIGN.ace, 'enemy', 'wp4', 1.0); });
      }

      /* ---- 巡逻放手：玩家或蝠鲼进入 15 km，或者被打 ---- */
      for (i = 0; i < w.pickets.length; i++) {
        a = w.pickets[i];
        if (!a.alive || !a.route) continue;
        if (a.hp < a.maxHp || M3.dist(a.pos, p.pos) < 15000 || (mt.alive && M3.dist(a.pos, mt.pos) < 14000) || w.flags.g1) unleash(a);
      }

      /* ---- 友军 / 预警播报 ---- */
      Phase.once(w, 'open', w.time > 4, function () { say(w, sx, 'cmd', 'open', 1.2); say(w, sx, 'cmd', 'open2', 1.0); });
      Phase.once(w, 'mantaUp', w.time > 30, function () { say(w, sx, 'cmd', 'mantaUp', 1.0); });
      var rem = relaysLeft(w);
      if (rem < (w.flags.relayN === undefined ? 2 : w.flags.relayN)) {
        w.flags.relayN = rem;
        say(w, sx, 'cmd', rem === 1 ? 'relay1' : 'relay0', 1.0);
      }
      if (mt.alive) {
        var hf = mt.hp / mt.maxHp;
        if (hf < 0.7 && !w.flags.mh70) { w.flags.mh70 = true; say(w, sx, 'cmd', 'mh70', 0.9); }
        if (hf < 0.4 && !w.flags.mh40) { w.flags.mh40 = true; say(w, sx, 'cmd', 'mh40', 0.9); }
      }
      if (w.flags.landed && !w.flags.landSay) { w.flags.landSay = true; say(w, sx, 'cmd', 'landed', 1.0); }

      /* ---- 队友闲聊（小队长机）---- */
      Phase.once(w, 'bantAltairRoll', w.time > 14 && bantOK(w), function () { bantSay(w, 'ALTAIR', T('missions.m13.r.bantAltairRoll')); });
      Phase.once(w, 'bantDenebManta', w.time > 60 && bantOK(w), function () { bantSay(w, 'DENEB', T('missions.m13.r.bantDenebManta')); });
      Phase.once(w, 'bantVegaWatch', w.time > 90 && !w.flags.wpFree && bantOK(w), function () { bantSay(w, 'VEGA', T('missions.m13.r.bantVegaWatch')); });
      Phase.once(w, 'bantAltairRelay', relaysLeft(w) === 0 && bantOK(w), function () { bantSay(w, 'ALTAIR', T('missions.m13.r.bantAltairRelay')); });
      Phase.once(w, 'bantDenebWaveA', w.waves.A && Wave.alive(w, 'A') <= 2 && bantOK(w), function () { bantSay(w, 'DENEB', T('missions.m13.r.bantDenebWaveA')); });
      Phase.once(w, 'bantVegaFinal', w.flags.g2 && Phase.since(w) > 10 && bantOK(w), function () { bantSay(w, 'VEGA', T('missions.m13.r.bantVegaFinal')); });

      var d2 = mt.alive ? Math.max(0, Math.round(M3.dist(mt.pos, M3.V(PAD.x, 0, PAD.z)) / 1000)) : 0;
      w.objectiveSub = T('missions.m13.hud.sub1') + (mt.alive ? Math.round(mt.hp / mt.maxHp * 100) : 0) + T('missions.m13.hud.sub2') + rem +
        T('missions.m13.hud.sub3') + aaLeft(w) + T('missions.m13.hud.sub4') + d2 + ' km';
    },

    /* 探针（probe-playthrough）每 0.5 s 调一次：护送关要玩家跟着蝠鲼，不然玩家直飞出战区 */
    probeAssist: function (w) {
      if (!w.manta.alive || !w.player.alive) return;
      w.player.pos = M3.V(w.manta.pos.x, w.manta.pos.y + 300, w.manta.pos.z - 1500);
      w.player.fwd = M3.clone(w.manta.fwd);
      w.player.speed = Math.max(w.player.speed, 200);
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) { a.route = null; a.ai.retreating = true; }
      }
    },

    win: function (w) {
      if (!w.flags.landed || !Wave.cleared(w)) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: w.sq.ALTAIR.lead.label, cls: 'ally', tx: T('missions.m13.cheer.i0'), gap: 1.0 },
          { who: w.sq.VEGA.lead.label, cls: 'ally', tx: T('missions.m13.cheer.i1'), gap: 1.0 },
          { who: CALLSIGN.ace, cls: 'enemy', tx: T('missions.m13.cheer.wp'), gap: 1.2 }
        ];
      }
      return Mission.win(w, 'm13.landed');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      if (!w.manta.alive && !w.flags.landed) return Mission.fail(w, 'm13.mantaLost');
      return false;
    }
  });
})();
