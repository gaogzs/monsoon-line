/* ============================================================
   任务 04 · 过路的船（空壳：等待按 docs/world/MISSION-REVISION.md 写完整）
   ============================================================ */
Registry.mission({
  order: 40,
  id: 'm04',
  no: 'OPERATION 04',
  name: T('missions.m04.name'),
  en: 'PASSING SHIPS',
  loc: T('missions.m04.loc'),
  geo: { lat: 12.5, lon: 132.7 },
  date: '2078.03.25 / 1500L',
  altStart: 4000,
  speedStart: 320,
  axis: 150,                 // 世界 +z 的真方位（°）
  arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
  resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
  time: { hour: 15.0 },

  prose: T('missions.m04.prose'),
  objectives: T.all('missions.m04.objectives'),
  threats: T.all('missions.m04.threats'),
  intel: T('missions.m04.intel'),
  map: [
    { x: 0, z: -26000, type: 'start', label: T('missions.m04.map.start') }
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
