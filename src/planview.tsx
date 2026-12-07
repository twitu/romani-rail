import { dayNames, WEEKDAYS, fmtDur, fmtTime, sleepMinutes, arrivalDayOffset, type Index, type Place } from "./engine";
import type { Plan } from "./plan";
import { dateLabel, Segmented } from "./widgets";
import { OriginSearch } from "./ui";
import type { ComponentChildren } from "preact";

interface Props {
  ix: Index; from: Place; to: Place | null; hops: number; plans: Plan[]; pick: number; date: string | null; pending: boolean;
  onFrom: (p: Place) => void; onTo: (p: Place) => void; onHops: (n: number) => void; onPick: (i: number) => void; onUse: (p: Plan) => void; onSwap: () => void; middle?: ComponentChildren;
}

function Steps({ ix, plan, date, weekday }: { ix: Index; plan: Plan; date: string | null; weekday: boolean }) {
  let day = 0; // days after the first departure
  const rows: preact.JSX.Element[] = [];
  const when = (d: number, t: number) => `${dateLabel(date, d) ?? (plan.startDay !== null ? WEEKDAYS[(plan.startDay + d) % 7] : `Day ${d + 1}`)} · ${fmtTime(t)}`;
  plan.hops.forEach((h, k) => {
    const t = ix.data.trains[h.leg.train];
    const off = arrivalDayOffset(h.leg);
    const next = plan.hops[k + 1];
    rows.push(
      <li class={k === 0 ? "stop start" : "stop"}>
        <span class="when">{k === 0 ? `Leave ${when(day, h.leg.dep)}` : `Arrive ${when(day, plan.hops[k - 1].leg.arr)} · leave ${fmtTime(h.leg.dep)}`}</span>
        <b>{h.from.label}</b>
        {k > 0 && <small>Spend the day here</small>}
      </li>,
      <li class="ride">
        <span class="no">{t.n}</span> {t.nm}
        <small>{h.leg.km} km · {fmtDur(h.leg.arr - h.leg.dep)} · asleep about {Math.round(sleepMinutes(h.leg.dep, h.leg.arr) / 60)} h{weekday ? "" : ` · ${dayNames(h.leg.depDays)}`}</small>
      </li>,
    );
    day += off;
    if (!next) rows.push(<li class="stop end"><span class="when">Arrive {when(day, h.leg.arr)}</span><b>{h.to.label}</b></li>);
  });
  return <ol class="steps">{rows}</ol>;
}

export function PlanView(p: Props) {
  const { ix } = p;
  return (
    <div class="plan-view">
      <div class="ft">
        <OriginSearch ix={ix} id="plan-from" label="From" value={p.from.label} onPick={p.onFrom} />
        <button class="swap" onClick={p.onSwap} aria-label="Swap start and end" disabled={!p.to}>⇅</button>
        <OriginSearch ix={ix} id="plan-to" label="To" value={p.to?.label ?? ""} placeholder="Where do you want to end up?" onPick={p.onTo} />
      </div>
      <div class="field">
        <span class="field-label">Hop through at most</span>
        <Segmented label="Maximum hops" value={p.hops} options={[1, 2, 3, 4].map((n) => ({ v: n, text: n === 1 ? "1 night" : `${n} nights` }))} onChange={p.onHops} />
      </div>
      {p.middle}
      {!p.to && <p class="empty">Pick an end city. The planner finds the night trains that hop you there, with a day in each city on the way.</p>}
      {p.to && p.pending && <p class="empty" role="status">Finding routes…</p>}
      {p.to && !p.pending && p.plans.length === 0 && (
        <p class="empty" role="status">No route from {p.from.label} to {p.to.label} in {p.hops} {p.hops === 1 ? "night" : "nights"} with these night rules. Allow more nights, a longer ride, or wider leave and arrive times.</p>
      )}
      {!p.pending && p.plans.map((plan, i) => (
        <article class={i === p.pick ? "plan on" : "plan"}>
          <button class="plan-head" onClick={() => p.onPick(i)} aria-pressed={i === p.pick}>
            <span class="route">{[plan.from.label, ...plan.hops.map((h) => h.to.label)].join(" → ")}</span>
            <small>{plan.hops.length} {plan.hops.length === 1 ? "night" : "nights"} · {fmtDur(plan.rideMin)} on trains · {plan.hops.reduce((n, h) => n + h.leg.km, 0)} km</small>
          </button>
          {i === p.pick && (
            <>
              <Steps ix={ix} plan={plan} date={p.date} weekday={p.date !== null || plan.startDay !== null} />
              <div class="actions"><button class="btn" onClick={() => p.onUse(plan)}>Edit this route</button></div>
            </>
          )}
        </article>
      ))}
    </div>
  );
}
