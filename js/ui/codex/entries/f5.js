/* ---- 本世界观下的其它国家（未直接参战） ---- */
Registry.codexEntry({
order: 160,
  cat: T('codex.f5.cat'),
  id: 'f5',
  title: T('codex.f5.title'),
  sub: T('codex.f5.sub'),
  html: _cxFacHtml(T('codex.f5.html')),
  mount: _cxFacMount({
  zones: [
    { lat: -33, lon: 62, rx: 38, ry: 12, label: T('codex.f5.map.label'), below: true },
    { lat: -32, lon: 12, rx: 11, ry: 8 },
    { lat: -31, lon: 106, rx: 15, ry: 7 }
  ],
  markers: [{ lat: 12, lon: 134, label: T('codex.facmap.divide') }]
  })
});
