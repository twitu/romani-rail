import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { dayNames, findStations, fmtDur, fmtTime, sleepMinutes, type Dest, type Index, type Leg, type Place } from "./engine";
import { dawnColor, DAWN } from "./colors";
import { Collapse, DateStrip, DualRange } from "./widgets";
import { fetchLive, getKey, setKey, type Live } from "./live";
import type { Rules } from "./state";

// ---------- origin search ----------
export function OriginSearch({ ix, value, onPick, label = "Leaving from", id = "origin", placeholder }: { ix: Index; value: string; onPick: (p: Place) => void; label?: string; id?: string; placeholder?: string }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(0);
  const hits = useMemo(() => findStations(ix, text), [ix, text]);
  const pick = (i: number) => {
    const h = hits[i];
    if (!h) return;
    onPick({ label: h.label, stations: h.stations });
    setText(""); setOpen(false);
  };
  return (
    <div class="origin">
      <label for={`${id}-input`}>{label}</label>
      <input
        id={`${id}-input`} role="combobox" aria-expanded={open && hits.length > 0} aria-controls={`${id}-list`} autocomplete="off" enterkeyhint="go"
        placeholder={value || placeholder || "Search a city or station"} value={text}
        onInput={(e) => { setText((e.target as HTMLInputElement).value); setOpen(true); setCur(0); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { setCur((c) => Math.min(c + 1, hits.length - 1)); e.preventDefault(); }
          else if (e.key === "ArrowUp") { setCur((c) => Math.max(c - 1, 0)); e.preventDefault(); }
          else if (e.key === "Enter") pick(cur);
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && hits.length > 0 && (
        <ul id={`${id}-list`} role="listbox" class="suggest">
          {hits.map((h, i) => (
            <li role="option" aria-selected={i === cur} class={i === cur ? "on" : ""} onMouseDown={() => pick(i)}>
              <span>{h.label}</span><small>{h.sub}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- night rules ----------
const dusk = "linear-gradient(90deg, #3a4bc0, #1b2260 55%, #0d1230)";
const dawn = (min: number, max: number) => {
  const pc = (m: number) => Math.max(0, Math.min(100, ((m - min) / (max - min)) * 100)).toFixed(1);
  return `linear-gradient(90deg, #1b2260 0%, ${DAWN.map(([h, c]) => `${c} ${pc(h * 60)}%`).join(", ")}, #ffe28f 100%)`;
};
const hourTicks = (hs: number[]) => hs.map((h) => ({ v: h * 60, text: String(h % 24).padStart(2, "0") }));

export function rulesSummary(r: Rules, date: string | null): string {
  return `${fmtTime(r.dFrom)}–${fmtTime(r.dTo)} → ${fmtTime(r.aFrom)}–${fmtTime(r.aTo)} · ${r.minH}–${r.maxH} h${date ? "" : ""}`;
}

export function Rules({ r, onChange, onClassic, count, date, onDate, open, onToggle }: {
  r: Rules; onChange: (r: Rules) => void; onClassic: () => void; count: number; date: string | null; onDate: (d: string | null) => void; open: boolean; onToggle: () => void;
}) {
  const set = (p: Partial<Rules>) => onChange({ ...r, ...p });
  return (
    <Collapse open={open} onToggle={onToggle} summary={<><b>Night rules</b><small>{rulesSummary(r, date)}</small></>}>
      <p class="hint">Leave in the evening, wake up somewhere new.</p>
      <DualRange label="Leave" min={900} max={1560} step={30} lo={r.dFrom} hi={r.dTo} onChange={(a, b) => set({ dFrom: a, dTo: b })} format={fmtTime} track={dusk} ticks={hourTicks([16, 19, 22, 25])} />
      <DualRange label="Arrive" min={180} max={840} step={30} lo={r.aFrom} hi={r.aTo} onChange={(a, b) => set({ aFrom: a, aTo: b })} format={fmtTime} track={dawn(180, 840)} ticks={hourTicks([4, 6, 8, 10, 12])} />
      <DualRange label="Ride" min={2} max={30} step={1} lo={r.minH} hi={r.maxH} onChange={(a, b) => set({ minH: a, maxH: b })} format={(v) => `${v} h`} track="linear-gradient(90deg, #27348b, #3b4bb8)" ticks={[6, 12, 18, 24, 30].map((v) => ({ v, text: String(v) }))} />
      <div class="field"><span class="field-label">Leaving on</span><DateStrip value={date} onChange={onDate} /></div>
      <label class="check">
        <input type="checkbox" checked={r.berths} onChange={(e) => set({ berths: (e.target as HTMLInputElement).checked })} />
        <span>Skip short hops under 250 km <small>(sleeper trains are long-distance mail and express)</small></span>
      </label>
      <div class="rules-foot"><span aria-live="polite">{count} {count === 1 ? "place" : "places"} reachable</span><button class="link" onClick={onClassic}>Use 19–22 → 6–10</button></div>
    </Collapse>
  );
}

// ---------- results list ----------
export function ResultList({ ix, dests, onPick, onHover }: { ix: Index; dests: Dest[]; onPick: (id: string) => void; onHover: (id: string | null) => void }) {
  if (!dests.length) return <p class="empty">No overnight trains match. Widen the leave or arrive times, allow a longer ride, or switch off the berth filter.</p>;
  return (
    <ol class="results">
      {dests.map((d) => {
        const t = ix.data.trains[d.best.train];
        return (
          <li>
            <button onClick={() => onPick(d.id)} onMouseEnter={() => onHover(d.id)} onMouseLeave={() => onHover(null)}>
              <i class="dot" style={{ background: dawnColor(d.best.arr % 1440) }} />
              <span class="name">{d.label}</span>
              <span class="when">{fmtTime(d.best.dep)} → {fmtTime(d.best.arr)}</span>
              <span class="meta">{fmtDur(d.best.arr - d.best.dep)} · {d.best.km} km · {t.nm}{d.legs.length > 1 ? ` + ${d.legs.length - 1} more` : ""}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ---------- detail ----------
function NightStrip({ leg }: { leg: Leg }) {
  const a = leg.dep - 45, b = leg.arr + 45, W = 300, H = 46, x = (m: number) => ((m - a) / (b - a)) * W;
  const zones: [number, number][] = [];
  for (let d = Math.floor(a / 1440) - 1; d <= Math.floor(b / 1440); d++) {
    const s = Math.max(a, d * 1440 + 1380), e = Math.min(b, (d + 1) * 1440 + 300);
    if (e > s) zones.push([s, e]);
  }
  const hours: number[] = [];
  for (let m = Math.ceil(a / 180) * 180; m < b; m += 180) if (x(m) > 22 && x(m) < W - 22) hours.push(m);
  return (
    <svg class="strip" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`About ${Math.round(sleepMinutes(leg.dep, leg.arr) / 60)} hours asleep on board`}>
      <rect x="0" y="12" width={W} height="14" rx="7" fill="#1a2158" />
      {zones.map(([s, e]) => <rect x={x(s)} y="12" width={x(e) - x(s)} height="14" fill="#3b4bb8" opacity=".75" />)}
      {hours.map((m) => <text x={x(m)} y="42" text-anchor="middle" font-size="8.5" fill="#8d96c8">{fmtTime(m)}</text>)}
      <circle cx={x(leg.dep)} cy="19" r="6" fill="#f7c531" stroke="#0d1230" stroke-width="2" />
      <circle cx={x(leg.arr)} cy="19" r="6" fill={dawnColor(leg.arr % 1440)} stroke="#0d1230" stroke-width="2" />
      <text x={x(leg.dep)} y="8" font-size="9" font-weight="700" fill="#f7c531" text-anchor="start">{fmtTime(leg.dep)}</text>
      <text x={x(leg.arr)} y="8" font-size="9" font-weight="700" fill={dawnColor(leg.arr % 1440)} text-anchor="end">{fmtTime(leg.arr)}</text>
    </svg>
  );
}

function LegCard({ ix, leg, onRoute, active, onContinue, destLabel, onPlan }: { ix: Index; leg: Leg; onRoute: () => void; active: boolean; onContinue: () => void; destLabel: string; onPlan: () => void }) {
  const t = ix.data.trains[leg.train];
  const [live, setLive] = useState<Live | string | null>(null);
  const sleep = Math.round(sleepMinutes(leg.dep, leg.arr) / 60);
  const next = Math.floor(leg.arr / 1440) - Math.floor(leg.dep / 1440);
  return (
    <article class={active ? "leg on" : "leg"}>
      <header>
        <h3><span class="no">{t.n}</span> {t.nm}</h3>
        <p>{ix.data.stations[t.s[leg.i]][1]} → {ix.data.stations[t.s[leg.j]][1]} · {leg.km} km · {fmtDur(leg.arr - leg.dep)}</p>
      </header>
      <NightStrip leg={leg} />
      <p class="facts">Asleep on board about {sleep} h. Arrives {next ? "next morning" : "the same day"}. Leaves {dayNames(leg.depDays)}.</p>
      <div class="actions">
        <button class="btn" onClick={onContinue}>Hop through {destLabel}</button>
        <button class="btn ghost" onClick={onRoute} aria-pressed={active}>{active ? "Hide stops" : "Show stops"}</button>
        <button class="btn ghost" onClick={onPlan}>Plan a route here</button>
        {getKey() && <button class="btn ghost" onClick={async () => { setLive("Checking…"); try { setLive(await fetchLive(t.n)); } catch (e) { setLive((e as Error).message); } }}>Live status</button>}
      </div>
      {live && <p class="live" role="status">{typeof live === "string" ? live : `${live.status}${live.at ? ` · near ${live.at}` : ""} · checked ${live.fetched}`}</p>}
      {active && (
        <ol class="stops">
          {t.s.slice(leg.i, leg.j + 1).map((s, k) => {
            const idx = leg.i + k;
            return <li><time>{fmtTime(idx === leg.i ? t.p[idx] : t.a[idx])}</time><span>{ix.data.stations[s][1]}</span><small>{t.x[idx] - t.x[leg.i]} km</small></li>;
          })}
        </ol>
      )}
    </article>
  );
}

export function Detail({ ix, dest, routeLeg, onRoute, onBack, onContinue, onPlan }: { ix: Index; dest: Dest; routeLeg: Leg | null; onRoute: (l: Leg | null) => void; onBack: () => void; onContinue: (l: Leg) => void; onPlan: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: 0 }); }, [dest.id]);
  return (
    <div class="detail" ref={ref}>
      <button class="back" onClick={onBack}>← All places</button>
      <h2>{dest.label}</h2>
      <p class="sub">{dest.legs.length} overnight {dest.legs.length === 1 ? "train" : "trains"}. Best sleep first.</p>
      {dest.legs.map((l) => (
        <LegCard ix={ix} leg={l} destLabel={dest.label} active={routeLeg === l} onRoute={() => onRoute(routeLeg === l ? null : l)} onContinue={() => onContinue(l)} onPlan={onPlan} />
      ))}
    </div>
  );
}

// ---------- about ----------
export function About({ ix, onClose }: { ix: Index; onClose: () => void }) {
  const [key, setK] = useState(getKey());
  const m = ix.data.meta;
  return (
    <div class="scrim" onClick={onClose}>
      <dialog open class="about" onClick={(e) => e.stopPropagation()} aria-labelledby="about-h">
        <h2 id="about-h">About Romani Rail</h2>
        <p>Pick a city and see every place you can reach on one night train. Hop through it, then take the next night train. Or plan a whole route from one city to another.</p>
        <h3>Where the data comes from</h3>
        <p>Timetable: the community <a href="https://github.com/Neo2308/indianrailways-gtfs" target="_blank" rel="noopener">Indian Railways GTFS feed</a>, version {m.feedVersion.slice(0, 10)}, {m.trains.toLocaleString()} regular trains and {m.stations.toLocaleString()} stations. Basemap: OpenFreeMap and OpenStreetMap contributors.</p>
        <h3>What to double-check</h3>
        <ul>
          <li>Coach classes are not in the feed. "Likely to have berths" is a guess from the train number, name and distance.</li>
          <li>Routes join stops with straight lines, not the real track.</li>
          <li>Timetables change. Confirm the train, day and class on the official railway site before you book.</li>
        </ul>
        <h3>Live status (optional)</h3>
        <p>The app works fully without it. To check a train's running status, paste your own <a href="https://railcore.tech" target="_blank" rel="noopener">Railcore</a> key. It stays in this browser. Their terms ask that keys stay on servers, and browser access may be blocked, so this can fail.</p>
        <input aria-label="Railcore key" placeholder="Railcore key" value={key} onInput={(e) => { const v = (e.target as HTMLInputElement).value.trim(); setK(v); setKey(v); }} />
        <button class="btn" onClick={onClose}>Close</button>
      </dialog>
    </div>
  );
}
