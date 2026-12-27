import { Trip, RADII, RADIUS_FOR, DEFAULT_RADIUS, metres, distanceText, distanceSpoken, installWay, tileKey, parseStops, findStops } from './core.js';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const show = (id, on = true) => { $(id).hidden = !on; };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('rw.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('rw.' + k, JSON.stringify(v)); } catch { /* private browsing: carry on without */ } },
  drop(k) { try { localStorage.removeItem('rw.' + k); } catch { /* same */ } }
};

const STOPS = 'https://lasanda-manupiya.github.io/routewake-stops/v1/';
const PHOTON = 'https://photon.komoot.io/';
const MODE = { bus: 'Bus stop', coach: 'Coach stop', tram: 'Tram stop', metro: 'Station', rail: 'Train station', ferry: 'Ferry stop' };
const MODE_ICON = { bus: '🚌', coach: '🚌', tram: '🚊', metro: '🚇', rail: '🚆', ferry: '⛴️' };

let here = null, country = store.get('country', ''), dest = null, radius = DEFAULT_RADIUS, trip = null, config = {};

// ---------- Screens ----------
function screen(name) {
  for (const s of ['pick', 'ready', 'trip', 'done']) show(s, s === name);
  document.body.dataset.screen = name;
  scrollTo(0, 0);
  if (name === 'pick') { drawRecent(); requestAnimationFrame(() => map?.resize()); }
  else $({ ready: 'destName', trip: 'tripName', done: 'doneTitle' }[name]).focus({ preventScroll: true });
}

// ---------- App Store news and adverts, both switched in config.json ----------
const SOON = "The RouteWake app for iPhone is in review with Apple. When it's in the App Store, we'll tell you right here.";
async function loadConfig() {
  try { config = await (await fetch('config.json', { cache: 'no-cache' })).json(); } catch { config = {}; }
  const live = /^https:\/\/apps\.apple\.com\//.test(config.appStoreUrl || '');
  for (const id of ['news', 'appNews', 'doneNews']) {
    const box = $(id);
    box.textContent = live ? "It's here: RouteWake is in the App Store. The app rings with your iPhone locked. " : SOON;
    if (live) { const a = el('a', 'Get the app'); a.href = config.appStoreUrl; box.append(a); }
  }
  show('news', live || way !== 'other');
  advert('adHome', config.ads?.homeSlot);
}
let adScript = false;
/** Only on the first screen and after a trip: never during a trip or an alarm. */
function advert(id, slot) {
  const ads = config.ads, box = $(id);
  if (!ads?.on || !slot || box.dataset.done) return;
  box.dataset.done = '1';
  if (!adScript) {
    adScript = true;
    const s = el('script'); s.async = true; s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ads.client);
    document.head.append(s);
  }
  const ins = el('ins', '', 'adsbygoogle');
  ins.style.display = 'block'; ins.dataset.adClient = ads.client; ins.dataset.adSlot = slot;
  ins.dataset.adFormat = 'auto'; ins.dataset.fullWidthResponsive = 'true';
  box.append(ins); box.hidden = false;
  (window.adsbygoogle = window.adsbygoogle || []).push({});
}

// ---------- Add to Home Screen ----------
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const way = installWay(navigator.userAgent, navigator.maxTouchPoints || 0, standalone);
const SHARE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#a9ccff" stroke-width="2" role="img" aria-label="square with an arrow pointing up"><path d="M12 15V3M8 6.5 12 2.5l4 4M7 10H5v11h14V10h-2"/></svg>';
const ADD = '<div>Scroll down and tap <b>Add to Home Screen</b>. If you don’t see it, tap <b>View More</b> first.</div>';
const LAST = '<div>Tap <b>Add</b>. If you see <b>Open as Web App</b>, leave it on. Then open RouteWake from your Home Screen.</div>';
const STEPS = {
  safari: [`<div>Tap the <b>Share</b> button ${SHARE} in Safari's bar.</div>`, ADD, LAST],
  safari26: [`<div>Tap <b>•••</b> next to the address, then <b>Share</b> ${SHARE}. If the Share button is already showing, just tap that.</div>`, ADD, LAST],
  safari27: [`<div>Tap the <b>menu button</b> in the address bar, then <b>Share</b> ${SHARE}. If the Share button is already showing, just tap that.</div>`, ADD, LAST],
  iosother: [`<div>Tap <b>Share</b> ${SHARE} next to the address, or in the browser's menu.</div>`, ADD, LAST],
  inapp: ['<div>You are inside another app, which can’t do this. Tap <b>Copy the link</b> below.</div>', '<div>Open <b>Safari</b>, paste the link and go.</div>', '<div>Tap <b>Add to Home Screen</b> at the top of RouteWake there.</div>']
};
let prompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; if (way === 'other') show('install'); });
addEventListener('appinstalled', () => show('install', false));
function openInstall() {
  if (prompt) { prompt.prompt(); prompt = null; return; }
  $('steps').innerHTML = (STEPS[way] || STEPS.safari).map(s => `<li>${s}</li>`).join(''); // our own fixed text only
  show('copy', way === 'inapp');
  $('installBox').showModal();
}
$('install').onclick = openInstall;
$('copy').onclick = async () => {
  const link = location.origin + '/app/';
  try { await navigator.clipboard.writeText(link); $('copy').textContent = 'Copied'; }
  catch { $('copy').textContent = link; }
};
show('install', way !== 'other' && way !== 'installed');
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
for (const b of [$('helpOpen'), ...document.querySelectorAll('[data-help]')]) b.onclick = () => $('helpBox').showModal();

// ---------- Where am I ----------
const GEO = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 };
const REFUSED = 'RouteWake needs your location to ring at your stop. On iPhone: Settings, Privacy & Security, Location Services, Safari Websites, then choose While Using. After that, open RouteWake again.';
function note(text) { $('searchNote').textContent = text; show('searchNote', !!text); }
function locate(quiet) {
  if (!navigator.geolocation) { if (!quiet) note('This browser can’t share your location.'); return; }
  navigator.geolocation.getCurrentPosition(p => {
    here = { lat: p.coords.latitude, lon: p.coords.longitude };
    note(''); drawHere(); findCountry();
    if (!$('pick').hidden) map?.easeTo({ center: [here.lon, here.lat], zoom: 14.5 });
  }, e => { if (!quiet || e.code === 1) note(e.code === 1 ? REFUSED : 'Couldn’t find you yet. Try again near a window or outside.'); }, GEO);
}
$('locate').onclick = () => locate(false);
/** Search stays inside the user's own country. Only a rough position is sent, about 10 km. */
async function findCountry() {
  try {
    const r = await fetch(`${PHOTON}reverse?lat=${here.lat.toFixed(1)}&lon=${here.lon.toFixed(1)}&radius=30&limit=1&lang=en`);
    const c = (await r.json()).features?.[0]?.properties?.countrycode;
    if (/^[A-Z]{2}$/.test(c || '')) { country = c; store.set('country', c); }
  } catch { /* keep the last one */ }
}

// ---------- Known stops ----------
let index = null; const tiles = new Map();
async function stopsAt(lat, lon) {
  const key = tileKey(lat, lon);
  if (!tiles.has(key)) tiles.set(key, (async () => {
    index = index || fetch(STOPS + 'index.json').then(r => r.json());
    const i = await index;
    if (!i.tiles?.[key]) return [];
    return parseStops(await (await fetch(`${STOPS}tiles/${key}.json`)).json());
  })().catch(() => { tiles.delete(key); index = null; return []; }));
  return tiles.get(key);
}

// ---------- Map ----------
let map = null, hereMark = null, ml = null;
async function startMap() {
  try {
    ml = await import('./vendor/maplibre-gl.mjs');
    const last = store.get('view', null) || { lon: -0.1, lat: 51.5, zoom: 9 };
    map = new ml.Map({
      container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [last.lon, last.lat], zoom: last.zoom, attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false
    });
    map.touchZoomRotate.disableRotation();
    if (here) map.jumpTo({ center: [here.lon, here.lat], zoom: 14.5 });
  } catch (e) {
    console.warn('No map', e);
    $('mapHint').textContent = 'The map can’t show here. Search above instead.';
    return;
  }
  map.on('load', () => {
    map.addSource('stops', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'stops', type: 'circle', source: 'stops', minzoom: 13, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 4, 17, 10], 'circle-color': '#1257c9', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'stopNames', type: 'symbol', source: 'stops', minzoom: 15.2, layout: { 'text-field': ['get', 'label'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-font': ['Noto Sans Bold'] }, paint: { 'text-color': '#0a1533', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } });
    drawStops();
  });
  map.on('moveend', () => { const c = map.getCenter(); store.set('view', { lon: +c.lng.toFixed(3), lat: +c.lat.toFixed(3), zoom: +map.getZoom().toFixed(1) }); drawStops(); });
  map.on('click', async e => {
    const { x, y } = e.point, b = 18;
    const hit = map.getLayer('stops') ? map.queryRenderedFeatures([[x - b, y - b], [x + b, y + b]], { layers: ['stops'] }) : [];
    if (hit.length) {
      const p = hit.map(f => f.properties).sort((a, c) => metres(a.lat, a.lon, e.lngLat.lat, e.lngLat.lng) - metres(c.lat, c.lon, e.lngLat.lat, e.lngLat.lng))[0];
      choose({ name: p.label, where: [MODE[p.mode], p.where].filter(Boolean).join(' · '), lat: +p.lat, lon: +p.lon, mode: p.mode });
      return;
    }
    const point = { name: 'Pinned place', where: '', lat: e.lngLat.lat, lon: e.lngLat.lng };
    choose(point);
    nameOf(point);
  });
  drawHere();
}
async function drawStops() {
  const src = map?.getSource('stops');
  if (!src || map.getZoom() < 13) return;
  const b = map.getBounds(), keys = new Map();
  for (const lat of [b.getSouth(), b.getNorth()]) for (const lon of [b.getWest(), b.getEast()]) keys.set(tileKey(lat, lon), [lat, lon]);
  const all = (await Promise.all([...keys.values()].map(p => stopsAt(...p)))).flat();
  const c = map.getBounds();
  src.setData({ type: 'FeatureCollection', features: all.filter(s => c.contains([s.lon, s.lat])).slice(0, 1500).map(s => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: s })) });
}
function drawHere() {
  if (!map || !here) return;
  if (!hereMark) {
    const dot = el('div'); dot.style.cssText = 'width:20px;height:20px;border-radius:50%;background:#1d73f3;border:3px solid #fff;box-shadow:0 0 0 6px rgba(29,115,243,.25)';
    hereMark = new ml.Marker({ element: dot }).setLngLat([here.lon, here.lat]).addTo(map);
  } else hereMark.setLngLat([here.lon, here.lat]);
}
async function nameOf(point) {
  try {
    const r = await fetch(`${PHOTON}reverse?lat=${point.lat.toFixed(5)}&lon=${point.lon.toFixed(5)}&limit=1&lang=en`);
    const p = (await r.json()).features?.[0]?.properties;
    const name = p && (p.name || [p.housenumber, p.street].filter(Boolean).join(' '));
    if (!name) return;
    point.name = 'Near ' + name; point.where = [p.district, p.city].filter(Boolean).join(', ');
    if (dest === point && !trip) { $('destName').textContent = point.name; $('destWhere').textContent = awayText(point); }
  } catch { /* the pin works without a name */ }
}

// ---------- Search ----------
let timer = 0, asked = null;
$('q').oninput = () => { clearTimeout(timer); timer = setTimeout(search, 450); };
$('searchForm').onsubmit = e => { e.preventDefault(); clearTimeout(timer); $('q').blur(); search(); };
async function search() {
  const typed = $('q').value.trim();
  asked?.abort();
  if (typed.length < 3) { show('results', false); note(''); return; }
  const mine = asked = new AbortController();
  const near = here || (map && { lat: map.getCenter().lat, lon: map.getCenter().lng });
  const known = near ? stopsAt(near.lat, near.lon).then(s => findStops(s, typed, near)) : Promise.resolve([]);
  const params = new URLSearchParams({ q: typed, limit: '7', lang: 'en' });
  if (near) { params.set('lat', near.lat.toFixed(1)); params.set('lon', near.lon.toFixed(1)); }
  if (country && here) params.set('countrycode', country);
  const places = fetch(`${PHOTON}api/?${params}`, { signal: mine.signal }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(j => j.features.map(toPlace), e => { if (e.name === 'AbortError') throw e; return null; });
  let stops, found;
  try { [stops, found] = await Promise.all([known, places]); } catch { return; }
  if (mine.signal.aborted) return;
  const all = stops.map(s => ({ name: s.label, where: [MODE[s.mode], s.where].filter(Boolean).join(' · '), lat: s.lat, lon: s.lon, mode: s.mode }));
  for (const p of found || []) if (!all.some(a => a.name === p.name && metres(a.lat, a.lon, p.lat, p.lon) < 400)) all.push(p);
  fill('results', all.slice(0, 9));
  show('results', all.length > 0);
  note(all.length ? '' : found ? `Nothing found for “${typed}”. Check the spelling, or tap the place on the map.` : 'Search isn’t answering. Check your connection, or tap the place on the map.');
}
function toPlace(f) {
  const p = f.properties, [lon, lat] = f.geometry.coordinates, v = p.osm_value;
  const mode = v === 'bus_stop' || v === 'bus_station' ? 'bus' : v === 'tram_stop' ? 'tram' : p.osm_key === 'railway' && /station|stop|halt/.test(v) ? 'rail' : v === 'ferry_terminal' ? 'ferry' : undefined;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name || street || p.postcode || p.city || 'Place';
  return { name, mode, lat, lon, where: [...new Set([mode ? MODE[mode] : '', street, p.district, p.city, p.county || p.state].filter(w => w && w !== name))].slice(0, 3).join(' · ') };
}
function fill(id, items) {
  $(id).replaceChildren(...items.map(d => {
    const li = el('li'), b = el('button'), icon = el('i', MODE_ICON[d.mode] || '📍'), s = el('span', d.name);
    icon.style.fontStyle = 'normal'; icon.setAttribute('aria-hidden', 'true');
    if (d.where) s.append(el('small', d.where));
    b.type = 'button'; b.append(icon, s);
    if (here) b.append(el('em', distanceText(metres(here.lat, here.lon, d.lat, d.lon))));
    b.onclick = () => choose(d);
    li.append(b); return li;
  }));
}
function drawRecent() { const r = store.get('recent', []); fill('recent', r); show('recentBox', r.length > 0); }

// ---------- Ready ----------
const awayText = d => [d.where, here && distanceText(metres(here.lat, here.lon, d.lat, d.lon)) + ' from here'].filter(Boolean).join(' · ');
$('radii').append(...RADII.map(r => {
  const l = el('label'), i = el('input'); i.type = 'radio'; i.name = 'radius'; i.value = r;
  i.onchange = () => { radius = r; }; l.append(i, el('span', distanceText(r).replace('.0', ''))); return l;
}));
function choose(d) {
  dest = d; radius = d.radius || RADIUS_FOR[d.mode] || DEFAULT_RADIUS;
  $('destName').textContent = d.name; $('destWhere').textContent = awayText(d);
  document.querySelectorAll('[name=radius]').forEach(i => { i.checked = +i.value === radius; });
  $('startNote').textContent = 'You’ll hear a short sound, so you can check the volume.';
  show('results', false); $('q').value = '';
  if (!here) locate(true);
  screen('ready');
}
$('back').onclick = () => screen('pick');

// ---------- Sound ----------
// Two ways at once, so one failing doesn't mean silence: a sound file, and tones made here.
const alarm = new Audio(), chime = new Audio(); alarm.loop = true; alarm.preload = chime.preload = 'auto';
// Fetched whole, so the alarm is on the phone before the trip starts and needs no signal.
const sounds = Promise.all([[alarm, 'media/alarm.m4a'], [chime, 'media/chime.m4a']].map(async ([a, url]) => {
  try { a.src = URL.createObjectURL(new Blob([await (await fetch(url)).arrayBuffer()], { type: 'audio/mp4' })); } catch { a.src = url; }
}));
let ctx = null, tones = 0, rest = 0;
const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* older iPhone */ } };
/** Must run inside a tap: iPhone only lets a page make sound later if a tap started it. */
function unlockSound() {
  // Heard even when the iPhone is on silent.
  session('playback');
  try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); } catch { ctx = null; }
  alarm.muted = true;
  alarm.play().then(() => { if (!ringing) { alarm.pause(); alarm.currentTime = 0; } alarm.muted = false; }, () => { alarm.muted = false; });
  chime.currentTime = 0;
  const heard = chime.play();
  if (window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(' '));
  // Then let go of the sound until the alarm, so music or a podcast can play during the trip.
  clearTimeout(rest);
  rest = setTimeout(() => { if (!ringing) { session('auto'); ctx?.suspend?.().catch(() => {}); } }, 4000);
  return heard;
}
function beep(loud) {
  if (!ctx || ctx.state === 'closed') return;
  ctx.resume?.();
  const t = ctx.currentTime;
  [880, 1175, 880, 1175].forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), at = t + i * .18;
    o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(loud, at); g.gain.setValueAtTime(0, at + .13);
    o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + .14);
  });
}
function say(text) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = document.documentElement.lang; speechSynthesis.speak(u);
}

// ---------- Screen on ----------
let lock = null;
const NO_LOCK = 'Your iPhone may still turn the screen off by itself. To stop that: Settings, Display & Brightness, Auto-Lock, Never. Low Power Mode must be off too.';
async function keepAwake() {
  if (!trip || document.hidden) return;
  try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); if (!trip) letSleep(); else problem('lock', ''); }
  catch { problem('lock', NO_LOCK); }
}
function letSleep() { lock?.release?.().catch(() => {}); lock = null; }

// ---------- Trip ----------
let watch = null, tick = 0, ringing = false, ringTimer = 0, hiddenAt = 0;
const problems = {};
function problem(k, text) {
  if (problems[k] === text) return;
  problems[k] = text;
  const all = Object.values(problems).filter(Boolean).join(' ');
  $('warn').textContent = all; show('warn', !!all);
  $('darkWarn').textContent = problems.gps || problems.lock || '';
}
$('start').onclick = () => {
  if (!navigator.geolocation) { $('startNote').textContent = 'This browser can’t share your location, so the alarm can’t work here.'; return; }
  const heard = unlockSound();
  begin();
  heard.then(() => problem('sound', ''), () => problem('sound', 'The test sound didn’t play. Turn the volume up and tap Test the sound.'));
};
function begin() {
  const d = { name: dest.name, where: dest.where, lat: dest.lat, lon: dest.lon, mode: dest.mode, radius };
  store.set('recent', [d, ...store.get('recent', []).filter(r => metres(r.lat, r.lon, d.lat, d.lon) > 60)].slice(0, 5));
  for (const k of Object.keys(problems)) problem(k, '');
  trip = new Trip(dest, radius, Date.now());
  store.set('trip', { d, at: Date.now() });
  $('tripName').textContent = dest.name;
  draw(); screen('trip'); keepAwake(); follow();
  clearInterval(tick); tick = setInterval(check, 1000);
}
function follow() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = navigator.geolocation.watchPosition(onFix, e => {
    if (e.code === 1) problem('gps', REFUSED);
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
function onFix(p) {
  if (!trip) return;
  here = { lat: p.coords.latitude, lon: p.coords.longitude };
  // Timed by our own clock: some phones stamp positions differently.
  const why = trip.add({ ...here, accuracy: p.coords.accuracy, at: Date.now() });
  if (trip.last && !trip.lost(Date.now())) problem('gps', '');
  draw();
  if (why) ring(why);
}
let lastFollow = 0;
function check() {
  if (!trip || ringing) return;
  const now = Date.now();
  if (trip.lost(now)) {
    if (problems.gps !== REFUSED) problem('gps', trip.last ? 'No location right now. RouteWake keeps trying, and rings to be safe if you could be close.' : 'Can’t find you yet. Try holding the phone near a window. The alarm isn’t working until it does.');
    if (now - lastFollow > 60000) { lastFollow = now; follow(); }
  }
  if (trip.backupDue(now)) ring('backup');
}
function draw() {
  const known = trip.left !== null, text = known ? distanceText(trip.left) : 'Finding you…';
  $('left').textContent = text; $('left').classList.toggle('words', !known);
  $('darkLeft').textContent = known ? text : '…'; $('darkName').textContent = 'to ' + dest.name;
  const s = trip.secondsLeft();
  $('eta').textContent = !known ? '' : s === null ? `Rings ${distanceText(trip.radius)} before` : s < 90 ? 'Rings very soon' : `Rings in about ${Math.round(s / 60)} min, ${distanceText(trip.radius)} before`;
  $('bar').style.width = trip.progress() * 100 + '%';
}
$('sound').onclick = () => { unlockSound().then(() => problem('sound', ''), () => problem('sound', 'No sound could be played. Turn the volume up and check your headphones.')); };
$('where').onclick = () => {
  const t = trip?.left == null ? 'I haven’t found you yet.' : `${distanceSpoken(trip.left)} to ${dest.name}.`;
  $('where').textContent = t; say(t); setTimeout(() => { $('where').textContent = 'Where am I?'; }, 8000);
};
let endAsk = 0;
$('end').onclick = () => {
  if (Date.now() - endAsk < 4000) { finish('Trip ended', 'The alarm is off.'); return; }
  endAsk = Date.now(); $('end').textContent = 'Tap again to end the trip';
  setTimeout(() => { $('end').textContent = 'End trip'; }, 4000);
};

// Dark screen: hold to leave, so a pocket or a sleeping hand doesn't press anything.
let hold = 0;
$('dim').onclick = () => { show('dark'); $('darkOff').focus({ preventScroll: true }); };
const HOLD = 'Hold to light the screen';
$('darkOff').onpointerdown = () => { $('darkOff').textContent = 'Keep holding…'; hold = setTimeout(() => { show('dark', false); $('darkOff').textContent = HOLD; }, 700); };
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('darkOff').addEventListener(ev, () => { clearTimeout(hold); $('darkOff').textContent = HOLD; });
$('darkOff').onclick = e => { if (e.detail === 0) show('dark', false); }; // keyboard and VoiceOver
$('darkOff').oncontextmenu = e => e.preventDefault();

// ---------- Ring ----------
const WHY = {
  near: d => `${distanceText(trip.left)} to ${d.name}`,
  passed: d => `You may have just gone past ${d.name}`,
  backup: d => `No location for a while, so this is a backup alarm. ${d.name} could be close: look outside.`
};
function ring(why) {
  if (ringing) return;
  ringing = true;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  show('dark', false); show('ring');
  $('ringTitle').textContent = why === 'passed' ? 'Check your stop!' : 'Wake up!';
  const text = $('ringText').textContent = WHY[why](dest);
  $('stop').focus({ preventScroll: true });
  clearTimeout(rest); session('playback'); ctx?.resume?.().catch(() => {});
  alarm.muted = false; alarm.currentTime = 0; alarm.volume = 1; alarm.play().catch(() => {});
  let n = 0; tones = 0;
  const loop = () => {
    n++;
    // The bells alone for a few seconds, then beeps that get louder.
    if (n > 3) beep(Math.min(.9, .15 + (tones++) * .06));
    if (n % 9 === 2) say(`Wake up. ${text}`);
    if (alarm.paused) alarm.play().catch(() => {});
    navigator.vibrate?.([400, 150, 400]);
  };
  loop(); ringTimer = setInterval(loop, 1100);
}
$('stop').onclick = () => {
  const passed = $('ringTitle').textContent !== 'Wake up!';
  finish(passed ? 'Check where you are' : 'You’re awake', passed ? 'You may have passed your stop.' : `${dest.name} is coming up. Get your things ready.`);
};
function finish(title, text) {
  clearInterval(ringTimer); clearInterval(tick); ringing = false;
  alarm.pause(); window.speechSynthesis?.cancel(); navigator.vibrate?.(0);
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null; trip = null; letSleep(); store.drop('trip');
  show('ring', false); show('dark', false); $('end').textContent = 'End trip'; endAsk = 0;
  clearTimeout(rest); session('auto'); ctx?.suspend?.().catch(() => {});
  $('doneTitle').textContent = title; $('doneText').textContent = text;
  const a = el('a', 'Show the way there in Maps'); a.rel = 'noopener';
  a.href = `https://maps.apple.com/?daddr=${dest.lat.toFixed(5)},${dest.lon.toFixed(5)}`;
  $('doneMap').replaceChildren(a);
  screen('done'); advert('adDone', config.ads?.doneSlot);
}
$('again').onclick = () => { screen('pick'); locate(true); };

// ---------- Leaving and coming back ----------
document.addEventListener('visibilitychange', () => {
  if (!trip) return;
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  keepAwake();
  if (!ringing) { follow(); if (away > 5000) problem('away', `RouteWake was paused for ${away < 90000 ? Math.round(away / 1000) + ' seconds' : Math.round(away / 60000) + ' minutes'} while you were away. It can’t ring when it isn’t open.`); check(); }
});
addEventListener('beforeunload', e => { if (trip) e.preventDefault(); });

// A trip that was cut off (page closed or reloaded) can be picked up with one tap.
function offerTrip() {
  const t = store.get('trip', null);
  if (!t?.d || Date.now() - t.at > 6 * 3600000) { store.drop('trip'); return; }
  store.drop('trip');
  choose(t.d); $('startNote').textContent = 'Your trip was cut off, so this alarm is off. Tap Set alarm to carry on.';
}

screen('pick'); loadConfig(); offerTrip(); locate(true); startMap();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
sounds.catch(() => {});
