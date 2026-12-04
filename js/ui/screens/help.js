(function (Game) {
  'use strict';
  var $ = Game.$;
  $.buildHelpHTML = buildHelpHTML; $.bindHelpTabs = bindHelpTabs;

  /* ============================================================
     操作说明（「飞行手册」页 + 暂停菜单里的速查）

     两处各管各的：
       手册页   buildHelpHTML(false)  六个页签（快速上手 / 操作 / 看懂屏幕 / 武器与对抗 / 僚机与友军 / 进阶），
                                      面向玩家，用第二人称；页签切换由 bindHelpTabs 的事件委托负责
       暂停菜单 buildHelpHTML(true)   只放一屏速查：按键表 + 几条要点 + 指路到手册页

     写文案的约定：
       - 不写具体数值（距离、时间、百分比、高度阈值）。这些数会随平衡调整改变，
         文字里写死就会过期；要说"远 / 近 / 一小会儿"就用定性的词。
       - 每条文本都是字面量的 T 键（在 ui.screens.help 之下），文字在 locales/<语言>/text/ui/screens/help.json。
       - 图标是按 HUD 上的真实样子画的（见下面的 HELP_ICONS），没有 icon 的条目只写文字。
     ============================================================ */

  /* 实战指南：图标是按 HUD 上的真实样子画的（颜色、虚实、位置与游戏内一致）。
     HELP_ICONS 的 viewBox 统一是 0 0 56 44；没有 icon 的条目只写文字。 */
  var HELP_ICONS = (function () {
    var AMB = '#ffb03a', RD = '#ff4d4d', CYN = '#45d6ff', PALE = '#cfe0ec', GRY = 'rgba(150,170,180,0.55)';
    function hbr(x0, y0, x1, y1, c, col, sw) {
      return '<path d="M' + x0 + ' ' + (y0 + c) + 'V' + y0 + 'H' + (x0 + c) +
        'M' + (x1 - c) + ' ' + y0 + 'H' + x1 + 'V' + (y0 + c) +
        'M' + x1 + ' ' + (y1 - c) + 'V' + y1 + 'H' + (x1 - c) +
        'M' + (x0 + c) + ' ' + y1 + 'H' + x0 + 'V' + (y1 - c) +
        '" fill="none" stroke="' + col + '" stroke-width="' + (sw || 2) + '"/>';
    }
    function txt(s, col, y) {
      return '<text x="28" y="' + (y || 40) + '" text-anchor="middle" font-family="Consolas,monospace" font-weight="bold" font-size="8" fill="' + col + '">' + s + '</text>';
    }
    function key(k) {
      return '<rect x="19" y="8" width="18" height="16" rx="3" fill="#101a23" stroke="#2a3d4c" stroke-width="1.2"/>' +
        '<text x="28" y="20" text-anchor="middle" font-family="Consolas,monospace" font-weight="bold" font-size="10" fill="' + PALE + '">' + k + '</text>';
    }
    return {
      /* 锁定环：实线 = 在锁，进度往前走 */
      lockRing: '<circle cx="28" cy="20" r="15" fill="none" stroke="' + AMB + '" stroke-width="2.4" stroke-dasharray="70 24" transform="rotate(-90 28 20)"/>' + hbr(20, 12, 36, 28, 5, AMB),
      /* 锁定环：虚线 = 锁不上，进度往回掉 */
      lockDash: '<circle cx="28" cy="20" r="15" fill="none" stroke="rgba(255,176,58,0.45)" stroke-width="2" stroke-dasharray="4 4"/>' + hbr(20, 12, 36, 28, 5, 'rgba(255,176,58,0.45)'),
      /* LOCK：双层角框 + 字 */
      lockDouble: hbr(19, 11, 37, 29, 5, AMB, 2) + hbr(23, 15, 33, 25, 3, AMB, 1.4) + txt('LOCK', AMB),
      /* 框下无字：淡橙框 */
      rngNone: hbr(20, 12, 36, 28, 5, 'rgba(255,176,58,0.45)'),
      rngIn: hbr(20, 12, 36, 28, 5, AMB) + txt('IN RNG', AMB),
      rngNez: hbr(20, 12, 36, 28, 5, RD, 2.4) + txt('NEZ', RD),
      /* 武器视场：三态并排（灰虚 / 橙虚 / 红实） */
      cone: '<circle cx="11" cy="20" r="6" fill="none" stroke="' + GRY + '" stroke-width="1.3" stroke-dasharray="3 3"/>' +
        '<circle cx="28" cy="20" r="6" fill="none" stroke="rgba(255,176,58,0.45)" stroke-width="1.3" stroke-dasharray="3 3"/>' +
        '<circle cx="45" cy="20" r="6" fill="none" stroke="' + RD + '" stroke-width="1.6"/>',
      /* 机炮预测圈：实线 = 射程内，虚线 = 射程外 */
      gunSolid: '<circle cx="28" cy="20" r="9" fill="none" stroke="rgba(255,228,150,0.8)" stroke-width="1.4"/><circle cx="28" cy="20" r="1.6" fill="rgba(255,244,200,0.95)"/>',
      gunDash: '<circle cx="28" cy="20" r="9" fill="none" stroke="rgba(255,228,150,0.55)" stroke-width="1.4" stroke-dasharray="3 4"/><circle cx="28" cy="20" r="1.6" fill="rgba(255,244,200,0.55)"/>',
      /* 告警字样 */
      spike: '<rect x="6" y="12" width="44" height="18" rx="3" fill="none" stroke="' + AMB + '" stroke-width="1.2"/>' + txt('SPIKE', AMB, 25),
      missile: '<rect x="4" y="12" width="48" height="18" rx="3" fill="none" stroke="' + RD + '" stroke-width="1.2"/>' + txt('MISSILE', RD, 25),
      /* RWR 环：琥珀环 + 红点（近）+ 琥珀点（远） */
      rwr: '<circle cx="28" cy="20" r="16" fill="none" stroke="rgba(255,176,58,0.35)" stroke-width="1"/>' +
        '<circle cx="28" cy="20" r="8.8" fill="none" stroke="rgba(255,176,58,0.25)" stroke-width="1"/>' +
        '<circle cx="36" cy="10" r="3.2" fill="none" stroke="' + RD + '" stroke-width="2"/>' +
        '<circle cx="15" cy="27" r="2.4" fill="' + AMB + '"/>',
      /* 按键 + 热焰火花 */
      flare: key('V') + '<circle cx="38" cy="12" r="2.2" fill="#ff9a3c"/><circle cx="44" cy="22" r="2.6" fill="#ffcf5c"/><circle cx="36" cy="32" r="2" fill="#ff9a3c"/><circle cx="48" cy="34" r="1.4" fill="' + PALE + '"/>',
      keyN: key('N'),
      keyG: key('G'),
      /* 3/9 线：飞机俯视 + 正横的导弹 */
      beam: '<path d="M14 6 L20 22 L14 19 L8 22 Z" fill="' + PALE + '"/>' +
        '<path d="M28 14 L52 14" stroke="' + RD + '" stroke-width="1.6" stroke-dasharray="3 3"/>' +
        '<path d="M42 14 L50 14 M47 11 L50 14 L47 17" fill="none" stroke="' + RD + '" stroke-width="1.6"/>' +
        '<path d="M14 22 Q28 30 40 22" fill="none" stroke="' + CYN + '" stroke-width="1" stroke-dasharray="2 2"/>',
      /* CIWS：圆 + 四向短线 */
      ciws: '<circle cx="28" cy="20" r="11" fill="none" stroke="' + AMB + '" stroke-width="1.2"/>' +
        '<path d="M28 12 V16 M28 24 V28 M20 20 H24 M32 20 H36" stroke="' + AMB + '" stroke-width="1.4"/>',
      /* 低空：地形轮廓（雷达看不见） */
      lowAlt: '<path d="M6 36 L20 18 L28 28 L34 22 L50 36 Z" fill="none" stroke="' + GRY + '" stroke-width="1.4"/>'
    };
  })();

  var TABS = [
    { id: 'start', title: T('ui.screens.help.tab.start'), sections: [
      { title: T('ui.screens.help.section.start.flow.title'), paras: T.all('ui.screens.help.section.start.flow.paras') },
      { title: T('ui.screens.help.section.start.fly.title'), paras: T.all('ui.screens.help.section.start.fly.paras') },
      { title: T('ui.screens.help.section.start.lock.title'), lead: T('ui.screens.help.section.start.lock.lead'), cards: [
          { icon: 'lockRing', name: T('ui.screens.help.section.start.lock.card.lockRing.name'), text: T('ui.screens.help.section.start.lock.card.lockRing.text') },
          { icon: 'lockDash', name: T('ui.screens.help.section.start.lock.card.lockDash.name'), text: T('ui.screens.help.section.start.lock.card.lockDash.text') },
          { icon: 'lockDouble', name: T('ui.screens.help.section.start.lock.card.lockDouble.name'), text: T('ui.screens.help.section.start.lock.card.lockDouble.text') },
          { icon: 'rngNone', name: T('ui.screens.help.section.start.lock.card.rngNone.name'), text: T('ui.screens.help.section.start.lock.card.rngNone.text') },
          { icon: 'rngIn', name: T('ui.screens.help.section.start.lock.card.rngIn.name'), text: T('ui.screens.help.section.start.lock.card.rngIn.text') },
          { icon: 'rngNez', name: T('ui.screens.help.section.start.lock.card.rngNez.name'), text: T('ui.screens.help.section.start.lock.card.rngNez.text') }
        ] },
      { title: T('ui.screens.help.section.start.fire.title'), paras: T.all('ui.screens.help.section.start.fire.paras'), cards: [
          { icon: 'gunSolid', name: T('ui.screens.help.section.start.fire.card.gunSolid.name'), text: T('ui.screens.help.section.start.fire.card.gunSolid.text') },
          { icon: 'gunDash', name: T('ui.screens.help.section.start.fire.card.gunDash.name'), text: T('ui.screens.help.section.start.fire.card.gunDash.text') }
        ] },
      { title: T('ui.screens.help.section.start.threat.title'), lead: T('ui.screens.help.section.start.threat.lead'), cards: [
          { icon: 'spike', name: T('ui.screens.help.section.start.threat.card.spike.name'), text: T('ui.screens.help.section.start.threat.card.spike.text') },
          { icon: 'missile', name: T('ui.screens.help.section.start.threat.card.missile.name'), text: T('ui.screens.help.section.start.threat.card.missile.text') },
          { icon: 'flare', name: T('ui.screens.help.section.start.threat.card.flare.name'), text: T('ui.screens.help.section.start.threat.card.flare.text') },
          { icon: 'beam', name: T('ui.screens.help.section.start.threat.card.beam.name'), text: T('ui.screens.help.section.start.threat.card.beam.text') }
        ] },
      { title: T('ui.screens.help.section.start.resupply.title'), paras: T.all('ui.screens.help.section.start.resupply.paras') },
      { title: T('ui.screens.help.section.start.fail.title'), bullets: T.all('ui.screens.help.section.start.fail.bullets') }
    ] },
    { id: 'keys', title: T('ui.screens.help.tab.keys'), sections: [
      { title: T('ui.screens.help.section.keys.ctrl.title'), paras: T.all('ui.screens.help.section.keys.ctrl.paras') }
    ] },
    { id: 'screen', title: T('ui.screens.help.tab.screen'), sections: [
      { title: T('ui.screens.help.section.screen.top.title'), paras: T.all('ui.screens.help.section.screen.top.paras'), cards: [
          { icon: 'missile', name: T('ui.screens.help.section.screen.top.card.aMissile.name'), text: T('ui.screens.help.section.screen.top.card.aMissile.text') },
          { icon: 'spike', name: T('ui.screens.help.section.screen.top.card.aSpike.name'), text: T('ui.screens.help.section.screen.top.card.aSpike.text') },
          { icon: 'lowAlt', name: T('ui.screens.help.section.screen.top.card.aTerrain.name'), text: T('ui.screens.help.section.screen.top.card.aTerrain.text') },
          { name: T('ui.screens.help.section.screen.top.card.aStall.name'), text: T('ui.screens.help.section.screen.top.card.aStall.text') },
          { name: T('ui.screens.help.section.screen.top.card.aWinch.name'), text: T('ui.screens.help.section.screen.top.card.aWinch.text') },
          { name: T('ui.screens.help.section.screen.top.card.aArena.name'), text: T('ui.screens.help.section.screen.top.card.aArena.text') },
          { name: T('ui.screens.help.section.screen.top.card.aResupply.name'), text: T('ui.screens.help.section.screen.top.card.aResupply.text') },
          { icon: 'keyN', name: T('ui.screens.help.section.screen.top.card.aEmcon.name'), text: T('ui.screens.help.section.screen.top.card.aEmcon.text') },
          { name: T('ui.screens.help.section.screen.top.card.aMisc.name'), text: T('ui.screens.help.section.screen.top.card.aMisc.text') }
        ] },
      { title: T('ui.screens.help.section.screen.box.title'), paras: T.all('ui.screens.help.section.screen.box.paras') },
      { title: T('ui.screens.help.section.screen.radar.title'), paras: T.all('ui.screens.help.section.screen.radar.paras') },
      { title: T('ui.screens.help.section.screen.radio.title'), paras: T.all('ui.screens.help.section.screen.radio.paras') }
    ] },
    { id: 'weapons', title: T('ui.screens.help.tab.weapons'), sections: [
      { title: T('ui.screens.help.section.weapons.seeker.title'), cards: [
          { name: T('ui.screens.help.section.weapons.seeker.card.ir.name'), text: T('ui.screens.help.section.weapons.seeker.card.ir.text') },
          { name: T('ui.screens.help.section.weapons.seeker.card.radar.name'), text: T('ui.screens.help.section.weapons.seeker.card.radar.text') },
          { name: T('ui.screens.help.section.weapons.seeker.card.eo.name'), text: T('ui.screens.help.section.weapons.seeker.card.eo.text') },
          { name: T('ui.screens.help.section.weapons.seeker.card.ground.name'), text: T('ui.screens.help.section.weapons.seeker.card.ground.text') },
          { name: T('ui.screens.help.section.weapons.seeker.card.gun.name'), text: T('ui.screens.help.section.weapons.seeker.card.gun.text') }
        ] },
      { title: T('ui.screens.help.section.weapons.pods.title'), paras: T.all('ui.screens.help.section.weapons.pods.paras') },
      { title: T('ui.screens.help.section.weapons.aa.title'), paras: T.all('ui.screens.help.section.weapons.aa.paras') },
      { title: T('ui.screens.help.section.weapons.cell.title'), paras: T.all('ui.screens.help.section.weapons.cell.paras') }
    ] },
    { id: 'wing', title: T('ui.screens.help.tab.wing'), sections: [
      { title: T('ui.screens.help.section.wing.cmd.title'), lead: T('ui.screens.help.section.wing.cmd.lead'), cards: [
          { name: T('ui.screens.help.section.wing.cmd.card.spread.name'), text: T('ui.screens.help.section.wing.cmd.card.spread.text') },
          { name: T('ui.screens.help.section.wing.cmd.card.focus.name'), text: T('ui.screens.help.section.wing.cmd.card.focus.text') },
          { name: T('ui.screens.help.section.wing.cmd.card.cover.name'), text: T('ui.screens.help.section.wing.cmd.card.cover.text') }
        ] },
      { title: T('ui.screens.help.section.wing.drone.title'), paras: T.all('ui.screens.help.section.wing.drone.paras') },
      { title: T('ui.screens.help.section.wing.who.title'), paras: T.all('ui.screens.help.section.wing.who.paras') }
    ] },
    { id: 'adv', title: T('ui.screens.help.tab.adv'), sections: [
      { title: T('ui.screens.help.section.adv.energy.title'), paras: T.all('ui.screens.help.section.adv.energy.paras') },
      { title: T('ui.screens.help.section.adv.highg.title'), paras: T.all('ui.screens.help.section.adv.highg.paras') },
      { title: T('ui.screens.help.section.adv.alt.title'), paras: T.all('ui.screens.help.section.adv.alt.paras') },
      { title: T('ui.screens.help.section.adv.dodge.title'), paras: T.all('ui.screens.help.section.adv.dodge.paras') },
      { title: T('ui.screens.help.section.adv.sea.title'), paras: T.all('ui.screens.help.section.adv.sea.paras') }
    ] }
  ];

  /* 按键表。键名里有中文的（鼠标……）走文本，其余是字面量 */
  var KEYS = [
    { id: 'view', title: T('ui.screens.help.keys.view.title'), rows: [
      { id: 'mouse', key: T('ui.screens.help.keys.view.row.mouse.key'), desc: T('ui.screens.help.keys.view.row.mouse.desc') },
      { id: 'click', key: T('ui.screens.help.keys.view.row.click.key'), desc: T('ui.screens.help.keys.view.row.click.desc') },
      { id: 'c', key: 'C', desc: T('ui.screens.help.keys.view.row.c.desc') },
      { id: 'look', key: '↑ ↓ ← →', desc: T('ui.screens.help.keys.view.row.look.desc') },
      { id: 'm', key: 'M', desc: T('ui.screens.help.keys.view.row.m.desc') }
    ] },
    { id: 'fly', title: T('ui.screens.help.keys.fly.title'), rows: [
      { id: 'pitch', key: 'W / S', desc: T('ui.screens.help.keys.fly.row.pitch.desc') },
      { id: 'roll', key: 'A / D', desc: T('ui.screens.help.keys.fly.row.roll.desc') },
      { id: 'yaw', key: 'Q / E', desc: T('ui.screens.help.keys.fly.row.yaw.desc') },
      { id: 'thr', key: 'Shift / Ctrl', desc: T('ui.screens.help.keys.fly.row.thr.desc') },
      { id: 'wheel', key: T('ui.screens.help.keys.fly.row.wheel.key'), desc: T('ui.screens.help.keys.fly.row.wheel.desc') },
      { id: 'g', key: 'G', desc: T('ui.screens.help.keys.fly.row.g.desc') },
      { id: 'psm', key: 'G + Ctrl', desc: T('ui.screens.help.keys.fly.row.psm.desc') }
    ] },
    { id: 'weapon', title: T('ui.screens.help.keys.weapon.title'), rows: [
      { id: 'gun', key: T('ui.screens.help.keys.weapon.row.gun.key'), desc: T('ui.screens.help.keys.weapon.row.gun.desc') },
      { id: 'special', key: T('ui.screens.help.keys.weapon.row.special.key'), desc: T('ui.screens.help.keys.weapon.row.special.desc') },
      { id: 'target', key: 'F / Tab', desc: T('ui.screens.help.keys.weapon.row.target.desc') },
      { id: 'loadout', key: 'R', desc: T('ui.screens.help.keys.weapon.row.loadout.desc') },
      { id: 'flare', key: 'V', desc: T('ui.screens.help.keys.weapon.row.flare.desc') }
    ] },
    { id: 'sys', title: T('ui.screens.help.keys.sys.title'), rows: [
      { id: 'wing', key: '1 / 2 / 3', desc: T('ui.screens.help.keys.sys.row.wing.desc') },
      { id: 'emcon', key: 'N', desc: T('ui.screens.help.keys.sys.row.emcon.desc') }
    ] },
    { id: 'ui', title: T('ui.screens.help.keys.ui.title'), rows: [
      { id: 'pause', key: 'H / Esc', desc: T('ui.screens.help.keys.ui.row.pause.desc') }
    ] }
  ];

  /* 暂停菜单速查用到的按键行：[组 id, 行 id] */
  var QUICK_ROWS = [["view", "mouse"], ["view", "c"], ["fly", "pitch"], ["fly", "thr"], ["weapon", "gun"], ["weapon", "special"], ["weapon", "target"], ["weapon", "loadout"], ["weapon", "flare"], ["sys", "wing"], ["sys", "emcon"], ["view", "m"], ["ui", "pause"]];
  var QUICK_TIPS = T.all('ui.screens.help.quick.tip_list');

  var lastTab = 'start';

  function cardsHTML(cards) {
    var out = '<div class="gd-grid">', i, c;
    for (i = 0; i < cards.length; i++) {
      c = cards[i];
      out += '<div class="gd-card">' +
        (c.icon ? '<div class="gd-ico"><svg viewBox="0 0 56 44" aria-hidden="true">' + HELP_ICONS[c.icon] + '</svg></div>' : '') +
        '<div class="gd-txt"><b>' + c.name + '</b>' + c.text + '</div></div>';
    }
    return out + '</div>';
  }

  function sectionHTML(s) {
    var out = '<div class="gd-sec"><h3 class="gd-h">' + s.title + '</h3>', i;
    if (s.lead) out += '<p class="khelp">' + s.lead + '</p>';
    if (s.paras) for (i = 0; i < s.paras.length; i++) out += '<p class="mp">' + s.paras[i] + '</p>';
    if (s.cards) out += cardsHTML(s.cards);
    if (s.bullets) {
      out += '<ul class="tips">';
      for (i = 0; i < s.bullets.length; i++) out += '<li>' + s.bullets[i] + '</li>';
      out += '</ul>';
    }
    return out + '</div>';
  }

  function keysTableHTML() {
    var out = '', g, r, i, j;
    for (i = 0; i < KEYS.length; i++) {
      g = KEYS[i];
      out += '<div class="gd-sec"><h3 class="gd-h">' + g.title + '</h3><table class="keymap">';
      for (j = 0; j < g.rows.length; j++) {
        r = g.rows[j];
        out += '<tr><td><kbd>' + r.key + '</kbd></td><td>' + r.desc + '</td></tr>';
      }
      out += '</table></div>';
    }
    return out;
  }

  function manualHTML() {
    var tabs = '', panes = '', i, j, t;
    for (i = 0; i < TABS.length; i++) {
      t = TABS[i];
      tabs += '<button class="mtab' + (t.id === lastTab ? ' on' : '') + '" data-mtab="' + t.id + '">' + t.title + '</button>';
      panes += '<div class="mpane' + (t.id === lastTab ? ' on' : '') + '" data-mpane="' + t.id + '">';
      if (t.id === 'keys') panes += keysTableHTML();
      for (j = 0; j < t.sections.length; j++) panes += sectionHTML(t.sections[j]);
      panes += '</div>';
    }
    return '<div class="manual"><div class="mtabs">' + tabs + '</div>' + panes + '</div>';
  }

  /** 暂停菜单里的速查：按键表 + 要点 + 指路。单栏、没有图标 */
  function quickHTML() {
    var out = '<h4>' + T('ui.screens.help.quick.keys') + '</h4><table>', i, q, g, r, k;
    for (i = 0; i < QUICK_ROWS.length; i++) {
      q = QUICK_ROWS[i];
      for (g = 0; g < KEYS.length; g++) if (KEYS[g].id === q[0]) break;
      for (r = 0; r < KEYS[g].rows.length; r++) if (KEYS[g].rows[r].id === q[1]) break;
      k = KEYS[g].rows[r];
      out += '<tr><td><kbd>' + k.key + '</kbd></td><td>' + k.desc + '</td></tr>';
    }
    out += '</table><h4>' + T('ui.screens.help.quick.tips') + '</h4><ul class="tips">';
    for (i = 0; i < QUICK_TIPS.length; i++) out += '<li>' + QUICK_TIPS[i] + '</li>';
    return out + '</ul><p class="khelp">' + T('ui.screens.help.quick.more') + '</p>';
  }

  /** forPause=true：暂停菜单的速查；否则是手册页的六页签内容 */
  function buildHelpHTML(forPause) {
    return forPause ? quickHTML() : manualHTML();
  }

  /* 页签切换：事件委托挂在 #helpBody 上，内容重建（buildHelpPage 每次重写 innerHTML）后仍然有效 */
  function showTab(root, id) {
    var nodes = root.querySelectorAll('[data-mtab], [data-mpane]'), i, n, on;
    lastTab = id;
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      on = (n.getAttribute('data-mtab') || n.getAttribute('data-mpane')) === id;
      n.classList.toggle('on', on);
    }
    if (root.scrollTo) root.scrollTo(0, 0); else root.scrollTop = 0;
  }

  function bindHelpTabs(root) {
    if (!root || root.__mtabsBound) return;
    root.__mtabsBound = true;
    root.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-mtab]') : null;
      if (!b) return;
      showTab(root, b.getAttribute('data-mtab'));
      if (typeof SFX !== 'undefined') SFX.click();
    });
  }
})(Game);
