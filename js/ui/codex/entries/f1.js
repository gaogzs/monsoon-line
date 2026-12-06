/* ================= 势力 =================
   每个势力单开一页。这样将来从别的阵营视角写战役时，
   这些页面一个字都不用改 —— 它们只描述"谁是什么样"，
   不描述"谁在打谁"。 */
Registry.codexEntry({
order: 120,
  cat: T('codex.f1.cat'),
  id: 'f1',
  title: T('codex.f1.title'),
  sub: T('codex.f1.sub'),
  html: _cxFacHtml(T('codex.f1.html')),
  mount: _cxFacMount({
  zones: [
    { lat: 40, lon: 24, rx: 36, ry: 13, label: T('codex.f1.map.label') },
    { lat: 30, lon: -12, rx: 13, ry: 9 },
    { lat: 42, lon: 66, rx: 22, ry: 10 },
    { lat: 46, lon: 100, rx: 20, ry: 9 },
    { lat: 58, lon: 50, rx: 25, ry: 6 }
  ],
  markers: [{ lat: 12, lon: 134, label: T('codex.facmap.divide') }]
  })
});
