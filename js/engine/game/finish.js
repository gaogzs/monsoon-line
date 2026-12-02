(function (Game) {
  'use strict';
  var $ = Game.$;
  $.combatEvents = combatEvents; $.killCredit = killCredit; $.finish = finish;
  $.failReason = failReason; $.beginFail = beginFail; $.endFail = endFail;
  $.winReason = winReason; $.beginWin = beginWin;

  /* 消化 world.events：HIT / INTERCEPTED 提示，我方舰船替玩家拦下导弹的无线电 */
  function combatEvents(killedNow) {
    var ev = $.world.events, hit = false;
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.type === 'hit') hit = true;
      else if (e.type === 'wingflare') {
        // 僚机替长机撒干扰弹：8 s 内同一架只报一次
        var fk = e.unit + 'flareT';
        if ($.world.time - ($.world.flags2[fk] || -99) > 8) {
          $.world.flags2[fk] = $.world.time;
          Radio.raw({ who: e.unit, cls: 'ally', tx: T('engine.game.finish.combatEvents.tx'), gap: 0.4 });
        }
      } else if (e.type === 'intercept') {
        var m = e.m;
        if (m.owner && m.owner.isPlayer) {
          $.hits.push({ txt: 'INTERCEPTED', t: 1.1, col: HUD.AMBER });
        } else if (e.host && e.host.team === $.player.team && m.team !== $.player.team &&
                   $.world.time - $.world.flags2.icptRadioT > 8) {
          // 我方舰船拦下来袭弹：8 s 内只报一次，免得齐射时刷屏
          $.world.flags2.icptRadioT = $.world.time;
          Radio.raw({ who: e.host.label || T('engine.game.finish.combatEvents.who.s1'), cls: 'ally', tx: T('engine.game.finish.combatEvents.tx_2'), gap: 0.4 });
        }
      }
    }
    if (hit && !killedNow) $.hits.push({ txt: 'HIT', t: 0.8, col: HUD.AMBER });
    ev.length = 0;
  }

  /* 友军损失（4.11）：任务指定要保护的单位（w.guarded / w.baseTarget）权重最大 ——
       被摧毁每个 −4000，没摧毁按受损比例最多 −2500；
     其他友军（僚机、我方舰船 / 设施）损失每个 −800。
     被保护单位有损失时拿不到 S（见 finish）。 */
  function friendlyLosses() {
    var prot = ($.world.guarded || []).slice();
    if ($.world.baseTarget && prot.indexOf($.world.baseTarget) < 0) prot.push($.world.baseTarget);
    var lost = 0, dmg = 0, other = 0, i;
    for (i = 0; i < prot.length; i++) {
      var p = prot[i];
      if (!p) continue;
      if (!p.alive) lost++;
      else if (p.maxHp) dmg += 1 - Math.max(0, p.hp) / p.maxHp;
    }
    for (i = 0; i < $.world.targets.length; i++) {
      var t = $.world.targets[i];
      if (t.team === 0 && !t.alive && prot.indexOf(t) < 0 && !t.friendlyAsset) other++;
    }
    for (i = 0; i < $.world.actors.length; i++) {
      var a = $.world.actors[i];
      if (a.team === 0 && !a.isPlayer && !a.alive && !a.escaped) other++;
    }
    other += $.world.gone.lost;       // 已被压缩移除的友军损失（update.js compactActors）
    var dmgP = Math.round(Math.min(1, dmg) * 2500);
    var txt = prot.length
      ? T('engine.game.finish.friendlyLosses.txt.s1') + lost + T('engine.game.finish.friendlyLosses.txt.s2') + Math.round(dmg / Math.max(1, prot.length - lost || 1) * 100) + '%' + T('engine.game.finish.friendlyLosses.txt.s3') + other
      : (other ? T('engine.game.finish.friendlyLosses.txt.s4') + other : '—');
    return { lost: lost, other: other, penalty: lost * 4000 + dmgP + other * 800, txt: txt };
  }

  /* 一架敌机算谁的。没有记录击杀者的（自己失速撞海、被逼进海面）
     算玩家的 —— 这和以前"所有敌机阵亡都算玩家"的口径一致。 */
  function killCredit(a) {
    if (a.escaped) return 'none';   // 飞完航线离场（ai.js updateRoute），没被打下来
    var kb = a.killedBy;
    if (!kb || kb.isPlayer) return 'player';
    if (kb.kind === 'target') return kb.team === 0 ? 'ship' : 'other';
    if (kb.tags && kb.tags.unmanned && kb.team === 0) return 'player';   // 玩家的无人僚机：记入玩家战果
    if (kb.team === 0) return 'wing';
    return 'other';             // 敌方误伤自己人：谁的功也不算
  }

  /* ============================================================
     失败：原因、停留画面、失败无线电（docs/POST2-0IMPL.md 2.1）
     ============================================================ */
  var failSeed = 1;
  function failRnd() {                      // 私有 PRNG：不碰 Math.random，不扰动黄金回放
    failSeed = (failSeed * 1664525 + 1013904223) >>> 0;
    return failSeed / 4294967296;
  }

  /* 把"这局为什么输"整理成 { key, reason, sub, who, lines }。
       关卡条件失败：w.fail = { key, params }（Mission.fail 写的）→ fail.<key>.*
       时限到：fail.timeUp
       玩家阵亡：player.deathCause → fail.death.<type>.*，无线电由 beginFail 另配
     lines 是文字数组（没有说话人）。 */
  function failReason() {
    var w = $.world, p = $.player;
    if (!p.alive) {
      var dc = p.deathCause || { type: 'unknown', by: null, weapon: null };
      var base = 'fail.death.' + (T.has('fail.death.' + dc.type + '.reason') ? dc.type : 'unknown');
      var sk = dc.by && dc.weapon ? '.sub' : dc.by ? '.sub_by' : dc.weapon ? '.sub_weapon' : '.sub_unknown';
      return {
        key: 'death.' + dc.type, death: dc.type,
        reason: T(base + '.reason'),
        sub: T(base + sk, { by: dc.by || '', weapon: dc.weapon || '' }),
        who: null, lines: []
      };
    }
    var key = w.fail ? w.fail.key : (w.timeLimit > 0 && w.timeLeft <= 0 ? 'timeUp' : null);
    if (!key || !T.has('fail.' + key + '.reason')) {
      return { key: key || 'unknown', reason: T('fail.title'), sub: '', who: null, lines: [] };
    }
    var par = (w.fail && w.fail.params) || {};
    return {
      key: key,
      reason: T('fail.' + key + '.reason', par),
      sub: T('fail.' + key + '.sub', par),
      who: T.has('fail.' + key + '.who') ? T('fail.' + key + '.who') : null,
      lines: T.has('fail.' + key + '.radio') ? T.all('fail.' + key + '.radio', par) : []
    };
  }

  /* 活着的僚机（优先）或预警机，用来喊"长机被击落"；都不在返回 null，不虚构说话人 */
  function failSpeaker() {
    var w = $.world, i, a;
    for (var n = 2; n <= 3; n++) {
      for (i = 0; i < w.actors.length; i++) {
        a = w.actors[i];
        if (a.alive && a.team === 0 && a.label === CALLSIGN['wing' + n]) return { who: a.label, cls: 'ally' };
      }
    }
    for (i = 0; i < w.actors.length; i++) {
      a = w.actors[i];
      if (a.alive && a.aewc && a.team === 0) return { who: CALLSIGN.awacs, cls: 'cmd' };
    }
    return null;
  }

  function beginFail() {
    if ($.failing) return;
    $.closeMap();
    var fr = failReason(), w = $.world, lines = [], i;
    if (fr.death) {
      var sp = failSpeaker();
      if (sp) {
        var grp = fr.death === 'crash-ground' ? 'ground' : fr.death === 'crash-sea' ? 'sea' : 'shot';
        lines.push({ who: sp.who, cls: sp.cls, tx: T.pick('fail.death.radio.' + grp, failRnd, { player: CALLSIGN.player }), gap: 0.8, nogarble: true });
      }
      // 关卡自己写的"长机失联"收尾台词（VOICES.<关>.lose，各关一条）
      var v = VOICES[$.mission.id];
      if (v && v.lose) for (i = 0; i < v.lose.length; i++) lines.push({ who: v.lose[i].who, cls: v.lose[i].cls, tx: v.lose[i].tx, gap: v.lose[i].gap, nogarble: true });
    } else {
      for (i = 0; i < fr.lines.length; i++) {
        lines.push({ who: fr.who, cls: 'cmd', tx: fr.lines[i], gap: i === fr.lines.length - 1 ? 0.6 : 1.1, nogarble: true });
      }
    }
    for (i = 0; i < lines.length; i++) Radio.raw(lines[i]);
    var total = 0;
    for (i = 0; i < lines.length; i++) total += (lines[i].gap === undefined ? 1.4 : lines[i].gap);
    var hold = Math.max($.FAIL_HOLD_S, total + 1);

    $.failing = { t0: w.time, hold: hold, fail: fr };
    document.getElementById('failTitle').textContent = T('html.failing.title');
    document.getElementById('btnFailEnd').textContent = T('html.failing.btnEnd');
    document.getElementById('failReason').textContent = fr.reason;
    document.getElementById('failSub').textContent = fr.sub;
    var fe = document.getElementById('failing');
    fe.classList.remove('win');
    fe.classList.add('on');
    $.releasePointer();
    SFX.gun(false);
    SFX.warning(false);
    SFX.fail();
  }

  function endFail() {
    if (!$.failing) return;
    var win = !!$.failing.win;               // 成功收尾也走这条：停留到点（或玩家按 Esc / H 跳过）→ 结算
    document.getElementById('failing').classList.remove('on');
    finish(win);
    $.failing = null;
  }

  /* ============================================================
     成功收尾（批次 8）：win() 达成后不立刻结算，像失败那样先停一会儿 ——
     友军欢呼（VOICES.<关>.win）、指挥官解释当前情况（win.<key>.radio，Mission.win 写的 w.win），
     再进结算页。复用 $.failing（加 win:true）：输入冻结、自动平飞、镜头、台词队列的守卫全部沿用。
       · 玩家无敌（player.invulnerable），战绩在这一刻快照 —— 停留期间残敌被打掉、友军再损失都不改结果；
       · 越界 / 时限 / lose 不再判（update.js 的胜负链在 $.failing 时直接略过）；
       · 关卡可选的 outro(w) 在这一刻调用一次：让残余敌机撤退（egress 路线）之类。
     ============================================================ */
  var WIN_HOLD_MIN = 8, WIN_HOLD_MAX = 30;

  function winReason() {
    var w = $.world, key = w.win ? w.win.key : null;
    if (!key || !T.has('win.' + key + '.reason')) key = 'default';
    var par = (w.win && w.win.params) || {};
    return {
      key: key,
      reason: T('win.' + key + '.reason', par),
      sub: T.has('win.' + key + '.sub') ? T('win.' + key + '.sub', par) : '',
      who: T.has('win.' + key + '.who') ? T('win.' + key + '.who') : CALLSIGN.awacs,
      lines: T.has('win.' + key + '.radio') ? T.all('win.' + key + '.radio', par) : []
    };
  }

  /* 结算用的战绩快照：beginWin 那一刻冻结（finish 读它，不读现场） */
  function snapshotStats() {
    var w = $.world;
    return {
      time: w.time, killed: w.killed, wingKilled: w.wingKilled || 0, shipKilled: w.shipKilled || 0,
      groundKilled: w.groundKilled || 0, gunRounds: w.gunRounds, gunHits: w.gunHits,
      friendlyLoss: w.friendlyLoss || 0, rearmCount: w.rearmCount || 0,
      alive: $.player.alive, hull: $.player.alive ? $.player.hp / $.player.maxHp : 0,
      loss: friendlyLosses()
    };
  }

  function beginWin() {
    if ($.failing) return;
    $.closeMap();
    var w = $.world, wr = winReason(), lines = [], i;
    /* 友军欢呼：关卡脚本写 w.winCheers = [{ who, cls, tx, gap }]（不必改共用的 voices.js）；VOICES.<关>.win 仍然兼容 */
    if (w.winCheers) for (i = 0; i < w.winCheers.length; i++) {
      lines.push({ who: w.winCheers[i].who, cls: w.winCheers[i].cls || 'ally', tx: w.winCheers[i].tx, gap: w.winCheers[i].gap === undefined ? 1.0 : w.winCheers[i].gap, nogarble: true });
    }
    var v = VOICES[$.mission.id];
    if (v && v.win) for (i = 0; i < v.win.length; i++) {
      lines.push({ who: v.win[i].who, cls: v.win[i].cls, tx: v.win[i].tx, gap: v.win[i].gap, nogarble: true });
    }
    for (i = 0; i < wr.lines.length; i++) {
      lines.push({ who: wr.who, cls: 'cmd', tx: wr.lines[i], gap: i === wr.lines.length - 1 ? 0.6 : 1.1, nogarble: true });
    }
    var back = Radio.backlog();             // 队里原有的台词先播完
    for (i = 0; i < lines.length; i++) Radio.raw(lines[i]);
    var hold = Math.min(WIN_HOLD_MAX, Math.max(WIN_HOLD_MIN, back + Radio.estimate(lines) + 2));

    $.player.invulnerable = true;
    w.objective = T('win.objective');
    w.objectiveSub = '';
    if ($.mission.outro) $.mission.outro(w);

    $.failing = { t0: w.time, hold: hold, fail: null, win: true, snap: snapshotStats(), winInfo: wr };
    $.banner = { t: hold, dur: hold, title: 'MISSION COMPLETE', sub: $.mission.name + '   //   ' + $.mission.en, col: HUD.GREEN };
    document.getElementById('failTitle').textContent = T('html.failing.titleWin');
    document.getElementById('btnFailEnd').textContent = T('html.failing.btnEndWin');
    document.getElementById('failReason').textContent = wr.reason;
    document.getElementById('failSub').textContent = wr.sub;
    document.getElementById('failing').classList.add('on', 'win');
    $.releasePointer();
    SFX.gun(false);
    SFX.warning(false);
    SFX.fanfare();
  }

  /* ============================================================
     结算
     ============================================================ */
  function finish(win) {
    if (win) { $.cleared[MISSIONS[$.missionIdx].id] = true; $.saveGame(); }
    /* 成功收尾过的任务读 beginWin 时冻结的快照；其余（失败、测试直接调 finish）读现场 */
    var S = (win && $.failing && $.failing.snap) || snapshotStats();
    SFX.silence();
    $.state = 'debrief';
    if (!(win && $.failing && $.failing.win)) SFX[win ? 'fanfare' : 'fail']();     // 成功收尾已经响过了

    /* 机炮精度 = 机炮命中发数 / 机炮射出发数。以前分母是 shotsFired
       （导弹 / 特种武器的发射次数），分子却是子弹命中数 —— 一场只打
       两枚导弹、机炮命中三十发的任务会算出 1500%，还连带把综合评定撑大。 */
    var acc = S.gunRounds > 0 ? Math.min(1, S.gunHits / S.gunRounds) : 0;
    var hull = S.hull;
    var penalty = S.friendlyLoss;
    /* 地面/海面目标单独计分，权重低于一架飞机（1000）—— 否则"打设施"
       会变成比空战更划算的刷分方式，而这类目标既不会还手也不会跑。 */
    var gk = S.groundKilled;
    var loss = S.loss;
    var score = S.killed * 1000 + gk * 400 + Math.round(acc * 3000)
      + Math.round(hull * 2000) + (win ? 4000 : 0) - penalty * 2500 - loss.penalty;

    var rank = 'D';
    if (!win) rank = 'F';
    else if (score >= 16000 && penalty === 0 && loss.lost === 0) rank = 'S';
    else if (score >= 11000) rank = 'A';
    else if (score >= 7000) rank = 'B';
    else rank = 'C';

    var rk = document.getElementById('dRank');
    rk.textContent = rank;
    rk.className = 'rank' + (rank === 'S' ? ' s' : (rank === 'A' ? ' a' : (rank === 'F' ? ' f' : '')));

    document.getElementById('dTitle').textContent = win ? 'MISSION COMPLETE' : 'MISSION FAILED';
    var fr = win ? null : ($.failing && $.failing.fail) || failReason();
    document.getElementById('dReason').textContent = fr ? fr.reason : '';
    document.getElementById('dReasonSub').textContent = fr ? fr.sub : '';
    document.getElementById('dSub').textContent = $.mission.no + '  ' + $.mission.name + '  //  ' + $.mission.en;
    document.getElementById('dCallsign').textContent = CALLSIGN.player;

    var rows = [
      [T('engine.game.finish.finish.rows.i0.i0.s1'), S.killed],
      /* 友军战果：只展示，不进上面的 score。 */
      [T('engine.game.finish.finish.rows.i1.i0.s1'), S.wingKilled + S.shipKilled],
      [T('engine.game.finish.finish.rows.i2.i0.s1'), gk],
      [T('engine.game.finish.finish.rows.i3.i0.s1'), S.gunRounds + ' / ' + S.gunHits],
      /* 只算机炮：gunHits / gunRounds 都只数子弹，导弹和无制导弹不记。
         所以这一栏写"命中率"会让一场反舰任务的读数看起来很差 ——
         叫"机炮精度"说的才是它真正测的东西。 */
      [T('engine.game.finish.finish.rows.i4.i0.s1'), (acc * 100).toFixed(0) + '%'],
      [T('engine.game.finish.finish.rows.i5.i0.s1'), S.alive ? (hull * 100).toFixed(0) + '%' : '—'],
      [T('engine.game.finish.finish.rows.i6.i0.s1'), penalty],
      [T('engine.game.finish.finish.rows.i7.i0.s1'), loss.txt],
      [T('engine.game.finish.finish.rows.i8.i0.s1'), $.world.timeLimit > 0
        ? fmtTime(S.time) + ' / ' + fmtTime($.world.timeLimit)
        : fmtTime(S.time)],
      [T('engine.game.finish.finish.rows.rearm'), S.rearmCount],
      [T('engine.game.finish.finish.rows.i9.i0.s1'), score]
    ];
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      html += '<tr' + (rows[i][0] === T('engine.game.finish.finish.s1') ? ' class="hi"' : '') +
        '><td>' + rows[i][0] + '</td><td>' + rows[i][1] + '</td></tr>';
    }
    document.getElementById('dTable').innerHTML = html;

    /* 结算引言：missions.<关>.quote（新关卡写在自己的文本里）；旧的 engine.game.finish.finish.quotes.<关> 兜底 */
    var qk = 'missions.' + $.mission.id + '.quote', qo = 'engine.game.finish.finish.quotes.' + $.mission.id;
    var quote = T.has(qk) ? T(qk) : (T.has(qo) ? T(qo) : '');
    document.getElementById('dQuote').textContent = win ? quote : T('engine.game.finish.finish.textContent.s1');

    var nb = document.getElementById('btnNext');
    /* "下一任务"只在本战役内有意义 —— 打完最后一场就该回战役选择，
       而不是把玩家直接送进别的战役。 */
    var msn = CAMPAIGNS[$.campaignOf($.missionIdx)].missions;
    var mp = msn.indexOf($.missionIdx);
    var lastM = mp >= msn.length - 1;
    nb.disabled = !win || lastM;
    nb.textContent = lastM ? T('engine.game.finish.finish.textContent.s2') : T('engine.game.finish.finish.textContent.s3');

    $.show('debrief');
    SFX.warning(false);
    SFX.gun(false);
  }

  function fmtTime(s) {
    var m = Math.floor(s / 60), ss = Math.floor(s % 60);
    return ('0' + m).slice(-2) + ':' + ('0' + ss).slice(-2);
  }
})(Game);
