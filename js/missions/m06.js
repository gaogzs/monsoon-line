/* ============================================================
   任务 06 · 第二梯队（空壳：等待按 docs/world/MISSION-REVISION.md 写完整）
   ============================================================ */
Registry.mission({
  order: 60,
  id: 'm06',
  no: 'OPERATION 06',
  name: T('missions.m06.name'),
  en: 'SECOND ECHELON',
  loc: T('missions.m06.loc'),
  geo: { lat: 12.0, lon: 134.0 },
  date: '2078.04.02 / 0650L',
  altStart: 4000,
  speedStart: 320,
  axis: 180,                 // 世界 +z 的真方位（°）
  arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
  resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
  time: { hour: 6.83 },

  prose: T('missions.m06.prose'),
  objectives: T.all('missions.m06.objectives'),
  threats: T.all('missions.m06.threats'),
  intel: T('missions.m06.intel'),
  map: [
    { x: 0, z: -26000, type: 'start', label: T('missions.m06.map.start') }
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
