Registry.codexEntry({
order: 130,
  cat: T('codex.f2.cat'),
  id: 'f2',
  title: T('codex.f2.title'),
  sub: T('codex.f2.sub'),
  html: _cxFacHtml(T('codex.f2.html')),
  mount: _cxFacMount({
  zones: [
    { lat: -1, lon: 46, rx: 40, ry: 8.5, label: T('codex.f2.map.label'), below: true },
    { lat: 2, lon: 0, rx: 13, ry: 6 },
    { lat: 5.5, lon: 110, rx: 19, ry: 4.5 }
  ],
  markers: [{ lat: 12, lon: 134, label: T('codex.facmap.divide') }]
  })
});
