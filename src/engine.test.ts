import { describe, expect, it } from "vitest";
import { buildIndex, DEFAULT_QUERY, departureDays, search, sleepMinutes, type Data } from "./engine";

const data: Data = {
  meta: { source: "", feedVersion: "", feedStart: "", feedEnd: "", built: "", trains: 3, stations: 4 },
  stations: [["O", "Origin", 0, 0], ["A", "Alpha", 1, 1], ["B", "Beta", 2, 2], ["O2", "Origin Two", 0, 0.1]],
  cities: [["Originville", [0, 3]]],
  trains: [
    // night train: 21:00 -> A at 06:30 next day, B at 09:00 next day
    { n: "1", nm: "Night", k: 1, d: 0b0000001, s: [0, 1, 2], a: [1260, 1830, 1980], p: [1260, 1840, 1980], x: [0, 500, 700] },
    // day train: 21:00 -> A at 23:30 same day (too short, no sleep)
    { n: "2", nm: "Late", k: 1, d: 127, s: [0, 1], a: [1260, 1410], p: [1260, 1410], x: [0, 200] },
    // starts the evening before the service day boundary: runs past 24h on day 2
    { n: "3", nm: "Loop", k: 1, d: 127, s: [0, 3, 1], a: [1230, 1300, 1800], p: [1230, 1300, 1800], x: [0, 10, 450] },
  ],
};
const ix = buildIndex(data);
const base = { ...DEFAULT_QUERY, origin: [0] };

describe("sleepMinutes", () => {
  it("counts only 23:00-05:00", () => {
    expect(sleepMinutes(1260, 1830)).toBe(6 * 60); // 23:00 to 05:00
    expect(sleepMinutes(1260, 1410)).toBe(30); // 21:00 to 23:30
    expect(sleepMinutes(60, 120)).toBe(60); // 01:00-02:00, falls in the previous night
  });
});
describe("departureDays", () => {
  it("shifts the weekday when the boarding time is past midnight", () => {
    expect(departureDays(0b1, 600)).toBe(0b1);
    expect(departureDays(0b1, 1500)).toBe(0b10);
    expect(departureDays(0b1000000, 1500)).toBe(0b1); // Sun + 1 day = Mon
  });
});
describe("search", () => {
  it("finds the night train and rejects the short evening hop", () => {
    const r = search(ix, base);
    expect(r.map((d) => d.label)).toEqual(["Alpha"]);
    expect(r[0].legs.map((l) => data.trains[l.train].n).sort()).toEqual(["1", "3"]);
  });
  it("respects the weekday filter", () => {
    expect(search(ix, { ...base, weekday: 0 })[0].legs.length).toBe(2);
    expect(search(ix, { ...base, weekday: 3 })[0].legs.map((l) => data.trains[l.train].n)).toEqual(["3"]);
  });
  it("honours the arrival window and max hours", () => {
    expect(search(ix, { ...base, arrFrom: 8 * 60, arrTo: 10 * 60, maxHours: 14 }).map((d) => d.label)).toEqual(["Beta"]);
    expect(search(ix, { ...base, maxHours: 9 })).toEqual([]);
  });
  it("skips destinations inside the origin city", () => {
    expect(search(ix, { ...base, origin: [0, 3] }).every((d) => d.label !== "Origin Two")).toBe(true);
  });
  it("berth filter removes short trains", () => {
    const wide = { ...base, minHours: 0, maxHours: 24, arrFrom: 0, arrTo: 1439 };
    const alpha = (b: boolean) => search(ix, { ...wide, berthsOnly: b }).find((d) => d.label === "Alpha")!.legs.length;
    expect(alpha(true)).toBe(2);
    expect(alpha(false)).toBe(3);
  });
});
