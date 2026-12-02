/* ============================================================
   任务 11 · 舷对舷（空壳：等待按 docs/world/MISSION-REVISION.md 写完整）
   ============================================================ */
Registry.mission({
  order: 110,
  id: 'm11',
  no: 'OPERATION 11',
  name: T('missions.m11.name'),
  en: 'BROADSIDE',
  loc: T('missions.m11.loc'),
  geo: { lat: 12.35, lon: 134.65 },
  date: '2078.04.19 / 1650L',
  altStart: 4000,
  speedStart: 320,
  axis: 170,                 // 世界 +z 的真方位（°）
  arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
  resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
  time: { hour: 16.83 },

  prose: T('missions.m11.prose'),
  objectives: T.all('missions.m11.objectives'),
  threats: T.all('missions.m11.threats'),
  intel: T('missions.m11.intel'),
  map: [
    { x: 0, z: -26000, type: 'start', label: T('missions.m11.map.start') }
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
