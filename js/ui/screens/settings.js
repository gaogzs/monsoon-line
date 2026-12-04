(function (Game) {
  'use strict';
  var $ = Game.$;
  $.loadSettings = loadSettings; $.applyAudioSettings = applyAudioSettings; $.applyRenderMode = applyRenderMode; $.buildSettingsInto = buildSettingsInto; $.resetSettings = resetSettings;

  /* ============================================================
     设置
     —— 独立设置页与暂停菜单内的设置页共用同一套定义与生成器
     ============================================================ */
  var SET_KEY = 'monsoonline.settings.v1';

  var DEFAULTS = {
    volMaster: 45,
    volEngine: 45,
    volSfx: 85,
    muted: false,
    fov: 56,
    camDist: 10,
    camHeight: 8,
    hudOpacity: 100,
    hudScale: 100,
    compass: true,
    pitchLadder: true,
    targetMarkers: true,
    // 0 = 追尾，1 = 座舱，2 = 目标。只能在这里改，没有热切换键。
    camMode: 0,
    // 追尾镜头飞机快出画时怎么办：0 = 静态拉远，1 = 侧滑软钳，2 = 拉远带滞回
    camFrame: 0,
    // 模型渲染：0 = 自动（有 WebGL2 就用），1 = 兼容（2D 画家算法）。见 render.js 的 setMode
    renderMode: 0,
    // 画面（只影响 WebGL）：0 = 标准（关软粒子），1 = 高
    gfxQuality: 1
  };

  $.S = {};

  var SET_GROUPS = [
    {
      title: T('ui.screens.settings.SET_GROUPS.i0.title'),
      hint: T('ui.screens.settings.SET_GROUPS.i0.hint'),
      items: [
        { k: 'volMaster', label: T('ui.screens.settings.SET_GROUPS.i0.items.i0.label'), type: 'range', min: 0, max: 100, unit: '%' },
        { k: 'volEngine', label: T('ui.screens.settings.SET_GROUPS.i0.items.i1.label'), type: 'range', min: 0, max: 100, unit: '%' },
        { k: 'volSfx', label: T('ui.screens.settings.SET_GROUPS.i0.items.i2.label'), type: 'range', min: 0, max: 100, unit: '%' },
        { k: 'muted', label: T('ui.screens.settings.SET_GROUPS.i0.items.i3.label'), type: 'toggle' }
      ]
    },
    {
      title: T('ui.screens.settings.SET_GROUPS.i1.title'),
      hint: T('ui.screens.settings.SET_GROUPS.i1.hint'),
      items: [
        /* 机位选项暂时隐藏：座舱 / 目标视角问题太多，只开放追尾。
           相机代码保留，修好后把这一项加回来、去掉 loadSettings 里的强制归零即可。 */
        { k: 'fov', label: T('ui.screens.settings.SET_GROUPS.i1.items.i0.label'), type: 'range', min: 38, max: 100, unit: '°' },
        { k: 'camDist', label: T('ui.screens.settings.SET_GROUPS.i1.items.i1.label'), type: 'range', min: 2, max: 10, unit: ' m' },
        { k: 'camHeight', label: T('ui.screens.settings.SET_GROUPS.i1.items.i2.label'), type: 'range', min: -15, max: 10, unit: ' m' }
        /* 出画处理选项暂时隐藏，只用"静态拉远"（camFrame = 0）。侧滑软钳 / 拉远带滞回
           的代码保留（updateCamera 里 camFrame 1 / 2 两支），要放出来时把下面这项加回来、
           去掉 loadSettings 里的强制归零即可：
           { k: 'camFrame', label: '出画处理', type: 'select', options: [
             { v: 0, t: '静态拉远' }, { v: 1, t: '侧滑软钳' }, { v: 2, t: '拉远带滞回' }
           ] } */
      ]
    },
    {
      title: T('ui.screens.settings.SET_GROUPS.i2.title'),
      items: [
        { k: 'hudScale', label: T('ui.screens.settings.SET_GROUPS.i2.items.i0.label'), type: 'range', min: 70, max: 160, unit: '%' },
        { k: 'hudOpacity', label: T('ui.screens.settings.SET_GROUPS.i2.items.i1.label'), type: 'range', min: 25, max: 100, unit: '%' },
        { k: 'compass', label: T('ui.screens.settings.SET_GROUPS.i2.items.i2.label'), type: 'toggle' },
        { k: 'pitchLadder', label: T('ui.screens.settings.SET_GROUPS.i2.items.i3.label'), type: 'toggle' },
        { k: 'targetMarkers', label: T('ui.screens.settings.SET_GROUPS.i2.items.i4.label'), type: 'toggle' },
        /* 兼容模式给拿不到 WebGL2 的老显卡 / 远程桌面用：遮挡会按"每个面的平均深度"排，
           翼下挂弹偶尔会透到机翼上面。 */
        { k: 'renderMode', label: T('ui.screens.settings.SET_GROUPS.i2.items.i5.label'), type: 'select', options: [
          { v: 0, t: T('ui.screens.settings.SET_GROUPS.i2.items.i5.options.i0.t') }, { v: 1, t: T('ui.screens.settings.SET_GROUPS.i2.items.i5.options.i1.t') }
        ] },
        /* 集成显卡掉帧时选"标准"。兼容（2D）模式下这项不起作用。 */
        { k: 'gfxQuality', label: T('ui.screens.settings.SET_GROUPS.i2.items.i6.label'), type: 'select', options: [
          { v: 0, t: T('ui.screens.settings.SET_GROUPS.i2.items.i6.options.i0.t') }, { v: 1, t: T('ui.screens.settings.SET_GROUPS.i2.items.i6.options.i1.t') }
        ] }
      ]
    }
  ];

  function loadSettings() {
    var o = {}, k;
    for (k in DEFAULTS) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) o[k] = DEFAULTS[k];
    try {
      var raw = window.localStorage.getItem(SET_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        for (k in saved) {
          if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) o[k] = saved[k];
        }
      }
    } catch (e) { /* 无痕模式或禁用存储时静默降级 */ }
    o.camMode = 0;     // 只开放追尾机位 —— 旧存档里选过座舱 / 目标的也拉回来
    // 旧存档可能超出新范围（距离曾经到 30、高度到 60）
    o.camDist = Math.min(10, Math.max(2, +o.camDist || DEFAULTS.camDist));
    o.camHeight = isFinite(+o.camHeight) ? Math.min(10, Math.max(-15, +o.camHeight)) : DEFAULTS.camHeight;
    o.camFrame = 0;    // 出画处理只开放"静态拉远" —— 旧存档里选过另外两种的也拉回来
    return o;
  }

  function saveSettings() {
    try { window.localStorage.setItem(SET_KEY, JSON.stringify($.S)); } catch (e) {}
  }

  function applyAudioSettings() {
    if (typeof SFX.setVolumes !== 'function') return;
    SFX.setVolumes($.S.volMaster / 100, $.S.volEngine / 100, $.S.volSfx / 100);
    SFX.setMuted(!!$.S.muted);
  }

  function onSettingChanged(key) {
    saveSettings();
    if (key === 'volMaster' || key === 'volEngine' || key === 'volSfx' || key === 'muted') {
      applyAudioSettings();
    }
    if (key === 'renderMode' || key === 'gfxQuality') applyRenderMode();
    // 视角与显示类不需要额外动作：渲染每帧直接读 S
  }

  function applyRenderMode() {
    if (Renderer.setMode) Renderer.setMode($.S.renderMode === 1 ? '2d' : 'auto');
    if (Renderer.setQuality) Renderer.setQuality($.S.gfxQuality === 0 ? 0 : 1);
  }

  function makeSetRow(item) {
    var row = document.createElement('div');
    row.className = 'set-row';

    var lab = document.createElement('label');
    lab.textContent = item.label;
    row.appendChild(lab);

    if (item.type === 'select') {
      /* 下拉选择：给那些**不该热切换**的选项用。

         视角模式原来绑在 C 键上，按一下就换 —— 问题是误触的代价很大：
         画面在一瞬间变成另一个机位，玩家会当场失去态势感知，
         而空战里那一秒往往就是生死。放进设置里就必须主动选、确认。 */
      var sel = document.createElement('select');
      sel.className = 'set-select';
      for (var oi = 0; oi < item.options.length; oi++) {
        var op = document.createElement('option');
        op.value = item.options[oi].v;
        op.textContent = item.options[oi].t;
        if ($.S[item.k] === item.options[oi].v) op.selected = true;
        sel.appendChild(op);
      }
      sel.addEventListener('change', function () {
        $.S[item.k] = parseInt(sel.value, 10);
        onSettingChanged(item.k);
      });
      row.appendChild(sel);
      row.appendChild(document.createElement('span'));
    } else if (item.type === 'range') {
      var inp = document.createElement('input');
      inp.type = 'range';
      inp.min = item.min; inp.max = item.max; inp.step = item.step || 1;
      inp.value = $.S[item.k];

      var val = document.createElement('span');
      val.className = 'set-val';
      val.textContent = inp.value + (item.unit || '');

      inp.addEventListener('input', function () {
        $.S[item.k] = parseFloat(inp.value);
        val.textContent = inp.value + (item.unit || '');
        onSettingChanged(item.k);
      });

      row.appendChild(inp);
      row.appendChild(val);
    } else {
      var btn = document.createElement('button');
      btn.className = 'set-toggle' + ($.S[item.k] ? ' on' : '');
      btn.textContent = $.S[item.k] ? T('ui.screens.settings.makeSetRow.textContent.s1') : T('ui.screens.settings.makeSetRow.textContent.s2');
      btn.addEventListener('click', function () {
        $.S[item.k] = !$.S[item.k];
        btn.className = 'set-toggle' + ($.S[item.k] ? ' on' : '');
        btn.textContent = $.S[item.k] ? T('ui.screens.settings.makeSetRow.textContent.s3') : T('ui.screens.settings.makeSetRow.textContent.s4');
        onSettingChanged(item.k);
      });
      row.appendChild(btn);
      row.appendChild(document.createElement('span'));
    }
    return row;
  }

  /** 把整套设置控件渲染进任意容器（设置页 / 暂停菜单） */
  function buildSettingsInto(container) {
    if (!container) return;
    container.innerHTML = '';
    var col = document.createElement('div');
    col.className = 'set-col';

    for (var g = 0; g < SET_GROUPS.length; g++) {
      var grp = SET_GROUPS[g];
      var h = document.createElement('div');
      h.className = 'set-group';
      h.textContent = grp.title;
      col.appendChild(h);

      for (var i = 0; i < grp.items.length; i++) {
        col.appendChild(makeSetRow(grp.items[i]));
      }
      if (grp.hint) {
        var hint = document.createElement('div');
        hint.className = 'set-hint';
        hint.textContent = grp.hint;
        col.appendChild(hint);
      }
    }
    container.appendChild(col);
  }

  function resetSettings() {
    var k;
    for (k in DEFAULTS) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) $.S[k] = DEFAULTS[k];
    saveSettings();
    applyAudioSettings();
    buildSettingsInto(document.getElementById('setWrap'));
    buildSettingsInto(document.getElementById('pauseSettings'));
  }
})(Game);
