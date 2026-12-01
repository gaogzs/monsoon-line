Registry.codexEntry({
  order: 25,
  cat: T('codex.geo1.cat'),
  id: 'geo1',
  title: T('codex.geo1.title'),
  sub: T('codex.geo1.sub'),
  html: T('codex.geo1.html'),
  /* 世界地图：game.js 的 buildCodex 在设好 innerHTML 之后调用条目的 mount。
     十字标出分水群岛；地图本身画在 js/ui/worldmap.js。 */
  mount: function () {
    var cvs = document.getElementById('cxWorldCv');
    if (cvs && typeof WorldMap !== 'undefined') WorldMap.draw(cvs, { markers: [{ lat: 12, lon: 134 }] });
  }
});
