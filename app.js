(function () {
'use strict';
var D = window.HIN_DATA, I = window.I18N;
var STORE = 'dunwoody-hin-demo-comments-v1';
var lang = 'en';
var FT = 3.28084, BUF_FT = 250, OFFNET_FT = 300;

// ---------- i18n ----------
var enText = {};
document.querySelectorAll('[data-i18n]').forEach(function (el) { enText[el.getAttribute('data-i18n')] = el.textContent; });
var enHtml = { srcList: document.getElementById('srcList').innerHTML, addList: document.getElementById('addList').innerHTML };
function t(k) { return (I[lang] && I[lang][k] != null) ? I[lang][k] : (I.en[k] != null ? I.en[k] : enText[k]); }
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(function (el) { var k = el.getAttribute('data-i18n'); el.textContent = lang === 'en' ? (enText[k] || I.en[k]) : (I.es[k] || enText[k]); });
  Object.keys(enHtml).forEach(function (id) { document.getElementById(id).innerHTML = lang === 'en' ? enHtml[id] : I.es[id + '_html']; });
  document.querySelectorAll('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-lang') === lang); });
  buildFormOptions(); renderAll(); buildLegend();
}
document.querySelectorAll('[data-lang]').forEach(function (b) { b.addEventListener('click', function () { lang = b.getAttribute('data-lang'); applyLang(); }); });
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

// ---------- geometry ----------
var LAT0 = 33.935, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 110574;
function xy(p) { return [p[1] * KX, p[0] * KY]; }
function distSeg(p, a, b) {
  var P = xy(p), A = xy(a), B = xy(b), dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy;
  var u = L ? Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L)) : 0;
  var X = A[0] + u * dx - P[0], Y = A[1] + u * dy - P[1]; return Math.sqrt(X * X + Y * Y);
}
function distLine(p, pts) { var m = Infinity; for (var i = 0; i < pts.length - 1; i++) m = Math.min(m, distSeg(p, pts[i], pts[i + 1])); return m; }
function nearestCorridor(p) {
  var best = null; D.corridors.forEach(function (c) { var d = distLine(p, c.pts); if (!best || d < best.d) best = { c: c, d: d }; });
  return { c: best.c, ft: Math.round(best.d * FT) };
}
function inside(p, ring) {
  var x = p[1], y = p[0], ins = false;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    var xi = ring[i][1], yi = ring[i][0], xj = ring[j][1], yj = ring[j][0];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}
function corLabel(c) { return c.road + ': ' + c.from_ + ' – ' + c.to; }
// A crash counts toward a corridor only if the analysis assigned it to the HIN (FARS road + distance check in the
// exhibit), and then to the nearest corridor. Crashes on I-285 near a corridor's end are not counted as HIN crashes.
D.corridors.forEach(function (c) { c.crashes = []; });
D.crashes.forEach(function (k) { if (k.hin) { var n = nearestCorridor([k.lat, k.lon]); if (n.ft <= BUF_FT) n.c.crashes.push(k); } });

// ---------- comments ----------
function load() { try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch (e) { return []; } }
function save(a) { try { localStorage.setItem(STORE, JSON.stringify(a)); } catch (e) {} }
var comments = load();

// ---------- map ----------
var map = L.map('map', { zoomSnap: 0.25, minZoom: 12, maxZoom: 19 });
L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
  subdomains: 'abcd', maxZoom: 20,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a> · HIN: RFP 26-08 Exh. A · Crashes: NHTSA FARS'
}).addTo(map);
var bnd = L.polygon(D.boundary, { color: '#56606b', weight: 2, dashArray: '6 4', fillColor: '#1f3a5f', fillOpacity: 0.03, interactive: false }).addTo(map);
map.fitBounds(bnd.getBounds(), { padding: [12, 12] });
map.setMaxBounds(bnd.getBounds().pad(0.6));
L.polyline(D.i285, { color: '#8a949e', weight: 8, opacity: 0.55, interactive: false }).addTo(map);

var corLayers = {};
D.corridors.forEach(function (c) {
  var hit = L.polyline(c.pts, { color: '#000', opacity: 0, weight: 22 }).addTo(map);
  var line = L.polyline(c.pts, { color: '#c8551b', weight: 6, opacity: 0.95, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
  corLayers[c.id] = { hit: hit, line: line };
  hit.on('mouseover', function () { line.setStyle({ weight: 10 }); });
  hit.on('mouseout', function () { if (selected !== c.id) line.setStyle({ weight: 6 }); });
  hit.on('click', function (e) { if (picking) { pick(e.latlng); return; } selectCorridor(c.id, e.latlng); });
});
D.intersections.forEach(function (x) {
  L.circleMarker(x.at, { radius: 9, color: '#c8551b', weight: 3, fillColor: '#fff', fillOpacity: 1 }).addTo(map)
    .bindPopup(function () { return '<b>' + esc(t('popInt')) + '</b><br>' + esc(x.name); });
});
var crashLayer = L.layerGroup().addTo(map), crashMarkers = {};
function crashIcon(k) {
  var shape = k.vru ? 'border-radius:2px' : 'border-radius:50%';
  return L.divIcon({ className: '', iconSize: [16, 16], html: '<div style="width:14px;height:14px;' + shape + ';background:#1f3a5f;border:2px solid #fff;box-shadow:0 0 0 1px #1f3a5f"></div>' });
}
function crashPopup(k) {
  return '<b>' + esc(t('popCrash')) + ', ' + k.year + '</b><br>' +
    esc(t('popRoad')) + ': ' + esc(k.road) + '<br>' + esc(t('popEvent')) + ': ' + esc(k.event) + '<br>' +
    esc(t('popLight')) + ': ' + esc(k.light) + ' · ' + esc(t('popHour')) + ': ' + (k.hour < 10 ? '0' : '') + k.hour + ':00<br>' +
    esc(t('popPeople')) + ': ' + (k.vru ? t('yes') : t('no')) + '<br>' + esc(t('popAssigned')) + ': ' + esc(k.assigned) + ' (' + esc(k.note) + ')<br>' +
    '<span class="muted">' + esc(t('popCase')) + ' ' + k.st_case + ' · NHTSA FARS</span>';
}
var cmtLayer = L.layerGroup().addTo(map);
function cmtIcon(test) {
  return L.divIcon({ className: '', iconSize: [18, 24], iconAnchor: [9, 22], html: '<svg width="18" height="24" viewBox="0 0 18 24" aria-hidden="true"><path d="M9 23C9 23 1 13.5 1 8.5a8 8 0 0 1 16 0C17 13.5 9 23 9 23z" fill="#2f7d5b" stroke="#fff" stroke-width="1.6"' + (test ? ' fill-opacity=".7"' : '') + '/><circle cx="9" cy="8.5" r="3" fill="#fff"/></svg>' });
}

var legend = L.control({ position: 'bottomleft' }), legendDiv;
legend.onAdd = function () { var d = L.DomUtil.create('details', 'legend'); d.open = window.innerWidth > 900; d.innerHTML = '<summary></summary><div></div>'; legendDiv = d; L.DomEvent.disableClickPropagation(d); return d; };
legend.addTo(map);
function buildLegend() {
  legendDiv.querySelector('summary').textContent = lang === 'es' ? 'Leyenda' : 'Legend';
  legendDiv.querySelector('div').innerHTML =
    '<div><i style="width:26px;height:6px;background:#c8551b;border-radius:3px"></i>' + esc(t('legHin')) + '</div>' +
    '<div><i style="width:12px;height:12px;border:3px solid #c8551b;border-radius:50%;background:#fff;margin-left:7px;margin-right:13px"></i>' + esc(t('legInt')) + '</div>' +
    '<div><i style="width:26px;height:8px;background:#8a949e;opacity:.6;border-radius:3px"></i>' + esc(t('legI285')) + '</div>' +
    '<div><i style="width:12px;height:12px;background:#1f3a5f;border-radius:50%;margin-left:7px;margin-right:13px"></i>' + esc(t('legCrash')) + '</div>' +
    '<div><i style="width:12px;height:12px;background:#1f3a5f;border-radius:2px;margin-left:7px;margin-right:13px"></i>' + esc(t('legVru')) + '</div>' +
    '<div><i style="width:12px;height:16px;margin-left:7px;margin-right:13px;background:no-repeat center/contain url(&quot;data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 18 24%27%3E%3Cpath d=%27M9 23C9 23 1 13.5 1 8.5a8 8 0 0 1 16 0C17 13.5 9 23 9 23z%27 fill=%27%232f7d5b%27/%3E%3C/svg%3E&quot;)"></i>' + esc(t('legCmt')) + '</div>';
}

// ---------- selection ----------
var selected = null;
function corPopup(c) {
  var n = comments.filter(function (m) { return m.corridor === c.id && m.ft <= OFFNET_FT; }).length;
  return '<b>' + esc(c.road) + '</b><br>' + esc(t('popFrom')) + ' ' + esc(c.from_) + ' ' + esc(t('popTo')) + ' ' + esc(c.to) + '<br>' +
    esc(t('popLen')) + ': ' + c.rfp_mi.toFixed(1) + ' mi<br>' + esc(t('popFatal')) + ': <b>' + c.crashes.length + '</b><br>' + esc(t('popCmt')) + ': <b>' + n + '</b>';
}
function selectCorridor(id, at) {
  if (selected && corLayers[selected]) corLayers[selected].line.setStyle({ weight: 6, color: '#c8551b' });
  selected = id; var c = D.corridors.filter(function (x) { return x.id === id; })[0];
  corLayers[id].line.setStyle({ weight: 10, color: '#a8400f' });
  var b = corLayers[id].line.getBounds();
  if (!at) map.fitBounds(b, { padding: [60, 60], maxZoom: 16 });
  L.popup().setLatLng(at || b.getCenter()).setContent(corPopup(c)).openOn(map);
  document.querySelectorAll('.cor').forEach(function (el) { el.classList.toggle('on', el.getAttribute('data-id') === id); });
  if (history.replaceState) history.replaceState(null, '', '#' + id);
}
map.on('popupclose', function () { if (selected) { corLayers[selected].line.setStyle({ weight: 6, color: '#c8551b' }); selected = null; document.querySelectorAll('.cor').forEach(function (el) { el.classList.remove('on'); }); } });

// ---------- tabs ----------
var picking = false;
function showTab(name) {
  document.querySelectorAll('[role=tab]').forEach(function (b) { var on = b.id === 't-' + name; b.setAttribute('aria-selected', on); });
  document.querySelectorAll('[role=tabpanel]').forEach(function (p) { p.hidden = p.id !== 'p-' + name; });
  picking = name === 'share'; document.body.classList.toggle('picking', picking);
}
document.querySelectorAll('[role=tab]').forEach(function (b) { b.addEventListener('click', function () { showTab(b.id.slice(2)); }); });
document.querySelectorAll('[data-tab-link]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); showTab(a.getAttribute('data-tab-link')); }); });

// ---------- share form ----------
var pin = null, pinInfo = null;
function buildFormOptions() {
  var cat = document.getElementById('fCat'), cv = cat.value; cat.innerHTML = '';
  Object.keys(I.en.cats).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = t('cats')[k]; cat.appendChild(o); }); if (cv) cat.value = cv;
  var when = document.getElementById('fWhen'), wv = when.value; when.innerHTML = '';
  Object.keys(I.en.whens).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = t('whens')[k]; when.appendChild(o); }); if (wv) when.value = wv;
  var modes = document.getElementById('fModes'), checked = Array.prototype.map.call(modes.querySelectorAll('input:checked'), function (i) { return i.value; }); modes.innerHTML = '';
  Object.keys(I.en.modes).forEach(function (k) { var l = document.createElement('label'); l.innerHTML = '<input type="checkbox" value="' + k + '"' + (checked.indexOf(k) >= 0 ? ' checked' : '') + '> ' + esc(t('modes')[k]); modes.appendChild(l); });
  if (pin) describePin();
}
function describePin() {
  var p = [pin.getLatLng().lat, pin.getLatLng().lng], box = document.getElementById('whereBox'), ok = inside(p, D.boundary);
  pinInfo = ok ? nearestCorridor(p) : null; box.hidden = false;
  if (!ok) box.textContent = t('outside');
  else if (pinInfo.ft > OFFNET_FT) box.textContent = t('offNet').replace('{d}', pinInfo.ft.toLocaleString()).replace('{c}', corLabel(pinInfo.c));
  else box.innerHTML = esc(t('pickHere')) + '<br><b>' + esc(t('onNet').replace('{c}', corLabel(pinInfo.c)).replace('{d}', pinInfo.ft)) + '</b>';
  document.getElementById('fSubmit').disabled = !ok;
}
function pick(latlng) {
  if (!pin) { pin = L.marker(latlng, { draggable: true, icon: cmtIcon(false), zIndexOffset: 1000, keyboard: true, title: 'New comment' }).addTo(map); pin.on('dragend', describePin); }
  else pin.setLatLng(latlng);
  describePin();
}
map.on('click', function (e) { if (picking) pick(e.latlng); });
function clearPin() { if (pin) { map.removeLayer(pin); pin = null; } pinInfo = null; document.getElementById('whereBox').hidden = true; document.getElementById('fSubmit').disabled = true; }
document.getElementById('fCancel').addEventListener('click', function () { document.getElementById('cmtForm').reset(); clearPin(); });
document.getElementById('cmtForm').addEventListener('submit', function (e) {
  e.preventDefault(); if (!pin || !pinInfo) { alertBox(t('pickFirst')); return; }
  var ll = pin.getLatLng();
  comments.push({ id: Date.now().toString(36), lat: +ll.lat.toFixed(6), lon: +ll.lng.toFixed(6), cat: document.getElementById('fCat').value,
    modes: Array.prototype.map.call(document.querySelectorAll('#fModes input:checked'), function (i) { return i.value; }),
    when: document.getElementById('fWhen').value, text: document.getElementById('fText').value.trim().slice(0, 600),
    corridor: pinInfo.c.id, ft: pinInfo.ft, ts: new Date().toISOString(), test: false });
  save(comments); document.getElementById('cmtForm').reset(); clearPin(); renderAll(); alertBox(t('saved'));
});
function alertBox(msg) { var b = document.getElementById('whereBox'); b.hidden = false; b.textContent = msg; }

// ---------- rendering ----------
function renderTiles() {
  var T = t('tiles'), hinMi = D.corridors.reduce(function (s, c) { return s + c.rfp_mi; }, 0);
  var vals = [D.corridors.length, hinMi.toFixed(1), D.crashes.length, D.crashes.filter(function (k) { return k.gdot; }).length, D.crashes.filter(function (k) { return k.hin; }).length, D.crashes.filter(function (k) { return k.vru; }).length];
  document.getElementById('tiles').innerHTML = vals.map(function (v, i) { return '<div class="tile"><div class="n">' + v + '</div><div class="l">' + esc(T[i]) + '</div></div>'; }).join('');
}
function renderCorridors() {
  document.getElementById('corList').innerHTML = D.corridors.map(function (c) {
    var n = comments.filter(function (m) { return m.corridor === c.id && m.ft <= OFFNET_FT; }).length;
    return '<button type="button" class="cor' + (selected === c.id ? ' on' : '') + '" data-id="' + c.id + '"><span class="t">' + esc(c.road) + '</span><span class="m">' + c.rfp_mi.toFixed(1) + ' ' + t('mi') + '</span>' +
      '<span class="s">' + esc(c.from_) + ' – ' + esc(c.to) + '</span><span class="m">' + c.crashes.length + ' / ' + n + '</span></button>';
  }).join('') + '<p class="muted">' + esc(t('listed')) + ' = RFP 26-08 Exh. A · ' + esc(t('corFatal')) + ' / ' + esc(t('corCmts')) + '</p>';
  document.querySelectorAll('.cor').forEach(function (el) { el.addEventListener('click', function () { selectCorridor(el.getAttribute('data-id')); }); });
}
function crashFilter(k) {
  if (k.gdot && !document.getElementById('fxGdot').checked) return false;
  if (!k.gdot && !document.getElementById('fxCity').checked) return false;
  if (document.getElementById('fxVru').checked && !k.vru) return false;
  if (document.getElementById('fxDark').checked && !k.dark) return false;
  return true;
}
function renderCrashes() {
  crashLayer.clearLayers(); crashMarkers = {};
  var rows = D.crashes.filter(crashFilter);
  rows.forEach(function (k) { crashMarkers[k.st_case] = L.marker([k.lat, k.lon], { icon: crashIcon(k), title: 'Fatal crash ' + k.year + ', ' + k.road }).bindPopup(function () { return crashPopup(k); }).addTo(crashLayer); });
  document.querySelector('#crashTbl tbody').innerHTML = rows.map(function (k) {
    return '<tr data-case="' + k.st_case + '" style="cursor:pointer"><td>' + k.year + '</td><td>' + esc(k.assigned) + '</td><td>' + esc(k.event) + (k.vru ? ' ■' : '') + '</td><td>' + esc(k.light) + '</td><td class="num">' + k.st_case + '</td></tr>';
  }).join('');
  document.querySelectorAll('#crashTbl tbody tr').forEach(function (tr) { tr.addEventListener('click', function () { var m = crashMarkers[tr.getAttribute('data-case')]; map.setView(m.getLatLng(), 16); m.openPopup(); }); });
}
['fxGdot', 'fxCity', 'fxVru', 'fxDark'].forEach(function (id) { document.getElementById(id).addEventListener('change', renderCrashes); });
function renderComments() {
  cmtLayer.clearLayers();
  comments.forEach(function (m) {
    var c = D.corridors.filter(function (x) { return x.id === m.corridor; })[0];
    L.marker([m.lat, m.lon], { icon: cmtIcon(m.test), title: t('cats')[m.cat] }).bindPopup(function () {
      return '<b>' + esc(t('cats')[m.cat]) + '</b>' + (m.test ? ' <span class="tag test">' + esc(t('testTag')) + '</span>' : '') + '<br>' +
        esc(m.modes.map(function (x) { return t('modes')[x]; }).join(', ')) + (m.modes.length ? ' · ' : '') + esc(t('whens')[m.when]) + '<br>' +
        (m.text ? '“' + esc(m.text) + '”<br>' : '') + '<span class="muted">' + esc(c.road) + ', ' + m.ft + ' ft' + (m.ft > OFFNET_FT ? ' (' + esc(t('offNetTag')) + ')' : '') + '</span>';
    }).addTo(cmtLayer);
  });
  document.getElementById('cmtCount').textContent = comments.length;
  document.getElementById('cmtList').innerHTML = comments.length ? comments.slice().reverse().map(function (m) {
    var c = D.corridors.filter(function (x) { return x.id === m.corridor; })[0];
    return '<div class="cmt"><div class="h">' + esc(t('cats')[m.cat]) + '</div>' + (m.test ? '<span class="tag test">' + esc(t('testTag')) + '</span>' : '') +
      '<span class="tag">' + esc(c.road) + '</span>' + (m.ft > OFFNET_FT ? '<span class="tag">' + esc(t('offNetTag')) + '</span>' : '') +
      (m.text ? '<div>' + esc(m.text) + '</div>' : '') + '<button type="button" class="btn sec" style="padding:2px 8px;font-size:12px;margin-top:4px" data-del="' + m.id + '">' + esc(t('del')) + '</button></div>';
  }).join('') : '<p class="muted">' + esc(t('noCmts')) + '</p>';
  document.querySelectorAll('[data-del]').forEach(function (b) { b.addEventListener('click', function () { comments = comments.filter(function (m) { return m.id !== b.getAttribute('data-del'); }); save(comments); renderAll(); }); });
}
var VRU = ['walk', 'bike', 'mobility'];
function renderRank() {
  var w = { crash: +document.getElementById('wCrash').value, cmt: +document.getElementById('wCmt').value, vru: +document.getElementById('wVru').value };
  ['Crash', 'Cmt', 'Vru'].forEach(function (k) { document.getElementById('o' + k).textContent = document.getElementById('w' + k).value; });
  var rows = D.corridors.map(function (c) {
    var mine = comments.filter(function (m) { return m.corridor === c.id && m.ft <= OFFNET_FT; });
    var vru = mine.filter(function (m) { return m.modes.some(function (x) { return VRU.indexOf(x) >= 0; }); }).length;
    return { c: c, crash: c.crashes.length, cmt: mine.length, r: { crash: c.crashes.length / c.rfp_mi, cmt: mine.length / c.rfp_mi, vru: vru / c.rfp_mi } };
  });
  var max = { crash: 0, cmt: 0, vru: 0 };
  rows.forEach(function (r) { Object.keys(max).forEach(function (k) { max[k] = Math.max(max[k], r.r[k]); }); });
  var wsum = w.crash + w.cmt + w.vru || 1;
  rows.forEach(function (r) { r.score = Object.keys(max).reduce(function (s, k) { return s + (max[k] ? w[k] * r.r[k] / max[k] : 0); }, 0) / wsum; });
  rows.sort(function (a, b) { return b.score - a.score || b.c.rfp_mi - a.c.rfp_mi; });
  document.querySelector('#rankTbl tbody').innerHTML = rows.map(function (r, i) {
    return '<tr><td>' + (i + 1) + '</td><td><a href="#' + r.c.id + '" data-go="' + r.c.id + '">' + esc(r.c.road) + '</a><br><span class="muted">' + esc(r.c.from_) + ' – ' + esc(r.c.to) + '</span></td><td class="num">' + r.crash + '</td><td class="num">' + r.cmt + '</td>' +
      '<td style="min-width:90px"><div class="bar" style="width:' + Math.max(2, Math.round(r.score * 100)) + '%" title="' + r.score.toFixed(2) + '"></div><span class="muted">' + r.score.toFixed(2) + '</span></td></tr>';
  }).join('');
  document.querySelectorAll('[data-go]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); selectCorridor(a.getAttribute('data-go')); }); });
}
['wCrash', 'wCmt', 'wVru'].forEach(function (id) { document.getElementById(id).addEventListener('input', renderRank); });
function renderAll() { renderTiles(); renderCorridors(); renderCrashes(); renderComments(); renderRank(); }

// ---------- test data, export ----------
// Invented entries so staff can see the ranking respond. Each is flagged test:true and labelled on screen.
var SEED = [['h4', 0.35, 'speed', ['drive'], 'pm', 'Test entry: cars speed on the downhill.'], ['h4', 0.6, 'cross', ['walk'], 'school', 'Test entry: no marked crossing near the school path.'],
  ['h4', 0.8, 'sidewalk', ['walk', 'mobility'], 'any', 'Test entry: sidewalk gap.'], ['h0', 0.3, 'turn', ['drive'], 'am', 'Test entry: left turns across three lanes.'],
  ['h0', 0.55, 'cross', ['walk', 'transit'], 'pm', 'Test entry: long wait to cross from the bus stop.'], ['h0', 0.75, 'bike', ['bike'], 'wknd', 'Test entry: bike lane ends.'],
  ['h2', 0.5, 'near', ['walk'], 'night', 'Test entry: near miss in the crosswalk after dark.'], ['h5', 0.85, 'sight', ['drive', 'bike'], 'any', 'Test entry: hard to see around the curve.'],
  ['h6', 0.4, 'light', ['walk'], 'night', 'Test entry: dark stretch between streetlights.'], ['h3', 0.5, 'speed', ['drive'], 'mid', 'Test entry: speeding after the light.']];
function along(pts, f) { var i = Math.min(pts.length - 2, Math.floor(f * (pts.length - 1))), u = f * (pts.length - 1) - i; return [pts[i][0] + u * (pts[i + 1][0] - pts[i][0]) + 0.00012, pts[i][1] + u * (pts[i + 1][1] - pts[i][1]) + 0.00012]; }
document.getElementById('seedBtn').addEventListener('click', function () {
  SEED.forEach(function (s, i) {
    var c = D.corridors.filter(function (x) { return x.id === s[0]; })[0], p = along(c.pts, s[1]), n = nearestCorridor(p);
    comments.push({ id: 'test' + i + Date.now().toString(36), lat: +p[0].toFixed(6), lon: +p[1].toFixed(6), cat: s[2], modes: s[3], when: s[4], text: s[5], corridor: n.c.id, ft: n.ft, ts: new Date().toISOString(), test: true });
  });
  save(comments); renderAll();
});
document.getElementById('clearBtn').addEventListener('click', function () { if (confirm(t('confirmClear'))) { comments = []; save(comments); renderAll(); } });
function download(name, text, type) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
function rec(m) { var c = D.corridors.filter(function (x) { return x.id === m.corridor; })[0]; return { id: m.id, created: m.ts, test_entry: m.test, category: I.en.cats[m.cat], modes: m.modes.map(function (x) { return I.en.modes[x]; }).join('; '), when: I.en.whens[m.when], comment: m.text, nearest_hin: corLabel(c), dist_ft: m.ft, on_hin: m.ft <= OFFNET_FT, lat: m.lat, lon: m.lon }; }
document.getElementById('csvBtn').addEventListener('click', function () {
  var rs = comments.map(rec), cols = ['id', 'created', 'test_entry', 'category', 'modes', 'when', 'comment', 'nearest_hin', 'dist_ft', 'on_hin', 'lat', 'lon'];
  download('dunwoody_hin_comments.csv', [cols.join(',')].concat(rs.map(function (r) { return cols.map(function (k) { return '"' + String(r[k]).replace(/"/g, '""') + '"'; }).join(','); })).join('\r\n'), 'text/csv');
});
document.getElementById('geoBtn').addEventListener('click', function () {
  download('dunwoody_hin_comments.geojson', JSON.stringify({ type: 'FeatureCollection', features: comments.map(function (m) { return { type: 'Feature', geometry: { type: 'Point', coordinates: [m.lon, m.lat] }, properties: rec(m) }; }) }, null, 1), 'application/geo+json');
});

// ---------- start ----------
applyLang();
var h = (location.hash || '').slice(1);
if (corLayers[h]) selectCorridor(h);
})();
