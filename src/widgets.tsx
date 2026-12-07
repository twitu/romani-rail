import { useEffect, useRef } from "preact/hooks";
import type { ComponentChildren } from "preact";

/** A two-thumb slider with big touch targets, keyboard support and a painted track. */
export function DualRange(p: {
  label: string; min: number; max: number; step: number; lo: number; hi: number;
  onChange: (lo: number, hi: number) => void; format: (v: number) => string;
  track: string; ticks: { v: number; text: string }[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const at = (v: number) => ((v - p.min) / (p.max - p.min)) * 100;
  const valueAt = (x: number) => {
    const r = box.current!.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (x - r.left) / r.width));
    return Math.round((p.min + t * (p.max - p.min)) / p.step) * p.step;
  };
  const move = (which: "lo" | "hi", v: number) => (which === "lo" ? p.onChange(Math.min(v, p.hi), p.hi) : p.onChange(p.lo, Math.max(v, p.lo)));
  const thumb = (which: "lo" | "hi", v: number, name: string) => (
    <div
      class="thumb" role="slider" tabIndex={0} aria-label={`${p.label} ${name}`} aria-valuemin={p.min} aria-valuemax={p.max} aria-valuenow={v} aria-valuetext={p.format(v)}
      style={{ left: `${at(v)}%` }}
      onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) move(which, valueAt(e.clientX)); }}
      onKeyDown={(e) => {
        const k = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "PageUp" ? 4 : e.key === "PageDown" ? -4 : 0;
        if (k) { e.preventDefault(); move(which, Math.min(p.max, Math.max(p.min, v + k * p.step))); }
        else if (e.key === "Home") { e.preventDefault(); move(which, p.min); }
        else if (e.key === "End") { e.preventDefault(); move(which, p.max); }
      }}
    />
  );
  return (
    <div class="dr">
      <div class="dr-head"><span>{p.label}</span><b>{p.format(p.lo)} – {p.format(p.hi)}</b></div>
      <div
        class="dr-box" ref={box}
        onPointerDown={(e) => { const v = valueAt(e.clientX); move(Math.abs(v - p.lo) <= Math.abs(v - p.hi) ? "lo" : "hi", v); }}
      >
        <div class="dr-track" style={{ background: p.track }}>
          <span class="dr-sel" style={{ left: `${at(p.lo)}%`, width: `${Math.max(at(p.hi) - at(p.lo), 0)}%` }} />
        </div>
        {thumb("lo", p.lo, "from")}
        {thumb("hi", p.hi, "to")}
        <div class="dr-ticks">{p.ticks.map((t) => <span style={{ left: `${at(t.v)}%` }}>{t.text}</span>)}</div>
      </div>
    </div>
  );
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseIso = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const weekdayOf = (s: string) => (parseIso(s).getDay() + 6) % 7; // Mon = 0
export const todayIso = () => iso(new Date());
export function dateLabel(start: string | null, offset: number): string | null {
  if (!start) return null;
  const d = parseIso(start);
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

/** A swipeable strip of the next three weeks. */
export function DateStrip({ value, onChange }: { value: string | null; onChange: (iso: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const days = Array.from({ length: 21 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
  useEffect(() => { // centre the chosen day inside the strip only (scrollIntoView would also scroll the panel)
    const box = ref.current, on = box?.querySelector<HTMLElement>(".on");
    if (box && on) box.scrollLeft = on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2;
  }, []);
  return (
    <div class="dates" role="group" aria-label="Leaving on" ref={ref}>
      <button class={value === null ? "day any on" : "day any"} aria-pressed={value === null} onClick={() => onChange(null)}><span>Any</span><b>day</b></button>
      {days.map((d, i) => {
        const key = iso(d), first = i === 0 || d.getDate() === 1;
        return (
          <button class={value === key ? "day on" : "day"} aria-pressed={value === key} aria-label={d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} onClick={() => onChange(key)}>
            <span>{first ? d.toLocaleDateString("en-GB", { month: "short" }) : d.toLocaleDateString("en-GB", { weekday: "short" })}</span>
            <b>{d.getDate()}</b>
            {i === 0 && <i class="today" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; text: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map((o) => <button class={o.v === value ? "on" : ""} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.text}</button>)}
    </div>
  );
}

export function Collapse({ summary, open, onToggle, children }: { summary: ComponentChildren; open: boolean; onToggle: () => void; children: ComponentChildren }) {
  return (
    <section class="collapse">
      <button class="collapse-head" aria-expanded={open} onClick={onToggle}><span class="sum">{summary}</span><span class="chev" aria-hidden="true">{open ? "−" : "+"}</span></button>
      {open && <div class="collapse-body">{children}</div>}
    </section>
  );
}
