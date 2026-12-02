/* ============================================================
   任务 12 · 空盲（空壳：等待按 docs/world/MISSION-REVISION.md 写完整）
   ============================================================ */
Registry.mission({
  order: 120,
  id: 'm12',
  no: 'OPERATION 12',
  name: T('missions.m12.name'),
  en: 'THE BLIND SKY',
  loc: T('missions.m12.loc'),
  geo: { lat: 11.1, lon: 134.75 },
  date: '2078.04.21 / 1310L',
  altStart: 4000,
  speedStart: 320,
  axis: 205,                 // 世界 +z 的真方位（°）
  arena: { cx: 0, cz: 14000, half: 50000, warn: 6000 },
  resupply: [{ edge: '-z', hold: 6, swap: true, reset: 'inward' }],
  time: { hour: 13.17 },

  prose: T('missions.m12.prose'),
  objectives: T.all('missions.m12.objectives'),
  threats: T.all('missions.m12.threats'),
  intel: T('missions.m12.intel'),
  map: [
    { x: 0, z: -26000, type: 'start', label: T('missions.m12.map.start') }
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
