import { describe, expect, it } from "vitest";
import { buildIndex, DEFAULT_QUERY, type Data, type Place } from "./engine";
import { hopAlternatives, planRoutes, planRoutesAnyDay, swapHop } from "./plan";

// A -> B (Mon night) -> C (Tue night); a direct A -> C does not exist.
const data: Data = {
  meta: { source: "", feedVersion: "", feedStart: "", feedEnd: "", built: "", trains: 2, stations: 3 },
  stations: [["A", "Alpha", 20, 80], ["B", "Beta", 22, 80], ["C", "Gamma", 24, 80]],
  cities: [],
  trains: [
    { n: "1", nm: "First", k: 1, d: 0b0000001, s: [0, 1], a: [1260, 1830], p: [1260, 1830], x: [0, 500] }, // Mon 21:00 -> Tue 06:30
    { n: "2", nm: "Second", k: 1, d: 0b0000010, s: [1, 2], a: [1290, 1860], p: [1290, 1860], x: [0, 520] }, // Tue 21:30 -> Wed 07:00
  ],
};
const ix = buildIndex(data);
const place = (i: number): Place => ({ label: data.stations[i][1], stations: [i] });
const { depFrom, depTo, arrFrom, arrTo, minSleepHours, berthsOnly } = DEFAULT_QUERY;
const q = { depFrom: 18 * 60, depTo: 23 * 60 + 30, arrFrom, arrTo, minHours: 6, maxHours: 14, minSleepHours, berthsOnly };
void depFrom; void depTo;

describe("planRoutes", () => {
  it("hops through a middle city", () => {
    const r = planRoutes(ix, place(0), place(2), q, null, 3);
    expect(r).toHaveLength(1);
    expect(r[0].hops.map((h) => h.to.label)).toEqual(["Beta", "Gamma"]);
  });
  it("finds nothing when too few hops are allowed", () => {
    expect(planRoutes(ix, place(0), place(2), q, null, 1)).toEqual([]);
  });
  it("carries the weekday forward: Mon start works, Tue start does not", () => {
    expect(planRoutes(ix, place(0), place(2), q, 0, 3)).toHaveLength(1);
    expect(planRoutes(ix, place(0), place(2), q, 1, 3)).toEqual([]);
  });
  it("never revisits a city or plans a trip to the start", () => {
    expect(planRoutes(ix, place(0), place(0), q, null, 3)).toEqual([]);
  });
  it("with no day chosen, finds the weekday on which the chain works", () => {
    const r = planRoutesAnyDay(ix, place(0), place(2), q, null, 3);
    expect(r).toHaveLength(1);
    expect(r[0].startDay).toBe(0); // Monday
  });
  it("offers alternates per hop and re-checks the later hops", () => {
    // a second Mon-night train A->B that arrives a day later, so train 2 (Tue only) no longer connects
    const d2: Data = { ...data, trains: [...data.trains, { n: "3", nm: "Slow", k: 1, d: 0b0000001, s: [0, 1], a: [1260, 3270], p: [1260, 3270], x: [0, 500] }] };
    const ix2 = buildIndex(d2);
    const [plan] = planRoutes(ix2, place(0), place(2), q, 0, 3);
    expect(plan.hops[0].leg.train).toBe(0);
    expect(hopAlternatives(ix2, plan, q, 0).map((l) => l.train)).toEqual([0]); // "Slow" would break hop 2, so it is not offered
    const same = swapHop(ix2, plan, q, 0, plan.hops[0].leg);
    expect(same?.hops.map((h) => h.leg.train)).toEqual([0, 1]);
  });
});
