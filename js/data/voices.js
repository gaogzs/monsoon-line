'use strict';

/* ============================================================
   无线电台词
   事件 = 数组，元素 { who, cls, tx, gap }
     cls: 'ally' | 'enemy' | 'cmd' | 'fx'
     gap: 该行念完后等待的秒数
   ============================================================ */
var VOICES = {

  /* ==================== 分水岭行动（v3.9 重写）====================
     台词不在这里：关卡脚本用 w.radio.raw 现播（文本在 locales/zh-CN/text/missions/<关>.json），
     成功收尾时友军欢呼由关卡写进 w.winCheers。这里只需要每关一个空壳（启动预检要求 VOICES[id] 存在）。 */
  m01: {},
  m02: {},
  m03: {},
  m04: {},
  m05: {},
  m06: {},
  m07: {},
  m08: {},
  m09: {},
  m10: {},
  m11: {},
  m12: {},
  m13: {},
  m14: {},
  m15: {},

  /* ==================== 随机遭遇 · 第四周 ==================== */
  sk1: {
    start: [
      { who: 'SEXTANT', cls: 'cmd', tx: T('data.voices.VOICES.sk1.start.i0.tx'), gap: 1.1 },
      { who: 'VESPER-2', cls: 'ally', tx: T('data.voices.VOICES.sk1.start.i1.tx'), gap: 0.9 },
      { who: 'SEXTANT', cls: 'cmd', tx: T('data.voices.VOICES.sk1.start.i2.tx'), gap: 1.4 },
      { who: 'SEXTANT', cls: 'cmd', tx: T('data.voices.VOICES.sk1.start.i3.tx'), gap: 1.8 },
      { who: 'SEXTANT', cls: 'cmd', tx: T('data.voices.VOICES.sk1.start.i4.tx'), gap: 1.2 }
    ],
    win: [
      { who: 'VESPER-3', cls: 'ally', tx: T('data.voices.VOICES.sk1.win.i0.tx'), gap: 1.4 },
      { who: 'SEXTANT', cls: 'cmd', tx: T('data.voices.VOICES.sk1.win.i1.tx'), gap: 1.3 },
      { who: 'SEXTANT', cls: 'cmd', tx: T('data.voices.VOICES.sk1.win.i2.tx'), gap: 1.0 }
    ],
    lose: [
      { who: 'SEXTANT', cls: 'cmd', tx: T('data.voices.VOICES.sk1.lose.i0.tx'), gap: 0.8 }
    ]
  }
};
