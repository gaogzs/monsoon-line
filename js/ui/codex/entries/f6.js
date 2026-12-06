Registry.codexEntry({
order: 170,
  cat: T('codex.f6.cat'),
  id: 'f6',
  title: T('codex.f6.title'),
  sub: T('codex.f6.sub'),
  html: _cxFacHtml(T('codex.f6.html')),
  mount: _cxFacMount({
  zones: [
    { lat: 78, lon: 28, rx: 58, ry: 5.5, label: T('codex.f6.map.label'), below: true },
    { lat: 73, lon: -34, rx: 38, ry: 5 },
    { lat: 77, lon: 128, rx: 40, ry: 5.5 },
    { lat: 64, lon: 12, rx: 26, ry: 3.5 },
    { lat: 63, lon: 112, rx: 16, ry: 3 }
  ],
  markers: [{ lat: 12, lon: 134, label: T('codex.facmap.divide') }]
  })
});
