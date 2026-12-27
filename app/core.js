// The rules, with no screen or phone parts, so they can be tested on their own.

export function metres(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLon = (bLon - aLon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Closest the straight line from a to b comes to p, in metres. */
export function closestOnLine(a, b, p) {
  const k = Math.cos(p.lat * Math.PI / 180) * 111320, m = 110574;
  const ax = (a.lon - p.lon) * k, ay = (a.lat - p.lat) * m, bx = (b.lon - p.lon) * k, by = (b.lat - p.lat) * m;
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

export const RADII = [200, 300, 500, 1000, 2000, 5000];
export const RADIUS_FOR = { bus: 300, coach: 300, tram: 500, metro: 500, rail: 1000, ferry: 1000 };
/** A place that is not a known stop. */
export const DEFAULT_RADIUS = 500;

export function distanceText(m) {
  if (m < 995) return Math.max(0, Math.round(m / 10) * 10) + ' m';
  return (m < 10000 ? (Math.round(m / 100) / 10).toFixed(1) : Math.round(m / 1000).toLocaleString('en-GB')) + ' km';
}
export function distanceSpoken(m) {
  return m < 1000 ? Math.round(m / 50) * 50 + ' metres' : (Math.round(m / 100) / 10) + ' kilometres';
}

/** GPS silent for this long is shown as lost. */
export const LOST_MS = 45000;
/** The backup alarm never rings sooner than this after the last fix. */
export const BACKUP_MIN_MS = 90000;
/** A fix vaguer than this says nothing useful about the stop. */
export const WORST_ACCURACY = 3000;
/** Two fixes further apart in time than this are not joined with a line. */
const JOIN_MS = 10 * 60000;

/**
 * One trip. Give it every fix with add(), and ask lost()/backupDue() on a timer.
 * add() returns null, 'near' (inside the chosen distance) or 'passed' (the way
 * between two fixes went through it, so the stop is probably behind).
 */
export class Trip {
  constructor(dest, radius, startedAt) {
    this.dest = dest; this.radius = radius; this.startedAt = startedAt;
    this.last = null; this.left = null; this.speed = 0; this.first = null; this.rung = false;
  }
  add(fix) {
    if (!(fix.accuracy <= WORST_ACCURACY)) return null;
    if (this.last && fix.at <= this.last.at) return null;
    const left = metres(fix.lat, fix.lon, this.dest.lat, this.dest.lon), prev = this.last;
    if (this.first === null) this.first = left;
    if (prev) {
      const dt = (fix.at - prev.at) / 1000, moved = metres(prev.lat, prev.lon, fix.lat, fix.lon);
      // Smoothed over about a minute, and capped so one bad fix can't look like a plane.
      const now = Math.min(90, moved / dt), k = Math.min(1, dt / 60);
      this.speed += (now - this.speed) * k;
    }
    this.last = fix; this.left = left;
    if (this.rung) return null;
    let why = null;
    if (left <= this.radius) why = 'near';
    else if (prev && fix.at - prev.at <= JOIN_MS && closestOnLine(prev, fix, this.dest) <= this.radius) why = 'passed';
    if (why) this.rung = true;
    return why;
  }
  lost(now) { return now - (this.last ? this.last.at : this.startedAt) > LOST_MS; }
  /** Seconds until the alarm at the current speed, or null when it can't be said. */
  secondsLeft() {
    if (this.left === null || this.speed < 1.5) return null;
    // Roads and rails are longer than the straight line.
    return Math.max(0, this.left - this.radius) * 1.3 / this.speed;
  }
  /** No signal, and by now the stop could be close: ring to be safe. */
  backupDue(now) {
    if (this.rung || !this.last || !this.lost(now)) return false;
    const silent = now - this.last.at;
    if (silent < BACKUP_MIN_MS) return false;
    // Straight line and at least 5 m/s: early is better than late.
    const due = Math.max(0, this.left - this.radius) / Math.max(5, this.speed);
    if (silent / 1000 < due) return false;
    this.rung = true;
    return true;
  }
  progress() {
    if (this.first === null || this.first <= this.radius) return 0;
    return Math.max(0, Math.min(1, 1 - (this.left - this.radius) / (this.first - this.radius)));
  }
}

/** Which "Add to Home Screen" steps fit this phone. */
export function installWay(ua, touchPoints, standalone) {
  if (standalone) return 'installed';
  const ios = /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  if (!ios) return 'other';
  if (/FBAN|FBAV|Instagram|musical_ly|BytedanceWebview|TikTok|Snapchat|LinkedInApp|Line\/|GSA\//.test(ua)) return 'inapp';
  if (/CriOS|EdgiOS|FxiOS/.test(ua)) return 'iosother';
  if (!/Safari\//.test(ua)) return 'inapp';
  const v = +((/Version\/(\d+)/.exec(ua) || [])[1] || 0);
  return v >= 27 ? 'safari27' : v >= 26 ? 'safari26' : 'safari';
}

export const tileKey = (lat, lon, grid = 0.5) => Math.floor(lat / grid) + '_' + Math.floor(lon / grid);

export function parseStops(tile) {
  if (!tile || tile.v !== 1 || !Array.isArray(tile.stops)) return [];
  return tile.stops.map(s => ({
    id: s[0], name: s[1], where: [s[3], s[4]].filter(Boolean).join(' · '), lat: s[5], lon: s[6], mode: s[7],
    label: s[2] && !s[1].includes(s[2]) ? `${s[1]} (${s[2]})` : s[1]
  }));
}

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Known stops whose name has every typed word, nearest first, one per name. */
export function findStops(stops, typed, near, limit = 4) {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const seen = new Set();
  return stops
    .filter(s => { const n = plain(s.name + ' ' + s.where); return words.every(w => n.includes(w)); })
    .map(s => ({ ...s, away: near ? metres(near.lat, near.lon, s.lat, s.lon) : 0 }))
    .sort((a, b) => a.away - b.away)
    .filter(s => { const k = s.name + s.mode; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, limit);
}
