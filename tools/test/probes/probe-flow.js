#!/usr/bin/env node
/* ============================================================
   关卡流程辅助探针（批次 8 阶段 0）：js/missions/_lib.js 里新增的 spawnWave / Wave / Phase /
   spawnAlliedSquad / Mission.radarTick，以及 data/callsigns/upstream-air.js 的 FRIEND_SQUADS。

   1. 罗盘换算：compassDir 在不同 axis 下，'N' / 'E' / 'S' / 'W' 的真方位读数（E、N 分量）对
   2. spawnWave：援军刷在边界外、朝内、横队不重叠、呼号唯一、挂载无告警；并实测它们真的会飞进边界
   3. Wave 计划：条件到了才放、每波只放一次、pending / alive / cleared 正确（"一波打光、下一波没放"不算 cleared）
   4. spawnAlliedSquad：每个呼号的机型等于 FRIEND_SQUADS（固定），长机 WORD-1、两架 KA-7 为 WORD-2 / 3，挂载无告警
   5. Mission.radarTick：同一距离下贴海面看不见、爬高看得见；拆了雷达就没有覆盖；玩家死了不探测
   6. Phase：set / is / since / once

   用法：node tools/test/probes/probe-flow.js
   ============================================================ */
'use strict';
const Sim = require('../../lib/sim');
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('  ✗ ' + msg); } };
const section = (t) => console.log('\n== ' + t + ' ==');
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6);

function fresh(seed) {
  const S = Sim.load({ seed: seed || 5 });
  S.start(0);
  S.godMode();
  const sb = S.sandbox, w = sb.Game.__world();
  w.actors.forEach(a => { if (a.team === 1) a.alive = false; });
  w.targets.forEach(t => { if (t.team === 1) t.alive = false; });
  return { S, sb, w, M3: sb.M3 };
}

/* ---- 1. 罗盘换算 ---- */
section('罗盘换算');
{
  const { sb, M3, w } = fresh();
  for (const axis of [0, 90, 180, 225, 317]) {
    w.axis = axis;
    const th = axis * Math.PI / 180;
    const EN = (d) => ({ E: d.x * Math.cos(th) + d.z * Math.sin(th), N: -d.x * Math.sin(th) + d.z * Math.cos(th) });
    for (const [name, e, n] of [['N', 0, 1], ['E', 1, 0], ['S', 0, -1], ['W', -1, 0]]) {
      const r = EN(sb.compassDir(w, name));
      ok(near(r.E, e, 1e-9) && near(r.N, n, 1e-9), 'axis ' + axis + ' 的 ' + name + ' 应是 (E ' + e + ', N ' + n + ')，实际 (' + r.E.toFixed(3) + ', ' + r.N.toFixed(3) + ')');
    }
    ok(near(M3.len(sb.compassDir(w, 'NE')), 1, 1e-9), 'axis ' + axis + ' 的 NE 是单位向量');
  }
  let threw = false; try { sb.compassDir(w, 'XX'); } catch (e) { threw = true; }
  ok(threw, '非法方向应抛错');
}

/* ---- 2. spawnWave ---- */
section('spawnWave');
{
  const { S, sb, w, M3 } = fresh();
  const ar = w.arenaDef, norm = (p) => Math.max(Math.abs(p.x - ar.cx), Math.abs(p.z - ar.cz)) / ar.half;
  for (const from of ['N', 'E', 'S', 'W', 'NE', 135]) {
    const units = sb.spawnWave(w, { from, n: 4, ac: 'schist', loadout: 'cap', squad: 3, out: 5000 });
    ok(units.length === 4, from + '：应刷出 4 架，实际 ' + units.length);
    units.forEach((a, i) => {
      ok(norm(a.pos) > 1, from + '：第 ' + i + ' 架应在边界外，归一化距离 ' + norm(a.pos).toFixed(3));
      const toC = M3.norm(M3.V(ar.cx - a.pos.x, 0, ar.cz - a.pos.z));
      ok(M3.dot(M3.norm(M3.V(a.fwd.x, 0, a.fwd.z)), toC) > 0.7, from + '：第 ' + i + ' 架应朝向战区内');
    });
    const ps = new Set(units.map(a => Math.round(a.pos.x) + ',' + Math.round(a.pos.z)));
    ok(ps.size === 4, from + '：4 架位置应互不重叠');
    const cs = new Set(units.map(a => a.label));
    ok(cs.size === 4 && units.every(a => a.label), from + '：呼号应唯一且非空：' + [...cs].join(' | '));
    units.forEach(a => { a.alive = false; });
  }
  ok(sb.Ent.mountIssues.length === 0, 'spawnWave 之后不应有挂载告警：' + sb.Ent.mountIssues.join('; '));
  // 实测：边界外 5 km 刷出的追击 AI 应当自己飞进边界并留在里面
  const u = sb.spawnWave(w, { from: 'S', n: 1, ac: 'schist', loadout: 'cap', skill: 0.6 })[0];
  let firstIn = -1, last = 0;
  S.run(60, (t) => { const n = norm(u.pos); last = n; if (firstIn < 0 && n < 1) firstIn = t; });
  ok(firstIn >= 0 && firstIn < 40, '追击 AI 应在 40 s 内飞进边界，实际 ' + (firstIn < 0 ? '从未' : firstIn.toFixed(1) + ' s'));
  ok(last < 1.02, '60 s 后应仍在边界内（没有被拉出去），归一化距离 ' + last.toFixed(2));
  console.log('  实测：S 向 5 km 外刷出，' + firstIn.toFixed(1) + ' s 进入边界，60 s 时归一化距离 ' + last.toFixed(2));
}

/* ---- 3. Wave 计划 ---- */
section('Wave 计划');
{
  const { sb, w } = fresh();
  let released = [];
  sb.Wave.plan(w, [
    { key: 'a', when: (ww) => ww.flags.goA, spec: { from: 'E', n: 2, ac: 'schist', loadout: 'cap' }, onRelease: (ww, us) => released.push('a' + us.length) },
    { key: 'b', when: (ww) => ww.flags.goB, spec: (ww) => ({ from: 'W', n: 3, ac: 'schist', loadout: 'cap' }) }
  ]);
  ok(sb.Wave.pending(w) === 2, '开始时应有 2 波待放');
  ok(!sb.Wave.cleared(w), '还有待放的波次时不算 cleared');
  sb.Wave.tick(w);
  ok(sb.Wave.pending(w) === 2 && sb.Wave.alive(w) === 0, '条件没到不该放');
  w.flags.goA = true; sb.Wave.tick(w);
  ok(sb.Wave.pending(w) === 1 && sb.Wave.alive(w, 'a') === 2, 'a 波放出 2 架，pending 变 1');
  sb.Wave.tick(w);
  ok(sb.Wave.alive(w, 'a') === 2, '每波只放一次');
  w.waves.a.forEach(u => { u.alive = false; });
  ok(sb.Wave.alive(w) === 0 && !sb.Wave.cleared(w), 'a 波打光但 b 波还没放：不能算 cleared（防止 win 误判）');
  w.flags.goB = true; sb.Wave.tick(w);
  ok(sb.Wave.pending(w) === 0 && sb.Wave.alive(w) === 3 && !sb.Wave.cleared(w), 'b 波放出 3 架');
  w.waves.b.forEach(u => { u.alive = false; });
  ok(sb.Wave.cleared(w), '全部放出且全部倒下：cleared');
  ok(released.join() === 'a2', 'onRelease 只调一次：' + released.join());
  ok(w.waves.a.every(u => u.wave === 'a'), '放出的机带波次标签 a.wave');
}

/* ---- 4. spawnAlliedSquad：呼号 ↔ 机型固定 ---- */
section('spawnAlliedSquad');
{
  const { sb, w } = fresh();
  const FS = sb.FRIEND_SQUADS, words = Object.keys(FS);
  ok(words.length === 7, '应有 7 个友军呼号：' + words.join(' '));
  const banned = ['gannet', 'tern', 'seahorse'];
  words.forEach(word => {
    const def = FS[word];
    ok(banned.indexOf(def.model) < 0, word + '：不得使用批次 6 新增机型 ' + def.model);
    const sq = sb.spawnAlliedSquad(w, { word, x: 1000 * words.indexOf(word), y: 5000, z: -20000, fwd: sb.M3.V(0, 0, 1), speed: 300 });
    ok(sq.lead.type === def.model, word + '：长机机型应是 ' + def.model + '，实际 ' + sq.lead.type);
    ok(sq.lead.team === 0 && sq.lead.label === word + '-1', word + '：长机应是友军、呼号 ' + word + '-1，实际 ' + sq.lead.label);
    ok(sq.drones.length === 2 && sq.drones.every(d => d.type === 'folded_wing'), word + '：应带 2 架 KA-7');
    ok(sq.drones[0].label === word + '-2' && sq.drones[1].label === word + '-3', word + '：僚机呼号 ' + word + '-2 / -3，实际 ' + sq.drones.map(d => d.label).join(','));
    ok(sq.lead.special === def.special, word + '：默认弹应是 ' + def.special + '，实际 ' + sq.lead.special);
    const ac = sb.AIRCRAFT.find(x => x.id === def.model), ceil = ac && (ac.ceil || (ac.phys && (ac.phys.ceil || ac.phys.ceiling)) || ac.ceiling);
    if (ceil !== undefined) ok(ceil === def.ceil, word + '：表里的升限 ' + def.ceil + ' 应等于机型数据 ' + ceil);
  });
  ok(sb.Ent.mountIssues.length === 0, '友军小队不应产生挂载告警：' + sb.Ent.mountIssues.join('; '));
  let threw = false; try { sb.spawnAlliedSquad(w, { word: 'NOPE', x: 0, y: 0, z: 0 }); } catch (e) { threw = true; }
  ok(threw, '未知呼号词应抛错');
}

/* ---- 4b. 敌方玄武岩的 lance 预设（火山灰） ---- */
section('玄武岩 lance 预设（火山灰）');
{
  const { sb, w } = fresh();
  const before = sb.Ent.mountIssues.length;
  const a = sb.spawnEnemy(w, { ac: 'basalt', loadout: 'lance', x: 0, y: 8000, z: 30000, fwd: sb.M3.V(0, 0, -1), speed: 300, special: 'dl4' });
  ok(sb.Ent.mountIssues.length === before, 'lance 预设不应产生挂载告警：' + sb.Ent.mountIssues.slice(before).join('; '));
  const pool = a.ammoPool || {};
  ok((pool.tephra || 0) === 4, 'lance 的弹药池里应有 4 发火山灰（A 对 2 点 × 每点 2 发），实际 ' + (pool.tephra || 0));
  ok((pool.dl4 || 0) > 0 && (pool.vbn || 0) > 0, 'lance 同时带 DAR-4 与 BIN-9');
}

/* ---- 5. Mission.radarTick ---- */
section('Mission.radarTick');
{
  const { sb, w } = fresh();
  const p = w.player;
  const radar = { alive: true, team: 1, model: 'radar', pos: { x: p.pos.x + 40000, y: 20, z: p.pos.z }, tags: {} };
  const sam = { alive: true, team: 1, model: 'sam', pos: { x: p.pos.x + 25000, y: 20, z: p.pos.z }, tags: { sam: true } };
  w.targets.push(radar, sam);
  const cfg = { emitters: [{ model: 'radar', range: 90000 }, { tag: 'sam', range: 35000 }] };
  p.pos.y = 50;  sb.Mission.radarTick(w, cfg);
  ok(!w.detected, '贴海面 50 m、雷达 40 km、SAM 25 km：看不见（0.2 × 90 = 18 km，0.2 × 35 = 7 km）');
  p.pos.y = 3000; sb.Mission.radarTick(w, cfg);
  ok(w.detected && radar.lit && sam.lit, '爬到 3000 m：两座都应探测到');
  radar.alive = false; sam.alive = false;
  sb.Mission.radarTick(w, cfg);
  ok(!w.detected, '雷达体全被拆掉：没有覆盖');
  radar.alive = true;
  p.pos.y = 3000; sb.Mission.radarTick(w, cfg);
  ok(w.detected, '只拆 SAM、搜索雷达还在：3000 m 仍被探测到');
  radar.alive = false;
  sam.alive = true; p.pos.y = 3000; sb.Mission.radarTick(w, { emitters: [{ tag: 'sam', range: 20000 }] });
  ok(!w.detected, 'SAM 25 km、探测距离 20 km：超出范围');
  p.pos.y = 3000; radar.alive = true; p.alive = false;
  sb.Mission.radarTick(w, cfg);
  ok(!w.detected, '玩家死了：不探测');
  p.alive = true;
  // 高度曲线单调：同一距离，越高越容易被发现
  radar.alive = true; let prev = false, mono = true;
  for (const y of [30, 100, 300, 600, 1000, 1500, 3000]) { p.pos.y = y; sb.Mission.radarTick(w, { emitters: [{ model: 'radar', range: 90000 }] }); if (prev && !w.detected) mono = false; prev = w.detected; }
  ok(mono, '同一距离下，高度越高越容易被探测（单调）');
}

/* ---- 6. Phase ---- */
section('Phase');
{
  const { sb, w } = fresh();
  w.time = 10; sb.Phase.set(w, 'enter');
  ok(sb.Phase.is(w, 'enter') && !sb.Phase.is(w, 'x'), 'Phase.set / is');
  w.time = 25; ok(near(sb.Phase.since(w), 15), 'Phase.since = 15');
  let n = 0;
  ok(sb.Phase.once(w, 'f1', true, () => n++) && n === 1, 'once：条件成立第一次触发');
  ok(!sb.Phase.once(w, 'f1', true, () => n++) && n === 1, 'once：第二次不再触发');
  ok(!sb.Phase.once(w, 'f2', false, () => n++) && n === 1, 'once：条件不成立不触发');
}

console.log(fails ? '\n✗ ' + fails + ' 项失败' : '\n✓ 全部通过');
process.exit(fails ? 1 : 0);
