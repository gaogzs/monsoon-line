#!/usr/bin/env node
/**
 * 把 js/ 下的全部脚本按加载顺序拼成两个共享 bundle（docs/systems/pages.md）
 *
 *   bundle/core.js   到 js/core/text.js 为止（version、changelog、math3d、text）
 *   bundle/game.js   其余全部
 *   语言包 locales/<语言>/text.gen.js 夹在两者之间，保持独立，不进 bundle
 *
 * 顺序的唯一权威仍是 gen-index.js；新增脚本放进对应层目录即可，提交时自动重新生成。
 * 开发调试：页面 URL 加 ?dev=1 加载散文件（逐文件断点）。
 *
 * 拼接规则：每个文件前加横幅，文件间补 ";\n"；文件顶层的 'use strict' 换成同长度注释
 * （这些文件靠顶层 var 导出全局，不能包 IIFE；拼接后保留指令会让整个 bundle 的严格性不一致）。
 *
 *   node tools/build/gen-bundle.js           生成并写回
 *   node tools/build/gen-bundle.js --check   只检查是否过期
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = require('../lib/root').ROOT;
const GI = require('./gen-index');

const OUT_DIR = path.join(ROOT, 'bundle');
const SPLIT_AT = 'js/core/text.js';        // core 到它为止（含）；语言包紧随其后

const STRICT_RE = /^(['"])use strict\1;?[ \t]*$/gm;

function pack(list) {
  return list.map(rel => {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
    const body = src.replace(STRICT_RE, m => '/* use strict */'.padEnd(m.length));
    return '/* ==== ' + rel + ' ==== */\n' + body.replace(/\s+$/, '') + '\n;\n';
  }).join('\n');
}

function hash(s) { return crypto.createHash('sha1').update(s).digest('hex').slice(0, 8); }

/** { files: {绝对路径→内容}, urls: {core, game}（带 ?v=哈希，相对仓库根）, count } */
function build() {
  const order = GI.order();
  const i = order.indexOf(SPLIT_AT);
  if (i < 0) throw new Error('加载顺序里找不到 ' + SPLIT_AT);
  const core = pack(order.slice(0, i + 1));
  const game = pack(order.slice(i + 1));
  const head = '/* 自动生成 —— 不要手改。tools/build/gen-bundle.js */\n';
  return {
    files: {
      [path.join(OUT_DIR, 'core.js')]: head + core,
      [path.join(OUT_DIR, 'game.js')]: head + game
    },
    urls: { core: 'bundle/core.js?v=' + hash(core), game: 'bundle/game.js?v=' + hash(game) },
    count: order.length
  };
}

module.exports = { build, OUT_DIR };

if (require.main === module) {
  const check = process.argv.includes('--check');
  const r = build();
  let stale = 0;
  for (const f of Object.keys(r.files)) {
    const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    if (check) { if (cur !== r.files[f]) { console.log(path.relative(ROOT, f) + ' 已过期 —— 跑一下 node tools/build/gen-bundle.js'); stale++; } }
    else { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, r.files[f]); }
  }
  if (check) { if (stale) process.exit(1); console.log('bundle 与源码一致'); }
  else console.log('已生成 bundle（' + r.count + ' 个脚本）');
}
