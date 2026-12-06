/* ============================================================
   任务 12 · 空盲（第三幕）

   下游的原则是"先让对手瞎掉，再打"。三架磁石在战区三个方向的中继点上压雷达；
   第 4 分钟起 SEXTANT 被一堵干扰墙切断，三分钟。
   玩家要在没有预警的情况下找到并拆掉干扰源，同时保住身后的前进基地。

   "预警机离线"的做法（引擎没有"屏蔽预警共享"开关，用现成的几处读数拼出来）：
     · SEXTANT 的 aewc 标志在窗口内置 false：updateAewc 不再通报、不再替玩家调度僚机，
       友军 AI 的态势记忆（ai/memory.js hasAewc）也读不到它；窗口过后复位
     · 每帧（tick 在 update 末尾）给玩家与友军写 suppressed：玩家的 HUD 目标框、雷达点、
       锁定、无线电都读它（Ent.jamState / jamLockOK），于是只剩近处的目标看得见；
       窗口内 0.65（约 8 km 外全看不到），窗口后随活着的磁石数递减，磁石全灭归零
   前进基地是 station（team 0）：被炸毁即败。
   ============================================================ */
(function () {
  var BLIND_FROM = 240, BLIND_TO = 420;     // 第 4–7 分钟

  /* 队友闲聊：同一关两句之间至少隔 20 s；说话人不在了就不说 */
  function bantOK(w) { return w.time - (w.flags.bantAt === undefined ? -99 : w.flags.bantAt) >= 20; }
  function bantSay(w, word, tx, gap) {
    var l = w.sq[word] && w.sq[word].lead;
    if (!l || !l.alive) return;
    w.flags.bantAt = w.time;
    w.radio.raw({ who: l.label, cls: 'ally', tx: tx, gap: gap === undefined ? 1.6 : gap });
  }

  function say(w, who, cls, key, gap) {
    w.radio.raw({ who: who, cls: cls, tx: T('missions.m12.r.' + key), gap: gap === undefined ? 1.0 : gap });
  }
  function brg(w, from, to) {
    var deg = ((Math.atan2(to.x - from.x, to.z - from.z) * 180 / Math.PI + w.axis) % 360 + 360) % 360;
    return ('00' + deg.toFixed(0)).slice(-3);
  }
  /* 罗盘偏移（E 东 / N 北，米）→ 世界坐标（以战区中心为原点） */
  function cp(w, e, n) {
    var ar = w.arenaDef, de = compassDir(w, 'E'), dn = compassDir(w, 'N');
    return { x: ar.cx + de.x * e + dn.x * n, z: ar.cz + de.z * e + dn.z * n };
  }
  function alongTo(w, from, x, z) {
    var dir = compassDir(w, from), ar = w.arenaDef;
    return (x - ar.cx) * (-dir.z) + (z - ar.cz) * dir.x;
  }
  function liveCount(list) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i].alive) n++; return n; }
  function clock(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
  function blind(w) { return w.time >= BLIND_FROM && w.time < BLIND_TO && liveCount(w.mags) > 0; }

  Registry.mission({
    order: 120,
    id: 'm12',
    no: 'OPERATION 12',
    name: T('missions.m12.name'),
    en: 'THE BLIND SKY',
    loc: T('missions.m12.loc'),
    geo: { lat: 11.1, lon: 134.75 },
    date: '2078.04.21 / 1310L',
    altStart: 4000,
    speedStart: 320,
    axis: 205,                 // 世界 +z 的真方位（°）
    arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
    resupply: [{ ref: 'base', r: 2600, hold: 6, swap: true }],
    time: { hour: 13.17 },

    prose: T('missions.m12.prose'),
    objectives: T.all('missions.m12.objectives'),
    threats: T.all('missions.m12.threats'),
    intel: T('missions.m12.intel'),
    map: [
      { x: 0, z: -26000, type: 'start', dir: 0, label: T('missions.m12.map.start') },
      { x: -3000, z: -14000, type: 'base', label: T('missions.m12.map.base') },
      { x: -27058, z: 5791, type: 'enemy', label: T('missions.m12.map.jamE') },
      { x: 27058, z: 22209, type: 'enemy', label: T('missions.m12.map.jamW') },
      { x: -16180, z: 43959, type: 'enemy', label: T('missions.m12.map.jamS') },
      { x: -10000, z: 44000, type: 'site', label: T('missions.m12.map.quartz') }
    ],

    spawn: function (w) {
      var p = w.player, i, q;
      spawnCellField(w, { xs: [-20000, 20000], zs: [0, 30000] });
      p.pos = M3.V(0, 4000, -26000);
      p.fwd = M3.V(0, 0, 1);
      p.speed = 320;
      spawnWingman(w, 2, -200, 18, -300);
      spawnWingman(w, 3, 200, 18, -300);

      w.sx = spawnAewc(w, {
        ac: 'pelican', team: 0, label: CALLSIGN.awacs,
        x: 8000, y: 9000, z: -31000, a: M3.V(14000, 0, -31000), b: M3.V(-6000, 0, -29000)
      });
      w.sq = {
        ALTAIR: spawnAlliedSquad(w, { word: 'ALTAIR', x: -4000, y: 4200, z: -23000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        VEGA: spawnAlliedSquad(w, { word: 'VEGA', x: 5000, y: 4600, z: -22000, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 }),
        DENEB: spawnAlliedSquad(w, { word: 'DENEB', x: 0, y: 3800, z: -19500, fwd: M3.V(0, 0, 1), speed: 320, skill: 0.62 })
      };

      /* 前进基地：上游，station；也是整备点（给 tags 补一个 resupply，见 Resupply 对 ref 的要求） */
      w.base = spawnTarget(w, {
        ttype: 'ground', model: 'station', label: T('missions.m12.base'), team: 0,
        x: -3000, y: 0, z: -14000, hp: 2200, radius: 56, ground: true, value: 0
      });
      w.base.tags = Object.assign({}, w.base.tags, { resupply: true });
      w.base.ref = 'base';
      w.refs = w.refs || {};
      w.refs.base = w.base;
      w.baseTarget = w.base;
      w.baseHpFull = w.base.maxHp;

      /* 三个干扰点：西 / 东 / 南（敌后）。磁石在 8 km 高度来回盘旋，各带两架护航 */
      var sites = [
        { id: 'W', e: -28000, n: 4000, esc: ['sandstone', 'sandstone'] },
        { id: 'E', e: 28000, n: -4000, esc: ['schist', 'schist'] },
        { id: 'S', e: 2000, n: -34000, esc: ['sandstone', 'schist'] }
      ];
      w.mags = [];
      w.siteOf = {};
      for (i = 0; i < sites.length; i++) {
        q = sites[i];
        var c = cp(w, q.e, q.n), h = cp(w, q.e + 4500, q.n + 3500);
        var m = spawnEnemy(w, {
          ac: 'lodestone', x: c.x, y: 8000, z: c.z, fwd: M3.V(0, 0, -1), speed: 320,
          special: 'vsc', skill: 0.5, callsign: downstreamCallsign(60 + i)
        });
        m.route = jammerRoute({ wp: M3.V(c.x, 0, c.z), hold: M3.V(h.x, 0, h.z), alt: 8000, msg: T('missions.m12.r.jam') });
        m.siteId = q.id;
        w.mags.push(m);
        for (var k = 0; k < 2; k++) {
          var sch = q.esc[k] === 'schist';
          spawnEnemy(w, {
            ac: q.esc[k], x: c.x + (k ? 2200 : -2200), y: sch ? 7600 : 6800, z: c.z + 1500, fwd: M3.V(0, 0, -1), speed: 300,
            special: sch ? 'dl6' : 'vbn', loadout: sch ? 'cap' : 'escort', skill: 0.55 + 0.03 * i, escort: true,
            callsign: squadCallsign(54 + i, k + 1)
          });
        }
      }
      w.quartz = spawnAewc(w, {
        ac: 'quartz', team: 1, label: T('missions.m12.callsign.quartz'),
        x: -10000, y: 10000, z: 44000, a: M3.V(-4000, 0, 44000), b: M3.V(-16000, 0, 46000)
      });

      /* 待命的两架巨砾：先在敌后盘旋，第 5.5 分钟起去炸前进基地（失明期间） */
      w.standby = [];
      for (i = 0; i < 2; i++) {
        var b = spawnEnemy(w, {
          ac: 'boulder', x: -8000 + i * 6000, y: 6000, z: 40000, fwd: M3.V(0, 0, -1), speed: 250,
          special: null, skill: 0.3, callsign: squadCallsign(57, i + 1)
        });
        b.route = Route.plan([
          { do: 'loiter', a: M3.V(-8000 + i * 6000, 0, 38000), b: M3.V(-2000 + i * 6000, 0, 41000), alt: 6000,
            until: function (a, ww) { return ww.time > 330; } },
          { do: 'goto', wp: M3.V(-3000 + i * 2400, 0, -14000), alt: 4300, arrive: 3000 },
          { do: 'call', fn: bombTheBase },
          { do: 'egress', wp: M3.V(-30000, 0, 62000), alt: 6500 }
        ]);
        b.bigTarget = true;
        w.standby.push(b);
      }

      /* 援军 A（北边界外）：4 架片岩，趁失明打基地。援军 B（东边界外）：2 架巨砾，也炸基地 */
      var bx = -3000, bz = -14000;
      Wave.plan(w, [
        {
          key: 'A',
          when: function (ww) { return ww.time >= BLIND_FROM + 6 || liveCount(ww.mags) === 0; },
          spec: function (ww) {
            return {
              from: 'N', n: 4, ac: 'schist', special: 'vsr', loadout: 'strikeShip', skill: 0.6, alt: 3500, out: 3000,
              along: alongTo(ww, 'N', bx, bz), spacing: 900, squad: 61, striker: true
            };
          },
          onRelease: function (ww, units) { for (var u = 0; u < units.length; u++) units[u].striker = true; }
        },
        {
          key: 'B',
          when: function (ww) { return (ww.waves.A && Wave.alive(ww, 'A') <= 1) || ww.time > BLIND_FROM + 150; },
          spec: function (ww) {
            return {
              from: 'E', n: 2, ac: 'boulder', special: null, skill: 0.3, alt: 4500, speed: 250, out: 3000,
              along: alongTo(ww, 'E', bx, bz), spacing: 1500, squad: 65
            };
          },
          onRelease: function (ww, units) {
            for (var u = 0; u < units.length; u++) {
              var b2 = units[u];
              b2.bigTarget = true;
              b2.route = Route.plan([
                { do: 'goto', wp: M3.V(bx + u * 2400, 0, bz), alt: 4300, arrive: 3000 },
                { do: 'call', fn: bombTheBase },
                { do: 'egress', wp: M3.V(-62000, 0, -30000), alt: 6500 }
              ]);
            }
            say(ww, ww.flags.blind ? ww.sq.VEGA.lead.label : CALLSIGN.awacs, ww.flags.blind ? 'ally' : 'cmd', 'waveB', 1.0);
          }
        }
      ]);

      w.objective = T('missions.m12.hud.find');
      w.objectiveSub = '';
      w.dangerAltitude = 1500;
      Phase.set(w, 'online');
    },

    tick: function (w, dt) {
      var p = w.player, sx = CALLSIGN.awacs, i, sxActor = w.sx, mags = liveCount(w.mags);
      Wave.tick(w);

      /* ---- 阶段与窗口 ---- */
      var inBlind = blind(w);
      if (inBlind && !w.flags.blind) {
        w.flags.blind = true;
        Phase.set(w, 'blind');
        if (sxActor && sxActor.alive) sxActor.aewc = false;      // 预警机离线：不再通报、不再调度，友军记忆也读不到它
        w.objective = T('missions.m12.hud.blind');
        w.radio.raw({ who: w.sq.ALTAIR.lead.label, cls: 'ally', tx: T('missions.m12.r.blindA'), gap: 1.0 });
        w.radio.raw({ who: w.sq.VEGA.lead.label, cls: 'ally', tx: T('missions.m12.r.blindV'), gap: 1.0 });
      }
      if (w.flags.blind && !inBlind && !w.flags.back) {
        w.flags.back = true;
        Phase.set(w, 'recover');
        if (sxActor && sxActor.alive) { sxActor.aewc = true; sxActor.aewcT = 2; }
        w.objective = T('missions.m12.hud.recover');
        if (sxActor && sxActor.alive) { say(w, sx, 'cmd', 'back1', 1.2); say(w, sx, 'cmd', 'back2', 1.0); }
      }
      /* 压制写在 tick 里：tick 在 update 末尾，HUD 画帧与下一帧的锁定判定读到的就是这一帧写的值 */
      var s = 0;
      if (inBlind) s = 0.65;
      else if (mags > 0) s = 0.12 + 0.1 * mags;
      if (s > 0) {
        p.suppressed = Math.max(p.suppressed || 0, s);
        for (i = 0; i < w.actors.length; i++) {
          var a = w.actors[i];
          if (a.alive && a.team === 0 && !a.isPlayer && !a.aewc) a.suppressed = Math.max(a.suppressed || 0, s);
        }
      }

      /* ---- 预警在线期间：报三个干扰点的粗略方位 ---- */
      if (!w.flags.blind) {
        var seq = [[6, 'jamE'], [48, 'jamW'], [95, 'jamS']];
        for (i = 0; i < seq.length; i++) {
          var site = seq[i][1] === 'jamW' ? 'W' : (seq[i][1] === 'jamE' ? 'E' : 'S'), tgt = null;
          for (var j = 0; j < w.mags.length; j++) if (w.mags[j].siteId === site) tgt = w.mags[j];
          if (!w.flags[seq[i][1]] && w.time > seq[i][0] && tgt && tgt.alive) {
            w.flags[seq[i][1]] = true;
            w.radio.raw({ who: sx, cls: 'cmd', tx: T('missions.m12.r.' + seq[i][1]) + brg(w, p.pos, tgt.pos) + T('missions.m12.r.' + seq[i][1] + '2') + Math.round(M3.dist(p.pos, tgt.pos) / 1000) + T('missions.m12.r.km'), gap: 1.2 });
          }
        }
        Phase.once(w, 'openUp', w.time > 3, function () { say(w, sx, 'cmd', 'open', 1.2); say(w, sx, 'cmd', 'open2', 1.0); });
        Phase.once(w, 'warnBlind', w.time > BLIND_FROM - 12 && mags > 0, function () { say(w, sx, 'cmd', 'warnBlind', 0.6); });
      }
      /* 失明期间 SEXTANT 不说话；友军长机偶尔喊一嗓子 */
      if (w.flags.blind && !w.flags.back) {
        Phase.once(w, 'blindStrike', Wave.alive(w, 'A') > 0 && Phase.since(w) > 12, function () { w.radio.raw({ who: w.sq.DENEB.lead.label, cls: 'ally', tx: T('missions.m12.r.blindStrike'), gap: 1.0 }); });
      }
      /* 磁石一架架倒下 */
      for (i = 0; i < w.mags.length; i++) {
        var mg = w.mags[i];
        if (!mg.alive && !mg._rep) {
          mg._rep = true;
          var who = (w.flags.blind && !w.flags.back) ? w.sq.ALTAIR.lead.label : sx, cls = (w.flags.blind && !w.flags.back) ? 'ally' : 'cmd';
          say(w, who, cls, mags === 0 ? 'magLast' : 'magDown', 1.0);
        }
      }

      /* 前进基地血量 */
      var bf = w.base.alive ? Math.max(0, w.base.hp) / w.base.maxHp : 0;
      if (w.base.alive && !w.flags.baseHit && bf < 0.97) {
        w.flags.baseHit = true;
        w.radio.raw({ who: (w.flags.blind && !w.flags.back) ? w.sq.VEGA.lead.label : sx, cls: (w.flags.blind && !w.flags.back) ? 'ally' : 'cmd', tx: T('missions.m12.r.baseHit'), gap: 1.0 });
      }
      if (w.base.alive && !w.flags.baseLow && bf < 0.45) {
        w.flags.baseLow = true;
        w.radio.raw({ who: (w.flags.blind && !w.flags.back) ? w.sq.VEGA.lead.label : sx, cls: (w.flags.blind && !w.flags.back) ? 'ally' : 'cmd', tx: T('missions.m12.r.baseLow'), gap: 1.0 });
      }

      /* ---- 队友闲聊（小队长机）---- */
      Phase.once(w, 'bantAltairRoll', !w.flags.blind && w.time > 20 && bantOK(w), function () { bantSay(w, 'ALTAIR', T('missions.m12.r.bantAltairRoll')); });
      Phase.once(w, 'bantDenebJam', !w.flags.blind && w.time > 150 && mags > 0 && bantOK(w), function () { bantSay(w, 'DENEB', T('missions.m12.r.bantDenebJam')); });
      Phase.once(w, 'bantVegaBlind', w.flags.blind && !w.flags.back && Phase.since(w) > 40 && bantOK(w), function () { bantSay(w, 'VEGA', T('missions.m12.r.bantVegaBlind')); });
      Phase.once(w, 'bantAltairBlind', w.flags.blind && !w.flags.back && Phase.since(w) > 100 && bantOK(w), function () { bantSay(w, 'ALTAIR', T('missions.m12.r.bantAltairBlind')); });
      Phase.once(w, 'bantDenebBack', w.flags.back && Phase.since(w) > 10 && bantOK(w), function () { bantSay(w, 'DENEB', T('missions.m12.r.bantDenebBack')); });
      Phase.once(w, 'bantVegaAfter', w.flags.back && mags > 0 && Phase.since(w) > 60 && bantOK(w), function () { bantSay(w, 'VEGA', T('missions.m12.r.bantVegaAfter')); });

      var sub = T('missions.m12.hud.sub1') + mags + T('missions.m12.hud.sub2') + Math.round(bf * 100) + '%';
      if (inBlind) sub += T('missions.m12.hud.sub3') + clock(BLIND_TO - w.time);
      w.objectiveSub = sub;
    },

    outro: function (w) {
      for (var i = 0; i < w.actors.length; i++) {
        var a = w.actors[i];
        if (a.team === 1 && a.alive && a.ai) a.ai.retreating = true;
      }
    },

    win: function (w) {
      if (liveCount(w.mags) > 0 || !Wave.cleared(w)) return false;
      if (!w.winCheers) {
        w.winCheers = [
          { who: w.sq.ALTAIR.lead.label, cls: 'ally', tx: T('missions.m12.cheer.i0'), gap: 1.0 },
          { who: w.sq.VEGA.lead.label, cls: 'ally', tx: T('missions.m12.cheer.i1'), gap: 1.0 },
          { who: w.sq.DENEB.lead.label, cls: 'ally', tx: T('missions.m12.cheer.i2'), gap: 1.0 }
        ];
      }
      return Mission.win(w, 'm12.clear');
    },

    lose: function (w) {
      if (!w.player.alive) return true;
      if (!w.base.alive) return Mission.fail(w, 'm12.baseLost');
      return false;
    }
  });
})();
