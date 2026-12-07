import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { arrivalDayOffset, buildIndex, fmtDur, fmtTime, placeOf, search, type Data, type Dest, type Index, type Leg, type Place } from "./engine";
import { MapView, type MapDest, type MapPoint } from "./map";
import { About, Detail, OriginSearch, ResultList, Rules } from "./ui";
import { PlanView } from "./planview";
import { hopAlternatives, planRoutesAnyDay, swapHop, type Plan } from "./plan";
import { CLASSIC_RULES, DEFAULT_RULES, readHash, toQuery, writeHash, type Chosen, type Rules as RulesT } from "./state";
import { dateLabel, weekdayOf } from "./widgets";

type SortKey = "big" | "short" | "far";
const SORTS: Record<SortKey, { label: string; fn: (a: Dest, b: Dest) => number }> = {
  big: { label: "Biggest places first", fn: (a, b) => b.size - a.size },
  short: { label: "Shortest ride first", fn: (a, b) => a.best.arr - a.best.dep - (b.best.arr - b.best.dep) },
  far: { label: "Farthest first", fn: (a, b) => b.best.km - a.best.km },
};
type Snap = "peek" | "half" | "full";
const SNAP_H: Record<Snap, () => number> = { peek: () => 132, half: () => Math.round(window.innerHeight * 0.52), full: () => Math.round(window.innerHeight * 0.92) };

function useMedia(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [q]);
  return m;
}
function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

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
  if (!ix) return <p class="boot">Loading the timetable…</p>;
  return <Main ix={ix} />;
}

function Main({ ix }: { ix: Index }) {
  const initial = useMemo(() => readHash(ix, location.hash), [ix]);
  const wide = useMedia("(min-width: 800px)");
  const [tab, setTab] = useState<"explore" | "plan">(initial?.tab ?? "explore");
  const [origin, setOrigin] = useState<Place>(() => initial?.origin ?? placeOf(ix, ix.data.cities.find((c) => c[0] === "Kolkata")![1][0]));
  const [to, setTo] = useState<Place | null>(initial?.to ?? null);
  const [hops, setHops] = useState(initial?.hops ?? 3);
  const [pick, setPick] = useState(initial?.pick ?? 0);
  const [rules, setRules] = useState<RulesT>(initial?.rules ?? DEFAULT_RULES);
  const [startDate, setStartDate] = useState<string | null>(initial?.startDate ?? null);
  const [trip, setTrip] = useState<Chosen[]>(initial?.trip ?? []);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [routeLeg, setRouteLeg] = useState<Leg | null>(null);
  const [about, setAbout] = useState(false);
  const [snap, setSnap] = useState<Snap>("half");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sort, setSort] = useState<SortKey>("big");
  const [copied, setCopied] = useState(false);
  const mapEl = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const view = useRef<MapView | null>(null);
  const destsRef = useRef<Dest[]>([]);
  const [mapReady, setMapReady] = useState(false);

  const here = trip.length ? trip[trip.length - 1].to : origin;
  const dayShift = trip.reduce((n, c) => n + arrivalDayOffset(c.leg), 0);
  const weekday = rules.weekday === null ? null : (rules.weekday + dayShift) % 7;
  const visited = useMemo(() => new Set([...origin.stations, ...trip.flatMap((c) => c.to.stations)]), [origin, trip]);
  const found = useMemo(
    () => search(ix, { ...toQuery(rules, here.stations), weekday }).filter((d) => !d.stations.some((s) => visited.has(s))),
    [ix, rules, here, visited, weekday],
  );
  const dests = useMemo(() => [...found].sort(SORTS[sort].fn), [found, sort]);
  destsRef.current = dests;
  const sel = tab === "explore" ? dests.find((d) => d.id === selected) ?? null : null;
  const hereCenter = useMemo(() => { const s = ix.data.stations[here.stations[0]]; return { lat: s[2], lon: s[3], label: here.label }; }, [ix, here]);

  // planner (debounced so dragging a slider stays smooth)
  const dRules = useDebounced(rules, 250);
  const pending = dRules !== rules;
  const qPlan = useMemo(() => { const { origin: _o, weekday: _w, ...q } = toQuery(dRules, []); return q; }, [dRules]);
  const found0: Plan[] = useMemo(() => (tab !== "plan" || !to ? [] : planRoutesAnyDay(ix, origin, to, qPlan, dRules.weekday, hops)), [ix, tab, origin, to, qPlan, dRules, hops]);
  const planId = (p: Plan) => p.hops.map((h) => `${h.leg.train}:${h.leg.i}`).join(">") + "@" + p.startDay;
  // a hop edited by the traveller replaces the found plan until the search results change
  const [edit, setEdit] = useState<{ base: string; plan: Plan } | null>(null);
  const plans: Plan[] = found0.map((p, i) => (i === pick && edit && edit.base === planId(p) ? edit.plan : p));
  const plan = plans[Math.min(pick, Math.max(plans.length - 1, 0))] ?? null;
  const alts = (p: Plan, k: number) => hopAlternatives(ix, p, qPlan, k);
  const pickTrain = (p: Plan, k: number, leg: Leg) => {
    const next = swapHop(ix, p, qPlan, k, leg);
    const base = found0[pick];
    if (next && base) setEdit({ base: planId(base), plan: next });
  };

  // ---- map ----
  useEffect(() => {
    const v = new MapView(mapEl.current!, {
      onSelect: (id) => {
        if (tabRef.current !== "explore") return;
        setSelected(id); setRouteLeg(id ? (destsRef.current.find((d) => d.id === id)?.legs[0] ?? null) : null);
        if (id) setSnap((s) => (s === "peek" ? "half" : s));
      },
    });
    view.current = v;
    v.ready.then(() => setMapReady(true));
    return () => v.map?.remove();
  }, []);
  const tabRef = useRef(tab); tabRef.current = tab;

  const pad = () => (wide ? { left: 440, top: 70, right: 70, bottom: 70 } : { left: 28, right: 28, top: 64, bottom: Math.round(snap === "peek" ? 170 : window.innerHeight * 0.56) });
  const padRef = useRef(pad); padRef.current = pad;

  useEffect(() => {
    if (!mapReady) return;
    if (tab !== "explore") { view.current!.setResults(null, [], null); return; }
    const md: MapDest[] = dests.map((d) => ({
      id: d.id, label: d.label, lat: d.lat, lon: d.lon, arrH: (d.best.arr % 1440) / 60, sleepH: d.best.sleepMin / 60, hours: (d.best.arr - d.best.dep) / 60, size: d.size,
      line: `${fmtTime(d.best.dep)} → ${fmtTime(d.best.arr)} · ${fmtDur(d.best.arr - d.best.dep)}`,
    }));
    view.current!.setResults(hereCenter, md, hover ?? selected);
  }, [mapReady, tab, dests, hereCenter, selected, hover]);

  const key = `${tab}|${here.label}|${dests.length}`;
  useEffect(() => {
    if (!mapReady || tab !== "explore" || selected) return;
    view.current!.fit([hereCenter, ...dests.map((d) => ({ lat: d.lat, lon: d.lon }))], padRef.current());
  }, [mapReady, key]);
  useEffect(() => { if (mapReady) view.current!.setRoute(tab === "explore" && routeLeg ? stopsOf(ix, routeLeg) : null); }, [mapReady, tab, routeLeg]);
  useEffect(() => { if (mapReady) view.current!.setTrip(tab === "explore" ? trip.map((c) => stopsOf(ix, c.leg)) : []); }, [mapReady, tab, trip]);
  useEffect(() => {
    if (!mapReady || !sel) return;
    view.current!.fit([hereCenter, { lat: sel.lat, lon: sel.lon }], padRef.current());
  }, [mapReady, selected]);
  useEffect(() => { if (selected && !sel) setSelected(null); }, [sel, selected]);

  // planned route on the map
  const planKey = plan ? plan.hops.map((h) => `${h.leg.train}${h.leg.i}${h.leg.j}`).join(",") : "";
  useEffect(() => {
    if (!mapReady) return;
    if (tab === "plan" && plan) {
      const chains = plan.hops.map((h) => stopsOf(ix, h.leg));
      view.current!.setPlan(chains, [plan.from.label, ...plan.hops.map((h) => h.to.label)]);
      view.current!.fit(chains.flat(), padRef.current());
    } else view.current!.setPlan(null);
  }, [mapReady, tab, planKey, snap]);

  useEffect(() => { history.replaceState(null, "", "#" + writeHash(ix, { origin, rules, trip, startDate, tab, to, hops, pick })); }, [ix, origin, rules, trip, startDate, tab, to, hops, pick]);

  // ---- actions ----
  const reset = (o: Place) => { setOrigin(o); setTrip([]); setSelected(null); setRouteLeg(null); setPick(0); };
  const goOn = (d: Dest, leg: Leg) => {
    setTrip([...trip, { leg, from: here, to: { label: d.label, stations: d.stations } }]);
    setSelected(null); setRouteLeg(null);
  };
  const setDate = (d: string | null) => { setStartDate(d); setRules((r) => ({ ...r, weekday: d ? weekdayOf(d) : null })); setPick(0); };
  const share = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  };
  const planFromHere = (d: Dest) => { setOrigin(here); setTrip([]); setTo({ label: d.label, stations: d.stations }); setPick(0); setTab("plan"); setSelected(null); setRouteLeg(null); };
  const usePlan = (p: Plan) => { setOrigin(p.from); setTrip(p.hops.map((h) => ({ leg: h.leg, from: h.from, to: h.to }))); setTab("explore"); setSelected(null); setRouteLeg(null); };
  const swap = () => { if (!to) return; const o = origin; setOrigin(to); setTo(o); setTrip([]); setPick(0); };

  // bottom sheet drag (phones)
  const dragRef = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const onGrabDown = (e: PointerEvent) => { dragRef.current = { y: e.clientY, h: panel.current!.offsetHeight, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const onGrabMove = (e: PointerEvent) => {
    const d = dragRef.current; if (!d) return;
    const dy = d.y - e.clientY;
    if (Math.abs(dy) > 6) d.moved = true;
    if (d.moved) { panel.current!.style.transition = "none"; panel.current!.style.height = `${Math.min(SNAP_H.full(), Math.max(SNAP_H.peek(), d.h + dy))}px`; }
  };
  const onGrabUp = () => {
    const d = dragRef.current; dragRef.current = null; if (!d) return;
    const el = panel.current!; const h = el.offsetHeight;
    el.style.height = ""; el.style.transition = "";
    if (!d.moved) { setSnap(snap === "peek" ? "half" : "peek"); return; }
    const best = (Object.keys(SNAP_H) as Snap[]).reduce((a, b) => (Math.abs(SNAP_H[b]() - h) < Math.abs(SNAP_H[a]() - h) ? b : a));
    setSnap(best);
  };

  const nodes = [origin.label, ...trip.map((c) => c.to.label)];
  let day = 0;
  const nodeDates = [dateLabel(startDate, 0), ...trip.map((c) => { day += arrivalDayOffset(c.leg); return dateLabel(startDate, day); })];

  return (
    <div class="shell">
      <div ref={mapEl} class="map" aria-label="Map of reachable places" />
      <aside ref={panel} class={`panel snap-${snap}`} aria-label="Night train finder">
        <button class="grab" onPointerDown={onGrabDown} onPointerMove={onGrabMove} onPointerUp={onGrabUp} onPointerCancel={onGrabUp} aria-label={snap === "peek" ? "Open panel" : "Close panel"}><span /></button>
        <header class="brand">
          <h1>Romani Rail</h1>
          <p>Sleep here. Wake up there.</p>
          <button class="link" onClick={() => setAbout(true)}>About</button>
        </header>
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "explore"} class={tab === "explore" ? "on" : ""} onClick={() => { setTab("explore"); setSnap((s) => (s === "peek" ? "half" : s)); }}>Explore</button>
          <button role="tab" aria-selected={tab === "plan"} class={tab === "plan" ? "on" : ""} onClick={() => { setTab("plan"); setSnap((s) => (s === "peek" ? "half" : s)); }}>Plan a route</button>
        </div>
        <div class="scroll">
          {tab === "plan" ? (
            <PlanView ix={ix} from={origin} to={to} hops={hops} plans={plans} pick={Math.min(pick, Math.max(plans.length - 1, 0))} date={startDate} pending={pending}
              onFrom={reset} onTo={(p) => { setTo(p); setPick(0); }} onHops={(n) => { setHops(n); setPick(0); }} onPick={setPick} onUse={usePlan} onSwap={swap} alts={alts} onTrain={pickTrain}
              middle={<Rules r={rules} onChange={setRules} onClassic={() => setRules({ ...CLASSIC_RULES, weekday: rules.weekday })} count={plans.length} date={startDate} onDate={setDate} open={rulesOpen} onToggle={() => setRulesOpen(!rulesOpen)} />} />
          ) : sel ? (
            <Detail ix={ix} dest={sel} routeLeg={routeLeg} onRoute={setRouteLeg} onBack={() => { setSelected(null); setRouteLeg(null); }} onContinue={(l) => goOn(sel, l)} onPlan={() => planFromHere(sel)} />
          ) : (
            <>
              {trip.length === 0 ? (
                <OriginSearch ix={ix} value={origin.label} onPick={reset} />
              ) : (
                <div class="trip">
                  <p class="now">Hopping through <b>{here.label}</b></p>
                  <ol>{nodes.map((l, i) => <li class={i === trip.length ? "cur" : ""}>{l}{nodeDates[i] && <small>{nodeDates[i]}</small>}</li>)}</ol>
                  <div class="row">
                    <button class="link" onClick={() => setTrip(trip.slice(0, -1))}>Undo last hop</button>
                    <button class="link" onClick={() => reset(origin)}>Start over</button>
                    <button class="link" onClick={share}>{copied ? "Link copied" : "Copy link"}</button>
                  </div>
                </div>
              )}
              <Rules r={rules} onChange={setRules} onClassic={() => setRules({ ...CLASSIC_RULES, weekday: rules.weekday })} count={dests.length} date={startDate} onDate={setDate} open={rulesOpen} onToggle={() => setRulesOpen(!rulesOpen)} />
              <div class="sortbar"><label for="sort">Order</label><select id="sort" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as SortKey)}>{(Object.keys(SORTS) as SortKey[]).map((k) => <option value={k}>{SORTS[k].label}</option>)}</select></div>
              <ResultList ix={ix} dests={dests} onPick={(id) => { setSelected(id); setRouteLeg(dests.find((d) => d.id === id)?.legs[0] ?? null); setSnap((s) => (s === "peek" ? "half" : s)); }} onHover={setHover} />
              {trip.length === 0 && <button class="link share" onClick={share}>{copied ? "Link copied" : "Copy link to this search"}</button>}
            </>
          )}
        </div>
      </aside>
      {about && <About ix={ix} onClose={() => setAbout(false)} />}
    </div>
  );
}
