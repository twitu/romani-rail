import { DEFAULT_QUERY, makeLeg, placeOf, type Index, type Leg, type Place, type Query } from "./engine";
import { todayIso, weekdayOf } from "./widgets";

export interface Rules {
  dFrom: number; dTo: number; // leave window, minutes on a 15:00 -> 14:00 axis (900..1560)
  aFrom: number; aTo: number; // arrive window, minutes on the same axis shifted: 180..840 (03:00..14:00)
  minH: number; maxH: number;
  weekday: number | null; berths: boolean;
}
export const DEFAULT_RULES: Rules = { dFrom: 18 * 60, dTo: 23 * 60 + 30, aFrom: 5 * 60, aTo: 10 * 60 + 30, minH: 6, maxH: 14, weekday: null, berths: true };
export const CLASSIC_RULES: Rules = { ...DEFAULT_RULES, dFrom: 19 * 60, dTo: 22 * 60, aFrom: 6 * 60, aTo: 10 * 60, minH: 6, maxH: 10 };

export const toQuery = (r: Rules, origin: number[]): Query => ({
  ...DEFAULT_QUERY, origin,
  depFrom: r.dFrom % 1440, depTo: r.dTo % 1440, arrFrom: r.aFrom, arrTo: r.aTo,
  minHours: r.minH, maxHours: r.maxH, weekday: r.weekday, berthsOnly: r.berths,
});

export interface Chosen { leg: Leg; from: Place; to: Place }
export interface Share {
  origin: Place | null; rules: Rules; trip: Chosen[];
  startDate: string | null; tab: "explore" | "plan"; to: Place | null; hops: number; pick: number;
}

export function writeHash(ix: Index, s: Share): string {
  const code = (st: number) => ix.data.stations[st][0];
  const p = new URLSearchParams();
  if (s.origin) p.set("o", code(s.origin.stations[0]));
  const r = s.rules;
  p.set("r", [r.dFrom, r.dTo, r.aFrom, r.aTo, r.minH, r.maxH, r.weekday ?? "", r.berths ? 1 : 0].join("."));
  if (s.startDate) p.set("dt", s.startDate);
  if (s.tab === "plan") p.set("m", "plan");
  if (s.to) p.set("to", code(s.to.stations[0]));
  if (s.hops !== 3) p.set("hops", String(s.hops));
  if (s.pick) p.set("pi", String(s.pick));
  if (s.trip.length) p.set("t", s.trip.map((c) => [ix.data.trains[c.leg.train].n, code(ix.data.trains[c.leg.train].s[c.leg.i]), code(ix.data.trains[c.leg.train].s[c.leg.j])].join(":")).join(","));
  return p.toString();
}

export function readHash(ix: Index, hash: string): Share | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const o = p.get("o");
  if (!o) return null;
  const st = ix.codeToStation.get(o);
  if (st === undefined) return null;
  let rules = DEFAULT_RULES;
  const r = (p.get("r") ?? "").split(".");
  if (r.length === 8) {
    const n = r.map((x) => (x === "" ? null : Number(x)));
    if (n.every((x, i) => i === 6 || (x !== null && Number.isFinite(x)))) {
      rules = { dFrom: n[0]!, dTo: n[1]!, aFrom: n[2]!, aTo: n[3]!, minH: n[4]!, maxH: n[5]!, weekday: n[6], berths: n[7] === 1 };
    }
  }
  const trip: Chosen[] = [];
  for (const part of (p.get("t") ?? "").split(",").filter(Boolean)) {
    const [no, a, b] = part.split(":");
    const leg = makeLeg(ix, no, a, b);
    if (!leg) break;
    const t = ix.data.trains[leg.train];
    trip.push({ leg, from: placeOf(ix, t.s[leg.i]), to: placeOf(ix, t.s[leg.j]) });
  }
  let startDate: string | null = p.get("dt");
  if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) startDate = null;
  if (startDate && startDate < todayIso()) startDate = null; // an old link: keep the route, drop the stale date
  if (startDate) rules = { ...rules, weekday: weekdayOf(startDate) };
  else rules = { ...rules, weekday: null };
  const toSt = p.get("to") ? ix.codeToStation.get(p.get("to")!) : undefined;
  const hops = Math.min(4, Math.max(1, Number(p.get("hops")) || 3));
  return { origin: placeOf(ix, st), rules, trip, startDate, tab: p.get("m") === "plan" ? "plan" : "explore", to: toSt === undefined ? null : placeOf(ix, toSt), hops, pick: Number(p.get("pi")) || 0 };
}
