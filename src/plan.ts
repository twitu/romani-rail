// Route planner: hop through cities by night train from A to B.
// Each hop is one overnight leg. You arrive in the morning, spend the day, and
// leave the same evening. Beam search over the overnight graph, steered by the
// distance left to the target.
import { arrivalDayOffset, search, type Index, type Leg, type Place, type Query } from "./engine";

export interface Hop { leg: Leg; from: Place; to: Place }
export interface Plan { from: Place; to: Place; hops: Hop[]; rideMin: number; startDay: number | null }

const rad = Math.PI / 180;
export function distKm(a: [number, number], b: [number, number]): number {
  const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function planRoutes(
  ix: Index, from: Place, to: Place, q: Omit<Query, "origin" | "weekday">,
  startWeekday: number | null, maxHops: number, limit = 3, beam = 60,
): Plan[] {
  if (from.stations.some((s) => to.stations.includes(s))) return [];
  const target = new Set(to.stations);
  const ts = ix.data.stations[to.stations[0]];
  const goal: [number, number] = [ts[2], ts[3]];
  const cache = new Map<string, ReturnType<typeof search>>();
  const around = (p: Place, wd: number | null) => {
    const key = `${p.stations[0]}:${wd ?? "x"}`;
    let r = cache.get(key);
    if (!r) cache.set(key, (r = search(ix, { ...q, origin: p.stations, weekday: wd })));
    return r;
  };
  const rideOf = (hops: Hop[]) => hops.reduce((n, h) => n + (h.leg.arr - h.leg.dep), 0);

  interface St { place: Place; wd: number | null; hops: Hop[]; seen: Set<number> }
  let frontier: St[] = [{ place: from, wd: startWeekday, hops: [], seen: new Set(from.stations) }];
  const found: Plan[] = [];
  let foundAt = 0;

  for (let level = 1; level <= maxHops && frontier.length; level++) {
    const next = new Map<number, St>();
    for (const st of frontier) {
      for (const d of around(st.place, st.wd)) {
        if (d.stations.some((s) => st.seen.has(s))) continue;
        const hop: Hop = { leg: d.best, from: st.place, to: { label: d.label, stations: d.stations } };
        const hops = [...st.hops, hop];
        if (d.stations.some((s) => target.has(s))) { found.push({ from, to, hops, rideMin: rideOf(hops), startDay: startWeekday }); continue; }
        const key = d.stations[0], old = next.get(key);
        if (old && rideOf(old.hops) <= rideOf(hops)) continue;
        next.set(key, {
          place: hop.to, hops, wd: st.wd === null ? null : (st.wd + arrivalDayOffset(d.best)) % 7,
          seen: new Set([...st.seen, ...d.stations]),
        });
      }
    }
    if (found.length && !foundAt) foundAt = level;
    if (found.length >= limit || (foundAt && level > foundAt)) break;
    const dist = (s: St) => { const x = ix.data.stations[s.place.stations[0]]; return distKm([x[2], x[3]], goal); };
    frontier = [...next.values()].sort((a, b) => dist(a) - dist(b)).slice(0, beam);
  }
  const seen = new Set<string>();
  return found
    .filter((p) => { const k = p.hops.map((h) => h.to.label).join(">"); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.hops.length - b.hops.length || a.rideMin - b.rideMin)
    .slice(0, limit);
}

/** With no date chosen, try every start weekday so each plan is feasible on a real day. */
export function planRoutesAnyDay(
  ix: Index, from: Place, to: Place, q: Omit<Query, "origin" | "weekday">,
  startWeekday: number | null, maxHops: number, limit = 3,
): Plan[] {
  if (startWeekday !== null) return planRoutes(ix, from, to, q, startWeekday, maxHops, limit);
  const all = new Map<string, Plan>();
  for (let wd = 0; wd < 7; wd++) {
    for (const p of planRoutes(ix, from, to, q, wd, maxHops, limit * 2, 30)) {
      const key = p.hops.map((h) => `${h.leg.train}:${h.leg.i}:${h.leg.j}`).join(">");
      if (!all.has(key)) all.set(key, p);
    }
  }
  const seen = new Set<string>();
  return [...all.values()]
    .sort((a, b) => a.hops.length - b.hops.length || a.rideMin - b.rideMin)
    .filter((p) => { const k = p.hops.map((h) => h.to.label).join(">"); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, limit);
}

// ---- alternates: let the traveller pick another train for any hop ----

function legsBetween(ix: Index, q: Omit<Query, "origin" | "weekday">, a: Place, b: Place, wd: number | null): Leg[] {
  const d = search(ix, { ...q, origin: a.stations, weekday: wd }).find((x) => x.stations[0] === b.stations[0]);
  return d ? d.legs : [];
}
const weekdayAt = (plan: Plan, k: number): number | null =>
  plan.startDay === null ? null : plan.hops.slice(0, k).reduce((w, h) => (w + arrivalDayOffset(h.leg)) % 7, plan.startDay);

/** Use `leg` for hop k. Later hops keep their train when it still runs, else take the best one. Null if a later hop has no train. */
export function swapHop(ix: Index, plan: Plan, q: Omit<Query, "origin" | "weekday">, k: number, leg: Leg): Plan | null {
  const hops: Hop[] = plan.hops.slice(0, k);
  let wd = weekdayAt(plan, k);
  for (let j = k; j < plan.hops.length; j++) {
    const h = plan.hops[j];
    let chosen: Leg | undefined = leg;
    if (j > k) {
      const opts = legsBetween(ix, q, h.from, h.to, wd);
      chosen = opts.find((o) => o.train === h.leg.train) ?? opts[0];
    }
    if (!chosen) return null;
    hops.push({ ...h, leg: chosen });
    wd = wd === null ? null : (wd + arrivalDayOffset(chosen)) % 7;
  }
  return { ...plan, hops, rideMin: hops.reduce((n, h) => n + (h.leg.arr - h.leg.dep), 0) };
}

/** Every train that can serve hop k and still leaves the rest of the plan workable. */
export function hopAlternatives(ix: Index, plan: Plan, q: Omit<Query, "origin" | "weekday">, k: number): Leg[] {
  const h = plan.hops[k];
  return legsBetween(ix, q, h.from, h.to, weekdayAt(plan, k)).filter((l) => swapHop(ix, plan, q, k, l) !== null);
}
