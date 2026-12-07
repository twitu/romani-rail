// Arrival time -> dawn colour. One ramp, shared by the map and the list.
export const DAWN: [hour: number, color: string][] = [
  [4, "#6a55d8"], [6, "#d4568a"], [7.5, "#f28a4b"], [9, "#f7c531"], [11, "#ffe28f"],
];

export function dawnColor(minOfDay: number): string {
  const h = Math.min(Math.max(minOfDay / 60, DAWN[0][0]), DAWN[DAWN.length - 1][0]);
  for (let i = 1; i < DAWN.length; i++) {
    if (h <= DAWN[i][0]) {
      const [h0, c0] = DAWN[i - 1], [h1, c1] = DAWN[i];
      return mix(c0, c1, (h - h0) / (h1 - h0));
    }
  }
  return DAWN[DAWN.length - 1][1];
}

function mix(a: string, b: string, t: number): string {
  const p = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

/** MapLibre expression: colour from a feature's `arrH` (arrival hour, float). */
export const dawnExpression: unknown[] = ["interpolate", ["linear"], ["get", "arrH"], ...DAWN.flatMap(([h, c]) => [h, c])];
