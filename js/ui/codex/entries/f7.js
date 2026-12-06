Registry.codexEntry({
order: 180,
  cat: T('codex.f7.cat'),
  id: 'f7',
  title: T('codex.f7.title'),
  sub: T('codex.f7.sub'),
  html: _cxFacHtml(T('codex.f7.html')),
  mount: _cxFacMount({
  zones: [
    { lat: 3, lon: 171, rx: 13, ry: 10, label: T('codex.f7.map.label'), below: true }
  ],
  markers: [{ lat: 12, lon: 134, label: T('codex.facmap.divide') }]
  })
});
