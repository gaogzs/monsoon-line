/* ============================================================
   任务 02 · 铁砧之下（空壳：等待按 docs/world/MISSION-REVISION.md 写完整）
   ============================================================ */
Registry.mission({
  order: 20,
  id: 'm02',
  no: 'OPERATION 02',
  name: T('missions.m02.name'),
  en: 'UNDER THE ANVIL',
  loc: T('missions.m02.loc'),
  geo: { lat: 11.8, lon: 133.6 },
  date: '2078.03.17 / 0540L',
  altStart: 4000,
  speedStart: 320,
  axis: 190,                 // 世界 +z 的真方位（°）
  arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
  resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
  time: { hour: 5.67 },

  prose: T('missions.m02.prose'),
  objectives: T.all('missions.m02.objectives'),
  threats: T.all('missions.m02.threats'),
  intel: T('missions.m02.intel'),
  map: [
    { x: 0, z: -26000, type: 'start', label: T('missions.m02.map.start') }
  ],

  spawn: function (w) {
    var p = w.player;
    spawnCellField(w, { xs: [0], zs: [0, 30000] });
    p.pos = M3.V(0, 4000, -26000);
    p.fwd = M3.V(0, 0, 1);
    p.speed = 320;
    spawnWingman(w, 2, -200, 18, -300);
    spawnWingman(w, 3, 200, 18, -300);
  },

  tick: function (w, dt) {},
  win: function (w) { return false; },
  lose: function (w) { return !w.player.alive; }
});
