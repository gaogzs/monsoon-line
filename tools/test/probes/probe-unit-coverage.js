#!/usr/bin/env node
/* ============================================================
   单位覆盖探针（批次 8）

   对战役 cmp1 的全部关卡各跑一遍清场推进（probe-playthrough），汇总出现过的单位，检查：
     1. 禁用单位零出现：海鹦 puffin、黑曜岩 obsidian、砾石 gravel、独角鲸 narwhal、怪诞虫 hallucigenia
     2. 其余单位全覆盖：所有飞机 / 舰船 / 平台 / 设施目标至少出现一次
        （塘鹅 / 燕鸥 / 海马是批次 6 新增、只给玩家选、不作友军，所以不要求；调节单元 cell 每关都有）
     3. 被解禁的批次 6 内容都出现：蝠鲼 manta、高原中继 relay、火山灰 tephra（挂在少数玄武岩上）
     4. 敌方武器覆盖：下游的几种 NPC 弹药（vgt / vsr / otr / dl4 / vbn / dl6 / tephra / vsc / vzu）都有关卡用到

   用法：node tools/test/probes/probe-unit-coverage.js
   ============================================================ */
'use strict';
const Sim = require('../../lib/sim');
const { playthrough, BANNED } = require('./probe-playthrough');

const PLAYER_ONLY_NEW = ['gannet', 'tern', 'seahorse'];
const NEED_WEAPONS = ['vgt', 'vsr', 'otr', 'dl4', 'vbn', 'dl6', 'tephra', 'vsc', 'vzu'];
const REVIVED = ['manta', 'relay'];

const S = Sim.load({ seed: 1 }), sb = S.sandbox;
const ids = sb.CAMPAIGNS[0].missions.map(i => sb.MISSIONS[i].id);
const required = new Set();
sb.AIRCRAFT.forEach(a => required.add(a.id)); sb.SHIPS.forEach(a => required.add(a.id)); sb.PLATFORMS.forEach(a => required.add(a.id));
Object.keys(sb.TARGETS || {}).forEach(k => { if (k !== 'sower') required.add(k); });
BANNED.forEach(b => required.delete(b)); PLAYER_ONLY_NEW.forEach(b => required.delete(b));

const seen = new Set(), weapons = new Set(), perMission = {};
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('  ✗ ' + msg); } };
for (const id of ids) {
  const r = playthrough(id, { seed: 1 });
  perMission[id] = [...r.types];
  r.types.forEach(t => seen.add(t)); r.weapons.forEach(w => weapons.add(w));
  if (!r.ok) { console.log('  ! ' + id + ' 的全程模拟未通过：' + r.errors[0]); }
}
console.log('关卡 ' + ids.length + ' 个；出现过的单位 ' + seen.size + ' 种；敌方武器 ' + weapons.size + ' 种\n');

console.log('== 禁用单位 ==');
BANNED.forEach(b => ok(!seen.has(b), b + ' 不该出现，实际出现了'));
console.log('== 其余单位覆盖 ==');
const missing = [...required].filter(k => !seen.has(k));
ok(missing.length === 0, '没有出现的单位（' + missing.length + '）：' + missing.join(' '));
console.log('== 被解禁的批次 6 内容 ==');
REVIVED.forEach(k => ok(seen.has(k), k + ' 应至少出现一次'));
ok(weapons.has('tephra'), '火山灰 tephra 应挂在至少一架敌机上');
console.log('== 敌方武器 ==');
NEED_WEAPONS.forEach(w => ok(weapons.has(w), '敌方武器 ' + w + ' 没有关卡用到'));
console.log('\n' + (fails ? '✗ ' + fails + ' 项失败' : '✓ 全部通过'));
if (process.argv.includes('--by-mission')) ids.forEach(id => console.log(id + ': ' + perMission[id].sort().join(' ')));
process.exit(fails ? 1 : 0);
