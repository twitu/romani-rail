import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { arrivalDayOffset, buildIndex, fmtDur, fmtTime, placeOf, search, type Data, type Dest, type Index, type Leg, type Place } from "./engine";
import { MapView, type MapDest, type MapPoint } from "./map";
import { About, Detail, OriginSearch, ResultList, Rules } from "./ui";
import { CLASSIC_RULES, DEFAULT_RULES, readHash, toQuery, writeHash, type Chosen } from "./state";

type SortKey = "big" | "short" | "far";
const SORTS: Record<SortKey, { label: string; fn: (a: Dest, b: Dest) => number }> = {
  big: { label: "Biggest places first", fn: (a, b) => b.size - a.size },
  short: { label: "Shortest ride first", fn: (a, b) => a.best.arr - a.best.dep - (b.best.arr - b.best.dep) },
  far: { label: "Farthest first", fn: (a, b) => b.best.km - a.best.km },
};
const wide = () => window.matchMedia("(min-width: 800px)").matches;

function stopsOf(ix: Index, leg: Leg): MapPoint[] {
  const t = ix.data.trains[leg.train];
  return t.s.slice(leg.i, leg.j + 1).map((s) => ({ lat: ix.data.stations[s][2], lon: ix.data.stations[s][3], name: ix.data.stations[s][1] }));
}

export function App() {
  const [ix, setIx] = useState<Index | null>(null);
  const [loadErr, setLoadErr] = useState("");
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/rail.json`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Data>; })
      .then((d) => setIx(buildIndex(d)))
      .catch((e) => setLoadErr(`Could not load the timetable (${e.message}). Reload the page.`));
  }, []);
  if (loadErr) return <p class="boot">{loadErr}</p>;
  if (!ix) return <p class="boot">Loading {`10,000`} trains…</p>;
  return <Main ix={ix} />;
}

function Main({ ix }: { ix: Index }) {
  const initial = useMemo(() => readHash(ix, location.hash), [ix]);
  const [origin, setOrigin] = useState<Place>(() => initial?.origin ?? placeOf(ix, ix.data.cities.find((c) => c[0] === "Kolkata")![1][0]));
  const [rules, setRules] = useState(initial?.rules ?? DEFAULT_RULES);
  const [trip, setTrip] = useState<Chosen[]>(initial?.trip ?? []);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [routeLeg, setRouteLeg] = useState<Leg | null>(null);
  const [about, setAbout] = useState(false);
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const mapEl = useRef<HTMLDivElement>(null);
  const destsRef = useRef<Dest[]>([]);
  const view = useRef<MapView | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const here = trip.length ? trip[trip.length - 1].to : origin;
  const [sort, setSort] = useState<SortKey>("big");
  const visited = useMemo(() => new Set([...origin.stations, ...trip.flatMap((c) => c.to.stations)]), [origin, trip]);
  // A trip should go somewhere new each night, so hide places already slept in.
  const found = useMemo(() => search(ix, toQuery(rules, here.stations)).filter((d) => !d.stations.some((s) => visited.has(s))), [ix, rules, here, visited]);
  const dests = useMemo(() => [...found].sort(SORTS[sort].fn), [found, sort]);
  destsRef.current = dests;
  const sel = dests.find((d) => d.id === selected) ?? null;
  const hereCenter = useMemo(() => { const s = ix.data.stations[here.stations[0]]; return { lat: s[2], lon: s[3], label: here.label }; }, [ix, here]);

  // map lifecycle
  useEffect(() => {
    const v = new MapView(mapEl.current!, { onSelect: (id) => { setSelected(id); setRouteLeg(id ? (destsRef.current.find((d) => d.id === id)?.legs[0] ?? null) : null); if (id) setOpen(true); } });
    view.current = v;
    v.ready.then(() => setMapReady(true));
    return () => v.map?.remove();
  }, []);

  const pad = () => (wide() ? { left: 440, top: 70, right: 70, bottom: 70 } : { left: 30, right: 30, top: 60, bottom: Math.round(window.innerHeight * (open ? 0.52 : 0.2)) });

  // push results to the map
  useEffect(() => {
    if (!mapReady) return;
    const md: MapDest[] = dests.map((d) => ({
      id: d.id, label: d.label, lat: d.lat, lon: d.lon, arrH: (d.best.arr % 1440) / 60, sleepH: d.best.sleepMin / 60, hours: (d.best.arr - d.best.dep) / 60,
      size: d.size, line: `${fmtTime(d.best.dep)} → ${fmtTime(d.best.arr)} · ${fmtDur(d.best.arr - d.best.dep)}`,
    }));
    view.current!.setResults(hereCenter, md, hover ?? selected);
  }, [mapReady, dests, hereCenter, selected, hover]);

  // fit when the set of results changes (not on every hover)
  const key = `${here.label}|${dests.length}`;
  useEffect(() => {
    if (!mapReady || selected) return;
    view.current!.fit([hereCenter, ...dests.map((d) => ({ lat: d.lat, lon: d.lon }))], pad());
  }, [mapReady, key]);

  useEffect(() => { if (mapReady) view.current!.setRoute(routeLeg ? stopsOf(ix, routeLeg) : null); }, [mapReady, routeLeg]);
  useEffect(() => { if (mapReady) view.current!.setTrip(trip.map((c) => stopsOf(ix, c.leg))); }, [mapReady, trip]);
  useEffect(() => {
    if (!mapReady || !sel) return;
    view.current!.fit([hereCenter, { lat: sel.lat, lon: sel.lon }], pad());
  }, [mapReady, selected]);
  useEffect(() => { if (selected && !sel) setSelected(null); }, [sel, selected]);

  // shareable link
  useEffect(() => { history.replaceState(null, "", "#" + writeHash(ix, { origin, rules, trip })); }, [ix, origin, rules, trip]);

  const reset = (o: Place) => { setOrigin(o); setTrip([]); setSelected(null); setRouteLeg(null); };
  const goOn = (d: Dest, leg: Leg) => {
    const week = rules.weekday === null ? null : (rules.weekday + arrivalDayOffset(leg)) % 7;
    setTrip([...trip, { leg, from: here, to: { label: d.label, stations: d.stations } }]);
    setRules({ ...rules, weekday: week });
    setSelected(null); setRouteLeg(null);
  };
  const share = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  };

  return (
    <div class="shell">
      <div ref={mapEl} class="map" aria-label="Map of reachable places" />
      <aside class={open ? "panel open" : "panel"} aria-label="Night train finder">
        <button class="grab" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "Collapse panel" : "Expand panel"}><span /></button>
        <header class="brand">
          <h1>Romani Rail</h1>
          <p>Sleep here. Wake up there.</p>
          <button class="link" onClick={() => setAbout(true)}>About</button>
        </header>
        <div class="scroll">
          {sel ? (
            <Detail ix={ix} dest={sel} routeLeg={routeLeg} onRoute={setRouteLeg} onBack={() => { setSelected(null); setRouteLeg(null); }} onContinue={(l) => goOn(sel, l)} />
          ) : (
            <>
              {trip.length === 0 ? (
                <OriginSearch ix={ix} value={origin.label} onPick={reset} />
              ) : (
                <div class="trip">
                  <p class="now">Now in <b>{here.label}</b></p>
                  <ol>{[origin.label, ...trip.map((c) => c.to.label)].map((l, i) => <li class={i === trip.length ? "cur" : ""}>{l}</li>)}</ol>
                  <div class="row">
                    <button class="link" onClick={() => setTrip(trip.slice(0, -1))}>Undo last night</button>
                    <button class="link" onClick={() => reset(origin)}>Start over</button>
                    <button class="link" onClick={share}>{copied ? "Link copied" : "Copy link"}</button>
                  </div>
                </div>
              )}
              <Rules r={rules} onChange={setRules} onClassic={() => setRules({ ...CLASSIC_RULES, weekday: rules.weekday })} count={dests.length} />
              <div class="sortbar"><label for="sort">Order</label><select id="sort" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as SortKey)}>{(Object.keys(SORTS) as SortKey[]).map((k) => <option value={k}>{SORTS[k].label}</option>)}</select></div>
              <ResultList ix={ix} dests={dests} onPick={(id) => { setSelected(id); setRouteLeg(dests.find((d) => d.id === id)?.legs[0] ?? null); }} onHover={setHover} />
              {trip.length === 0 && <button class="link share" onClick={share}>{copied ? "Link copied" : "Copy link to this search"}</button>}
            </>
          )}
        </div>
      </aside>
      {about && <About ix={ix} onClose={() => setAbout(false)} />}
    </div>
  );
}
