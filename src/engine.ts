// Overnight-journey engine. Pure functions, no DOM. All times are minutes
// since midnight of the train's service day; they may exceed 1440 when the
// train runs past midnight (the GTFS convention).

export type StationRow = [code: string, name: string, lat: number, lon: number];
export interface Train {
  n: string; // train number
  nm: string; // name
  k: 0 | 1; // 0 premium (Rajdhani, Duronto...), 1 express
  d: number; // service-day bitmask, bit 0 = Monday
  s: number[]; // station index per stop
  a: number[]; // arrival minutes per stop
  p: number[]; // departure minutes per stop
  x: number[]; // km from origin per stop
}
export interface Data {
  meta: { source: string; feedVersion: string; feedStart: string; feedEnd: string; built: string; trains: number; stations: number };
  stations: StationRow[];
  cities: [name: string, stations: number[]][];
  trains: Train[];
}

export const DAY = 1440;
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface Query {
  origin: number[]; // station indexes (one station or a whole city)
  depFrom: number; // minutes of day, window may wrap past midnight
  depTo: number;
  arrFrom: number;
  arrTo: number;
  minHours: number;
  maxHours: number;
  minSleepHours: number; // hours aboard between 23:00 and 05:00
  weekday: number | null; // departure weekday, 0 = Mon, null = any
  berthsOnly: boolean; // only trains that probably have berths
}

export const DEFAULT_QUERY: Omit<Query, "origin"> = {
  // The original idea: leave in the evening, wake up somewhere new.
  depFrom: 19 * 60, depTo: 22 * 60, arrFrom: 6 * 60, arrTo: 10 * 60,
  minHours: 6, maxHours: 10, minSleepHours: 0, weekday: null, berthsOnly: true,
};

export interface Leg {
  train: number; // index into data.trains
  i: number; // boarding stop index
  j: number; // alighting stop index
  dep: number; // absolute minutes
  arr: number;
  km: number;
  sleepMin: number;
  depDays: number; // bitmask of weekdays the traveller can depart on this leg
}
export interface Dest {
  id: string;
  label: string;
  stations: number[];
  lat: number;
  lon: number;
  best: Leg;
  legs: Leg[];
  size: number; // how many trains call here: a rough measure of how big the place is
}

export interface Index {
  data: Data;
  byStation: Map<number, [train: number, stop: number][]>;
  cityOf: Map<number, number>; // station -> city index
  codeToStation: Map<string, number>;
}

export function buildIndex(data: Data): Index {
  const byStation = new Map<number, [number, number][]>();
  data.trains.forEach((t, ti) => {
    t.s.forEach((st, si) => {
      let l = byStation.get(st);
      if (!l) byStation.set(st, (l = []));
      l.push([ti, si]);
    });
  });
  const cityOf = new Map<number, number>();
  data.cities.forEach(([, sts], ci) => sts.forEach((s) => cityOf.set(s, ci)));
  const codeToStation = new Map(data.stations.map((s, i) => [s[0], i]));
  return { data, byStation, cityOf, codeToStation };
}

export function inWindow(t: number, from: number, to: number): boolean {
  t = ((t % DAY) + DAY) % DAY;
  return from <= to ? t >= from && t <= to : t >= from || t <= to;
}

/** Minutes of [dep, arr] that fall inside the nightly sleep window 23:00-05:00. */
export function sleepMinutes(dep: number, arr: number): number {
  let total = 0;
  for (let day = Math.floor(dep / DAY) - 1; day <= Math.floor(arr / DAY); day++) {
    const a = Math.max(dep, day * DAY + 23 * 60);
    const b = Math.min(arr, (day + 1) * DAY + 5 * 60);
    if (b > a) total += b - a;
  }
  return total;
}

/** Weekdays (bitmask) the traveller departs on, given the train's service days. */
export function departureDays(serviceDays: number, dep: number): number {
  const shift = Math.floor(dep / DAY) % 7;
  let out = 0;
  for (let d = 0; d < 7; d++) if (serviceDays & (1 << d)) out |= 1 << ((d + shift) % 7);
  return out;
}

/** The nicest leg for a destination: sleep up to 8 h, then shorter is better. */
function score(l: Leg): number {
  return Math.min(l.sleepMin, 480) * 10 - (l.arr - l.dep);
}

export function search(ix: Index, q: Query): Dest[] {
  const { data } = ix;
  const origins = new Set(q.origin);
  const originCities = new Set(q.origin.map((s) => ix.cityOf.get(s)).filter((c) => c !== undefined));
  const dests = new Map<string, Dest>();
  const minMin = q.minHours * 60, maxMin = q.maxHours * 60;

  for (const o of q.origin) {
    for (const [ti, i] of ix.byStation.get(o) ?? []) {
      const t = data.trains[ti];
      if (i >= t.s.length - 1) continue; // train ends here
      const dep = t.p[i];
      if (!inWindow(dep, q.depFrom, q.depTo)) continue;
      const dd = departureDays(t.d, dep);
      if (q.weekday !== null && !(dd & (1 << q.weekday))) continue;
      for (let j = i + 1; j < t.s.length; j++) {
        const arr = t.a[j];
        const dur = arr - dep;
        if (dur > maxMin) break; // times only grow along a train
        if (dur < minMin) continue;
        if (!inWindow(arr, q.arrFrom, q.arrTo)) continue;
        const km = t.x[j] - t.x[i];
        if (q.berthsOnly && km < 250) continue;
        const sleepMin = sleepMinutes(dep, arr);
        if (sleepMin < q.minSleepHours * 60) continue;
        const stn = t.s[j];
        if (origins.has(stn)) continue;
        const city = ix.cityOf.get(stn);
        if (city !== undefined && originCities.has(city)) continue;
        const leg: Leg = { train: ti, i, j, dep, arr, km, sleepMin, depDays: dd };
        const id = city !== undefined ? `c${city}` : `s${stn}`;
        let d = dests.get(id);
        if (!d) {
          const sts = city !== undefined ? data.cities[city][1] : [stn];
          const main = data.stations[sts[0]];
          d = { id, label: city !== undefined ? data.cities[city][0] : data.stations[stn][1], stations: sts, lat: main[2], lon: main[3], best: leg, legs: [], size: sts.reduce((n, x) => n + (ix.byStation.get(x)?.length ?? 0), 0) };
          dests.set(id, d);
        }
        d.legs.push(leg);
        if (score(leg) > score(d.best)) d.best = leg;
      }
    }
  }
  const out = [...dests.values()];
  for (const d of out) d.legs.sort((a, b) => score(b) - score(a));
  return out.sort((a, b) => a.best.arr - a.best.dep - (b.best.arr - b.best.dep));
}

export function fmtTime(min: number): string {
  const m = ((min % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
export function fmtDur(min: number): string {
  return `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ""}`;
}
export function dayNames(mask: number): string {
  if (mask === 127) return "Daily";
  return WEEKDAYS.filter((_, i) => mask & (1 << i)).join(" ");
}

/** Station search: matches name or code, prefers prefix matches and city names. */
export function findStations(ix: Index, text: string, limit = 8): { label: string; sub: string; stations: number[]; key: string }[] {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const res: { score: number; label: string; sub: string; stations: number[]; key: string }[] = [];
  ix.data.cities.forEach(([name, sts], ci) => {
    const n = name.toLowerCase();
    const sc = n.startsWith(q) ? 0 : n.includes(q) ? 2 : -1;
    if (sc >= 0) res.push({ score: sc - 1, label: name, sub: `all ${sts.length} stations`, stations: sts, key: `c${ci}` });
  });
  ix.data.stations.forEach(([code, name], si) => {
    const n = name.toLowerCase(), c = code.toLowerCase();
    const sc = c === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 3 : c.startsWith(q) ? 4 : -1;
    if (sc >= 0) res.push({ score: sc, label: name, sub: code, stations: [si], key: `s${si}` });
  });
  return res.sort((a, b) => a.score - b.score || a.label.length - b.label.length).slice(0, limit);
}

// ---- helpers used by the app ----

export interface Place { label: string; stations: number[] }

export function placeOf(ix: Index, station: number): Place {
  const c = ix.cityOf.get(station);
  return c !== undefined ? { label: ix.data.cities[c][0], stations: ix.data.cities[c][1] } : { label: ix.data.stations[station][1], stations: [station] };
}

/** Rebuild a leg from a train number and two station codes (used when restoring a shared link). */
export function makeLeg(ix: Index, trainNo: string, fromCode: string, toCode: string): Leg | null {
  const ti = ix.data.trains.findIndex((t) => t.n === trainNo);
  const from = ix.codeToStation.get(fromCode), to = ix.codeToStation.get(toCode);
  if (ti < 0 || from === undefined || to === undefined) return null;
  const t = ix.data.trains[ti];
  const i = t.s.indexOf(from);
  const j = t.s.indexOf(to, i + 1);
  if (i < 0 || j < 0) return null;
  const dep = t.p[i], arr = t.a[j];
  return { train: ti, i, j, dep, arr, km: t.x[j] - t.x[i], sleepMin: sleepMinutes(dep, arr), depDays: departureDays(t.d, dep) };
}

export const arrivalDayOffset = (l: Leg) => Math.floor(l.arr / DAY) - Math.floor(l.dep / DAY);
