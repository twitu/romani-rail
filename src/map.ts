import { setWorkerUrl, Map as MLMap, Popup, NavigationControl, LngLatBounds, type GeoJSONSource, type PaddingOptions, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// Let Vite bundle the worker (with the shared chunk it imports) so the built site is self-contained.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
setWorkerUrl(workerUrl);
import { dawnExpression } from "./colors";

const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
export const INDIA: [[number, number], [number, number]] = [[67.5, 6.2], [97.8, 36.2]];

export interface MapDest { id: string; label: string; lat: number; lon: number; arrH: number; sleepH: number; hours: number; line: string; size: number }
export interface MapPoint { lat: number; lon: number; name: string }
interface Handlers { onSelect: (id: string | null) => void }

const fc = (features: unknown[] = []) => ({ type: "FeatureCollection", features }) as GeoJSON.FeatureCollection;
const pt = (lon: number, lat: number, props: Record<string, unknown> = {}) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: props });
const line = (coords: number[][], props: Record<string, unknown> = {}) => ({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: props });

/** A shallow curve between two places, so the fan of routes reads as arcs. */
function arc(a: [number, number], b: [number, number]): number[][] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const bend = 0.14, out: number[][] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20, k = Math.sin(Math.PI * t) * bend;
    out.push([a[0] + dx * t - dy * k, a[1] + dy * t + dx * k]);
  }
  return out;
}

export class MapView {
  map!: MLMap;
  ready: Promise<void>;
  private popup = new Popup({ closeButton: false, closeOnClick: false, offset: 12, className: "rr-popup" });
  private dests = new Map<string, MapDest>();

  constructor(el: HTMLElement, private h: Handlers) {
    this.ready = this.init(el);
  }

  private async init(el: HTMLElement) {
    let style: StyleSpecification | string;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 8000);
      style = (await (await fetch(STYLE_URL, { signal: ctl.signal })).json()) as StyleSpecification;
      clearTimeout(timer);
    } catch {
      // Offline or blocked: the app still works on a plain night background.
      style = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#0d1230" } }] };
    }
    const font = (typeof style === "object" && style.layers.map((l) => (l as any).layout?.["text-font"]).find(Boolean)) || ["Noto Sans Regular"];
    this.map = new MLMap({
      container: el, style, bounds: INDIA, fitBoundsOptions: { padding: 24 },
      minZoom: 3.2, maxZoom: 12, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    await new Promise<void>((r) => (this.map.loaded() ? r() : this.map.once("load", () => r())));
    this.addLayers(font as string[]);
    this.wire();
  }

  private addLayers(font: string[]) {
    const m = this.map;
    for (const id of ["arcs", "dests", "origin", "route", "route-stops", "trip", "plan", "plan-pts"]) m.addSource(id, { type: "geojson", data: fc() });
    const label: any = {
      "text-font": font, "text-size": 12, "text-offset": [0, 0.9], "text-anchor": "top", "text-optional": true, "text-padding": 3,
    };
    const halo = { "text-color": "#eef0fa", "text-halo-color": "#0d1230", "text-halo-width": 1.6 };
    m.addLayer({ id: "trip", type: "line", source: "trip", layout: { "line-cap": "round" }, paint: { "line-color": "#d4568a", "line-width": 2.5, "line-dasharray": [1.5, 2] } });
    m.addLayer({ id: "arcs", type: "line", source: "arcs", layout: { "line-cap": "round" }, paint: { "line-color": dawnExpression as any, "line-opacity": ["case", ["get", "dim"], 0.07, 0.4], "line-width": 1.1 } });
    m.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#f7c531", "line-width": 3.2 } });
    m.addLayer({
      id: "dests", type: "circle", source: "dests",
      paint: {
        "circle-color": dawnExpression as any,
        "circle-radius": ["interpolate", ["linear"], ["get", "sleepH"], 0, 4, 8, 8],
        "circle-opacity": ["case", ["get", "dim"], 0.3, 1], "circle-stroke-color": "#0d1230", "circle-stroke-width": 1.5,
      },
    });
    m.addLayer({ id: "dests-label", type: "symbol", source: "dests", minzoom: 3.6, layout: { ...label, "text-field": ["get", "label"], "symbol-sort-key": ["-", 0, ["get", "size"]] }, paint: halo });
    m.addLayer({ id: "route-stops", type: "circle", source: "route-stops", paint: { "circle-radius": 3, "circle-color": "#0d1230", "circle-stroke-color": "#f7c531", "circle-stroke-width": 1.5 } });
    m.addLayer({ id: "route-stops-label", type: "symbol", source: "route-stops", minzoom: 5.6, layout: { ...label, "text-field": ["get", "name"], "text-size": 11 }, paint: halo });
    m.addLayer({ id: "plan", type: "line", source: "plan", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#f7c531", "line-width": 3.5 } });
    m.addLayer({ id: "plan-pts", type: "circle", source: "plan-pts", paint: { "circle-radius": 11, "circle-color": ["case", ["get", "end"], "#ffe28f", "#f7c531"], "circle-stroke-color": "#0d1230", "circle-stroke-width": 2.5 } });
    m.addLayer({ id: "plan-num", type: "symbol", source: "plan-pts", layout: { "text-font": font, "text-field": ["get", "n"], "text-size": 12, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": "#0d1230" } });
    m.addLayer({ id: "plan-label", type: "symbol", source: "plan-pts", layout: { ...label, "text-field": ["get", "label"], "text-size": 13, "text-offset": [0, 1.3], "text-optional": false }, paint: halo });
    m.addLayer({ id: "origin", type: "circle", source: "origin", paint: { "circle-radius": 9, "circle-color": "#f7c531", "circle-stroke-color": "#0d1230", "circle-stroke-width": 3 } });
    m.addLayer({ id: "origin-label", type: "symbol", source: "origin", layout: { ...label, "text-field": ["get", "label"], "text-size": 13, "text-optional": false, "text-offset": [0, 1.2] }, paint: { ...halo, "text-color": "#f7c531" } });
  }

  private wire() {
    const m = this.map;
    m.on("click", "dests", (e) => this.h.onSelect(String(e.features![0].properties!.id)));
    m.on("click", (e) => { if (!m.queryRenderedFeatures(e.point, { layers: ["dests"] }).length) this.h.onSelect(null); });
    m.on("mousemove", "dests", (e) => {
      m.getCanvas().style.cursor = "pointer";
      const p = e.features![0].properties!;
      this.popup.setLngLat((e.features![0].geometry as GeoJSON.Point).coordinates as [number, number])
        .setHTML(`<b>${p.label}</b><span>${p.line}</span>`).addTo(m);
    });
    m.on("mouseleave", "dests", () => { m.getCanvas().style.cursor = ""; this.popup.remove(); });
  }

  private src(id: string) { return this.map.getSource(id) as GeoJSONSource; }

  setResults(origin: { lat: number; lon: number; label: string } | null, dests: MapDest[], selected: string | null) {
    this.dests = new Map(dests.map((d) => [d.id, d]));
    this.src("origin").setData(fc(origin ? [pt(origin.lon, origin.lat, { label: origin.label })] : []));
    this.src("dests").setData(fc(dests.map((d) => pt(d.lon, d.lat, { id: d.id, label: d.label, arrH: d.arrH, sleepH: d.sleepH, hours: d.hours, line: d.line, size: d.size, dim: selected !== null && selected !== d.id }))));
    this.src("arcs").setData(fc(origin ? dests.map((d) => line(arc([origin.lon, origin.lat], [d.lon, d.lat]), { arrH: d.arrH, dim: selected !== null && selected !== d.id })) : []));
  }

  setRoute(stops: MapPoint[] | null) {
    this.src("route").setData(fc(stops ? [line(stops.map((s) => [s.lon, s.lat]))] : []));
    this.src("route-stops").setData(fc(stops ? stops.map((s) => pt(s.lon, s.lat, { name: s.name })) : []));
  }

  /** Draw a planned route: one line per hop and numbered stops. */
  setPlan(stops: MapPoint[][] | null, labels: string[] = []) {
    this.src("plan").setData(fc(stops ? stops.map((c) => line(c.map((s) => [s.lon, s.lat]))) : []));
    const pts: MapPoint[] = stops ? [stops[0][0], ...stops.map((c) => c[c.length - 1])] : [];
    this.src("plan-pts").setData(fc(pts.map((s, i) => pt(s.lon, s.lat, { n: i === 0 ? "A" : String(i), label: labels[i] ?? s.name, end: i === pts.length - 1 }))));
  }

  setTrip(chain: MapPoint[][]) {
    this.src("trip").setData(fc(chain.map((c) => line(c.map((s) => [s.lon, s.lat])))));
  }

  fit(points: { lat: number; lon: number }[], padding: PaddingOptions | number = 60) {
    if (!points.length) return this.map.fitBounds(INDIA, { padding: 24, duration: 600 });
    const b = new LngLatBounds();
    points.forEach((p) => b.extend([p.lon, p.lat]));
    this.map.fitBounds(b, { padding, maxZoom: 8, duration: 700 });
  }
}
