#!/usr/bin/env node
/* ============================================================
   关卡全程模拟探针（批次 8）

   用法：
     node tools/test/probes/probe-playthrough.js m03              清场推进：玩家无敌，每 0.5 s 清掉敌方，看 win() 能不能达成、
                                                                  成功收尾能不能走完、波次有没有全放出
     node tools/test/probes/probe-playthrough.js m03 --observe 180   观察：不清场，只看敌方 AI 自己跑 180 s（有没有卡死 / 异常 / NaN）
     node tools/test/probes/probe-playthrough.js all               跑战役 cmp1 的全部关卡
     选项：--seed N  --max SECS（清场推进的上限，缺省 = 关卡 timeLimit 或 1500）

   每帧检查：禁用单位是否出现（海鹦 / 黑曜岩 / 砾石 / 独角鲸 / 怪诞虫）、友军呼号的机型是否等于 FRIEND_SQUADS、
   玩家位置有没有 NaN、Ent.mountIssues 是否为空；win() 成立时是不是还有波次没放出（会被误判通关）。
   静态检查：源码里 Mission.fail / Mission.win 引用的键在文本里是否存在。
   采集：本关出现过的单位（飞机 / 舰 / 平台 / 目标 / 敌方武器），供 probe-unit-coverage 复用。

   关卡可选 probeAssist(w, t)：探针每 0.5 s 调一次，让关卡替玩家做探针做不到的事（例如把玩家传送到某航点、推进"护送"进度）。
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const Sim = require('../../lib/sim');

const BANNED = ['puffin', 'obsidian', 'gravel', 'narwhal', 'hallucigenia'];

function playthrough(id, opt) {
  opt = opt || {};
  const S = Sim.load({ seed: opt.seed || 1 });
  const sb = S.sandbox, G = sb.Game;
  const idx = sb.MISSIONS.findIndex(m => m.id === id);
  if (idx < 0) return { id, ok: false, errors: ['没有这个关卡 ' + id] };
  const m = sb.MISSIONS[idx];
  const errors = [], warns = [];
  const res = { id, name: m.id, ok: false, errors, warns, winAt: null, lingerHold: null, types: new Set(), weapons: new Set(), waves: [], peakEnemies: 0, peakActors: 0, phases: [] };
  const known = new Set();
  sb.AIRCRAFT.forEach(a => known.add(a.id)); sb.SHIPS.forEach(a => known.add(a.id)); sb.PLATFORMS.forEach(a => known.add(a.id));
  Object.keys(sb.TARGETS || {}).forEach(k => known.add(k));
  const FS = sb.FRIEND_SQUADS || {};

  try { S.start(idx); S.godMode(); } catch (e) { errors.push('startMission 抛错：' + e.message); return res; }
  const w = G.__world();
  const baseIssues = sb.Ent.mountIssues.length;

  const seenFriend = new Set();
  function scan() {
    let en = 0;
    for (const a of w.actors) {
      if (a.type) { res.types.add(a.type); if (BANNED.indexOf(a.type) >= 0 && !seenFriend.has('B' + a.type)) { seenFriend.add('B' + a.type); errors.push('出现了禁用单位 ' + a.type + '（' + (a.label || '') + '）'); } }
      if (a.team === 1 && a.alive) { en++; if (a.special) res.weapons.add(a.special); if (a.pods) a.pods.forEach(function (p) { res.weapons.add(p); }); if (a.ammoPool) for (const k of Object.keys(a.ammoPool)) if (a.ammoPool[k] > 0) res.weapons.add(k); }
      const mm = a.label && /^([A-Z]+)-(\d)$/.exec(a.label);
      if (mm && FS[mm[1]] && a.team === 0) {
        const want = mm[2] === '1' ? FS[mm[1]].model : 'folded_wing', key = a.label + ':' + a.type;
        if (a.type !== want && !seenFriend.has(key)) { seenFriend.add(key); errors.push('友军 ' + a.label + ' 的机型应是 ' + want + '，实际 ' + a.type); }
      }
    }
    for (const t of w.targets) {
      for (const k of [t.model, t.ship && t.ship.id, t.platform && t.platform.id, t.shipCls]) {
        if (typeof k === 'string' && known.has(k)) { res.types.add(k); if (BANNED.indexOf(k) >= 0 && !seenFriend.has('B' + k)) { seenFriend.add('B' + k); errors.push('出现了禁用单位 ' + k); } }
      }
      if (t.team === 1 && t.alive) { en++; if (t.weapon) res.weapons.add(t.weapon); }
    }
    res.peakEnemies = Math.max(res.peakEnemies, en);
    res.peakActors = Math.max(res.peakActors, w.actors.length);
    if (w.phase && res.phases[res.phases.length - 1] !== w.phase) res.phases.push(w.phase);
    const p = w.player; if (!Number.isFinite(p.pos.x + p.pos.y + p.pos.z)) errors.push('玩家位置出现 NaN');
  }
  function clearEnemies() {
    for (const a of w.actors) if (a.team === 1 && a.alive) { a.alive = false; a.dead = true; a.killedBy = w.player; }
    for (const t of w.targets) if (t.team === 1 && t.alive) { t.alive = false; t.dead = true; }
  }

  const max = opt.max || m.timeLimit || 1500;
  let t0 = 0, lingerSeen = false, nextTick = 0;
  try {
    S.run(opt.observe ? opt.observe : max + 120, (t, ww) => {
      scan();
      if (ww.time >= nextTick) {
        nextTick = ww.time + 0.5;
        if (m.probeAssist) m.probeAssist(ww, ww.time);
        if (!opt.observe && !G.__failing()) clearEnemies();
      }
      const fl = G.__failing();
      if (fl && !lingerSeen) {
        lingerSeen = true; res.lingerHold = fl.hold;
        if (fl.win) {
          res.winAt = ww.time;
          const pend = sb.Wave && ww.wavePlan ? sb.Wave.pending(ww) : 0;
          if (pend > 0) errors.push('win() 成立时还有 ' + pend + ' 波没放出（会被误判通关）：用 Wave.cleared(w) 把关');
        } else {
          const why = ww.fail ? ww.fail.key : (!G.__player().alive ? '玩家阵亡' : ww.timeLimit > 0 && ww.timeLeft <= 0 ? '超时' : '越界 / 其他');
          errors.push('关卡在 ' + ww.time.toFixed(0) + ' s 进入失败停留：' + why);
        }
      }
      if (lingerSeen && !fl) { res.ended = ww.time; return true; }      // 停留走完 → 进了结算
      if (opt.observe && fl) return true;
      return false;
    });
  } catch (e) { errors.push('运行抛错：' + e.message.split('\n')[0] + ' @ ' + (e.stack || '').split('\n')[1]); }

  if (!opt.observe) {
    if (!lingerSeen) errors.push('清场推进 ' + max + ' s 仍未通关（win() 没成立）');
    else if (res.winAt !== null && !res.ended) errors.push('成功收尾停留没有走完');
    else if (res.winAt !== null && (res.lingerHold < 8 || res.lingerHold > 30)) errors.push('成功收尾停留时长应在 8–30 s，实际 ' + res.lingerHold);
  }
  if (sb.Ent.mountIssues.length > baseIssues) errors.push('挂载告警：' + sb.Ent.mountIssues.slice(baseIssues).join('; '));
  if (w.waves) res.waves = Object.keys(w.waves);

  // 静态：Mission.fail / Mission.win 的键在文本里要存在
  const src = fs.readFileSync(path.join(__dirname, '../../..', 'js/missions', id + '.js'), 'utf8');
  const T = sb.T;
  for (const mm of src.matchAll(/Mission\.fail\(\s*w\s*,\s*'([^']+)'/g)) if (!T.has('fail.' + mm[1] + '.reason')) errors.push('失败键 fail.' + mm[1] + '.reason 在文本里不存在');
  for (const mm of src.matchAll(/Mission\.win\(\s*w\s*,\s*'([^']+)'/g)) if (!T.has('win.' + mm[1] + '.reason')) errors.push('成功键 win.' + mm[1] + '.reason 在文本里不存在');
  res.ok = errors.length === 0;
  return res;
}

module.exports = { playthrough, BANNED };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt1 = (k, d) => { const i = args.indexOf(k); return i >= 0 ? +args[i + 1] : d; };
  const target = args[0];
  let ids = [target];
  if (target === 'all') {
    const S = Sim.load({ seed: 1 });
    ids = S.sandbox.CAMPAIGNS[0].missions.map(i => S.sandbox.MISSIONS[i].id);
  }
  let bad = 0;
  for (const id of ids) {
    const r = playthrough(id, { seed: opt1('--seed', 1), max: opt1('--max', 0) || undefined, observe: args.includes('--observe') ? opt1('--observe', 120) : 0 });
    const tag = r.ok ? '✓' : '✗';
    console.log(tag + ' ' + id + (r.winAt !== null ? '  通关 ' + (r.winAt / 60).toFixed(1) + ' min' : '') + (r.lingerHold ? '  停留 ' + r.lingerHold.toFixed(1) + ' s' : '') +
      '  敌方峰值 ' + r.peakEnemies + '  波次 [' + r.waves.join(',') + ']  阶段 [' + r.phases.join('>') + ']  单位 ' + [...r.types].length + ' 种');
    r.errors.forEach(e => console.log('    ✗ ' + e));
    if (!r.ok) bad++;
  }
  process.exit(bad ? 1 : 0);
}
